import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useGameStore } from '../sim/store';
import {
  ASSET_PATHS,
  ensureUv1,
  makeNeonSignTexture,
  makeVerticalKanjiTexture,
  usePbrTextureSet,
} from './assetLoader';
import {
  applyAsphaltBreakupShader,
  applySubsurfaceTranslucencyShader,
  applyWallBreakupShader,
} from './polishShaders';

const _overheadLanternMatCache = new Map<string, THREE.MeshStandardMaterial>();
function upgradeOverheadLantern(obj: THREE.Object3D): THREE.Object3D {
  const clone = obj.clone(true);
  clone.traverse((ch) => {
    if ((ch as THREE.Mesh).isMesh) {
      const mesh = ch as THREE.Mesh;
      const src = mesh.material as THREE.MeshStandardMaterial;
      if (src && src.name?.includes('paper_lantern')) {
        const key = src.name;
        let mat = _overheadLanternMatCache.get(key);
        if (!mat) {
          mat = src.clone();
          mat.emissiveIntensity = 1.65;
          mat.toneMapped = false;
          applySubsurfaceTranslucencyShader(mat, '#ff9842', 0.36);
          _overheadLanternMatCache.set(key, mat);
        }
        mesh.material = mat;
      }
    }
  });
  return clone;
}

/**
 * AlleyEnvironment — Layer 5 planar wet-asphalt reflection (High/Med with PBR fallback on Low/Steam),
 * SSS paper lanterns, reflective glass windows, and unclipped toneMapped={false} neon signs.
 */
export function AlleyEnvironment() {
  const tier = useGameStore((s) => s.tier);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const steamStripMode = useGameStore((s) => s.steamStripMode);
  const usePlanarReflect = !steamStripMode && (qualityTier === 'high' || qualityTier === 'medium');

  const lanternGltf = useGLTF(ASSET_PATHS.props.paperLantern);
  const barrelGltf = useGLTF(ASSET_PATHS.polyhaven.barrel);
  const potGltf = useGLTF(ASSET_PATHS.polyhaven.pot);

  const overheadLanternRefs = useRef<(THREE.Group | null)[]>([]);
  const roadGeoRef = useRef<THREE.PlaneGeometry>(null);
  const backWallGeoRef = useRef<THREE.BoxGeometry>(null);

  // Poly Haven 1K PBR Texture Sets (sRGB albedo, linear normal/roughness/AO)
  const asphaltPbr = usePbrTextureSet(ASSET_PATHS.textures.asphalt, 2.5, 11);
  const brickPbr = usePbrTextureSet(ASSET_PATHS.textures.brick, 1.8, 2.2);
  const metalPbr = usePbrTextureSet(ASSET_PATHS.textures.metal, 2.0, 1.0);

  const roadMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: '#88909c',
      map: asphaltPbr.map,
      normalMap: asphaltPbr.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: asphaltPbr.roughnessMap,
      aoMap: asphaltPbr.aoMap,
      aoMapIntensity: 0.72,
      roughness: 0.78,
      metalness: 0.08,
      envMapIntensity: 0.9,
    });
    applyAsphaltBreakupShader(m);
    return m;
  }, [asphaltPbr]);

  const brickMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: '#5f5a61',
      map: brickPbr.map,
      normalMap: brickPbr.normalMap,
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughnessMap: brickPbr.roughnessMap,
      aoMap: brickPbr.aoMap,
      aoMapIntensity: 0.8,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.28,
    });
    applyWallBreakupShader(m);
    return m;
  }, [brickPbr]);

  const awningMetalMat = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: '#8b949e',
      map: metalPbr.map,
      normalMap: metalPbr.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: metalPbr.roughnessMap,
      aoMap: metalPbr.aoMap,
      aoMapIntensity: 0.65,
      roughness: 0.48,
      metalness: 0.74,
      envMapIntensity: 0.85,
    });
  }, [metalPbr]);

  const curbMat = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: '#6e7278',
      map: asphaltPbr.map,
      normalMap: asphaltPbr.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: asphaltPbr.roughnessMap,
      roughness: 0.82,
      metalness: 0.04,
      envMapIntensity: 0.35,
    });
  }, [asphaltPbr]);

  useEffect(() => {
    ensureUv1(roadGeoRef.current);
    ensureUv1(backWallGeoRef.current);
    return () => {
      roadMat.dispose();
      brickMat.dispose();
      awningMetalMat.dispose();
      curbMat.dispose();
    };
  }, [roadMat, brickMat, awningMetalMat, curbMat]);

  const signs = useMemo(() => ({
    ramen: makeNeonSignTexture('深夜鍋', 'MIDNIGHT WOK', '#1a0f12', '#ff9f43'),
    yakitori: makeVerticalKanjiTexture('炭火焼鳥', '#1e1214', '#ffe7cc', '#ff4d4f'),
    dumplings: makeVerticalKanjiTexture('小籠包処', '#111820', '#dff6ff', '#38bdf8'),
    spice: makeVerticalKanjiTexture('秘伝香辛', '#1b1126', '#f3e8ff', '#c084fc'),
    boba: makeVerticalKanjiTexture('抹茶茶房', '#0d1d17', '#dcffe7', '#2ed573'),
    arcade: makeNeonSignTexture('電脳夜市', 'NEON ARCADE • T4', '#14122b', '#4ae8ff'),
  }), []);

  const cableGeos = useMemo(() => {
    const configs = [
      { z: -8.5, y: 4.55, sag: 0.45 },
      { z: -5.2, y: 4.9, sag: 0.52 },
      { z: -1.8, y: 4.7, sag: 0.42 },
      { z: 1.9, y: 5.05, sag: 0.58 },
      { z: 5.4, y: 4.8, sag: 0.48 },
      { z: 8.8, y: 4.6, sag: 0.4 },
    ];
    return configs.map((c) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-4.6, c.y, c.z),
        new THREE.Vector3(-1.4, c.y - c.sag, c.z + 0.12),
        new THREE.Vector3(1.5, c.y - c.sag * 0.9, c.z - 0.1),
        new THREE.Vector3(4.6, c.y + 0.08, c.z),
      ]);
      return new THREE.TubeGeometry(curve, 18, 0.02, 6, false);
    });
  }, []);

  const lanternCoords = useMemo(() => {
    const list: Array<{ pos: [number, number, number]; phase: number; color: 'amber' | 'red' }> = [];
    for (let z = -9.6; z <= 9.6; z += 2.4) {
      list.push({ pos: [-1.15, 3.85, z], phase: z * 0.7, color: Math.abs(Math.round(z)) % 2 === 0 ? 'amber' : 'red' });
      list.push({ pos: [1.15, 3.92, z + 0.8], phase: z * 0.9 + 1.4, color: Math.abs(Math.round(z)) % 2 === 0 ? 'red' : 'amber' });
    }
    return list;
  }, []);

  const lanternClones = useMemo(() => {
    return lanternCoords.map(() => upgradeOverheadLantern(lanternGltf.scene));
  }, [lanternCoords, lanternGltf.scene]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    overheadLanternRefs.current.forEach((grp, idx) => {
      if (!grp) return;
      const p = lanternCoords[idx]?.phase ?? idx;
      grp.rotation.z = Math.sin(t * 1.3 + p) * 0.065;
      grp.rotation.x = Math.cos(t * 0.9 + p) * 0.035;
    });
  });

  const buildings = useMemo(() => {
    const rows: Array<{ side: -1 | 1; z: number; h: number; w: number; d: number; idx: number }> = [];
    let idx = 0;
    for (const side of [-1, 1] as const) {
      for (let z = -12.5; z <= 12.5; z += 5.0) {
        const h = 6.2 + ((idx * 1.7) % 3.2);
        rows.push({ side, z, h, w: 3.4, d: 4.88, idx });
        idx++;
      }
    }
    return rows;
  }, []);

  const propDecor = useMemo(() => {
    return [
      { kind: 'barrel', pos: [-4.15, 0, -11.4] as [number, number, number], scale: 1.0, rot: 0.4 },
      { kind: 'barrel', pos: [4.1, 0, -10.8] as [number, number, number], scale: 0.95, rot: 1.1 },
      { kind: 'barrel', pos: [-4.2, 0, 7.6] as [number, number, number], scale: 1.0, rot: 2.3 },
      { kind: 'pot', pos: [4.05, 0, 3.8] as [number, number, number], scale: 1.4, rot: 0.3 },
      { kind: 'pot', pos: [-4.05, 0, -3.7] as [number, number, number], scale: 1.35, rot: 1.6 },
    ];
  }, []);

  return (
    <group name="alley_environment">
      {/* Main alley asphalt road — Planar Mirror Reflection on High/Med, PBR breakup fallback on Low/Steam */}
      {usePlanarReflect ? (
        <mesh name="alley_asphalt_road" rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <planeGeometry args={[7.2, 34]} />
          <MeshReflectorMaterial
            key={qualityTier}
            resolution={qualityTier === 'high' ? 256 : 192}
            blur={[0, 0]}
            mixBlur={0}
            mixStrength={1.25}
            mirror={0.55}
            depthScale={0}
            color="#737b8a"
            map={asphaltPbr.map}
            normalMap={asphaltPbr.normalMap}
            normalScale={new THREE.Vector2(0.55, 0.55)}
            roughnessMap={asphaltPbr.roughnessMap}
            roughness={0.58}
            metalness={0.24}
          />
        </mesh>
      ) : (
        <mesh name="alley_asphalt_road" rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow material={roadMat}>
          <planeGeometry ref={roadGeoRef} args={[7.2, 34]} />
        </mesh>
      )}

      {/* Side curbs */}
      {([-1, 1] as const).map((side) => (
        <mesh key={side} position={[side * 3.85, 0.08, 0]} receiveShadow castShadow material={curbMat}>
          <boxGeometry args={[1.05, 0.16, 34]} />
        </mesh>
      ))}

      {/* Back alley closing wall & moody distant arch */}
      <group position={[0, 0, -15.8]}>
        <mesh position={[0, 4.2, 0]} receiveShadow material={brickMat}>
          <boxGeometry ref={backWallGeoRef} args={[11, 8.4, 0.8]} />
        </mesh>
        <mesh position={[0, 4.4, 0.48]}>
          <planeGeometry args={[3.4, 1.28]} />
          <meshStandardMaterial
            map={signs.ramen}
            emissive="#ff8c24"
            emissiveMap={signs.ramen}
            emissiveIntensity={1.55}
            toneMapped={false}
            roughness={0.3}
          />
        </mesh>
        <mesh position={[-2.2, 1.8, 1.1]} castShadow>
          <boxGeometry args={[0.28, 3.6, 0.28]} />
          <meshStandardMaterial color="#6e2622" roughness={0.76} />
        </mesh>
        <mesh position={[2.2, 1.8, 1.1]} castShadow>
          <boxGeometry args={[0.28, 3.6, 0.28]} />
          <meshStandardMaterial color="#6e2622" roughness={0.76} />
        </mesh>
        <mesh position={[0, 3.65, 1.1]} castShadow>
          <boxGeometry args={[5.2, 0.34, 0.36]} />
          <meshStandardMaterial color="#7a2a26" roughness={0.72} />
        </mesh>
      </group>

      {/* Flanking stacked shopfront buildings */}
      {buildings.map((b) => {
        const wallX = b.side * 5.95;
        const innerFaceX = b.side * 4.24;
        return (
          <group key={`${b.side}_${b.z}`} name={`building_${b.idx}`}>
            <mesh position={[wallX, b.h / 2, b.z]} castShadow receiveShadow material={brickMat}>
              <boxGeometry args={[b.w, b.h, b.d]} onUpdate={(g) => ensureUv1(g)} />
            </mesh>
            <mesh
              position={[b.side * 3.82, 3.15, b.z]}
              rotation={[0, 0, b.side * 0.24]}
              castShadow
              receiveShadow
              material={awningMetalMat}
            >
              <boxGeometry args={[1.25, 0.08, b.d - 0.16]} onUpdate={(g) => ensureUv1(g)} />
            </mesh>
            {/* Upper shuttered windows — reflective dark rainy glass or warm interior glow */}
            {[-1.2, 1.2].map((wz, wi) => {
              const lit = (b.idx + wi) % 3 === 0;
              return (
                <mesh
                  key={wi}
                  position={[innerFaceX, 4.45 + (b.idx % 2) * 0.55, b.z + wz]}
                  rotation={[0, b.side > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}
                >
                  <planeGeometry args={[1.1, 0.95]} />
                  <meshStandardMaterial
                    color={lit ? '#e8bd7a' : '#151b26'}
                    emissive={lit ? '#ff9636' : '#0a0f18'}
                    emissiveIntensity={lit ? 1.38 : 0.04}
                    toneMapped={!lit}
                    roughness={lit ? 0.3 : 0.14}
                    metalness={lit ? 0.05 : 0.25}
                    envMapIntensity={lit ? 0.5 : 1.15}
                  />
                </mesh>
              );
            })}
            <mesh position={[b.side * 4.02, 3.65, b.z + (b.idx % 2 === 0 ? 1.85 : -1.85)]} castShadow>
              <boxGeometry args={[0.42, 0.52, 0.72]} />
              <meshStandardMaterial color="#676f78" roughness={0.56} metalness={0.52} envMapIntensity={0.6} />
            </mesh>
            <mesh position={[b.side * 4.18, b.h / 2, b.z + b.d / 2 - 0.12]}>
              <cylinderGeometry args={[0.055, 0.055, b.h, 8]} />
              <meshStandardMaterial color="#3c424c" roughness={0.44} metalness={0.78} envMapIntensity={0.85} />
            </mesh>
          </group>
        );
      })}

      {/* Vertical glowing alley kanji signboards (unclipped bloom emitters) */}
      <mesh position={[-3.72, 4.2, -7.2]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[0.85, 2.7]} />
        <meshStandardMaterial map={signs.yakitori} emissive="#ff4d4f" emissiveMap={signs.yakitori} emissiveIntensity={1.55} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[3.72, 4.5, -4.4]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.85, 2.7]} />
        <meshStandardMaterial map={signs.dumplings} emissive="#38bdf8" emissiveMap={signs.dumplings} emissiveIntensity={1.55} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[-3.72, 4.7, 0.5]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[0.85, 2.7]} />
        <meshStandardMaterial map={signs.spice} emissive="#c084fc" emissiveMap={signs.spice} emissiveIntensity={1.55} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[3.72, 4.1, 3.8]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.85, 2.7]} />
        <meshStandardMaterial map={signs.boba} emissive="#2ed573" emissiveMap={signs.boba} emissiveIntensity={1.48} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>

      {/* Tier 4 Elevated Neon Arcade Walkway */}
      {tier >= 4 && (
        <group name="tier4_neon_arcade">
          <mesh position={[0, 5.25, -4.0]} castShadow receiveShadow material={awningMetalMat}>
            <boxGeometry args={[8.6, 0.24, 2.1]} onUpdate={(g) => ensureUv1(g)} />
          </mesh>
          <mesh position={[0, 5.85, -3.02]}>
            <boxGeometry args={[8.6, 0.06, 0.06]} />
            <meshStandardMaterial color="#4ae8ff" emissive="#22d3ee" emissiveIntensity={1.95} toneMapped={false} />
          </mesh>
          <mesh position={[0, 5.85, -4.98]}>
            <boxGeometry args={[8.6, 0.06, 0.06]} />
            <meshStandardMaterial color="#ff5fa2" emissive="#ff3a88" emissiveIntensity={1.95} toneMapped={false} />
          </mesh>
          <mesh position={[0, 6.25, -2.92]}>
            <planeGeometry args={[4.4, 1.1]} />
            <meshStandardMaterial map={signs.arcade} emissive="#38bdf8" emissiveMap={signs.arcade} emissiveIntensity={1.65} toneMapped={false} />
          </mesh>
        </group>
      )}

      {/* Overhead power cables */}
      {cableGeos.map((geo, i) => (
        <mesh key={i} geometry={geo}>
          <meshStandardMaterial color="#1d2028" roughness={0.78} />
        </mesh>
      ))}

      {/* Overhead swaying SSS paper lanterns */}
      {lanternCoords.map((lc, idx) => (
        <group
          key={idx}
          ref={(el) => { overheadLanternRefs.current[idx] = el; }}
          position={lc.pos}
        >
          <primitive object={lanternClones[idx]} scale={1.1} />
        </group>
      ))}

      {/* Poly Haven CC0 street barrels & ceramic pots */}
      {propDecor.map((p, idx) => (
        <primitive
          key={idx}
          object={(p.kind === 'barrel' ? barrelGltf.scene : potGltf.scene).clone(true)}
          position={p.pos}
          scale={p.scale}
          rotation={[0, p.rot, 0]}
        />
      ))}
    </group>
  );
}

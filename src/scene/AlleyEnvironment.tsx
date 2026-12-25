import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useGameStore } from '../sim/store';
import {
  ASSET_PATHS,
  ensureMaterialColorSpaces,
  ensureUv1,
  makeNeonSignTexture,
  makeVerticalKanjiTexture,
  usePbrTextureSet,
  useSrgbTexture,
} from './assetLoader';
import {
  applySubsurfaceTranslucencyShader,
  applyWallBreakupShader,
  applyWetAlleyRoadShader,
} from './polishShaders';

const _overheadLanternMatCache = new Map<string, THREE.MeshStandardMaterial>();
function upgradeOverheadLantern(obj: THREE.Object3D): THREE.Object3D {
  const clone = obj.clone(true);
  clone.traverse((ch) => {
    if ((ch as THREE.Mesh).isMesh) {
      const mesh = ch as THREE.Mesh;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      const src = mesh.material as THREE.MeshStandardMaterial;
      if (src && src.isMeshStandardMaterial) {
        const key = `${src.uuid}_${src.name}`;
        let mat = _overheadLanternMatCache.get(key);
        if (!mat) {
          mat = src.clone();
          ensureMaterialColorSpaces(mat);
          if (src.name?.includes('paper_lantern')) {
            // Preserve embedded lantern_washi.png kanji brushwork — toneMapped keeps calligraphy sharp
            mat.emissiveIntensity = 1.05;
            mat.toneMapped = true;
            mat.envMapIntensity = 0.25;
            applySubsurfaceTranslucencyShader(mat, '#ff9842', 0.24);
          } else {
            mat.envMapIntensity = 0.45;
          }
          _overheadLanternMatCache.set(key, mat);
        }
        mesh.material = mat;
      }
    }
  });
  return clone;
}

const _fixtureMatCache = new Map<string, THREE.MeshStandardMaterial>();
function upgradeLampFixture(obj: THREE.Object3D): THREE.Object3D {
  const clone = obj.clone(true);
  clone.traverse((ch) => {
    if ((ch as THREE.Mesh).isMesh) {
      const mesh = ch as THREE.Mesh;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      const src = mesh.material as THREE.MeshStandardMaterial;
      if (src && src.isMeshStandardMaterial) {
        const key = `${src.uuid}_${src.name}`;
        let mat = _fixtureMatCache.get(key);
        if (!mat) {
          mat = src.clone();
          ensureMaterialColorSpaces(mat);
          const n = (mat.name || '').toLowerCase();
          if (n.includes('bulb') || n.includes('glass')) {
            mat.color.set('#ffe4b8');
            mat.emissive.set('#ffaa48');
            mat.emissiveIntensity = n.includes('bulb') ? 1.85 : 1.15;
            mat.toneMapped = !n.includes('bulb');
            mat.roughness = 0.2;
          } else {
            mat.envMapIntensity = 0.42;
          }
          _fixtureMatCache.set(key, mat);
        }
        mesh.material = mat;
      }
    }
  });
  return clone;
}

function GroundedGlb({
  scene,
  position,
  rotationY = 0,
  scale = 1,
  receiveOnly = false,
  colorTint,
}: {
  scene: THREE.Object3D;
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
  receiveOnly?: boolean;
  colorTint?: string;
}) {
  const cloned = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) {
        const mesh = ch as THREE.Mesh;
        mesh.castShadow = !receiveOnly;
        mesh.receiveShadow = true;
        const src = mesh.material as THREE.MeshStandardMaterial;
        if (src && src.isMeshStandardMaterial) {
          const m = colorTint ? src.clone() : src;
          ensureMaterialColorSpaces(m);
          if (colorTint) {
            m.color.multiply(new THREE.Color(colorTint));
            m.roughness = Math.max(m.roughness ?? 0.6, 0.72);
          }
          m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, colorTint ? 0.24 : 0.36);
          mesh.material = m;
        }
      }
    });
    return c;
  }, [scene, receiveOnly, colorTint]);

  return (
    <primitive
      object={cloned}
      position={position}
      rotation={[0, rotationY, 0]}
      scale={scale}
    />
  );
}

/** 3D beveled dark-steel lightbox housing with forged wall mounting brackets and crisp acrylic faceplate */
function LightboxSign({
  position,
  rotationY = 0,
  width,
  height,
  depth = 0.14,
  texture,
  emissiveColor = '#ffcf98',
  emissiveIntensity = 1.08,
  bracketSide = 0,
  housingMat,
  bracketMat,
}: {
  position: [number, number, number];
  rotationY?: number;
  width: number;
  height: number;
  depth?: number;
  texture: THREE.Texture;
  emissiveColor?: string;
  emissiveIntensity?: number;
  bracketSide?: -1 | 0 | 1;
  housingMat: THREE.MeshStandardMaterial;
  bracketMat: THREE.MeshStandardMaterial;
}) {
  const frameT = 0.055;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Main dark-steel enclosure */}
      <mesh receiveShadow material={housingMat}>
        <boxGeometry args={[width + frameT * 2, height + frameT * 2, depth]} />
      </mesh>
      {/* Front acrylic faceplate */}
      <mesh position={[0, 0, depth * 0.5 + 0.004]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial
          map={texture}
          emissive={emissiveColor}
          emissiveMap={texture}
          emissiveIntensity={emissiveIntensity}
          toneMapped
          roughness={0.28}
          metalness={0.05}
        />
      </mesh>
      {/* Opposite backface for double-sided hanging alley signs */}
      {bracketSide !== 0 && (
        <mesh position={[0, 0, -depth * 0.5 - 0.004]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[width, height]} />
          <meshStandardMaterial
            map={texture}
            emissive={emissiveColor}
            emissiveMap={texture}
            emissiveIntensity={emissiveIntensity}
            toneMapped
            roughness={0.28}
            metalness={0.05}
          />
        </mesh>
      )}
      {/* Forged iron wall mounting brackets */}
      {bracketSide !== 0 && (
        <>
          <mesh position={[bracketSide * (width * 0.5 + 0.24), height * 0.36, 0]} material={bracketMat}>
            <boxGeometry args={[0.48, 0.055, 0.055]} />
          </mesh>
          <mesh position={[bracketSide * (width * 0.5 + 0.24), -height * 0.36, 0]} material={bracketMat}>
            <boxGeometry args={[0.48, 0.055, 0.055]} />
          </mesh>
        </>
      )}
    </group>
  );
}

const _winTopGeo = new THREE.BoxGeometry(1.24, 0.06, 0.08);
const _winBotGeo = new THREE.BoxGeometry(1.24, 0.06, 0.1);
const _winSideGeo = new THREE.BoxGeometry(0.06, 0.96, 0.08);
const _winGlassGeo = new THREE.PlaneGeometry(1.12, 0.96);

/** Framed dark-timber izakaya upper window backed by warm custom lattice texture */
function IzakayaWindow({
  position,
  rotationY,
  lit,
  texture,
  timberMat,
  darkGlassMat,
}: {
  position: [number, number, number];
  rotationY: number;
  lit: boolean;
  texture: THREE.Texture;
  timberMat: THREE.MeshStandardMaterial;
  darkGlassMat: THREE.MeshStandardMaterial;
}) {
  const w = 1.12;
  const h = 0.96;
  const r = 0.06;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Perimeter dark-timber window frame (shared singleton geometries) */}
      <mesh position={[0, h * 0.5, 0.03]} geometry={_winTopGeo} material={timberMat} />
      <mesh position={[0, -h * 0.5, 0.03]} geometry={_winBotGeo} material={timberMat} />
      <mesh position={[-w * 0.5 - r * 0.5, 0, 0.03]} geometry={_winSideGeo} material={timberMat} />
      <mesh position={[w * 0.5 + r * 0.5, 0, 0.03]} geometry={_winSideGeo} material={timberMat} />
      {/* Recessed glass pane */}
      <mesh position={[0, 0, 0.008]} geometry={_winGlassGeo}>
        {lit ? (
          <meshStandardMaterial
            map={texture}
            emissive="#ffbe6e"
            emissiveMap={texture}
            emissiveIntensity={0.92}
            toneMapped
            roughness={0.38}
            metalness={0.05}
            envMapIntensity={0.3}
          />
        ) : (
          <primitive object={darkGlassMat} attach="material" />
        )}
      </mesh>
    </group>
  );
}

/**
 * AlleyEnvironment — Custom GLSL wet-asphalt puddle & vertical-streak reflection road
 * (zero MeshReflectorMaterial!), real Poly Haven CC0 architectural dressing, 3D steel
 * lightboxes, timber-framed izakaya windows, and swaying sculpted washi lanterns.
 */
export function AlleyEnvironment() {
  const tier = useGameStore((s) => s.tier);

  const lanternGltf = useGLTF(ASSET_PATHS.props.paperLantern);
  const barrelGltf = useGLTF(ASSET_PATHS.polyhaven.barrel);
  const potGltf = useGLTF(ASSET_PATHS.polyhaven.pot);
  const rollerDoorGltf = useGLTF(ASSET_PATHS.polyhaven.rollerDoor);
  const rollerWindowGltf = useGLTF(ASSET_PATHS.polyhaven.rollerWindow);
  const airconGltf = useGLTF(ASSET_PATHS.polyhaven.aircon);
  const utilityBoxGltf = useGLTF(ASSET_PATHS.polyhaven.utilityBox);
  const manholeGltf = useGLTF(ASSET_PATHS.polyhaven.manhole);
  const trashCanGltf = useGLTF(ASSET_PATHS.polyhaven.trashCan);
  const chalkboardGltf = useGLTF(ASSET_PATHS.polyhaven.chalkboard);
  const streetLampGltf = useGLTF(ASSET_PATHS.polyhaven.streetLamp);
  const wallLampGltf = useGLTF(ASSET_PATHS.polyhaven.wallLamp);

  const izakayaTex = useSrgbTexture(ASSET_PATHS.customTextures.izakayaWindow);
  const signRamenTex = useSrgbTexture(ASSET_PATHS.customTextures.signRamen);
  const signYakitoriTex = useSrgbTexture(ASSET_PATHS.customTextures.signYakitori);
  const signDumplingTex = useSrgbTexture(ASSET_PATHS.customTextures.signDumpling);
  const signBobaTex = useSrgbTexture(ASSET_PATHS.customTextures.signBoba);

  const overheadLanternRefs = useRef<(THREE.Group | null)[]>([]);
  const roadGeoRef = useRef<THREE.PlaneGeometry>(null);
  const backWallGeoRef = useRef<THREE.BoxGeometry>(null);

  // Poly Haven 1K PBR Texture Sets (sRGB albedo, linear normal/roughness/AO)
  const asphaltPbr = usePbrTextureSet(ASSET_PATHS.textures.asphalt, 2.8, 12);
  const brickPbr = usePbrTextureSet(ASSET_PATHS.textures.brick, 1.8, 2.2);
  const metalPbr = usePbrTextureSet(ASSET_PATHS.textures.metal, 2.0, 1.0);
  const woodPbr = usePbrTextureSet(ASSET_PATHS.textures.wood, 1.5, 1.5);

  // Custom GLSL wet-asphalt road material + shader uniform handle
  const { roadMat, roadUniforms } = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: '#343b48',
      map: asphaltPbr.map,
      normalMap: asphaltPbr.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: asphaltPbr.roughnessMap,
      aoMap: asphaltPbr.aoMap,
      aoMapIntensity: 0.78,
      roughness: 0.76,
      metalness: 0.12,
      envMapIntensity: 0.52,
    });
    const uniforms = applyWetAlleyRoadShader(m);
    return { roadMat: m, roadUniforms: uniforms };
  }, [asphaltPbr]);

  const brickMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: '#5a5359',
      map: brickPbr.map,
      normalMap: brickPbr.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: brickPbr.roughnessMap,
      aoMap: brickPbr.aoMap,
      aoMapIntensity: 0.85,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.24,
    });
    applyWallBreakupShader(m);
    return m;
  }, [brickPbr]);

  const awningMetalMat = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: '#525a64',
      map: metalPbr.map,
      normalMap: metalPbr.normalMap,
      normalScale: new THREE.Vector2(0.26, 0.26),
      roughnessMap: metalPbr.roughnessMap,
      aoMap: metalPbr.aoMap,
      aoMapIntensity: 0.7,
      roughness: 0.64,
      metalness: 0.54,
      envMapIntensity: 0.42,
    });
  }, [metalPbr]);

  const curbMat = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: '#3e444e',
      map: asphaltPbr.map,
      normalMap: asphaltPbr.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: asphaltPbr.roughnessMap,
      roughness: 0.72,
      metalness: 0.06,
      envMapIntensity: 0.3,
    });
  }, [asphaltPbr]);

  const housingMat = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: '#1f242e',
      roughness: 0.5,
      metalness: 0.72,
      envMapIntensity: 0.42,
    });
  }, []);

  const bracketMat = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: '#252a33',
      roughness: 0.58,
      metalness: 0.78,
      envMapIntensity: 0.38,
    });
  }, []);

  const timberFrameMat = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: '#3d2c22',
      map: woodPbr.map,
      normalMap: woodPbr.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.82,
      metalness: 0.04,
      envMapIntensity: 0.25,
    });
  }, [woodPbr]);

  const darkGlassMat = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: '#121926',
      roughness: 0.16,
      metalness: 0.25,
      envMapIntensity: 0.75,
    });
  }, []);

  const canvasSigns = useMemo(() => ({
    spice: makeVerticalKanjiTexture('秘伝香辛', '#1b1126', '#f3e8ff', '#c084fc'),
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

  useEffect(() => {
    ensureUv1(roadGeoRef.current);
    ensureUv1(backWallGeoRef.current);
    return () => {
      roadMat.dispose();
      brickMat.dispose();
      awningMetalMat.dispose();
      curbMat.dispose();
      housingMat.dispose();
      bracketMat.dispose();
      timberFrameMat.dispose();
      darkGlassMat.dispose();
      canvasSigns.spice.dispose();
      canvasSigns.arcade.dispose();
      cableGeos.forEach((g) => g.dispose());
    };
  }, [
    roadMat,
    brickMat,
    awningMetalMat,
    curbMat,
    housingMat,
    bracketMat,
    timberFrameMat,
    darkGlassMat,
    canvasSigns,
    cableGeos,
  ]);

  const lanternCoords = useMemo(() => {
    const list: Array<{ pos: [number, number, number]; phase: number }> = [];
    for (let z = -9.6; z <= 9.6; z += 3.2) {
      list.push({ pos: [-1.15, 3.85, z], phase: z * 0.7 });
      list.push({ pos: [1.15, 3.92, z + 1.2], phase: z * 0.9 + 1.4 });
    }
    return list;
  }, []);

  const lanternClones = useMemo(() => {
    return lanternCoords.map(() => upgradeOverheadLantern(lanternGltf.scene));
  }, [lanternCoords, lanternGltf.scene]);

  const streetLamps = useMemo(() => [
    { pos: [-3.72, 0, 12.6] as [number, number, number], rotY: 0, obj: upgradeLampFixture(streetLampGltf.scene) },
  ], [streetLampGltf.scene]);

  const wallLamps = useMemo(() => [
    { side: -1 as const, z: -12.4, obj: upgradeLampFixture(wallLampGltf.scene) },
    { side: 1 as const, z: -3.8, obj: upgradeLampFixture(wallLampGltf.scene) },
    { side: -1 as const, z: 3.8, obj: upgradeLampFixture(wallLampGltf.scene) },
  ], [wallLampGltf.scene]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    roadUniforms.uTime.value = t;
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

  // Deterministic architectural dressing (balanced triangle budget for SwiftShader + desktop 60 FPS)
  const rollerDoors = useMemo(() => [
    { side: -1 as const, z: -12.4 },
    { side: 1 as const, z: -3.8 },
    { side: -1 as const, z: 3.8 },
    { side: 1 as const, z: 12.1 },
  ], []);

  const rollerWindows = useMemo(() => [
    { side: -1 as const, z: -7.5, y: 3.9 },
    { side: 1 as const, z: -2.5, y: 4.05 },
    { side: -1 as const, z: 7.5, y: 3.85 },
  ], []);

  const aircons = useMemo(() => [
    { side: 1 as const, z: -8.6, y: 2.95 },
    { side: -1 as const, z: 0.6, y: 3.1 },
  ], []);

  const utilityBoxes = useMemo(() => [
    { side: -1 as const, z: -11.3 },
    { side: 1 as const, z: 2.0 },
    { side: -1 as const, z: 11.2 },
  ], []);

  const manholes = useMemo(() => [
    { pos: [0.14, 0.006, -3.8] as [number, number, number], rotY: 0.2 },
    { pos: [-0.16, 0.006, 4.4] as [number, number, number], rotY: 1.4 },
  ], []);

  const barrels = useMemo(() => [
    { pos: [-3.95, 0.052, -11.8] as [number, number, number], scale: 0.96, rotY: 0.4 },
    { pos: [3.95, 0.052, -11.0] as [number, number, number], scale: 0.92, rotY: 1.1 },
    { pos: [-3.95, 0.052, 7.6] as [number, number, number], scale: 0.96, rotY: 2.3 },
  ], []);

  const pots = useMemo(() => [
    { pos: [3.94, 0.046, 3.8] as [number, number, number], scale: 1.15, rotY: 0.3 },
    { pos: [-3.94, 0.046, -3.7] as [number, number, number], scale: 1.12, rotY: 1.6 },
  ], []);

  return (
    <group name="alley_environment">
      {/* Main rain-slicked asphalt road — custom GLSL puddle & vertical-streak reflection shader */}
      <mesh
        name="alley_asphalt_road"
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
        material={roadMat}
      >
        <planeGeometry ref={roadGeoRef} args={[8.8, 36]} />
      </mesh>

      {/* Low wet concrete rain-gutter sidewalk aprons flush with building walls (zero gaps, zero chef clipping) */}
      {([-1, 1] as const).map((side) => (
        <group key={side}>
          <mesh position={[side * 3.98, 0.0225, 0]} receiveShadow castShadow material={curbMat}>
            <boxGeometry args={[0.62, 0.045, 36]} />
          </mesh>
          <mesh position={[side * 3.65, 0.015, 0]} receiveShadow material={curbMat}>
            <boxGeometry args={[0.06, 0.03, 36]} />
          </mesh>
        </group>
      ))}

      {/* Back alley closing wall, torii frame, and square 3D ramen lightbox */}
      <group position={[0, 0, -15.8]}>
        <mesh position={[0, 4.2, 0]} receiveShadow material={brickMat}>
          <boxGeometry ref={backWallGeoRef} args={[11, 8.4, 0.8]} />
        </mesh>
        <LightboxSign
          position={[0, 4.65, 0.52]}
          width={1.65}
          height={1.65}
          depth={0.18}
          texture={signRamenTex}
          emissiveColor="#ffb86b"
          emissiveIntensity={1.08}
          housingMat={housingMat}
          bracketMat={bracketMat}
        />
        <mesh position={[-2.2, 1.8, 1.1]} castShadow>
          <boxGeometry args={[0.28, 3.6, 0.28]} />
          <meshStandardMaterial color="#5c1f1c" roughness={0.78} envMapIntensity={0.28} />
        </mesh>
        <mesh position={[2.2, 1.8, 1.1]} castShadow>
          <boxGeometry args={[0.28, 3.6, 0.28]} />
          <meshStandardMaterial color="#5c1f1c" roughness={0.78} envMapIntensity={0.28} />
        </mesh>
        <mesh position={[0, 3.65, 1.1]} castShadow>
          <boxGeometry args={[5.2, 0.34, 0.36]} />
          <meshStandardMaterial color="#69231f" roughness={0.74} envMapIntensity={0.28} />
        </mesh>
      </group>

      {/* Flanking stacked brick shopfront buildings with awnings & timber-framed izakaya windows */}
      {buildings.map((b) => {
        const wallX = b.side * 5.95;
        const innerFaceX = b.side * 4.24;
        const faceRotY = b.side > 0 ? -Math.PI / 2 : Math.PI / 2;
        return (
          <group key={`${b.side}_${b.z}`} name={`building_${b.idx}`}>
            <mesh position={[wallX, b.h / 2, b.z]} castShadow receiveShadow material={brickMat}>
              <boxGeometry args={[b.w, b.h, b.d]} onUpdate={(g) => ensureUv1(g)} />
            </mesh>
            <mesh
              position={[b.side * 3.82, 3.22, b.z]}
              rotation={[0, 0, b.side * 0.24]}
              castShadow
              receiveShadow
              material={awningMetalMat}
            >
              <boxGeometry args={[1.25, 0.08, b.d - 0.16]} onUpdate={(g) => ensureUv1(g)} />
            </mesh>
            {[-1.2, 1.2].map((wz, wi) => {
              const lit = (b.idx + wi) % 3 === 0;
              return (
                <IzakayaWindow
                  key={wi}
                  position={[innerFaceX, 4.65 + (b.idx % 2) * 0.55, b.z + wz]}
                  rotationY={faceRotY}
                  lit={lit}
                  texture={izakayaTex}
                  timberMat={timberFrameMat}
                  darkGlassMat={darkGlassMat}
                />
              );
            })}
            {/* Vertical drainpipe */}
            <mesh position={[b.side * 4.18, b.h / 2, b.z + b.d / 2 - 0.12]}>
              <cylinderGeometry args={[0.055, 0.055, b.h, 8]} />
              <meshStandardMaterial color="#343a44" roughness={0.48} metalness={0.76} envMapIntensity={0.48} />
            </mesh>
          </group>
        );
      })}

      {/* 3D Beveled Lightbox Kanji Signboards (razor-sharp calligraphy, zero bloom mush) */}
      <LightboxSign
        position={[-3.62, 4.35, -7.2]}
        rotationY={Math.PI / 2}
        width={1.08}
        height={1.08}
        texture={signYakitoriTex}
        emissiveColor="#ff8b80"
        emissiveIntensity={1.08}
        bracketSide={-1}
        housingMat={housingMat}
        bracketMat={bracketMat}
      />
      <LightboxSign
        position={[3.62, 4.55, -4.4]}
        rotationY={-Math.PI / 2}
        width={1.08}
        height={1.08}
        texture={signDumplingTex}
        emissiveColor="#90ddff"
        emissiveIntensity={1.08}
        bracketSide={1}
        housingMat={housingMat}
        bracketMat={bracketMat}
      />
      <LightboxSign
        position={[-3.68, 4.75, 0.5]}
        rotationY={Math.PI / 2}
        width={0.76}
        height={2.35}
        texture={canvasSigns.spice}
        emissiveColor="#d8b4fe"
        emissiveIntensity={1.02}
        bracketSide={-1}
        housingMat={housingMat}
        bracketMat={bracketMat}
      />
      <LightboxSign
        position={[3.62, 4.2, 3.8]}
        rotationY={-Math.PI / 2}
        width={1.08}
        height={1.08}
        texture={signBobaTex}
        emissiveColor="#8ff0b8"
        emissiveIntensity={1.05}
        bracketSide={1}
        housingMat={housingMat}
        bracketMat={bracketMat}
      />

      {/* Tier 4 Elevated Neon Arcade Walkway */}
      {tier >= 4 && (
        <group name="tier4_neon_arcade">
          <mesh position={[0, 5.25, -4.0]} castShadow receiveShadow material={awningMetalMat}>
            <boxGeometry args={[8.6, 0.24, 2.1]} onUpdate={(g) => ensureUv1(g)} />
          </mesh>
          <mesh position={[0, 5.85, -3.02]}>
            <boxGeometry args={[8.6, 0.06, 0.06]} />
            <meshStandardMaterial color="#4ae8ff" emissive="#22d3ee" emissiveIntensity={1.55} toneMapped={false} />
          </mesh>
          <mesh position={[0, 5.85, -4.98]}>
            <boxGeometry args={[8.6, 0.06, 0.06]} />
            <meshStandardMaterial color="#ff5fa2" emissive="#ff3a88" emissiveIntensity={1.55} toneMapped={false} />
          </mesh>
          <LightboxSign
            position={[0, 6.25, -2.92]}
            width={4.2}
            height={1.05}
            texture={canvasSigns.arcade}
            emissiveColor="#5cd8ff"
            emissiveIntensity={1.1}
            housingMat={housingMat}
            bracketMat={bracketMat}
          />
        </group>
      )}

      {/* Overhead power cables */}
      {cableGeos.map((geo, i) => (
        <mesh key={i} geometry={geo}>
          <meshStandardMaterial color="#181c24" roughness={0.8} />
        </mesh>
      ))}

      {/* Overhead swaying sculpted washi paper lanterns */}
      {lanternCoords.map((lc, idx) => (
        <group
          key={idx}
          ref={(el) => { overheadLanternRefs.current[idx] = el; }}
          position={lc.pos}
        >
          <primitive object={lanternClones[idx]} scale={1.1} />
        </group>
      ))}

      {/* Poly Haven CC0 Rollershutter Doors (ground floor bays) */}
      {rollerDoors.map((d, idx) => (
        <GroundedGlb
          key={`rdoor_${idx}`}
          scene={rollerDoorGltf.scene}
          position={[d.side * 4.28, 0.045, d.z]}
          rotationY={d.side > 0 ? -Math.PI / 2 : Math.PI / 2}
          colorTint="#525760"
          receiveOnly
        />
      ))}

      {/* Poly Haven CC0 Rollershutter Windows (upper alternate bays) */}
      {rollerWindows.map((w, idx) => (
        <GroundedGlb
          key={`rwin_${idx}`}
          scene={rollerWindowGltf.scene}
          position={[w.side * 4.29, w.y, w.z]}
          rotationY={w.side > 0 ? -Math.PI / 2 : Math.PI / 2}
          scale={0.78}
          colorTint="#4b5059"
          receiveOnly
        />
      ))}

      {/* Poly Haven CC0 Exterior Aircon Units (2 units for lean tri count) */}
      {aircons.map((a, idx) => (
        <GroundedGlb
          key={`ac_${idx}`}
          scene={airconGltf.scene}
          position={[a.side * 4.04, a.y, a.z]}
          rotationY={a.side > 0 ? -Math.PI / 2 : Math.PI / 2}
          receiveOnly
        />
      ))}

      {/* Poly Haven CC0 Wall Utility Boxes */}
      {utilityBoxes.map((u, idx) => (
        <GroundedGlb
          key={`util_${idx}`}
          scene={utilityBoxGltf.scene}
          position={[u.side * 4.03, 0.045, u.z]}
          rotationY={u.side > 0 ? -Math.PI / 2 : Math.PI / 2}
          receiveOnly
        />
      ))}

      {/* Poly Haven CC0 Manhole Covers flush in centerline asphalt */}
      {manholes.map((m, idx) => (
        <GroundedGlb
          key={`manhole_${idx}`}
          scene={manholeGltf.scene}
          position={m.pos}
          rotationY={m.rotY}
          receiveOnly
        />
      ))}

      {/* Poly Haven CC0 Metal Trash Can */}
      <GroundedGlb
        scene={trashCanGltf.scene}
        position={[-3.92, 0.108, -13.2]}
        rotationY={0.8}
        scale={0.88}
        receiveOnly
      />

      {/* Poly Haven CC0 A-frame Standing Menu Chalkboards */}
      <GroundedGlb
        scene={chalkboardGltf.scene}
        position={[-2.35, 0, 11.9]}
        rotationY={0.35}
        scale={0.82}
        receiveOnly
      />
      <GroundedGlb
        scene={chalkboardGltf.scene}
        position={[2.65, 0, -11.9]}
        rotationY={-2.55}
        scale={0.82}
        receiveOnly
      />

      {/* Poly Haven CC0 Vintage Street Lamps (2 units) */}
      {streetLamps.map((sl, idx) => (
        <primitive
          key={`slamp_${idx}`}
          object={sl.obj}
          position={sl.pos}
          rotation={[0, sl.rotY, 0]}
        />
      ))}

      {/* Poly Haven CC0 Industrial Wall Lamps above doors */}
      {wallLamps.map((wl, idx) => (
        <primitive
          key={`wlamp_${idx}`}
          object={wl.obj}
          position={[wl.side * 4.23, 2.75, wl.z]}
          rotation={[0, wl.side > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}
        />
      ))}

      {/* Poly Haven CC0 Street Barrels & Ceramic Pots */}
      {barrels.map((b, idx) => (
        <GroundedGlb key={`brl_${idx}`} scene={barrelGltf.scene} position={b.pos} scale={b.scale} rotationY={b.rotY} receiveOnly />
      ))}
      {pots.map((p, idx) => (
        <GroundedGlb key={`pot_${idx}`} scene={potGltf.scene} position={p.pos} scale={p.scale} rotationY={p.rotY} receiveOnly />
      ))}
    </group>
  );
}

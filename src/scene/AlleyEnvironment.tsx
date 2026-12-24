import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useGameStore } from '../sim/store';
import { ASSET_PATHS, makeNeonSignTexture, makeVerticalKanjiTexture } from './assetLoader';

/**
 * AlleyEnvironment (Phase 3 Baseline — plain standard materials; Phase 6 upgrades PBR,
 * planar wet-asphalt reflection, procedural noise breakup, IBL, SSS, height fog, and caustics).
 */
export function AlleyEnvironment() {
  const tier = useGameStore((s) => s.tier);
  const lanternGltf = useGLTF(ASSET_PATHS.props.paperLantern);
  const barrelGltf = useGLTF(ASSET_PATHS.polyhaven.barrel);
  const potGltf = useGLTF(ASSET_PATHS.polyhaven.pot);

  const overheadLanternRefs = useRef<(THREE.Group | null)[]>([]);

  // Crisp street signage canvas textures
  const signs = useMemo(() => ({
    ramen: makeNeonSignTexture('深夜鍋', 'MIDNIGHT WOK', '#1a0f12', '#ff9f43'),
    yakitori: makeVerticalKanjiTexture('炭火焼鳥', '#1e1214', '#ffe7cc', '#ff4d4f'),
    dumplings: makeVerticalKanjiTexture('小籠包処', '#111820', '#dff6ff', '#38bdf8'),
    spice: makeVerticalKanjiTexture('秘伝香辛', '#1b1126', '#f3e8ff', '#c084fc'),
    boba: makeVerticalKanjiTexture('抹茶茶房', '#0d1d17', '#dcffe7', '#2ed573'),
    arcade: makeNeonSignTexture('電脳夜市', 'NEON ARCADE • T4', '#14122b', '#4ae8ff'),
  }), []);

  // Power cables arching overhead across alley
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

  // Overhead swaying paper lantern positions
  const lanternCoords = useMemo(() => {
    const list: Array<{ pos: [number, number, number]; phase: number; color: 'amber' | 'red' }> = [];
    for (let z = -9.6; z <= 9.6; z += 2.4) {
      list.push({ pos: [-1.15, 3.85, z], phase: z * 0.7, color: Math.abs(Math.round(z)) % 2 === 0 ? 'amber' : 'red' });
      list.push({ pos: [1.15, 3.92, z + 0.8], phase: z * 0.9 + 1.4, color: Math.abs(Math.round(z)) % 2 === 0 ? 'red' : 'amber' });
    }
    return list;
  }, []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    overheadLanternRefs.current.forEach((grp, idx) => {
      if (!grp) return;
      const p = lanternCoords[idx]?.phase ?? idx;
      grp.rotation.z = Math.sin(t * 1.3 + p) * 0.065;
      grp.rotation.x = Math.cos(t * 0.9 + p) * 0.035;
    });
  });

  // Flanking shopfront buildings on both sides of the alley
  const buildings = useMemo(() => {
    const rows: Array<{ side: -1 | 1; z: number; h: number; w: number; d: number; wallColor: string; awningColor: string; idx: number }> = [];
    const palette = ['#2d3038', '#362d2b', '#272c34', '#332f2e', '#2a2933', '#302b2a'];
    const awnings = ['#4b5563', '#52342c', '#2c4252', '#4a3d2b'];
    let idx = 0;
    for (const side of [-1, 1] as const) {
      for (let z = -12.5; z <= 12.5; z += 5.0) {
        const h = 6.2 + ((idx * 1.7) % 3.2);
        rows.push({
          side,
          z,
          h,
          w: 3.4,
          d: 4.88,
          wallColor: palette[idx % palette.length],
          awningColor: awnings[idx % awnings.length],
          idx,
        });
        idx++;
      }
    }
    return rows;
  }, []);

  // Clone polyhaven props safely for placement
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
      {/* Main alley asphalt road */}
      <mesh name="alley_asphalt_road" rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[7.2, 34]} />
        <meshStandardMaterial color="#252830" roughness={0.62} metalness={0.08} />
      </mesh>

      {/* Side curbs */}
      {([-1, 1] as const).map((side) => (
        <mesh key={side} position={[side * 3.85, 0.08, 0]} receiveShadow castShadow>
          <boxGeometry args={[1.05, 0.16, 34]} />
          <meshStandardMaterial color="#3c3f46" roughness={0.85} metalness={0.04} />
        </mesh>
      ))}

      {/* Back alley closing wall & moody distant arch */}
      <group position={[0, 0, -15.8]}>
        <mesh position={[0, 4.2, 0]} receiveShadow>
          <boxGeometry args={[11, 8.4, 0.8]} />
          <meshStandardMaterial color="#262832" roughness={0.88} />
        </mesh>
        <mesh position={[0, 4.4, 0.48]}>
          <planeGeometry args={[3.4, 1.28]} />
          <meshStandardMaterial map={signs.ramen} emissive="#ff8c24" emissiveMap={signs.ramen} emissiveIntensity={1.2} roughness={0.3} />
        </mesh>
        {/* Distant red torii / gate framing */}
        <mesh position={[-2.2, 1.8, 1.1]} castShadow>
          <boxGeometry args={[0.28, 3.6, 0.28]} />
          <meshStandardMaterial color="#6e2320" roughness={0.75} />
        </mesh>
        <mesh position={[2.2, 1.8, 1.1]} castShadow>
          <boxGeometry args={[0.28, 3.6, 0.28]} />
          <meshStandardMaterial color="#6e2320" roughness={0.75} />
        </mesh>
        <mesh position={[0, 3.65, 1.1]} castShadow>
          <boxGeometry args={[5.2, 0.34, 0.36]} />
          <meshStandardMaterial color="#7c2824" roughness={0.72} />
        </mesh>
      </group>

      {/* Flanking stacked shopfront buildings */}
      {buildings.map((b) => {
        const wallX = b.side * 5.95;
        const innerFaceX = b.side * 4.24;
        return (
          <group key={`${b.side}_${b.z}`} name={`building_${b.idx}`}>
            {/* Main wall mass */}
            <mesh position={[wallX, b.h / 2, b.z]} castShadow receiveShadow>
              <boxGeometry args={[b.w, b.h, b.d]} />
              <meshStandardMaterial color={b.wallColor} roughness={0.84} metalness={0.05} />
            </mesh>
            {/* Ground floor corrugated awning */}
            <mesh
              position={[b.side * 3.82, 3.15, b.z]}
              rotation={[0, 0, b.side * 0.24]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[1.25, 0.08, b.d - 0.16]} />
              <meshStandardMaterial color={b.awningColor} roughness={0.56} metalness={0.65} />
            </mesh>
            {/* Upper shuttered windows (warm glow on select panes) */}
            {[-1.2, 1.2].map((wz, wi) => (
              <mesh
                key={wi}
                position={[innerFaceX, 4.45 + (b.idx % 2) * 0.55, b.z + wz]}
                rotation={[0, b.side > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}
              >
                <planeGeometry args={[1.1, 0.95]} />
                <meshStandardMaterial
                  color={(b.idx + wi) % 3 === 0 ? '#ffd08a' : '#252932'}
                  emissive={(b.idx + wi) % 3 === 0 ? '#ff9838' : '#000000'}
                  emissiveIntensity={(b.idx + wi) % 3 === 0 ? 0.55 : 0}
                  roughness={0.35}
                />
              </mesh>
            ))}
            {/* AC outdoor units */}
            <mesh position={[b.side * 4.02, 3.65, b.z + (b.idx % 2 === 0 ? 1.85 : -1.85)]} castShadow>
              <boxGeometry args={[0.42, 0.52, 0.72]} />
              <meshStandardMaterial color="#676f78" roughness={0.58} metalness={0.45} />
            </mesh>
            {/* Vertical drainage pipe */}
            <mesh position={[b.side * 4.18, b.h / 2, b.z + b.d / 2 - 0.12]}>
              <cylinderGeometry args={[0.055, 0.055, b.h, 8]} />
              <meshStandardMaterial color="#3c424c" roughness={0.5} metalness={0.68} />
            </mesh>
          </group>
        );
      })}

      {/* Vertical glowing alley kanji signboards */}
      <mesh position={[-3.72, 4.2, -7.2]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[0.85, 2.7]} />
        <meshStandardMaterial map={signs.yakitori} emissive="#ff4d4f" emissiveMap={signs.yakitori} emissiveIntensity={1.15} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[3.72, 4.5, -4.4]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.85, 2.7]} />
        <meshStandardMaterial map={signs.dumplings} emissive="#38bdf8" emissiveMap={signs.dumplings} emissiveIntensity={1.15} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[-3.72, 4.7, 0.5]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[0.85, 2.7]} />
        <meshStandardMaterial map={signs.spice} emissive="#c084fc" emissiveMap={signs.spice} emissiveIntensity={1.15} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[3.72, 4.1, 3.8]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.85, 2.7]} />
        <meshStandardMaterial map={signs.boba} emissive="#2ed573" emissiveMap={signs.boba} emissiveIntensity={1.1} side={THREE.DoubleSide} />
      </mesh>

      {/* Tier 4 Elevated Neon Arcade Walkway */}
      {tier >= 4 && (
        <group name="tier4_neon_arcade">
          <mesh position={[0, 5.25, -4.0]} castShadow receiveShadow>
            <boxGeometry args={[8.6, 0.24, 2.1]} />
            <meshStandardMaterial color="#272c38" roughness={0.5} metalness={0.62} />
          </mesh>
          <mesh position={[0, 5.85, -3.02]}>
            <boxGeometry args={[8.6, 0.06, 0.06]} />
            <meshStandardMaterial color="#4ae8ff" emissive="#22d3ee" emissiveIntensity={1.5} />
          </mesh>
          <mesh position={[0, 5.85, -4.98]}>
            <boxGeometry args={[8.6, 0.06, 0.06]} />
            <meshStandardMaterial color="#ff5fa2" emissive="#ff3a88" emissiveIntensity={1.5} />
          </mesh>
          <mesh position={[0, 6.25, -2.92]}>
            <planeGeometry args={[4.4, 1.1]} />
            <meshStandardMaterial map={signs.arcade} emissive="#38bdf8" emissiveMap={signs.arcade} emissiveIntensity={1.35} />
          </mesh>
        </group>
      )}

      {/* Overhead power cables */}
      {cableGeos.map((geo, i) => (
        <mesh key={i} geometry={geo}>
          <meshStandardMaterial color="#181a20" roughness={0.78} />
        </mesh>
      ))}

      {/* Overhead swaying paper lanterns */}
      {lanternCoords.map((lc, idx) => (
        <group
          key={idx}
          ref={(el) => { overheadLanternRefs.current[idx] = el; }}
          position={lc.pos}
        >
          <primitive object={lanternGltf.scene.clone(true)} scale={1.1} />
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

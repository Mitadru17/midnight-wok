import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SLOT_ITEMS, SLOT_POSITIONS } from '../sim/data';
import { useGameStore } from '../sim/store';
import { makeSteamPuffTexture } from './assetLoader';

/**
 * AtmosphereEffects — instanced slanted rain, expanding puddle ripples,
 * and soft rising steam plumes over active woks/steamers.
 */
export function AtmosphereEffects() {
  const qualityTier = useGameStore((s) => s.qualityTier);
  const steamStripMode = useGameStore((s) => s.steamStripMode);
  const slots = useGameStore((s) => s.slots);

  const rainCount = steamStripMode ? 180 : qualityTier === 'high' ? 800 : qualityTier === 'medium' ? 450 : 200;
  const rainRef = useRef<THREE.InstancedMesh>(null);
  const rippleRef = useRef<THREE.InstancedMesh>(null);
  const steamGroupRef = useRef<THREE.Group>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const steamTex = useMemo(() => makeSteamPuffTexture(), []);

  const rainSeeds = useMemo(() => {
    return Array.from({ length: 800 }).map((_, i) => ({
      x: ((i * 73.13) % 9.0) - 4.5,
      y: (i * 11.7) % 10.5,
      z: ((i * 29.41) % 28.0) - 14.0,
      speed: 9.5 + (i % 5) * 1.35,
    }));
  }, []);

  const rippleSeeds = useMemo(() => {
    return Array.from({ length: 18 }).map((_, i) => ({
      x: ((i * 3.17) % 5.0) - 2.5,
      z: ((i * 5.71) % 22.0) - 11.0,
      phase: (i * 0.43) % 1.0,
    }));
  }, []);

  const activeStallPositions = useMemo(() => {
    return slots
      .filter((s) => s.itemType && SLOT_ITEMS[s.itemType].kind === 'cooking')
      .map((s) => SLOT_POSITIONS[s.index]);
  }, [slots]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.08);
    const t = clock.getElapsedTime();

    if (rainRef.current) {
      for (let i = 0; i < rainCount; i++) {
        const rs = rainSeeds[i];
        rs.y -= rs.speed * dt;
        rs.x += 0.72 * dt;
        if (rs.y < 0) {
          rs.y = 10.2;
          rs.x = ((i * 73.13 + t) % 9.0) - 4.5;
        }
        dummy.position.set(rs.x, rs.y, rs.z);
        dummy.rotation.set(0, 0, -0.075);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rainRef.current.setMatrixAt(i, dummy.matrix);
      }
      rainRef.current.instanceMatrix.needsUpdate = true;
    }

    if (rippleRef.current) {
      for (let i = 0; i < rippleSeeds.length; i++) {
        const rp = rippleSeeds[i];
        const p = (t * 0.65 + rp.phase) % 1.0;
        const scale = 0.25 + p * 1.6;
        dummy.position.set(rp.x, 0.018, rp.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(scale, scale, 1);
        dummy.updateMatrix();
        rippleRef.current.setMatrixAt(i, dummy.matrix);
      }
      rippleRef.current.instanceMatrix.needsUpdate = true;
    }

    if (steamGroupRef.current) {
      steamGroupRef.current.children.forEach((child, idx) => {
        const p = (t * 0.42 + (idx % 4) * 0.25) % 1.0;
        child.position.y = 1.25 + p * 1.45;
        const s = 0.42 + p * 0.85;
        child.scale.set(s, s, 1);
        const spr = child as THREE.Sprite;
        (spr.material as THREE.SpriteMaterial).opacity = Math.sin(p * Math.PI) * 0.34;
      });
    }
  });

  return (
    <group name="atmosphere_effects">
      {/* Instanced rain streaks */}
      <instancedMesh ref={rainRef} args={[undefined, undefined, rainCount]} frustumCulled={false}>
        <boxGeometry args={[0.012, 0.56, 0.012]} />
        <meshBasicMaterial color="#b7d2f0" transparent opacity={0.32} depthWrite={false} />
      </instancedMesh>

      {/* Expanding puddle ripple rings */}
      <instancedMesh ref={rippleRef} args={[undefined, undefined, rippleSeeds.length]}>
        <ringGeometry args={[0.14, 0.175, 18]} />
        <meshBasicMaterial color="#a8c7e8" transparent opacity={0.28} depthWrite={false} />
      </instancedMesh>

      {/* Soft rising steam plumes above every active cooking stall */}
      <group ref={steamGroupRef}>
        {activeStallPositions.map((pos, sIdx) =>
          [0, 1, 2, 3].map((pIdx) => (
            <sprite
              key={`${sIdx}_${pIdx}`}
              position={[
                pos.x * 0.85 + Math.sin(pIdx * 2.3) * 0.22,
                1.4,
                pos.z + Math.cos(pIdx * 1.9) * 0.22,
              ]}
            >
              <spriteMaterial map={steamTex} transparent opacity={0.28} depthWrite={false} />
            </sprite>
          )),
        )}
      </group>
    </group>
  );
}

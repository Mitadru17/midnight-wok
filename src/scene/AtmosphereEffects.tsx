import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SLOT_ITEMS, SLOT_POSITIONS } from '../sim/data';
import { useGameStore } from '../sim/store';
import { makeSteamPuffTexture } from './assetLoader';

/**
 * AtmosphereEffects — crisp subtle angled rain streaks, restrained concentric puddle
 * ripples, and soft billowing steam plumes rising directly above every cooking wok.
 */
export function AtmosphereEffects() {
  const qualityTier = useGameStore((s) => s.qualityTier);
  const steamStripMode = useGameStore((s) => s.steamStripMode);
  const slots = useGameStore((s) => s.slots);

  const rainCount = steamStripMode ? 180 : qualityTier === 'high' ? 760 : qualityTier === 'medium' ? 420 : 190;
  const rainRef = useRef<THREE.InstancedMesh>(null);
  const rippleRef = useRef<THREE.InstancedMesh>(null);
  const steamGroupRef = useRef<THREE.Group>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const steamTex = useMemo(() => makeSteamPuffTexture(), []);

  useEffect(() => {
    return () => {
      steamTex.dispose();
    };
  }, [steamTex]);

  const rainSeeds = useMemo(() => {
    return Array.from({ length: 760 }).map((_, i) => ({
      x: ((i * 73.13) % 9.0) - 4.5,
      y: (i * 11.7) % 10.5,
      z: ((i * 29.41) % 28.0) - 14.0,
      speed: 9.8 + (i % 5) * 1.3,
    }));
  }, []);

  const rippleSeeds = useMemo(() => {
    return Array.from({ length: 16 }).map((_, i) => ({
      x: ((i * 3.17) % 5.0) - 2.5,
      z: ((i * 5.71) % 22.0) - 11.0,
      phase: (i * 0.43) % 1.0,
    }));
  }, []);

  // Exact world coordinates of every active cooking wok (local wok [0.55, 1.02, 0.02])
  const activeWokPositions = useMemo(() => {
    return slots
      .filter((s) => s.itemType && SLOT_ITEMS[s.itemType].kind === 'cooking')
      .map((s) => {
        const pos = SLOT_POSITIONS[s.index];
        const sideDir = pos.side === 'left' ? 1 : -1;
        return {
          key: s.index,
          x: pos.x + sideDir * 0.02,
          z: pos.z - sideDir * 0.55,
        };
      });
  }, [slots]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.08);
    const t = clock.getElapsedTime();

    if (rainRef.current) {
      for (let i = 0; i < rainCount; i++) {
        const rs = rainSeeds[i];
        rs.y -= rs.speed * dt;
        rs.x += 0.68 * dt;
        if (rs.y < 0) {
          rs.y = 10.2;
          rs.x = ((i * 73.13 + t) % 9.0) - 4.5;
        }
        dummy.position.set(rs.x, rs.y, rs.z);
        dummy.rotation.set(0, 0, -0.072);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rainRef.current.setMatrixAt(i, dummy.matrix);
      }
      rainRef.current.instanceMatrix.needsUpdate = true;
    }

    if (rippleRef.current) {
      for (let i = 0; i < rippleSeeds.length; i++) {
        const rp = rippleSeeds[i];
        const p = (t * 0.62 + rp.phase) % 1.0;
        const scale = 0.22 + p * 1.45;
        dummy.position.set(rp.x, 0.008, rp.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(scale, scale, 1);
        dummy.updateMatrix();
        rippleRef.current.setMatrixAt(i, dummy.matrix);
      }
      rippleRef.current.instanceMatrix.needsUpdate = true;
    }

    if (steamGroupRef.current) {
      steamGroupRef.current.children.forEach((child, idx) => {
        const p = (t * 0.38 + (idx % 4) * 0.25) % 1.0;
        child.position.y = 1.38 + p * 1.32;
        const s = 0.38 + p * 0.72;
        child.scale.set(s, s, 1);
        const spr = child as THREE.Sprite;
        (spr.material as THREE.SpriteMaterial).opacity = Math.sin(p * Math.PI) * 0.22;
      });
    }
  });

  return (
    <group name="atmosphere_effects">
      {/* Crisp subtle angled rain streaks */}
      <instancedMesh ref={rainRef} args={[undefined, undefined, rainCount]} frustumCulled={false}>
        <boxGeometry args={[0.004, 0.48, 0.004]} />
        <meshBasicMaterial color="#9fc2ed" transparent opacity={0.14} depthWrite={false} />
      </instancedMesh>

      {/* Delicate concentric puddle ripple rings */}
      <instancedMesh ref={rippleRef} args={[undefined, undefined, rippleSeeds.length]}>
        <ringGeometry args={[0.14, 0.156, 20]} />
        <meshBasicMaterial color="#7da2c9" transparent opacity={0.09} depthWrite={false} />
      </instancedMesh>

      {/* Soft rising steam plumes directly above every active cooking wok */}
      <group ref={steamGroupRef}>
        {activeWokPositions.map((wp) =>
          [0, 1, 2, 3].map((pIdx) => (
            <sprite
              key={`${wp.key}_${pIdx}`}
              position={[
                wp.x + Math.sin(pIdx * 2.3) * 0.12,
                1.48,
                wp.z + Math.cos(pIdx * 1.9) * 0.12,
              ]}
            >
              <spriteMaterial map={steamTex} transparent opacity={0.22} depthWrite={false} />
            </sprite>
          )),
        )}
      </group>
    </group>
  );
}

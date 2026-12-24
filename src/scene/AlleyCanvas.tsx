import { Suspense, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../sim/store';
import { AlleyEnvironment } from './AlleyEnvironment';
import { AlleySlots } from './AlleySlots';
import { AtmosphereEffects } from './AtmosphereEffects';
import { CameraRig, CAMERA_PRESETS } from './CameraRig';
import { LivingAlleyNPCs } from './LivingAlleyNPCs';
import { preloadAllAssets } from './assetLoader';

preloadAllAssets();

function SteamFrameThrottler({ active }: { active: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!active) return;
    invalidate();
    const id = window.setInterval(() => invalidate(), 42); // ~24 FPS cap
    return () => window.clearInterval(id);
  }, [active, invalidate]);
  return null;
}

/**
 * AlleyCanvas (Phase 3 Baseline — intentionally clean standard lighting and no post-processing
 * so Phase 6 executes SKILL.md game-visual-polish cleanly with measurable before/after comparison).
 */
export function AlleyCanvas() {
  const qualityTier = useGameStore((s) => s.qualityTier);
  const steamStripMode = useGameStore((s) => s.steamStripMode);

  const dpr: number | [number, number] = steamStripMode
    ? 0.75
    : qualityTier === 'high'
      ? [1, 2]
      : qualityTier === 'medium'
        ? [1, 1.5]
        : 1;

  return (
    <div className="fixed inset-0 z-0">
      <Canvas
        shadows
        frameloop={steamStripMode ? 'demand' : 'always'}
        dpr={dpr}
        camera={{ position: CAMERA_PRESETS.overview.pos, fov: 46, near: 0.15, far: 90 }}
        gl={{
          antialias: !steamStripMode,
          powerPreference: 'high-performance',
          toneMapping: THREE.NoToneMapping, // Baseline prior to Phase 6 ACES Filmic polish
          outputColorSpace: THREE.SRGBColorSpace,
        }}
      >
        <color attach="background" args={['#141926']} />
        <SteamFrameThrottler active={steamStripMode} />

        {/* Phase 3 Baseline Lighting (simple ambient + directional + basic stall fill lights) */}
        <ambientLight intensity={0.62} color="#b8c4e0" />
        <directionalLight
          position={[6, 14, 8]}
          intensity={1.15}
          color="#dce8ff"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <pointLight position={[-1.4, 2.6, -9.2]} intensity={2.6} distance={9} color="#ffaa66" />
        <pointLight position={[1.4, 2.8, -4.5]} intensity={2.2} distance={9} color="#ff8e52" />
        <pointLight position={[-1.4, 2.8, 1.8]} intensity={2.0} distance={9} color="#ffaa66" />
        <pointLight position={[1.2, 2.6, 7.2]} intensity={2.0} distance={9} color="#a8d4ff" />

        <Suspense fallback={null}>
          <AlleyEnvironment />
          <AlleySlots />
          <LivingAlleyNPCs />
          <AtmosphereEffects />
        </Suspense>

        <CameraRig />
      </Canvas>
    </div>
  );
}

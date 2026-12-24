import { Suspense, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../sim/store';
import { AlleyEnvironment } from './AlleyEnvironment';
import { AlleySlots } from './AlleySlots';
import { AtmosphereEffects } from './AtmosphereEffects';
import { CameraRig, CAMERA_PRESETS } from './CameraRig';
import { LivingAlleyNPCs } from './LivingAlleyNPCs';
import { VisualPolishLayer } from './VisualPolishLayer';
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
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          gl.shadowMap.type = THREE.PCFSoftShadowMap;
        }}
      >
        <color attach="background" args={['#090e1c']} />
        <fogExp2 attach="fog" args={['#090e1c', 0.030]} />
        <SteamFrameThrottler active={steamStripMode} />

        {/* Layer 3+4: Moody midnight three-point contrast + tight PCFSoft shadow frustum */}
        <hemisphereLight args={['#4b72bd', '#4f2c18', 0.38]} />
        <directionalLight
          position={[5.5, 13.5, 9]}
          intensity={0.88}
          color="#8ab3ff"
          castShadow
          shadow-mapSize-width={qualityTier === 'high' ? 2048 : qualityTier === 'medium' ? 1024 : 512}
          shadow-mapSize-height={qualityTier === 'high' ? 2048 : qualityTier === 'medium' ? 1024 : 512}
          shadow-camera-left={-10}
          shadow-camera-right={10}
          shadow-camera-top={15}
          shadow-camera-bottom={-15}
          shadow-camera-near={1}
          shadow-camera-far={34}
          shadow-bias={-0.0004}
          shadow-normalBias={0.025}
        />
        <pointLight position={[-1.4, 2.7, -9.2]} intensity={8.8} distance={11} decay={2} color="#ff9642" />
        <pointLight position={[1.4, 2.8, -5.0]} intensity={7.2} distance={11} decay={2} color="#ff6a30" />
        <pointLight position={[-1.3, 2.7, 1.8]} intensity={6.8} distance={11} decay={2} color="#ff9642" />
        <pointLight position={[1.2, 2.6, 6.8]} intensity={6.5} distance={11} decay={2} color="#68bdff" />
        <pointLight position={[0, 1.6, -1.5]} intensity={2.6} distance={14} decay={2} color="#ffb270" />

        <Suspense fallback={null}>
          <VisualPolishLayer />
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

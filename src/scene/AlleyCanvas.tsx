import { Suspense, useEffect, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { playerInput } from '../sim/playerInput';
import { useGameStore } from '../sim/store';
import { AlleyEnvironment } from './AlleyEnvironment';
import { AlleySlots } from './AlleySlots';
import { AtmosphereEffects } from './AtmosphereEffects';
import { CameraRig, CAMERA_PRESETS } from './CameraRig';
import { LivingAlleyNPCs } from './LivingAlleyNPCs';
import { PlayerAvatar } from './PlayerAvatar';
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

  // Multi-touch camera orbit & two-finger pinch-to-zoom (isolated from thumbstick/buttons via stopPropagation)
  const touchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);

  const canTouchCamera = () => {
    const s = useGameStore.getState();
    return s.cameraPreset === 'play' && !s.activeDrawer && !s.vipRush.active && !s.steamStripMode && !s.pendingReceipt;
  };

  const handleTouchPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch' || !canTouchCamera()) return;
    touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touchesRef.current.size === 2) {
      const pts = Array.from(touchesRef.current.values());
      pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  };

  const handleTouchPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch' || !touchesRef.current.has(e.pointerId)) return;
    if (!canTouchCamera()) {
      touchesRef.current.clear();
      pinchDistRef.current = null;
      return;
    }
    const prev = touchesRef.current.get(e.pointerId)!;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (touchesRef.current.size === 1) {
      playerInput.addCameraDelta(-dx * 0.0065, dy * 0.0055);
    } else if (touchesRef.current.size >= 2) {
      const pts = Array.from(touchesRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinchDistRef.current !== null) {
        playerInput.addZoomDelta((pinchDistRef.current - dist) * 0.015);
      }
      pinchDistRef.current = dist;
    }
  };

  const handleTouchPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    touchesRef.current.delete(e.pointerId);
    if (touchesRef.current.size < 2) {
      pinchDistRef.current = null;
    }
  };

  const dpr: number | [number, number] = steamStripMode
    ? 0.75
    : qualityTier === 'high'
      ? [1, 2]
      : qualityTier === 'medium'
        ? [1, 1.5]
        : 1;

  return (
    <div
      className="fixed inset-0 z-0 canvas-touch-lock"
      onPointerDown={handleTouchPointerDown}
      onPointerMove={handleTouchPointerMove}
      onPointerUp={handleTouchPointerEnd}
      onPointerCancel={handleTouchPointerEnd}
    >
      <Canvas
        shadows
        frameloop={steamStripMode ? 'demand' : 'always'}
        dpr={dpr}
        camera={{ position: CAMERA_PRESETS.play.pos, fov: 48, near: 0.15, far: 90 }}
        gl={{
          antialias: !steamStripMode,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.04,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          gl.shadowMap.type = THREE.PCFSoftShadowMap;
        }}
      >
        <color attach="background" args={['#070c17']} />
        <fogExp2 attach="fog" args={['#070c17', 0.025]} />
        <SteamFrameThrottler active={steamStripMode} />

        {/* Moody midnight three-point contrast + soft directional moonlight shadows */}
        <hemisphereLight args={['#4268ad', '#3b2112', 0.42]} />
        <directionalLight
          position={[5.5, 13.5, 9]}
          intensity={0.92}
          color="#8db8ff"
          castShadow
          shadow-mapSize-width={qualityTier === 'high' ? 1024 : 512}
          shadow-mapSize-height={qualityTier === 'high' ? 1024 : 512}
          shadow-camera-left={-10}
          shadow-camera-right={10}
          shadow-camera-top={15}
          shadow-camera-bottom={-15}
          shadow-camera-near={1}
          shadow-camera-far={34}
          shadow-bias={-0.0004}
          shadow-normalBias={0.025}
        />
        {/* Balanced corridor lights (3 lights for ~33% cheaper PBR lighting with rich warm/cool contrast) */}
        <pointLight position={[-1.5, 2.75, -9.2]} intensity={6.5} distance={13} decay={2} color="#ff9642" />
        <pointLight position={[1.5, 2.8, -3.5]} intensity={5.8} distance={13} decay={2} color="#ff7638" />
        <pointLight position={[-1.2, 2.75, 4.2]} intensity={5.2} distance={13} decay={2} color="#6ab8ff" />

        <Suspense fallback={null}>
          <VisualPolishLayer />
          <AlleyEnvironment />
          <AlleySlots />
          <LivingAlleyNPCs />
          <PlayerAvatar />
          <AtmosphereEffects />
        </Suspense>

        <CameraRig />
      </Canvas>
    </div>
  );
}

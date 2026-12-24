import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useGameStore } from '../sim/store';
import type { CameraPreset, QualityTier } from '../sim/types';

export const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [1.15, 7.2, 13.8], target: [0.0, 1.3, -1.6] },
  wok: { pos: [-0.95, 1.92, -7.85], target: [-2.68, 1.15, -9.35] },
  street: { pos: [0.22, 1.68, 9.8], target: [-0.25, 1.48, -6.8] },
  grid: { pos: [0.0, 16.5, 5.8], target: [0.0, 0.0, -0.5] },
};

declare global {
  interface Window {
    __MIDNIGHT_WOK_DEBUG__?: {
      setCamera: (preset: CameraPreset, instant?: boolean) => void;
      setQuality: (tier: QualityTier) => void;
      setSteamStrip: (enabled: boolean) => void;
      setHudHidden: (hidden: boolean) => void;
      triggerShowcaseAlley: () => void;
      simulateAfkSeconds: (sec: number) => void;
      finishVipRush: () => void;
      getState: () => unknown;
      measureFps: (frames?: number) => Promise<{ fps: number; avgFrameMs: number; frames: number }>;
    };
  }
}

export function CameraRig() {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const preset = useGameStore((s) => s.cameraPreset);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);
  const isLerpingRef = useRef(true);
  const targetPosRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.overview.pos));
  const targetLookRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.overview.target));

  useEffect(() => {
    const cfg = CAMERA_PRESETS[preset];
    targetPosRef.current.set(...cfg.pos);
    targetLookRef.current.set(...cfg.target);
    isLerpingRef.current = true;
  }, [preset]);

  // Expose deterministic inspection/debug hook for Playwright QA and Phase 6 visual capture
  useEffect(() => {
    window.__MIDNIGHT_WOK_DEBUG__ = {
      setCamera: (nextPreset, instant = true) => {
        setCameraPreset(nextPreset);
        const cfg = CAMERA_PRESETS[nextPreset];
        targetPosRef.current.set(...cfg.pos);
        targetLookRef.current.set(...cfg.target);
        if (instant && controlsRef.current) {
          camera.position.set(...cfg.pos);
          controlsRef.current.target.set(...cfg.target);
          controlsRef.current.update();
          isLerpingRef.current = false;
        } else {
          isLerpingRef.current = true;
        }
      },
      setQuality: (tier) => useGameStore.getState().setQualityTier(tier),
      setSteamStrip: (enabled) => useGameStore.getState().toggleSteamStripMode(enabled),
      setHudHidden: (hidden) => useGameStore.getState().setHudHiddenForCapture(hidden),
      triggerShowcaseAlley: () => useGameStore.getState().devLoadShowcaseAlley(),
      simulateAfkSeconds: (sec) => useGameStore.getState().devSimulateAfkSeconds(sec),
      finishVipRush: () => useGameStore.getState().finishVipRushNow(),
      getState: () => {
        const s = useGameStore.getState();
        return {
          cash: s.cash,
          tier: s.tier,
          wokHeat: s.wokHeat,
          steamStripMode: s.steamStripMode,
          qualityTier: s.qualityTier,
          recipesCount: s.recipes.length,
          vipRushActive: s.vipRush.active,
          vipRushPaused: s.vipRush.paused,
          viralQueueEndsAt: s.viralQueueEndsAt,
          pendingReceipt: s.pendingReceipt,
          midnightVanParked: s.midnightVan.isParked,
        };
      },
      measureFps: async (frames = 45) => {
        const deltas: number[] = [];
        await new Promise<void>((resolve) => {
          let last = performance.now();
          let count = 0;
          const step = (now: number) => {
            deltas.push(now - last);
            last = now;
            count++;
            if (count >= frames) resolve();
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        });
        const trimmed = deltas.slice(3);
        const avg = trimmed.reduce((a, b) => a + b, 0) / Math.max(1, trimmed.length);
        return {
          fps: +(1000 / Math.max(1, avg)).toFixed(1),
          avgFrameMs: +avg.toFixed(2),
          frames: trimmed.length,
        };
      },
    };
    return () => {
      delete window.__MIDNIGHT_WOK_DEBUG__;
    };
  }, [camera, setCameraPreset]);

  useFrame((_, delta) => {
    if (!isLerpingRef.current || !controlsRef.current) return;
    const step = 1 - Math.exp(-delta * 4.8);
    camera.position.lerp(targetPosRef.current, step);
    controlsRef.current.target.lerp(targetLookRef.current, step);
    controlsRef.current.update();
    if (
      camera.position.distanceTo(targetPosRef.current) < 0.04 &&
      controlsRef.current.target.distanceTo(targetLookRef.current) < 0.04
    ) {
      isLerpingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      minDistance={2.2}
      maxDistance={21}
      maxPolarAngle={Math.PI * 0.48}
      minPolarAngle={0.18}
      onStart={() => {
        isLerpingRef.current = false;
      }}
    />
  );
}

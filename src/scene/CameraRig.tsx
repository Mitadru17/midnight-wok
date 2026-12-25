import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useGameStore } from '../sim/store';
import type { CameraPreset, QualityTier } from '../sim/types';

export const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [1.15, 6.9, 13.8], target: [0.0, 1.35, -1.8] },
  // Intimate cinematic hero framing matching close-up stall composition: chef, volumetric flame, full noren kanji, bottles, ramen bowl, and diner
  wok: { pos: [-0.58, 1.88, -7.82], target: [-2.78, 1.32, -9.62] },
  street: { pos: [0.22, 1.68, 10.2], target: [-0.22, 1.48, -7.0] },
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
      getRenderStats: () => {
        calls: number;
        triangles: number;
        geometries: number;
        textures: number;
        programs: number;
      };
      measureFps: (frames?: number) => Promise<{ fps: number; avgFrameMs: number; frames: number }>;
    };
  }
}

export function CameraRig() {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const preset = useGameStore((s) => s.cameraPreset);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);
  const lastTossFlareAt = useGameStore((s) => s.vipRush.lastTossFlareAt);
  const vipActive = useGameStore((s) => s.vipRush.active);

  const isLerpingRef = useRef(true);
  const targetPosRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.overview.pos));
  const targetLookRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.overview.target));

  // Game-feel decaying trauma micro-shake triggered on wok toss flare during VIP Rush
  const traumaRef = useRef(0);
  const prevFlareAtRef = useRef(lastTossFlareAt);
  const lastShakeOffsetRef = useRef(new THREE.Vector3());

  useEffect(() => {
    const cfg = CAMERA_PRESETS[preset];
    targetPosRef.current.set(...cfg.pos);
    targetLookRef.current.set(...cfg.target);
    isLerpingRef.current = true;
  }, [preset]);

  useEffect(() => {
    if (lastTossFlareAt > prevFlareAtRef.current) {
      prevFlareAtRef.current = lastTossFlareAt;
      if (vipActive) {
        traumaRef.current = Math.min(1.0, traumaRef.current + 0.55);
      }
    }
  }, [lastTossFlareAt, vipActive]);

  // Expose deterministic inspection/debug hook for Playwright QA and visual capture
  useEffect(() => {
    window.__MIDNIGHT_WOK_DEBUG__ = {
      setCamera: (nextPreset, instant = true) => {
        setCameraPreset(nextPreset);
        const cfg = CAMERA_PRESETS[nextPreset];
        targetPosRef.current.set(...cfg.pos);
        targetLookRef.current.set(...cfg.target);
        lastShakeOffsetRef.current.set(0, 0, 0);
        traumaRef.current = 0;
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
      getRenderStats: () => ({
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        programs: gl.info.programs?.length ?? 0,
      }),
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
  }, [camera, gl, setCameraPreset]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.08);
    // Undo previous frame's micro-shake so camera always damps back to exact rest
    if (lastShakeOffsetRef.current.lengthSq() > 0) {
      camera.position.sub(lastShakeOffsetRef.current);
      lastShakeOffsetRef.current.set(0, 0, 0);
    }

    if (isLerpingRef.current && controlsRef.current) {
      const step = 1 - Math.exp(-dt * 4.8);
      camera.position.lerp(targetPosRef.current, step);
      controlsRef.current.target.lerp(targetLookRef.current, step);
      controlsRef.current.update();
      if (
        camera.position.distanceTo(targetPosRef.current) < 0.04 &&
        controlsRef.current.target.distanceTo(targetLookRef.current) < 0.04
      ) {
        isLerpingRef.current = false;
      }
    }

    if (traumaRef.current > 0.002) {
      const t = clock.getElapsedTime();
      const mag = traumaRef.current * traumaRef.current * 0.085;
      lastShakeOffsetRef.current.set(
        Math.sin(t * 53.0) * mag,
        Math.cos(t * 47.0) * mag * 0.75,
        Math.sin(t * 39.0 + 1.2) * mag * 0.5,
      );
      camera.position.add(lastShakeOffsetRef.current);
      traumaRef.current = Math.max(0, traumaRef.current - dt * 2.8);
    } else {
      traumaRef.current = 0;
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

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { playerInput } from '../sim/playerInput';
import { useGameStore } from '../sim/store';
import type { CameraPreset, ControlMode, QualityTier } from '../sim/types';

export const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  // Initial Roblox third-person follow framing behind starter avatar looking down the lantern corridor
  play: { pos: [0.35, 2.95, -0.8], target: [0.35, 1.48, -5.8] },
  overview: { pos: [1.15, 6.9, 13.8], target: [0.0, 1.35, -1.8] },
  // Intimate cinematic hero framing matching close-up stall composition
  wok: { pos: [-0.58, 1.88, -7.82], target: [-2.78, 1.32, -9.62] },
  street: { pos: [0.22, 1.68, 10.2], target: [-0.22, 1.48, -7.0] },
  grid: { pos: [0.0, 16.5, 5.8], target: [0.0, 0.0, -0.5] },
};

declare global {
  interface Window {
    __MIDNIGHT_WOK_DEBUG__?: {
      setCamera: (preset: CameraPreset, instant?: boolean) => void;
      setQuality: (tier: QualityTier) => void;
      setControlMode: (mode: ControlMode) => void;
      setSteamStrip: (enabled: boolean) => void;
      setHudHidden: (hidden: boolean) => void;
      triggerShowcaseAlley: () => void;
      simulateAfkSeconds: (sec: number) => void;
      finishVipRush: () => void;
      getPlayerState: () => {
        x: number;
        y: number;
        z: number;
        vx: number;
        vy: number;
        vz: number;
        yaw: number;
        speed: number;
        grounded: boolean;
        camYaw: number;
        camPitch: number;
        camDistance: number;
        activePrompt: unknown;
      };
      setPlayerPos: (x: number, z: number, yaw?: number) => void;
      triggerJump: () => void;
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
  const targetPosRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.play.pos));
  const targetLookRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.play.target));
  const desiredCamPosRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.play.pos));
  const smoothLookRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.play.target));
  const scratchLookRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.play.target));

  // Game-feel decaying trauma micro-shake triggered on wok toss flare during VIP Rush
  const traumaRef = useRef(0);
  const prevFlareAtRef = useRef(lastTossFlareAt);
  const lastShakeOffsetRef = useRef(new THREE.Vector3());

  useEffect(() => {
    const cfg = CAMERA_PRESETS[preset];
    targetPosRef.current.set(...cfg.pos);
    targetLookRef.current.set(...cfg.target);
    isLerpingRef.current = preset !== 'play';
  }, [preset]);

  useEffect(() => {
    if (lastTossFlareAt > prevFlareAtRef.current) {
      prevFlareAtRef.current = lastTossFlareAt;
      if (vipActive) {
        traumaRef.current = Math.min(1.0, traumaRef.current + 0.55);
      }
    }
  }, [lastTossFlareAt, vipActive]);

  // Desktop Roblox-style camera look: RMB drag, LMB drag (>6px), Shift-Lock pointer move, and wheel zoom
  useEffect(() => {
    const el = gl.domElement;
    let dragging = false;
    let button = -1;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;

    const canOrbit = () => {
      const s = useGameStore.getState();
      return (
        s.cameraPreset === 'play' &&
        !s.activeDrawer &&
        !s.vipRush.active &&
        !s.steamStripMode &&
        !s.pendingReceipt
      );
    };

    const onContextMenu = (e: MouseEvent) => {
      if (canOrbit()) e.preventDefault();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !canOrbit()) return;
      if (e.button === 2 || e.button === 0) {
        dragging = true;
        button = e.button;
        startX = lastX = e.clientX;
        startY = lastY = e.clientY;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !canOrbit()) return;
      if (document.pointerLockElement === el && playerInput.shiftLock) {
        playerInput.addCameraDelta(-e.movementX * 0.0045, e.movementY * 0.0038);
        return;
      }
      if (!dragging) return;
      if (button === 0 && Math.hypot(e.clientX - startX, e.clientY - startY) < 6) {
        return;
      }
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      playerInput.addCameraDelta(-dx * 0.0055, dy * 0.0048);
    };

    const onPointerUp = () => {
      dragging = false;
      button = -1;
    };

    const onWheel = (e: WheelEvent) => {
      if (!canOrbit()) return;
      playerInput.addZoomDelta(Math.sign(e.deltaY) * 0.55);
    };

    el.addEventListener('contextmenu', onContextMenu);
    el.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      el.removeEventListener('contextmenu', onContextMenu);
      el.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('wheel', onWheel);
    };
  }, [gl]);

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
        if (nextPreset === 'play' && instant) {
          const p = playerInput.playerState;
          const pitch = playerInput.camPitch;
          const yaw = playerInput.camYaw;
          const dist = playerInput.camDistance;
          const tx = p.x;
          const ty = p.y + 1.48;
          const tz = p.z;
          const cx = THREE.MathUtils.clamp(tx + Math.sin(yaw) * Math.cos(pitch) * dist, -3.9, 3.9);
          const cy = Math.max(0.45, ty + Math.sin(pitch) * dist);
          const cz = THREE.MathUtils.clamp(tz + Math.cos(yaw) * Math.cos(pitch) * dist, -14.8, 14.2);
          camera.position.set(cx, cy, cz);
          smoothLookRef.current.set(tx, ty, tz);
          camera.lookAt(tx, ty, tz);
          isLerpingRef.current = false;
        } else if (instant && controlsRef.current) {
          camera.position.set(...cfg.pos);
          controlsRef.current.target.set(...cfg.target);
          controlsRef.current.update();
          isLerpingRef.current = false;
        } else {
          isLerpingRef.current = nextPreset !== 'play';
        }
      },
      setQuality: (tier) => useGameStore.getState().setQualityTier(tier),
      setControlMode: (mode) => useGameStore.getState().setControlMode(mode),
      setSteamStrip: (enabled) => useGameStore.getState().toggleSteamStripMode(enabled),
      setHudHidden: (hidden) => useGameStore.getState().setHudHiddenForCapture(hidden),
      triggerShowcaseAlley: () => useGameStore.getState().devLoadShowcaseAlley(),
      simulateAfkSeconds: (sec) => useGameStore.getState().devSimulateAfkSeconds(sec),
      finishVipRush: () => useGameStore.getState().finishVipRushNow(),
      getPlayerState: () => ({
        x: +playerInput.playerState.x.toFixed(3),
        y: +playerInput.playerState.y.toFixed(3),
        z: +playerInput.playerState.z.toFixed(3),
        vx: +playerInput.playerState.vx.toFixed(3),
        vy: +playerInput.playerState.vy.toFixed(3),
        vz: +playerInput.playerState.vz.toFixed(3),
        yaw: +playerInput.playerState.yaw.toFixed(3),
        speed: +playerInput.playerState.speed.toFixed(3),
        grounded: playerInput.playerState.grounded,
        camYaw: +playerInput.camYaw.toFixed(3),
        camPitch: +playerInput.camPitch.toFixed(3),
        camDistance: +playerInput.camDistance.toFixed(3),
        activePrompt: useGameStore.getState().activePrompt,
      }),
      setPlayerPos: (x, z, yaw) => playerInput.setPlayerPos(x, z, yaw),
      triggerJump: () => playerInput.requestJump(),
      getState: () => {
        const s = useGameStore.getState();
        return {
          cash: s.cash,
          tier: s.tier,
          wokHeat: s.wokHeat,
          steamStripMode: s.steamStripMode,
          qualityTier: s.qualityTier,
          cameraPreset: s.cameraPreset,
          controlMode: s.controlMode ?? 'auto',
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

    if (preset === 'play') {
      // Consume camera orbit & zoom deltas accumulated from mouse or multi-touch gestures
      if (playerInput.camYawDelta !== 0 || playerInput.camPitchDelta !== 0) {
        playerInput.camYaw += playerInput.camYawDelta;
        playerInput.camPitch = THREE.MathUtils.clamp(
          playerInput.camPitch + playerInput.camPitchDelta,
          -0.18,
          1.05,
        );
        playerInput.camYawDelta = 0;
        playerInput.camPitchDelta = 0;
      }
      if (playerInput.camZoomDelta !== 0) {
        playerInput.camDistance = THREE.MathUtils.clamp(
          playerInput.camDistance + playerInput.camZoomDelta,
          2.2,
          10.5,
        );
        playerInput.camZoomDelta = 0;
      }

      const p = playerInput.playerState;
      const yaw = playerInput.camYaw;
      const pitch = playerInput.camPitch;
      const dist = playerInput.camDistance;

      // Subtle right-shoulder offset in Shift-Lock mode just like Roblox
      const shoulder = playerInput.shiftLock ? 0.42 : 0.0;
      const rightX = Math.cos(yaw) * shoulder;
      const rightZ = -Math.sin(yaw) * shoulder;

      const lookX = p.x + rightX;
      const lookY = p.y + 1.48;
      const lookZ = p.z + rightZ;

      const desiredX = THREE.MathUtils.clamp(
        lookX + Math.sin(yaw) * Math.cos(pitch) * dist,
        -3.9,
        3.9,
      );
      const desiredY = Math.max(0.45, lookY + Math.sin(pitch) * dist);
      const desiredZ = THREE.MathUtils.clamp(
        lookZ + Math.cos(yaw) * Math.cos(pitch) * dist,
        -14.8,
        14.2,
      );

      desiredCamPosRef.current.set(desiredX, desiredY, desiredZ);
      const damp = 1 - Math.exp(-dt * 12);
      camera.position.lerp(desiredCamPosRef.current, damp);
      scratchLookRef.current.set(lookX, lookY, lookZ);
      smoothLookRef.current.lerp(scratchLookRef.current, damp);
      camera.lookAt(smoothLookRef.current);
    } else if (isLerpingRef.current && controlsRef.current) {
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

  if (preset === 'play') return null;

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

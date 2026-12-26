import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import {
  buildAlleyObstacles,
  findNearestPrompt,
  stepPlayerPhysics,
} from '../sim/playerPhysics';
import { playerInput } from '../sim/playerInput';
import { useGameStore } from '../sim/store';
import { soundEngine } from '../audio/soundEngine';
import {
  ASSET_PATHS,
  cloneCharacterHierarchy,
  getContactShadowTexture,
} from './assetLoader';

function makePlayerNameplateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Dark sumi-obsidian pill with brass trim
  const x = 14;
  const y = 12;
  const w = canvas.width - 28;
  const h = canvas.height - 24;
  const r = 26;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = 'rgba(18, 12, 16, 0.88)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 180, 96, 0.85)';
  ctx.stroke();

  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd089';
  ctx.fillText('★ YOU · Head Chef', canvas.width / 2, canvas.height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Playable Roblox-style third-person chef avatar inside the rainy night-market alley.
 * Drives pure physics (camera-relative WASD/thumbstick, sprint, jump, coyote time,
 * stall/van AABB collisions), Mixamo-named AnimationMixer clips, ground beacon ring,
 * puddle landing splash VFX, floating nameplate, and ProximityPrompt detection.
 */
export function PlayerAvatar() {
  const gltf = useGLTF(ASSET_PATHS.characters.chef);
  const cloned = useMemo(() => cloneCharacterHierarchy(gltf.scene, true), [gltf.scene]);
  const mixer = useMemo(() => new THREE.AnimationMixer(cloned), [cloned]);
  const contactTex = useMemo(() => getContactShadowTexture(), []);
  const nameplateTex = useMemo(() => makePlayerNameplateTexture(), []);

  const rootRef = useRef<THREE.Group>(null);
  const meshGroupRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const splashRef = useRef<THREE.Mesh>(null);

  const activeClipRef = useRef<string>('');
  const currentActionRef = useRef<THREE.AnimationAction | null>(null);
  const promptTimerRef = useRef(0);
  const splashAgeRef = useRef(99);
  const prevGroundedRef = useRef(true);

  useEffect(() => {
    return () => {
      mixer.stopAllAction();
      nameplateTex.dispose();
    };
  }, [mixer, nameplateTex]);

  const playClip = (name: 'Idle' | 'Walk' | 'Cook_WokToss' | 'React_Cheer', speed = 1) => {
    const clip = gltf.animations.find((c) => c.name === name) ?? gltf.animations[0];
    if (!clip) return;
    if (activeClipRef.current === clip.name) {
      if (currentActionRef.current) currentActionRef.current.timeScale = speed;
      return;
    }
    const nextAction = mixer.clipAction(clip);
    nextAction.timeScale = speed;
    if (currentActionRef.current && currentActionRef.current !== nextAction) {
      nextAction.reset().fadeIn(0.16).play();
      currentActionRef.current.fadeOut(0.16);
    } else {
      nextAction.reset().play();
    }
    currentActionRef.current = nextAction;
    activeClipRef.current = clip.name;
  };

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.08);
    const t = clock.getElapsedTime();
    const store = useGameStore.getState();

    const blocked =
      store.activeDrawer !== null ||
      store.vipRush.active ||
      store.pendingReceipt !== null ||
      store.steamStripMode;

    const combined = blocked
      ? { moveX: 0, moveZ: 0, sprint: false, hasMove: false }
      : playerInput.getCombinedInput();

    const jumpPressed = blocked ? false : playerInput.consumeJump();

    // Auto-switch into third-person play camera as soon as player moves or jumps
    if (!blocked && (combined.hasMove || jumpPressed) && store.cameraPreset !== 'play') {
      store.setCameraPreset('play');
    }

    const obstacles = buildAlleyObstacles(store.slots, store.tier, store.midnightVan.isParked);
    const nextState = stepPlayerPhysics(
      playerInput.playerState,
      {
        moveX: combined.moveX,
        moveZ: combined.moveZ,
        sprint: combined.sprint,
        jumpPressed,
        camYaw: playerInput.camYaw,
      },
      obstacles,
      dt,
    );

    // Classic Roblox Shift-Lock: keep avatar facing away from camera down the alley
    if (!blocked && playerInput.shiftLock && store.cameraPreset === 'play') {
      const targetYaw = playerInput.camYaw + Math.PI;
      let diff = (targetYaw - nextState.yaw) % (Math.PI * 2);
      if (diff > Math.PI) diff -= Math.PI * 2;
      if (diff < -Math.PI) diff += Math.PI * 2;
      nextState.yaw += diff * (1 - Math.exp(-16 * dt));
    }

    // Jump hop SFX & wet puddle landing splash SFX/VFX
    if (prevGroundedRef.current && !nextState.grounded && nextState.vy > 0.5) {
      soundEngine.playJump();
    }
    if (nextState.landedThisFrame) {
      splashAgeRef.current = 0;
      soundEngine.playLandSplash();
    }
    prevGroundedRef.current = nextState.grounded;
    playerInput.playerState = nextState;

    // Apply transforms
    if (rootRef.current) {
      rootRef.current.position.set(nextState.x, 0, nextState.z);
    }
    if (meshGroupRef.current) {
      meshGroupRef.current.position.y = nextState.y;
      meshGroupRef.current.rotation.y = nextState.yaw;
    }

    // Grounded contact shadow scales down cleanly while jumping
    if (shadowRef.current) {
      const airScale = Math.max(0.45, 1.0 - nextState.y * 0.25);
      shadowRef.current.scale.set(airScale, airScale, 1);
    }

    // Rotating subtle golden Roblox player ring
    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.8;
      const pulse = 1 + Math.sin(t * 3.1) * 0.05;
      ringRef.current.scale.set(pulse, pulse, 1);
    }

    // Expanding landing puddle ripple splash ring
    if (splashRef.current) {
      splashAgeRef.current += dt;
      const mat = splashRef.current.material as THREE.MeshBasicMaterial;
      if (splashAgeRef.current < 0.42) {
        const p = splashAgeRef.current / 0.42;
        const s = 0.8 + p * 2.8;
        splashRef.current.visible = true;
        splashRef.current.scale.set(s, s, 1);
        mat.opacity = (1 - p) * 0.65;
      } else {
        splashRef.current.visible = false;
      }
    }

    // Animation selection with smooth crossfades
    const now = Date.now();
    if (now < playerInput.cookAnimUntil) {
      playClip('Cook_WokToss', 1.45);
    } else if (!nextState.grounded || now < playerInput.cheerAnimUntil) {
      playClip('React_Cheer', nextState.grounded ? 1.1 : 1.25);
    } else if (nextState.speed > 0.25) {
      const walkSpeed = THREE.MathUtils.clamp(nextState.speed / 3.2, 0.85, 1.65);
      playClip('Walk', walkSpeed);
    } else {
      playClip('Idle', 1.0);
    }

    mixer.update(dt);

    // Poll ProximityPrompt target every ~90ms (store early-returns if unchanged)
    promptTimerRef.current += dt;
    if (promptTimerRef.current >= 0.09) {
      promptTimerRef.current = 0;
      const prompt = findNearestPrompt(nextState.x, nextState.z, store, now);
      store.setActivePrompt(prompt);
    }
  });

  return (
    <group ref={rootRef} name="roblox_player_avatar">
      {/* Grounded contact shadow decal */}
      <mesh ref={shadowRef} position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.78, 0.78]} />
        <meshBasicMaterial map={contactTex} transparent depthWrite={false} opacity={0.78} />
      </mesh>

      {/* Subtle golden-amber Roblox player ground beacon ring */}
      <mesh ref={ringRef} position={[0, 0.022, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.42, 0.5, 28]} />
        <meshBasicMaterial color="#ffb460" transparent opacity={0.72} depthWrite={false} />
      </mesh>

      {/* Expanding puddle splash ring on jump landing */}
      <mesh ref={splashRef} visible={false} position={[0, 0.028, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.18, 0.26, 24]} />
        <meshBasicMaterial color="#cfe8ff" transparent opacity={0.65} depthWrite={false} />
      </mesh>

      {/* Rigged sculpted chef avatar + overhead nameplate */}
      <group ref={meshGroupRef}>
        <primitive object={cloned} scale={1.04} />
        <sprite position={[0, 2.15, 0]} scale={[1.25, 0.32, 1]}>
          <spriteMaterial map={nameplateTex} transparent depthWrite={false} />
        </sprite>
      </group>
    </group>
  );
}

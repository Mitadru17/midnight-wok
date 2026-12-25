import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SLOT_ITEMS, SLOT_POSITIONS } from '../sim/data';
import { useGameStore } from '../sim/store';
import type { ReactionVfx } from '../sim/types';
import {
  ASSET_PATHS,
  cloneCharacterHierarchy,
  ensureMaterialColorSpaces,
  getContactShadowTexture,
  makeFloatingTextTexture,
} from './assetLoader';

/** Memoized static GLB prop clone that preserves embedded materials and avoids re-cloning per render */
function ClonedStaticProp({
  scene,
  position,
  rotation = [0, 0, 0],
  scale = 1,
}: {
  scene: THREE.Object3D;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}) {
  const cloned = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) {
        const mesh = ch as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const m = mesh.material as THREE.MeshStandardMaterial;
        if (m && m.isMeshStandardMaterial) {
          ensureMaterialColorSpaces(m);
          m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 0.48);
        }
      }
    });
    return c;
  }, [scene]);

  return <primitive object={cloned} position={position} rotation={rotation} scale={scale} />;
}

/** Generic Mixamo-named AnimationMixer controller using SkeletonUtils.clone for independent rigs */
function AnimatedCharacter({
  url,
  actionName,
  position,
  rotationY = 0,
  speed = 1,
  scale = 1,
  castShadow = true,
}: {
  url: string;
  actionName: 'Idle' | 'Walk' | 'Sit_Eat' | 'Cook_WokToss' | 'React_Cheer' | 'TakePhoto';
  position: [number, number, number];
  rotationY?: number;
  speed?: number;
  scale?: number;
  castShadow?: boolean;
}) {
  const gltf = useGLTF(url);
  const cloned = useMemo(() => cloneCharacterHierarchy(gltf.scene, castShadow), [gltf.scene, castShadow]);
  const mixer = useMemo(() => new THREE.AnimationMixer(cloned), [cloned]);
  const currentActionRef = useRef<THREE.AnimationAction | null>(null);

  useEffect(() => {
    const clip = gltf.animations.find((c) => c.name === actionName) ?? gltf.animations[0];
    if (!clip) return;
    const nextAction = mixer.clipAction(clip);
    nextAction.timeScale = speed;
    if (currentActionRef.current && currentActionRef.current !== nextAction) {
      nextAction.reset().fadeIn(0.25).play();
      currentActionRef.current.fadeOut(0.25);
    } else {
      nextAction.reset().play();
    }
    currentActionRef.current = nextAction;
  }, [actionName, gltf.animations, mixer, speed]);

  useEffect(() => {
    if (currentActionRef.current) currentActionRef.current.timeScale = speed;
  }, [speed]);

  useEffect(() => {
    return () => {
      mixer.stopAllAction();
    };
  }, [mixer]);

  useFrame((_, delta) => {
    mixer.update(Math.min(delta, 0.08));
  });

  return (
    <primitive
      object={cloned}
      position={position}
      rotation={[0, rotationY, 0]}
      scale={scale}
    />
  );
}

/** Visible 3D customer alley reaction VFX matching mutated Spice Lab traits */
function TraitReactionVfx({ type, position }: { type: ReactionVfx; position: [number, number, number] }) {
  const grpRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!grpRef.current) return;
    const t = clock.getElapsedTime();
    grpRef.current.rotation.y = t * (type === 'hypnotic_broth' ? 2.4 : 1.1);
    grpRef.current.position.y = position[1] + 1.25 + Math.sin(t * 2.8) * 0.14;
  });

  if (!type) return null;

  if (type === 'dragon_breath') {
    return (
      <group ref={grpRef} position={position}>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.12, 0]}>
          <torusGeometry args={[0.25, 0.024, 8, 20]} />
          <meshStandardMaterial color="#ff7733" emissive="#ff521a" emissiveIntensity={1.6} toneMapped={false} transparent opacity={0.82} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.38, 0]} scale={0.7}>
          <torusGeometry args={[0.25, 0.02, 8, 18]} />
          <meshStandardMaterial color="#ffb347" emissive="#ff7a1a" emissiveIntensity={1.45} toneMapped={false} transparent opacity={0.68} />
        </mesh>
      </group>
    );
  }
  if (type === 'hypnotic_broth') {
    return (
      <group ref={grpRef} position={position}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} position={[Math.cos(i * 1.25) * 0.28, i * 0.12, Math.sin(i * 1.25) * 0.28]}>
            <sphereGeometry args={[0.048, 8, 8]} />
            <meshStandardMaterial color="#ffd166" emissive="#facc15" emissiveIntensity={1.65} toneMapped={false} />
          </mesh>
        ))}
      </group>
    );
  }
  if (type === 'electric_citrus') {
    return (
      <group ref={grpRef} position={position}>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} position={[Math.cos(i * 1.57) * 0.32, (i % 2) * 0.2, Math.sin(i * 1.57) * 0.32]}>
            <octahedronGeometry args={[0.055]} />
            <meshStandardMaterial color="#22d3ee" emissive="#06b6d4" emissiveIntensity={1.7} toneMapped={false} />
          </mesh>
        ))}
      </group>
    );
  }
  if (type === 'mala_trance') {
    return (
      <group ref={grpRef} position={position}>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.22, 0]}>
          <torusGeometry args={[0.3, 0.022, 8, 22]} />
          <meshStandardMaterial color="#c084fc" emissive="#a855f7" emissiveIntensity={1.6} toneMapped={false} />
        </mesh>
      </group>
    );
  }
  // frost_shatter
  return (
    <group ref={grpRef} position={position}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[Math.sin(i * 2.1) * 0.22, i * 0.14, Math.cos(i * 2.1) * 0.22]}>
          <dodecahedronGeometry args={[0.085]} />
          <meshStandardMaterial color="#bae6fd" emissive="#7dd3fc" emissiveIntensity={1.38} toneMapped={false} transparent opacity={0.62} />
        </mesh>
      ))}
    </group>
  );
}

interface FloatingPopup {
  id: number;
  text: string;
  color: string;
  pos: [number, number, number];
  bornAt: number;
}

function FloatingCashSprite({ popup }: { popup: FloatingPopup }) {
  const ref = useRef<THREE.Sprite>(null);
  const tex = useMemo(() => makeFloatingTextTexture(popup.text, popup.color), [popup.text, popup.color]);

  useFrame(() => {
    if (!ref.current) return;
    const age = (Date.now() - popup.bornAt) / 1000;
    ref.current.position.y = popup.pos[1] + age * 0.9;
    const mat = ref.current.material as THREE.SpriteMaterial;
    mat.opacity = Math.max(0, 1 - age / 1.8);
  });

  useEffect(() => () => tex.dispose(), [tex]);

  return (
    <sprite ref={ref} position={popup.pos} scale={[1.15, 0.34, 1]}>
      <spriteMaterial map={tex} transparent depthWrite={false} />
    </sprite>
  );
}

interface PedState {
  id: number;
  variant: 'customerA' | 'customerB' | 'customerC';
  z: number;
  laneX: number;
  dir: 1 | -1;
  speed: number;
  umbrella: boolean;
}

export function LivingAlleyNPCs() {
  const slots = useGameStore((s) => s.slots);
  const recipes = useGameStore((s) => s.recipes);
  const tier = useGameStore((s) => s.tier);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const vipPending = useGameStore((s) => s.vipPending);
  const vipActive = useGameStore((s) => s.vipRush.active);
  const viralQueueEndsAt = useGameStore((s) => s.viralQueueEndsAt);
  const vanParked = useGameStore((s) => s.midnightVan.isParked);
  const launchVipRush = useGameStore((s) => s.launchVipRush);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);

  const scooterGltf = useGLTF(ASSET_PATHS.props.deliveryScooter);
  const vanGltf = useGLTF(ASSET_PATHS.props.midnightVan);
  const bowlGltf = useGLTF(ASSET_PATHS.props.ramenBowl);

  const pedRefs = useRef<(THREE.Group | null)[]>([]);
  const scooterRef = useRef<THREE.Group>(null);
  const vanRef = useRef<THREE.Group>(null);
  const flashRef = useRef<THREE.PointLight>(null);

  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const popupIdRef = useRef(1);

  const viralActive = Date.now() < viralQueueEndsAt;
  const contactTex = useMemo(() => getContactShadowTexture(), []);

  // Deterministic pool of strolling pedestrians down the wet street
  const peds = useMemo<PedState[]>(() => {
    const count = viralActive ? 8 : qualityTier === 'low' ? 3 : 5;
    const vars: Array<'customerA' | 'customerB' | 'customerC'> = ['customerA', 'customerB', 'customerC'];
    return Array.from({ length: count }).map((_, i) => ({
      id: i,
      variant: vars[i % 3],
      z: -12 + (i * 25) / count,
      laneX: (i % 2 === 0 ? -0.68 : 0.72) + Math.sin(i * 2.1) * 0.25,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 1.05 + (i % 4) * 0.22,
      umbrella: i % 3 !== 0,
    }));
  }, [viralActive, qualityTier]);

  const cookingSlots = useMemo(() => {
    return slots.filter((s) => s.itemType && SLOT_ITEMS[s.itemType].kind === 'cooking');
  }, [slots]);

  const hasScooterPad = slots.some((s) => s.itemType === 'scooter_pad');

  // Periodically spawn subtle floating yen earnings popups above active stalls
  useEffect(() => {
    const id = window.setInterval(() => {
      if (cookingSlots.length === 0) return;
      const s = cookingSlots[Math.floor(Math.random() * cookingSlots.length)];
      const pos = SLOT_POSITIONS[s.index];
      const rec = s.assignedRecipeId ? recipes.find((r) => r.id === s.assignedRecipeId) : recipes[0];
      const val = Math.round((rec?.unitPrice ?? 12) * (1 + (s.level - 1) * 0.28));
      const pid = popupIdRef.current++;
      setPopups((prev) => [
        ...prev.slice(-6),
        {
          id: pid,
          text: `+¥${val}`,
          color: rec?.reactionVfx === 'dragon_breath' ? '#ff9f43' : rec?.reactionVfx === 'frost_shatter' ? '#7dd3fc' : '#ffe082',
          pos: [pos.x * 0.68, 2.35, pos.z],
          bornAt: Date.now(),
        },
      ]);
    }, viralActive ? 950 : 2200);
    return () => window.clearInterval(id);
  }, [cookingSlots, recipes, viralActive]);

  // Animate pedestrians, courier scooters, Midnight Van arrival, and vlogger camera flashes
  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.08);
    const t = clock.getElapsedTime();

    peds.forEach((p, idx) => {
      const grp = pedRefs.current[idx];
      if (!grp) return;
      grp.position.z += p.dir * p.speed * dt;
      if (grp.position.z > 13.5) grp.position.z = -12.5;
      if (grp.position.z < -12.5) grp.position.z = 13.5;
    });

    if (scooterRef.current) {
      const cycle = (t * 0.28) % 1;
      scooterRef.current.position.z = -13 + cycle * 27;
      scooterRef.current.position.x = 0.05;
      scooterRef.current.rotation.y = 0;
    }

    if (vanRef.current) {
      const targetZ = vanParked ? -12.2 : -18.5;
      vanRef.current.position.z = THREE.MathUtils.lerp(vanRef.current.position.z, targetZ, dt * 1.4);
    }

    if (flashRef.current) {
      const flash = (viralActive || vipPending) && Math.sin(t * 7.3) > 0.94 ? 5.2 : 0;
      flashRef.current.intensity = flash;
    }
  });

  const variantUrl = (v: 'customerA' | 'customerB' | 'customerC') =>
    v === 'customerA' ? ASSET_PATHS.characters.customerA : v === 'customerB' ? ASSET_PATHS.characters.customerB : ASSET_PATHS.characters.customerC;

  return (
    <group name="living_alley_npcs">
      {/* Chefs behind every cooking stall + Seated Diners on chinese_stool + Trait Reaction VFX */}
      {cookingSlots.map((slot) => {
        const pos = SLOT_POSITIONS[slot.index];
        const sideDir = pos.side === 'left' ? 1 : -1;
        const rotTowardStreet = pos.side === 'left' ? Math.PI / 2 : -Math.PI / 2;
        const rec = slot.assignedRecipeId ? recipes.find((r) => r.id === slot.assignedRecipeId) : undefined;
        const reaction = rec?.reactionVfx ?? null;

        return (
          <group key={`staff_${slot.index}`}>
            <AnimatedCharacter
              url={ASSET_PATHS.characters.chef}
              actionName="Cook_WokToss"
              position={[pos.x - sideDir * 0.72, 0, pos.z]}
              rotationY={rotTowardStreet}
              speed={vipActive && slot.index === 0 ? 1.85 : 1.0 + (slot.level - 1) * 0.1}
            />
            {/* Seated diner on center chinese_stool (height ~0.58m aligns with Sit_Eat at y=0.0) */}
            <AnimatedCharacter
              url={variantUrl(slot.index % 3 === 0 ? 'customerA' : slot.index % 3 === 1 ? 'customerB' : 'customerC')}
              actionName={reaction === 'mala_trance' ? 'React_Cheer' : 'Sit_Eat'}
              position={[pos.x + sideDir * 1.02, 0.0, pos.z]}
              rotationY={pos.side === 'left' ? -Math.PI / 2 : Math.PI / 2}
              speed={rec?.eatSpeedMult ?? 1.0}
            />
            {/* Diner's ramen bowl offset cleanly in front of seated diner (0.64m clear of stall hero bowl) */}
            <ClonedStaticProp
              scene={bowlGltf.scene}
              position={[pos.x + sideDir * 0.44, 0.955, pos.z]}
            />
            {reaction && (
              <TraitReactionVfx type={reaction} position={[pos.x + sideDir * 1.02, 0.08, pos.z]} />
            )}
          </group>
        );
      })}

      {/* Strolling pedestrians with optional rain umbrellas */}
      {peds.map((p, idx) => (
        <group
          key={p.id}
          ref={(el) => { pedRefs.current[idx] = el; }}
          position={[p.laneX, 0, p.z]}
          rotation={[0, p.dir === 1 ? 0 : Math.PI, 0]}
        >
          <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.62, 0.62]} />
            <meshBasicMaterial map={contactTex} transparent depthWrite={false} opacity={0.68} />
          </mesh>
          <AnimatedCharacter
            url={variantUrl(p.variant)}
            actionName="Walk"
            position={[0, 0, 0]}
            speed={p.speed * 0.85}
            castShadow={false}
          />
          {p.umbrella && (
            <group position={[0.16, 1.82, 0.04]} rotation={[0.18, 0, -0.1]}>
              <mesh>
                <coneGeometry args={[0.56, 0.22, 10, 1, true]} />
                <meshStandardMaterial color={idx % 2 === 0 ? '#2f455c' : '#6c4120'} roughness={0.42} side={THREE.DoubleSide} />
              </mesh>
              <mesh position={[0, -0.34, 0]}>
                <cylinderGeometry args={[0.012, 0.012, 0.68, 6]} />
                <meshStandardMaterial color="#1f2329" roughness={0.5} />
              </mesh>
            </group>
          )}
        </group>
      ))}

      {/* Autonomous Scooter Courier zipping down alley */}
      {(hasScooterPad || tier >= 2) && (
        <group ref={scooterRef} position={[0.05, 0, -10]}>
          <ClonedStaticProp scene={scooterGltf.scene} />
          <AnimatedCharacter
            url={ASSET_PATHS.characters.courier}
            actionName="Sit_Eat"
            position={[0, 0.26, -0.18]}
            speed={0.15}
            scale={0.94}
          />
          <pointLight position={[0, 0.9, 1.1]} color="#ffcf78" intensity={2.2} distance={5} decay={2} />
        </group>
      )}

      {/* VIP Critic + Neon Scooter near alley entrance (clickable in 3D!) */}
      {(vipPending || vipActive || viralActive) && (
        <group
          name="vip_critic_group"
          position={[0.65, 0, 8.2]}
          onClick={(e) => {
            e.stopPropagation();
            if (!vipActive) launchVipRush();
          }}
          onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
          onPointerOut={() => { document.body.style.cursor = 'auto'; }}
        >
          <AnimatedCharacter
            url={ASSET_PATHS.characters.vipCritic}
            actionName="TakePhoto"
            position={[0, 0, 0]}
            rotationY={Math.PI}
          />
          <ClonedStaticProp
            scene={scooterGltf.scene}
            position={[0.92, 0, 0.55]}
            rotation={[0, -0.35, 0]}
          />
          {/* Neon aura ring signaling clickable VIP */}
          <mesh position={[0, 0.032, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.52, 0.64, 24]} />
            <meshStandardMaterial color="#c084fc" emissive="#c084fc" emissiveIntensity={1.45} toneMapped={false} />
          </mesh>
          <pointLight ref={flashRef} position={[0, 1.45, -0.5]} color="#e0f2fe" intensity={0} distance={7} />
        </group>
      )}

      {/* Midnight Supplier Van (mounted only when parked in alley mouth, clickable in 3D!) */}
      {vanParked && (
        <group
          ref={vanRef}
          name="midnight_supplier_van"
          position={[0.1, 0, -12.2]}
          rotation={[0, Math.PI * 0.48, 0]}
          onClick={(e) => {
            e.stopPropagation();
            setActiveDrawer('midnight_van');
          }}
          onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
          onPointerOut={() => { document.body.style.cursor = 'auto'; }}
        >
          <ClonedStaticProp scene={vanGltf.scene} />
          <pointLight position={[0.4, 2.5, 0.6]} color="#ff9f43" intensity={3.2} distance={7} decay={2} />
        </group>
      )}

      {/* Floating yen/cash popups */}
      {popups.map((p) => (
        <FloatingCashSprite key={p.id} popup={p} />
      ))}
    </group>
  );
}

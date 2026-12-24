import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { evaluateAlleySynergies } from '../sim/adjacency';
import { getUnlockedSlotCount, SLOT_ITEMS, SLOT_POSITIONS } from '../sim/data';
import { buildRecipesMap } from '../sim/economy';
import { useGameStore } from '../sim/store';
import type { AlleySlotState, SlotItemType } from '../sim/types';
import { ASSET_PATHS } from './assetLoader';

function SlotPropModel({ itemType, slot }: { itemType: SlotItemType; slot: AlleySlotState }) {
  const wokGltf = useGLTF(ASSET_PATHS.props.wokStall);
  const drinkGltf = useGLTF(ASSET_PATHS.props.drinkBar);
  const archGltf = useGLTF(ASSET_PATHS.props.lanternArch);
  const padGltf = useGLTF(ASSET_PATHS.props.scooterPad);
  const mixerGltf = useGLTF(ASSET_PATHS.props.autoMixer);
  const stoolGltf = useGLTF(ASSET_PATHS.polyhaven.stool);

  const flameRef = useRef<THREE.Mesh>(null);
  const vipActive = useGameStore((s) => s.vipRush.active);
  const vipHeat = useGameStore((s) => s.vipRush.heat);
  const lastTossFlareAt = useGameStore((s) => s.vipRush.lastTossFlareAt);

  const modelClone = useMemo(() => {
    let base: THREE.Object3D;
    if (itemType === 'drink_bar') base = drinkGltf.scene;
    else if (itemType === 'lantern_arch') base = archGltf.scene;
    else if (itemType === 'scooter_pad') base = padGltf.scene;
    else if (itemType === 'auto_mixer') base = mixerGltf.scene;
    else base = wokGltf.scene;
    const c = base.clone(true);
    c.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) {
        ch.castShadow = true;
        ch.receiveShadow = true;
      }
    });
    return c;
  }, [itemType, wokGltf.scene, drinkGltf.scene, archGltf.scene, padGltf.scene, mixerGltf.scene]);

  const stools = useMemo(() => {
    if (SLOT_ITEMS[itemType].kind !== 'cooking') return [];
    return [-0.68, 0, 0.68].map((sx) => {
      const s = stoolGltf.scene.clone(true);
      s.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          ch.castShadow = true;
          ch.receiveShadow = true;
        }
      });
      return { sx, obj: s };
    });
  }, [itemType, stoolGltf.scene]);

  const accentColor = SLOT_ITEMS[itemType].color;
  const isCooking = SLOT_ITEMS[itemType].kind === 'cooking';

  useFrame(({ clock }) => {
    if (!flameRef.current) return;
    const t = clock.getElapsedTime();
    const flare = Date.now() - lastTossFlareAt < 450 ? 1.85 : 1.0;
    const heatScale = slot.index === 0 && vipActive ? 0.8 + (vipHeat / 100) * 1.4 : 0.72;
    const flicker = 0.88 + Math.sin(t * 16 + slot.index) * 0.14;
    flameRef.current.scale.set(heatScale * flicker, heatScale * flare * flicker, heatScale * flicker);
  });

  return (
    <group>
      <primitive object={modelClone} />
      {/* Stall-type color identity sign trim */}
      {isCooking && (
        <>
          <mesh position={[0, 2.34, 0.66]}>
            <boxGeometry args={[0.92, 0.1, 0.04]} />
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={1.25} />
          </mesh>
          {/* Dynamic wok burner flame cone */}
          <mesh ref={flameRef} position={[0.55, 1.24, 0.02]}>
            <coneGeometry args={[0.16, 0.36, 12]} />
            <meshStandardMaterial
              color="#ff9b30"
              emissive="#ff5e12"
              emissiveIntensity={2.0}
              transparent
              opacity={0.86}
            />
          </mesh>
          {/* 3 Wooden stools facing the street */}
          {stools.map((st, idx) => (
            <primitive key={idx} object={st.obj} position={[st.sx, 0, 1.02]} scale={0.72} />
          ))}
        </>
      )}

      {/* Level pip crown dots on awning corner */}
      {slot.level > 1 &&
        Array.from({ length: Math.min(5, slot.level) }).map((_, idx) => (
          <mesh key={idx} position={[-0.75 + idx * 0.24, 2.75, 0.55]}>
            <sphereGeometry args={[0.055, 8, 8]} />
            <meshStandardMaterial color="#facc15" emissive="#facc15" emissiveIntensity={1.3} />
          </mesh>
        ))}
    </group>
  );
}

export function AlleySlots() {
  const slots = useGameStore((s) => s.slots);
  const recipes = useGameStore((s) => s.recipes);
  const tier = useGameStore((s) => s.tier);
  const selectedSlotIndex = useGameStore((s) => s.selectedSlotIndex);
  const buildMode = useGameStore((s) => s.buildMode);
  const setSelectedSlotIndex = useGameStore((s) => s.setSelectedSlotIndex);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const manualClickCook = useGameStore((s) => s.manualClickCook);

  const [hovered, setHovered] = useState<number | null>(null);
  const unlockedCount = getUnlockedSlotCount(tier);

  const { synergyLinks } = useMemo(() => {
    return evaluateAlleySynergies(slots, buildRecipesMap(recipes));
  }, [slots, recipes]);

  return (
    <group name="alley_slots">
      {slots.map((slot) => {
        const pos = SLOT_POSITIONS[slot.index];
        const unlocked = slot.index < unlockedCount;
        const rotY = pos.side === 'left' ? Math.PI / 2 : -Math.PI / 2;
        const isSelected = selectedSlotIndex === slot.index;
        const isHover = hovered === slot.index;

        return (
          <group
            key={slot.index}
            name={`alley_slot_${slot.index}`}
            position={[pos.x, 0, pos.z]}
            rotation={[0, rotY, 0]}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHovered(slot.index);
              document.body.style.cursor = unlocked ? 'pointer' : 'default';
            }}
            onPointerOut={() => {
              setHovered(null);
              document.body.style.cursor = 'auto';
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (!unlocked) return;
              setSelectedSlotIndex(slot.index);
              if (slot.itemType && SLOT_ITEMS[slot.itemType].kind === 'cooking' && !buildMode) {
                manualClickCook(slot.index);
              }
              setActiveDrawer('alley_build');
            }}
          >
            {/* Interactive floor pad border */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0.2]}>
              <planeGeometry args={[2.65, 2.35]} />
              <meshStandardMaterial
                color={
                  !unlocked
                    ? '#1b1d24'
                    : isSelected
                      ? '#ff9f43'
                      : isHover
                        ? '#facc15'
                        : slot.itemType
                          ? '#2b2824'
                          : '#2e3846'
                }
                opacity={!unlocked ? 0.55 : isSelected ? 0.42 : isHover ? 0.35 : slot.itemType ? 0.14 : 0.35}
                transparent
                roughness={0.85}
              />
            </mesh>

            {/* Locked construction barrier / wet tarp */}
            {!unlocked && (
              <group>
                <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
                  <boxGeometry args={[2.2, 0.48, 1.3]} />
                  <meshStandardMaterial color="#2c3e50" roughness={0.62} />
                </mesh>
                <mesh position={[0, 0.56, 0.72]}>
                  <boxGeometry args={[2.0, 0.1, 0.06]} />
                  <meshStandardMaterial color="#d97706" roughness={0.65} />
                </mesh>
              </group>
            )}

            {/* Empty unlocked build pad marker */}
            {unlocked && !slot.itemType && (
              <mesh position={[0, 0.04, 0.2]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.55, 0.68, 24]} />
                <meshStandardMaterial
                  color={isSelected || isHover ? '#ff9f43' : '#38bdf8'}
                  emissive={isSelected || isHover ? '#ff9f43' : '#38bdf8'}
                  emissiveIntensity={0.9}
                />
              </mesh>
            )}

            {/* Built hero stall / utility structure */}
            {unlocked && slot.itemType && <SlotPropModel itemType={slot.itemType} slot={slot} />}
          </group>
        );
      })}

      {/* Glowing Adjacency Synergy Connector Lines in Build Mode or when inspecting */}
      {(buildMode || selectedSlotIndex !== null) &&
        synergyLinks.map((link, idx) => {
          const a = SLOT_POSITIONS[link.fromSlot];
          const b = SLOT_POSITIONS[link.toSlot];
          const midX = (a.x + b.x) / 2;
          const midZ = (a.z + b.z) / 2;
          const pts: [number, number, number][] = [
            [a.x * 0.72, 1.65, a.z],
            [midX * 0.55, 2.35, midZ],
            [b.x * 0.72, 1.65, b.z],
          ];
          return (
            <Line
              key={`${link.fromSlot}_${link.toSlot}_${idx}`}
              points={pts}
              color={link.color}
              lineWidth={2.5}
              dashed
              dashSize={0.35}
              gapSize={0.2}
            />
          );
        })}
    </group>
  );
}

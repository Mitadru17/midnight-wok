import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { evaluateAlleySynergies } from '../sim/adjacency';
import { getUnlockedSlotCount, SLOT_ITEMS, SLOT_POSITIONS } from '../sim/data';
import { buildRecipesMap } from '../sim/economy';
import { useGameStore } from '../sim/store';
import type { AlleySlotState, SlotItemType } from '../sim/types';
import { ASSET_PATHS, getContactShadowTexture, usePbrTextureSet } from './assetLoader';
import { applyFresnelRimShader, applySubsurfaceTranslucencyShader } from './polishShaders';

const _sharedStallMatCache = new Map<string, THREE.MeshStandardMaterial>();

function getUpgradedStallMat(
  src: THREE.MeshStandardMaterial,
  woodPbr: ReturnType<typeof usePbrTextureSet>,
  metalPbr: ReturnType<typeof usePbrTextureSet>,
): THREE.MeshStandardMaterial {
  const n = src.name || src.uuid;
  const cached = _sharedStallMatCache.get(n);
  if (cached) return cached;

  const m = src.clone();
  if (n.includes('cedar_wood') || n.includes('dark_timber')) {
    m.color.set(n.includes('dark_timber') ? '#b69c84' : '#d8c2a8');
    m.map = woodPbr.map;
    m.normalMap = woodPbr.normalMap;
    m.normalScale = new THREE.Vector2(0.55, 0.55);
    m.roughnessMap = woodPbr.roughnessMap;
    m.aoMap = woodPbr.aoMap;
    m.aoMapIntensity = 0.65;
    m.roughness = 0.82;
    m.metalness = 0.04;
    m.envMapIntensity = 0.42;
    applyFresnelRimShader(m, '#7faaff', 0.2);
  } else if (n.includes('corrugated_tin')) {
    m.color.set('#cbd4de');
    m.map = metalPbr.map;
    m.normalMap = metalPbr.normalMap;
    m.normalScale = new THREE.Vector2(0.55, 0.55);
    m.roughnessMap = metalPbr.roughnessMap;
    m.roughness = 0.42;
    m.metalness = 0.78;
    m.envMapIntensity = 1.05;
  } else if (n.includes('cast_iron')) {
    m.color.set('#4c525e');
    m.roughness = 0.34;
    m.metalness = 0.85;
    m.envMapIntensity = 1.25;
  } else if (n.includes('brass_trim') || n.includes('brushed_steel')) {
    m.roughness = 0.24;
    m.metalness = 0.92;
    m.envMapIntensity = 1.3;
  } else if (n.includes('enamel_paint')) {
    m.roughness = 0.38;
    m.metalness = 0.14;
    m.envMapIntensity = 0.75;
    applyFresnelRimShader(m, '#85b8ff', 0.22);
  } else if (n.includes('paper_lantern')) {
    m.emissiveIntensity = 1.72;
    m.toneMapped = false;
    applySubsurfaceTranslucencyShader(m, '#ff9438', 0.36);
  } else if (n.includes('noren_cloth')) {
    applySubsurfaceTranslucencyShader(m, '#ff7c40', 0.22);
  } else if (n.includes('rain_tarp')) {
    applySubsurfaceTranslucencyShader(m, '#4b8cc4', 0.18);
  } else if (n.includes('neon_glass')) {
    m.emissiveIntensity = 1.95;
    m.toneMapped = false;
  } else if (n.includes('burner_flame')) {
    m.emissiveIntensity = 2.2;
    m.toneMapped = false;
  }
  _sharedStallMatCache.set(n, m);
  return m;
}

function SlotPropModel({ itemType, slot }: { itemType: SlotItemType; slot: AlleySlotState }) {
  const wokGltf = useGLTF(ASSET_PATHS.props.wokStall);
  const drinkGltf = useGLTF(ASSET_PATHS.props.drinkBar);
  const archGltf = useGLTF(ASSET_PATHS.props.lanternArch);
  const padGltf = useGLTF(ASSET_PATHS.props.scooterPad);
  const mixerGltf = useGLTF(ASSET_PATHS.props.autoMixer);
  const stoolGltf = useGLTF(ASSET_PATHS.polyhaven.stool);

  const woodPbr = usePbrTextureSet(ASSET_PATHS.textures.wood, 1.5, 1.5);
  const metalPbr = usePbrTextureSet(ASSET_PATHS.textures.metal, 2.0, 1.0);

  const flameRef = useRef<THREE.Group>(null);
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
        const mesh = ch as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const src = mesh.material as THREE.MeshStandardMaterial;
        if (src) {
          mesh.material = getUpgradedStallMat(src, woodPbr, metalPbr);
        }
      }
    });
    return c;
  }, [itemType, wokGltf.scene, drinkGltf.scene, archGltf.scene, padGltf.scene, mixerGltf.scene, woodPbr, metalPbr]);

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

  const contactTex = useMemo(() => getContactShadowTexture(), []);

  return (
    <group>
      {/* Grounded contact AO shadow decal beneath stall footprint & stools */}
      <mesh position={[0, 0.011, 0.28]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.1, 2.55]} />
        <meshBasicMaterial map={contactTex} transparent depthWrite={false} opacity={0.85} />
      </mesh>
      <primitive object={modelClone} />
      {/* Stall-type color identity sign trim */}
      {isCooking && (
        <>
          <mesh position={[0, 2.34, 0.66]}>
            <boxGeometry args={[0.92, 0.1, 0.04]} />
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={1.55} toneMapped={false} />
          </mesh>
          {/* Dual-layered soft emissive wok flame (hot core + translucent amber sheath) */}
          <group ref={flameRef} position={[0.55, 1.18, 0.02]}>
            <mesh position={[0, 0.06, 0]}>
              <coneGeometry args={[0.09, 0.24, 10]} />
              <meshStandardMaterial
                color="#fff0c2"
                emissive="#ffbd59"
                emissiveIntensity={2.45}
                toneMapped={false}
                transparent
                opacity={0.9}
              />
            </mesh>
            <mesh position={[0, 0.1, 0]}>
              <coneGeometry args={[0.17, 0.36, 12]} />
              <meshStandardMaterial
                color="#ff7a24"
                emissive="#ff4e12"
                emissiveIntensity={1.85}
                toneMapped={false}
                transparent
                opacity={0.52}
                depthWrite={false}
              />
            </mesh>
          </group>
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
            <meshStandardMaterial color="#facc15" emissive="#facc15" emissiveIntensity={1.6} toneMapped={false} />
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
                    : isSelected && buildMode
                      ? '#ff9f43'
                      : isHover
                        ? '#facc15'
                        : slot.itemType
                          ? '#2b2824'
                          : '#2e3846'
                }
                opacity={!unlocked ? 0.45 : isSelected && buildMode ? 0.36 : isHover ? 0.28 : slot.itemType ? 0.0 : 0.22}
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
                  emissiveIntensity={1.1}
                  toneMapped={false}
                />
              </mesh>
            )}

            {/* Built hero stall / utility structure */}
            {unlocked && slot.itemType && <SlotPropModel itemType={slot.itemType} slot={slot} />}
          </group>
        );
      })}

      {/* Glowing Adjacency Synergy Connector Lines strictly in Build Mode */}
      {buildMode &&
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

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { evaluateAlleySynergies } from '../sim/adjacency';
import { getUnlockedSlotCount, SLOT_ITEMS, SLOT_POSITIONS } from '../sim/data';
import { buildRecipesMap } from '../sim/economy';
import { useGameStore } from '../sim/store';
import type { AlleySlotState, SlotItemType } from '../sim/types';
import {
  ASSET_PATHS,
  ensureMaterialColorSpaces,
  ensureUv1,
  getContactShadowTexture,
  usePbrTextureSet,
} from './assetLoader';
import {
  applyFresnelRimShader,
  applySubsurfaceTranslucencyShader,
  createWokFlameMaterial,
} from './polishShaders';

const _sharedStallMatCache = new Map<string, THREE.MeshStandardMaterial>();

function getUpgradedStallMat(
  src: THREE.MeshStandardMaterial,
  woodPbr: ReturnType<typeof usePbrTextureSet>,
  metalPbr: ReturnType<typeof usePbrTextureSet>,
): THREE.MeshStandardMaterial {
  // Key by UUID so embedded custom PNG textures never collide across materials
  const key = `${src.uuid}_${src.name}`;
  const cached = _sharedStallMatCache.get(key);
  if (cached) return cached;

  const m = src.clone();
  ensureMaterialColorSpaces(m);
  const n = src.name || '';
  const hasEmbeddedMap = !!m.map;

  if (n.includes('paper_lantern')) {
    // Preserve embedded lantern_washi.png kanji brushwork — toneMapped keeps ink razor sharp
    m.emissiveIntensity = 1.05;
    m.toneMapped = true;
    m.envMapIntensity = 0.25;
    applySubsurfaceTranslucencyShader(m, n.includes('red') ? '#ff5c38' : '#ff9842', 0.24);
  } else if (n.includes('noren_cloth')) {
    // Preserve embedded noren_indigo.png texture verbatim!
    m.roughness = 0.9;
    m.metalness = 0.02;
    m.envMapIntensity = 0.24;
    applySubsurfaceTranslucencyShader(m, '#ff884c', 0.18);
  } else if (n.includes('ramen_broth')) {
    // Preserve embedded ramen_top_texture.png!
    m.roughness = 0.16;
    m.metalness = 0.04;
    m.envMapIntensity = 0.52;
  } else if (n.includes('slate_prep')) {
    // Dark oiled charcoal slate — ZERO white glare
    m.color.set('#343942');
    m.roughness = 0.56;
    m.metalness = 0.28;
    m.envMapIntensity = 0.42;
  } else if (n.includes('brushed_steel')) {
    // Realistic satin dark stainless — ZERO white blowout
    m.color.set('#6b737e');
    m.roughness = 0.44;
    m.metalness = 0.72;
    m.envMapIntensity = 0.65;
  } else if (n.includes('cedar_wood') || n.includes('dark_timber')) {
    m.color.set(n.includes('dark_timber') ? '#725844' : '#a88464');
    if (!hasEmbeddedMap) {
      m.map = woodPbr.map;
      m.normalMap = woodPbr.normalMap;
      m.normalScale = new THREE.Vector2(0.55, 0.55);
      m.roughnessMap = woodPbr.roughnessMap;
      m.aoMap = woodPbr.aoMap;
      m.aoMapIntensity = 0.72;
    }
    m.roughness = 0.78;
    m.metalness = 0.04;
    m.envMapIntensity = 0.36;
    applyFresnelRimShader(m, '#7faaff', 0.14);
  } else if (n.includes('corrugated_tin')) {
    m.color.set('#7a8490');
    if (!hasEmbeddedMap) {
      m.map = metalPbr.map;
      m.normalMap = metalPbr.normalMap;
      m.normalScale = new THREE.Vector2(0.55, 0.55);
      m.roughnessMap = metalPbr.roughnessMap;
    }
    m.roughness = 0.54;
    m.metalness = 0.68;
    m.envMapIntensity = 0.52;
  } else if (n.includes('cast_iron')) {
    m.color.set('#343942');
    m.roughness = 0.42;
    m.metalness = 0.78;
    m.envMapIntensity = 0.58;
  } else if (n.includes('brass_trim') || n.includes('copper_trim')) {
    m.roughness = 0.34;
    m.metalness = 0.84;
    m.envMapIntensity = 0.68;
  } else if (n.includes('enamel_paint')) {
    m.roughness = 0.46;
    m.metalness = 0.14;
    m.envMapIntensity = 0.48;
    applyFresnelRimShader(m, '#85b8ff', 0.14);
  } else if (n.includes('rain_tarp')) {
    m.roughness = 0.44;
    m.envMapIntensity = 0.42;
    applySubsurfaceTranslucencyShader(m, '#4b8cc4', 0.16);
  } else if (n.includes('neon_glass')) {
    m.emissiveIntensity = 1.48;
    m.toneMapped = false;
  } else if (n.includes('burner_flame')) {
    // Low glowing blue-cyan gas burner ring beneath the volumetric FBM wok fire
    m.color.set('#38bdf8');
    m.emissive.set('#1e90ff');
    m.emissiveIntensity = 1.42;
    m.toneMapped = true;
    m.roughness = 0.25;
  } else {
    m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 0.48);
  }

  _sharedStallMatCache.set(key, m);
  return m;
}

const EMBER_COUNT = 10;

/**
 * VolumetricWokFlame — replaces orange ConeGeometry forever!
 * 4 crossed vertical FBM fire-ribbon quads + blue gas burner ring disc +
 * 10 upward-drifting glowing amber ember sparks + flickering local pointLight.
 */
function VolumetricWokFlame({ slotIndex }: { slotIndex: number }) {
  const vipActive = useGameStore((s) => s.vipRush.active);
  const vipHeat = useGameStore((s) => s.vipRush.heat);
  const lastTossFlareAt = useGameStore((s) => s.vipRush.lastTossFlareAt);

  const flameGroupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const embersRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const ribbonGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.42, 0.52, 4, 8);
    g.translate(0, 0.24, 0);
    return g;
  }, []);

  const ribbonMats = useMemo(() => {
    return [0, 1, 2, 3].map((idx) => createWokFlameMaterial(slotIndex * 3.1 + idx * 1.7));
  }, [slotIndex]);

  const emberSeeds = useMemo(() => {
    return Array.from({ length: EMBER_COUNT }).map((_, i) => ({
      phase: (i * 0.19 + slotIndex * 0.07) % 1.0,
      angle: i * 2.399 + slotIndex,
      radius: 0.05 + (i % 4) * 0.032,
      speed: 0.72 + (i % 3) * 0.22,
    }));
  }, [slotIndex]);

  useEffect(() => {
    return () => {
      ribbonGeo.dispose();
      ribbonMats.forEach((m) => m.dispose());
    };
  }, [ribbonGeo, ribbonMats]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const flare = Date.now() - lastTossFlareAt < 450 ? 1.55 : 1.0;
    const baseHeat = slotIndex === 0 && vipActive ? 0.85 + (vipHeat / 100) * 1.15 : 0.78;
    const intensity = baseHeat * flare;
    const flicker = 0.92 + Math.sin(t * 17 + slotIndex * 2.1) * 0.08 + Math.cos(t * 29 + slotIndex) * 0.05;

    ribbonMats.forEach((mat) => {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uIntensity.value = intensity * flicker;
    });

    if (flameGroupRef.current) {
      const sXZ = Math.min(1.38, 0.82 + baseHeat * 0.22) * flicker;
      const sY = Math.min(1.75, 0.72 + intensity * 0.34) * flicker;
      flameGroupRef.current.scale.set(sXZ, sY, sXZ);
    }

    if (lightRef.current) {
      lightRef.current.intensity = (1.55 + Math.sin(t * 19 + slotIndex) * 0.28) * Math.min(1.65, flare * (0.85 + baseHeat * 0.18));
    }

    if (embersRef.current) {
      for (let i = 0; i < EMBER_COUNT; i++) {
        const es = emberSeeds[i];
        const p = (t * es.speed + es.phase) % 1.0;
        const r = es.radius + p * 0.14;
        const swirl = es.angle + t * 2.1 + p * 3.0;
        dummy.position.set(Math.cos(swirl) * r, 0.08 + p * 0.72, Math.sin(swirl) * r);
        const s = (1.0 - p) * (0.7 + (i % 3) * 0.22);
        dummy.scale.setScalar(s);
        dummy.rotation.set(t * 3 + i, t * 2 + i, 0);
        dummy.updateMatrix();
        embersRef.current.setMatrixAt(i, dummy.matrix);
      }
      embersRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group position={[0.55, 1.04, 0.02]}>
      {/* Low subtle blue-gas burner ring disc */}
      <mesh position={[0, -0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.1, 0.185, 24]} />
        <meshBasicMaterial
          color="#35adff"
          transparent
          opacity={0.58}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>

      {/* 4 crossed vertical turbulent FBM fire-ribbon quads */}
      <group ref={flameGroupRef}>
        {[0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4].map((ang, idx) => (
          <mesh
            key={idx}
            geometry={ribbonGeo}
            material={ribbonMats[idx]}
            rotation={[0, ang, 0]}
          />
        ))}
      </group>

      {/* 10 tiny upward-drifting glowing amber ember sparks */}
      <instancedMesh ref={embersRef} args={[undefined, undefined, EMBER_COUNT]}>
        <octahedronGeometry args={[0.014, 0]} />
        <meshBasicMaterial
          color="#ffaa42"
          transparent
          opacity={0.92}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>

      {/* Flickering local warm firelight */}
      <pointLight
        ref={lightRef}
        position={[0, 0.26, 0]}
        color="#ff822e"
        intensity={1.6}
        distance={3.4}
        decay={2}
      />
    </group>
  );
}

function SlotPropModel({ itemType, slot }: { itemType: SlotItemType; slot: AlleySlotState }) {
  const wokGltf = useGLTF(ASSET_PATHS.props.wokStall);
  const drinkGltf = useGLTF(ASSET_PATHS.props.drinkBar);
  const archGltf = useGLTF(ASSET_PATHS.props.lanternArch);
  const padGltf = useGLTF(ASSET_PATHS.props.scooterPad);
  const mixerGltf = useGLTF(ASSET_PATHS.props.autoMixer);
  const chineseStoolGltf = useGLTF(ASSET_PATHS.polyhaven.chineseStool);
  const lpgTankGltf = useGLTF(ASSET_PATHS.polyhaven.lpgTank);
  const plasticCrateGltf = useGLTF(ASSET_PATHS.polyhaven.plasticCrate);
  const barrelStoveGltf = useGLTF(ASSET_PATHS.polyhaven.barrelStove);

  const woodPbr = usePbrTextureSet(ASSET_PATHS.textures.wood, 1.5, 1.5);
  const metalPbr = usePbrTextureSet(ASSET_PATHS.textures.metal, 2.0, 1.0);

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
        ensureUv1(mesh.geometry);
        const src = mesh.material as THREE.MeshStandardMaterial;
        if (src && src.isMeshStandardMaterial) {
          mesh.material = getUpgradedStallMat(src, woodPbr, metalPbr);
        }
      }
    });
    return c;
  }, [itemType, wokGltf.scene, drinkGltf.scene, archGltf.scene, padGltf.scene, mixerGltf.scene, woodPbr, metalPbr]);

  const isCooking = SLOT_ITEMS[itemType].kind === 'cooking';

  // Authentic Poly Haven chinese_stool (~1,090 tris!) scaled to 0.92 => height 0.58m matching Sit_Eat hips
  const stools = useMemo(() => {
    if (!isCooking) return [];
    return [-0.68, 0, 0.68].map((sx) => {
      const s = chineseStoolGltf.scene.clone(true);
      s.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          const mesh = ch as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const m = mesh.material as THREE.MeshStandardMaterial;
          if (m && m.isMeshStandardMaterial) {
            ensureMaterialColorSpaces(m);
            m.envMapIntensity = 0.34;
          }
        }
      });
      return { sx, obj: s };
    });
  }, [isCooking, chineseStoolGltf.scene]);

  const sideProp = useMemo(() => {
    if (!isCooking) return null;
    const showStove = itemType === 'skewer_grill';
    const lpg = slot.index === 0 ? lpgTankGltf.scene.clone(true) : null;
    const crate = slot.index === 0 ? plasticCrateGltf.scene.clone(true) : null;
    const stove = showStove ? barrelStoveGltf.scene.clone(true) : null;

    [
      { obj: lpg, cast: false },
      { obj: crate, cast: false },
      { obj: stove, cast: true },
    ].forEach(({ obj, cast }) => {
      if (!obj) return;
      obj.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          const mesh = ch as THREE.Mesh;
          mesh.castShadow = cast;
          mesh.receiveShadow = true;
          const m = mesh.material as THREE.MeshStandardMaterial;
          if (m && m.isMeshStandardMaterial) {
            ensureMaterialColorSpaces(m);
            m.envMapIntensity = 0.36;
          }
        }
      });
    });

    return { lpg, crate, stove };
  }, [isCooking, itemType, slot.index, lpgTankGltf.scene, plasticCrateGltf.scene, barrelStoveGltf.scene]);

  const accentColor = SLOT_ITEMS[itemType].color;
  const contactTex = useMemo(() => getContactShadowTexture(), []);

  return (
    <group>
      {/* Grounded contact AO shadow decal beneath stall footprint */}
      <mesh position={[0, 0.012, 0.24]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.15, 2.55]} />
        <meshBasicMaterial map={contactTex} transparent depthWrite={false} opacity={0.82} />
      </mesh>
      <primitive object={modelClone} />

      {isCooking && (
        <>
          {/* Restrained stall-type color identity sign trim */}
          <mesh position={[0, 2.34, 0.66]}>
            <boxGeometry args={[0.92, 0.09, 0.04]} />
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={1.25} toneMapped />
          </mesh>

          {/* Volumetric FBM wok fire + blue gas ring + embers + local flicker light */}
          <VolumetricWokFlame slotIndex={slot.index} />

          {/* 3 authentic Chinese wooden stools with individual contact shadows */}
          {stools.map((st, idx) => (
            <group key={idx} position={[st.sx, 0, 1.02]}>
              <mesh position={[0, 0.013, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[0.68, 0.68]} />
                <meshBasicMaterial map={contactTex} transparent depthWrite={false} opacity={0.72} />
              </mesh>
              <primitive object={st.obj} scale={0.92} />
            </group>
          ))}

          {/* Grounded cooking-stall utility clutter (LPG tank, crate, barrel stove) */}
          {sideProp?.lpg && (
            <primitive object={sideProp.lpg} position={[-1.32, 0, -0.32]} rotation={[0, 0.4, 0]} scale={0.9} />
          )}
          {sideProp?.crate && (
            <primitive object={sideProp.crate} position={[-1.34, 0, 0.22]} rotation={[0, 0.18, 0]} scale={0.9} />
          )}
          {sideProp?.stove && (
            <primitive object={sideProp.stove} position={[1.42, 0, -0.14]} rotation={[0, -0.5, 0]} scale={0.9} />
          )}
        </>
      )}

      {/* Level pip crown dots on awning corner */}
      {slot.level > 1 &&
        Array.from({ length: Math.min(5, slot.level) }).map((_, idx) => (
          <mesh key={idx} position={[-0.75 + idx * 0.24, 2.75, 0.55]}>
            <sphereGeometry args={[0.052, 8, 8]} />
            <meshStandardMaterial color="#facc15" emissive="#facc15" emissiveIntensity={1.45} toneMapped={false} />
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
  const activePromptSlot = useGameStore((s) => s.activePrompt?.slotIndex ?? null);
  const setSelectedSlotIndex = useGameStore((s) => s.setSelectedSlotIndex);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const manualClickCook = useGameStore((s) => s.manualClickCook);

  const [hovered, setHovered] = useState<number | null>(null);
  const unlockedCount = getUnlockedSlotCount(tier);

  const { synergyLinks } = useMemo(() => {
    return evaluateAlleySynergies(slots, buildRecipesMap(recipes));
  }, [slots, recipes]);

  const cornerBorderPts = useMemo<[number, number, number][]>(() => {
    const hw = 1.32;
    const d1 = -0.96;
    const d2 = 1.38;
    const y = 0.028;
    return [
      [-hw, y, d1],
      [hw, y, d1],
      [hw, y, d2],
      [-hw, y, d2],
      [-hw, y, d1],
    ];
  }, []);

  return (
    <group name="alley_slots">
      {slots.map((slot) => {
        const pos = SLOT_POSITIONS[slot.index];
        const unlocked = slot.index < unlockedCount;
        const rotY = pos.side === 'left' ? Math.PI / 2 : -Math.PI / 2;
        const isSelected = selectedSlotIndex === slot.index;
        const isHover = hovered === slot.index;
        const showBorder = unlocked && (isHover || (buildMode && isSelected) || !slot.itemType);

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
            {/* Invisible raycast hit plane (ZERO opaque grey floor slab under built stalls!) */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0.2]}>
              <planeGeometry args={[2.65, 2.35]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>

            {/* Subtle glowing corner border strictly on hover / Build Mode selection / empty pad */}
            {showBorder && (
              <Line
                points={cornerBorderPts}
                color={isSelected && buildMode ? '#ff9f43' : isHover ? '#facc15' : '#38bdf8'}
                lineWidth={isHover || isSelected ? 2.2 : 1.4}
                transparent
                opacity={isHover || isSelected ? 0.85 : 0.45}
              />
            )}

            {/* Locked expansion slot — sleek slim barricade posts & caution rail (keeps wet alley open!) */}
            {!unlocked && (
              <group>
                <mesh position={[-0.95, 0.22, 0.65]}>
                  <cylinderGeometry args={[0.032, 0.038, 0.44, 8]} />
                  <meshStandardMaterial color="#2b2d34" roughness={0.62} metalness={0.55} />
                </mesh>
                <mesh position={[0.95, 0.22, 0.65]}>
                  <cylinderGeometry args={[0.032, 0.038, 0.44, 8]} />
                  <meshStandardMaterial color="#2b2d34" roughness={0.62} metalness={0.55} />
                </mesh>
                <mesh position={[0, 0.36, 0.65]}>
                  <boxGeometry args={[2.02, 0.055, 0.038]} />
                  <meshStandardMaterial color="#8f5314" roughness={0.64} envMapIntensity={0.22} />
                </mesh>
                <mesh position={[0, 0.015, 0.0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[2.1, 1.35]} />
                  <meshStandardMaterial color="#121620" transparent opacity={0.34} roughness={0.85} />
                </mesh>
              </group>
            )}

            {/* Empty unlocked build pad marker (Roblox Tycoon step-pad!) */}
            {unlocked && !slot.itemType && (
              <group position={[0, 0.032, 0.2]}>
                <mesh rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.52, 0.65, 28]} />
                  <meshStandardMaterial
                    color={isSelected || isHover || activePromptSlot === slot.index ? '#ffb460' : '#38bdf8'}
                    emissive={isSelected || isHover || activePromptSlot === slot.index ? '#ff9f43' : '#38bdf8'}
                    emissiveIntensity={activePromptSlot === slot.index ? 1.55 : 1.15}
                    toneMapped={false}
                  />
                </mesh>
                <mesh position={[0, -0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <circleGeometry args={[0.5, 24]} />
                  <meshBasicMaterial
                    color={activePromptSlot === slot.index ? '#ffb460' : '#38bdf8'}
                    transparent
                    opacity={activePromptSlot === slot.index ? 0.28 : 0.12}
                    depthWrite={false}
                  />
                </mesh>
              </group>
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

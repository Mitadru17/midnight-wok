import { useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { useGLTF, useTexture } from '@react-three/drei';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { applyFresnelRimShader } from './polishShaders';

const _pbrCache = new Map<string, {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  aoMap: THREE.Texture;
}>();

export function usePbrTextureSet(folderUrl: string, repeatX = 1, repeatY = 1) {
  const maps = useTexture({
    map: `${folderUrl}/diff.jpg`,
    normalMap: `${folderUrl}/nor.jpg`,
    roughnessMap: `${folderUrl}/rough.jpg`,
    aoMap: `${folderUrl}/ao.jpg`,
  });

  return useMemo(() => {
    const key = `${folderUrl}_${repeatX}_${repeatY}`;
    const existing = _pbrCache.get(key);
    if (existing) return existing;

    const configure = (src: THREE.Texture, colorSpace: THREE.ColorSpace) => {
      const tex = src.clone();
      tex.colorSpace = colorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = 2;
      tex.needsUpdate = true;
      return tex;
    };

    const out = {
      map: configure(maps.map, THREE.SRGBColorSpace),
      normalMap: configure(maps.normalMap, THREE.NoColorSpace),
      roughnessMap: configure(maps.roughnessMap, THREE.NoColorSpace),
      aoMap: configure(maps.aoMap, THREE.NoColorSpace),
    };
    _pbrCache.set(key, out);
    return out;
  }, [maps.map, maps.normalMap, maps.roughnessMap, maps.aoMap, folderUrl, repeatX, repeatY]);
}

const _srgbCache = new Map<string, THREE.Texture>();
export function useSrgbTexture(url: string): THREE.Texture {
  const loaded = useTexture(url);
  return useMemo(() => {
    const cached = _srgbCache.get(url);
    if (cached) return cached;
    const tex = loaded.clone();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 2;
    tex.needsUpdate = true;
    _srgbCache.set(url, tex);
    return tex;
  }, [loaded, url]);
}

/** Strict sRGB (albedo/emissive) vs linear NoColorSpace (normal/roughness/metalness/AO). */
export function ensureMaterialColorSpaces(mat: THREE.MeshStandardMaterial) {
  if (mat.map && mat.map.colorSpace !== THREE.SRGBColorSpace) {
    mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.map.needsUpdate = true;
  }
  if (mat.emissiveMap && mat.emissiveMap.colorSpace !== THREE.SRGBColorSpace) {
    mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
    mat.emissiveMap.needsUpdate = true;
  }
  if (mat.normalMap && mat.normalMap.colorSpace !== THREE.NoColorSpace) {
    mat.normalMap.colorSpace = THREE.NoColorSpace;
    mat.normalMap.needsUpdate = true;
  }
  if (mat.roughnessMap && mat.roughnessMap.colorSpace !== THREE.NoColorSpace) {
    mat.roughnessMap.colorSpace = THREE.NoColorSpace;
    mat.roughnessMap.needsUpdate = true;
  }
  if (mat.metalnessMap && mat.metalnessMap.colorSpace !== THREE.NoColorSpace) {
    mat.metalnessMap.colorSpace = THREE.NoColorSpace;
    mat.metalnessMap.needsUpdate = true;
  }
  if (mat.aoMap && mat.aoMap.colorSpace !== THREE.NoColorSpace) {
    mat.aoMap.colorSpace = THREE.NoColorSpace;
    mat.aoMap.needsUpdate = true;
  }
}

export function ensureUv1(geo: THREE.BufferGeometry | null) {
  if (!geo) return;
  if (geo.attributes.uv && !geo.attributes.uv1) {
    geo.setAttribute('uv1', geo.attributes.uv);
  }
}

export const ASSET_PATHS = {
  hdri: '/assets/hdri/shanghai_bund_1k.hdr',
  props: {
    wokStall: '/assets/models/props/wok_stall.glb',
    drinkBar: '/assets/models/props/drink_bar.glb',
    lanternArch: '/assets/models/props/lantern_arch.glb',
    scooterPad: '/assets/models/props/scooter_pad.glb',
    autoMixer: '/assets/models/props/auto_mixer.glb',
    deliveryScooter: '/assets/models/props/delivery_scooter.glb',
    midnightVan: '/assets/models/props/midnight_van.glb',
    paperLantern: '/assets/models/props/paper_lantern.glb',
    ramenBowl: '/assets/models/props/ramen_bowl.glb',
  },
  polyhaven: {
    chineseStool: '/assets/models/polyhaven/chinese_stool/chinese_stool.glb',
    pot: '/assets/models/polyhaven/ceramic_pot/ceramic_pot.glb',
    barrel: '/assets/models/polyhaven/Barrel_01/Barrel_01.glb',
    barrelStove: '/assets/models/polyhaven/barrel_stove/barrel_stove.glb',
    aircon: '/assets/models/polyhaven/exterior_aircon_unit/exterior_aircon_unit.glb',
    rollerDoor: '/assets/models/polyhaven/rollershutter_door/rollershutter_door.glb',
    rollerWindow: '/assets/models/polyhaven/rollershutter_window_01/rollershutter_window_01.glb',
    trashCan: '/assets/models/polyhaven/metal_trash_can/metal_trash_can.glb',
    manhole: '/assets/models/polyhaven/water_manhole_cover/water_manhole_cover.glb',
    utilityBox: '/assets/models/polyhaven/utility_box_01/utility_box_01.glb',
    streetLamp: '/assets/models/polyhaven/street_lamp_01/street_lamp_01.glb',
    wallLamp: '/assets/models/polyhaven/industrial_wall_lamp/industrial_wall_lamp.glb',
    plasticCrate: '/assets/models/polyhaven/plastic_crate_01/plastic_crate_01.glb',
    lpgTank: '/assets/models/polyhaven/small_lpg_tank/small_lpg_tank.glb',
    chalkboard: '/assets/models/polyhaven/standing_chalkboard_01/standing_chalkboard_01.glb',
  },
  characters: {
    chef: '/assets/models/characters/chef.glb',
    customerA: '/assets/models/characters/customer_a.glb',
    customerB: '/assets/models/characters/customer_b.glb',
    customerC: '/assets/models/characters/customer_c.glb',
    vipCritic: '/assets/models/characters/vip_critic.glb',
    courier: '/assets/models/characters/courier.glb',
  },
  customTextures: {
    norenIndigo: '/assets/textures/custom/noren_indigo.png',
    lanternWashi: '/assets/textures/custom/lantern_washi.png',
    ramenTop: '/assets/textures/custom/ramen_top_texture.png',
    izakayaWindow: '/assets/textures/custom/izakaya_window.png',
    signRamen: '/assets/textures/custom/sign_ramen.jpg',
    signYakitori: '/assets/textures/custom/sign_yakitori.jpg',
    signDumpling: '/assets/textures/custom/sign_dumpling.jpg',
    signBoba: '/assets/textures/custom/sign_boba.jpg',
  },
  textures: {
    asphalt: '/assets/textures/asphalt',
    brick: '/assets/textures/brick',
    wood: '/assets/textures/wood',
    metal: '/assets/textures/metal',
  },
} as const;

export function makeNeonSignTexture(
  title: string,
  sub: string,
  bgColor: string,
  glowColor: string,
  textColor = '#fff8ee',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 16;
  ctx.fillStyle = textColor;
  ctx.font = 'bold 78px sans-serif';
  ctx.fillText(title, canvas.width / 2, 78);

  ctx.shadowBlur = 8;
  ctx.fillStyle = glowColor;
  ctx.font = '600 28px monospace';
  ctx.fillText(sub, canvas.width / 2, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function makeVerticalKanjiTexture(chars: string, bg: string, fg: string, border: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 88px sans-serif';
  const step = 420 / Math.max(1, chars.length);
  [...chars].forEach((ch, idx) => {
    ctx.fillText(ch, canvas.width / 2, 60 + idx * step + step * 0.42);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

let _contactShadowTex: THREE.CanvasTexture | null = null;
export function getContactShadowTexture(): THREE.CanvasTexture {
  if (_contactShadowTex) return _contactShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(3, 4, 8, 0.78)');
  grad.addColorStop(0.55, 'rgba(4, 6, 12, 0.38)');
  grad.addColorStop(1, 'rgba(4, 6, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  _contactShadowTex = tex;
  return tex;
}

export function makeSteamPuffTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(235, 232, 224, 0.65)');
  grad.addColorStop(0.5, 'rgba(210, 216, 228, 0.24)');
  grad.addColorStop(1, 'rgba(195, 205, 220, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function makeFloatingTextTexture(text: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(10,10,14,0.85)';
  ctx.strokeText(text, 128, 36);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 36);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const _charMatCache = new Map<string, THREE.MeshStandardMaterial>();
function upgradeCharacterMaterial(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  // Key by UUID so embedded PNG textures from different characters never collide
  const key = `${src.uuid}_${src.name}`;
  let upgraded = _charMatCache.get(key);
  if (upgraded) return upgraded;

  upgraded = src.clone();
  // Preserve every embedded PBR PNG texture and color verbatim
  ensureMaterialColorSpaces(upgraded);
  upgraded.envMapIntensity = 0.42;

  const lower = (upgraded.name || '').toLowerCase();
  if (lower.includes('catch')) {
    upgraded.emissiveIntensity = 0.9;
  } else {
    // Subtle cool-blue Fresnel rim so dark silhouettes separate cleanly from brick
    applyFresnelRimShader(upgraded, '#85b2ff', 0.18);
  }
  _charMatCache.set(key, upgraded);
  return upgraded;
}

/**
 * Uses SkeletonUtils.clone so every rigged SkinnedMesh character instance gets its own
 * independent skeleton hierarchy for clean AnimationMixer playback.
 */
export function cloneCharacterHierarchy(source: THREE.Object3D, castShadow = true): THREE.Object3D {
  const clone = SkeletonUtils.clone(source);
  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = castShadow;
      m.receiveShadow = true;
      if (Array.isArray(m.material)) {
        m.material = m.material.map((mat) =>
          (mat as THREE.MeshStandardMaterial)?.isMeshStandardMaterial
            ? upgradeCharacterMaterial(mat as THREE.MeshStandardMaterial)
            : mat,
        );
      } else if ((m.material as THREE.MeshStandardMaterial)?.isMeshStandardMaterial) {
        m.material = upgradeCharacterMaterial(m.material as THREE.MeshStandardMaterial);
      }
    }
  });
  return clone;
}

export function preloadAllAssets() {
  useLoader.preload(RGBELoader, ASSET_PATHS.hdri);
  Object.values(ASSET_PATHS.props).forEach((p) => useGLTF.preload(p));
  Object.values(ASSET_PATHS.characters).forEach((p) => useGLTF.preload(p));
  // Preload Poly Haven props actively mounted in AlleyEnvironment & AlleySlots
  [
    ASSET_PATHS.polyhaven.chineseStool,
    ASSET_PATHS.polyhaven.barrel,
    ASSET_PATHS.polyhaven.pot,
    ASSET_PATHS.polyhaven.barrelStove,
    ASSET_PATHS.polyhaven.aircon,
    ASSET_PATHS.polyhaven.rollerDoor,
    ASSET_PATHS.polyhaven.rollerWindow,
    ASSET_PATHS.polyhaven.trashCan,
    ASSET_PATHS.polyhaven.manhole,
    ASSET_PATHS.polyhaven.utilityBox,
    ASSET_PATHS.polyhaven.streetLamp,
    ASSET_PATHS.polyhaven.wallLamp,
    ASSET_PATHS.polyhaven.plasticCrate,
    ASSET_PATHS.polyhaven.lpgTank,
    ASSET_PATHS.polyhaven.chalkboard,
  ].forEach((p) => useGLTF.preload(p));
}

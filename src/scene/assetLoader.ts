import { useMemo } from 'react';
import * as THREE from 'three';
import { useGLTF, useTexture } from '@react-three/drei';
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
      tex.anisotropy = 4;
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
    stool: '/assets/models/polyhaven/bar_chair_round_01/bar_chair_round_01_1k.gltf',
    lantern: '/assets/models/polyhaven/Lantern_01/Lantern_01_1k.gltf',
    pot: '/assets/models/polyhaven/ceramic_pot/ceramic_pot_1k.gltf',
    barrel: '/assets/models/polyhaven/Barrel_01/Barrel_01_1k.gltf',
  },
  characters: {
    chef: '/assets/models/characters/chef.glb',
    customerA: '/assets/models/characters/customer_a.glb',
    customerB: '/assets/models/characters/customer_b.glb',
    customerC: '/assets/models/characters/customer_c.glb',
    vipCritic: '/assets/models/characters/vip_critic.glb',
    courier: '/assets/models/characters/courier.glb',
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

  // Outer glowing tube border
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 18;
  ctx.fillStyle = textColor;
  ctx.font = 'bold 78px sans-serif';
  ctx.fillText(title, canvas.width / 2, 78);

  ctx.shadowBlur = 10;
  ctx.fillStyle = glowColor;
  ctx.font = '600 28px monospace';
  ctx.fillText(sub, canvas.width / 2, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
  grad.addColorStop(0, 'rgba(3, 4, 8, 0.72)');
  grad.addColorStop(0.55, 'rgba(4, 6, 12, 0.36)');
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
  grad.addColorStop(0, 'rgba(240, 236, 228, 0.72)');
  grad.addColorStop(0.5, 'rgba(220, 224, 235, 0.28)');
  grad.addColorStop(1, 'rgba(200, 210, 225, 0.0)');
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
export function cloneCharacterHierarchy(source: THREE.Object3D): THREE.Object3D {
  const clone = source.clone(true);
  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      const src = m.material as THREE.MeshStandardMaterial;
      if (src && src.isMeshStandardMaterial) {
        const key = `${src.name || src.uuid}_${src.color.getHexString()}`;
        let upgraded = _charMatCache.get(key);
        if (!upgraded) {
          upgraded = src.clone();
          upgraded.envMapIntensity = 0.48;
          applyFresnelRimShader(upgraded, '#85b2ff', 0.26);
          _charMatCache.set(key, upgraded);
        }
        m.material = upgraded;
      }
    }
  });
  return clone;
}

export function preloadAllAssets() {
  Object.values(ASSET_PATHS.props).forEach((p) => useGLTF.preload(p));
  Object.values(ASSET_PATHS.characters).forEach((p) => useGLTF.preload(p));
  useGLTF.preload(ASSET_PATHS.polyhaven.stool);
  useGLTF.preload(ASSET_PATHS.polyhaven.barrel);
  useGLTF.preload(ASSET_PATHS.polyhaven.pot);
}

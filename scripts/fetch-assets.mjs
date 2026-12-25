import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public', 'assets');
const UA = 'MidnightWokGameBuilder/1.0 (+https://github.com/local/midnight-wok)';

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function downloadFile(url, destPath) {
  await ensureDir(path.dirname(destPath));
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 100) throw new Error(`Downloaded suspiciously small file (${buf.length}B) from ${url}`);
  await fs.writeFile(destPath, buf);
  return buf.length;
}

const CREDITS = [];

async function fetchHdri(assetId, outName) {
  console.log(`[HDRI] Fetching ${assetId}...`);
  const files = await fetchJson(`https://api.polyhaven.com/files/${assetId}`);
  const url = files?.hdri?.['1k']?.hdr?.url || files?.hdri?.['2k']?.hdr?.url;
  if (!url) throw new Error(`No HDR URL found for ${assetId}`);
  const dest = path.join(OUT_DIR, 'hdri', outName);
  const bytes = await downloadFile(url, dest);
  CREDITS.push({ type: 'HDRI', name: assetId, path: `public/assets/hdri/${outName}`, source: `https://polyhaven.com/a/${assetId}`, license: 'CC0', bytes });
  console.log(`  -> saved ${outName} (${Math.round(bytes / 1024)} KB)`);
}

async function fetchTextureSet(candidates, folderName) {
  let chosen = null;
  let files = null;
  for (const id of candidates) {
    try {
      const data = await fetchJson(`https://api.polyhaven.com/files/${id}`);
      if (data?.Diffuse?.['1k']?.jpg?.url) {
        chosen = id;
        files = data;
        break;
      }
    } catch {
      // try fallback
    }
  }
  if (!chosen || !files) {
    throw new Error(`None of texture candidates found: ${candidates.join(', ')}`);
  }
  console.log(`[TEX] Fetching ${chosen} -> textures/${folderName}/`);
  const mapEntries = [
    ['diff.jpg', files.Diffuse?.['1k']?.jpg?.url],
    ['nor.jpg', files.nor_gl?.['1k']?.jpg?.url || files.Nor?.['1k']?.jpg?.url],
    ['rough.jpg', files.Rough?.['1k']?.jpg?.url],
    ['ao.jpg', files.AO?.['1k']?.jpg?.url],
  ];
  let total = 0;
  for (const [fileName, url] of mapEntries) {
    if (!url) continue;
    total += await downloadFile(url, path.join(OUT_DIR, 'textures', folderName, fileName));
  }
  CREDITS.push({
    type: 'PBR Texture Set',
    name: chosen,
    path: `public/assets/textures/${folderName}/`,
    source: `https://polyhaven.com/a/${chosen}`,
    license: 'CC0',
    bytes: total,
  });
  console.log(`  -> saved ${chosen} (${Math.round(total / 1024)} KB total)`);
}

async function fetchGltfModel(assetId) {
  console.log(`[MODEL] Fetching ${assetId}...`);
  const files = await fetchJson(`https://api.polyhaven.com/files/${assetId}`);
  const gltfEntry = files?.gltf?.['1k']?.gltf || files?.gltf?.['2k']?.gltf;
  if (!gltfEntry?.url) {
    console.warn(`  ! skipping ${assetId}: no glTF entry`);
    return false;
  }
  const modelDir = path.join(OUT_DIR, 'models', 'polyhaven', assetId);
  const gltfFileName = path.basename(new URL(gltfEntry.url).pathname);
  let total = await downloadFile(gltfEntry.url, path.join(modelDir, gltfFileName));

  const includes = gltfEntry.include || {};
  for (const [relPath, info] of Object.entries(includes)) {
    if (!info?.url) continue;
    total += await downloadFile(info.url, path.join(modelDir, relPath));
  }
  CREDITS.push({
    type: '3D Model (glTF)',
    name: assetId,
    path: `public/assets/models/polyhaven/${assetId}/${gltfFileName}`,
    source: `https://polyhaven.com/a/${assetId}`,
    license: 'CC0',
    bytes: total,
  });
  console.log(`  -> saved ${assetId}/${gltfFileName} + ${Object.keys(includes).length} includes (${Math.round(total / 1024)} KB)`);
  return true;
}

async function main() {
  await ensureDir(OUT_DIR);

  await fetchHdri('shanghai_bund', 'shanghai_bund_1k.hdr');

  await fetchTextureSet(['asphalt_06', 'asphalt_01', 'asphalt_03'], 'asphalt');
  await fetchTextureSet(['brick_4', 'red_brick', 'brick_moss_001'], 'brick');
  await fetchTextureSet(['weathered_brown_planks', 'dark_wood', 'bamboo_wall'], 'wood');
  await fetchTextureSet(['corrugated_iron_02', 'corrugated_iron', 'corrugated_iron_03'], 'metal');

  const models = [
    'bar_chair_round_01',
    'Lantern_01',
    'ceramic_pot',
    'Barrel_01',
    'exterior_aircon_unit',
    'rollershutter_door',
    'rollershutter_window_01',
    'metal_trash_can',
    'water_manhole_cover',
    'utility_box_01',
    'street_lamp_01',
    'industrial_wall_lamp',
    'modular_metal_gutter',
    'chinese_stool',
    'brass_pan_01',
    'pot_enamel_01',
    'plastic_crate_01',
    'small_lpg_tank',
    'standing_chalkboard_01',
    'barrel_stove',
  ];
  for (const id of models) {
    const modelDir = path.join(OUT_DIR, 'models', 'polyhaven', id);
    try {
      const existing = await fs.readdir(modelDir).catch(() => []);
      const gltfName = existing.find((f) => f.endsWith('.gltf'));
      if (gltfName) {
        CREDITS.push({
          type: '3D Model (glTF)',
          name: id,
          path: `public/assets/models/polyhaven/${id}/${gltfName}`,
          source: `https://polyhaven.com/a/${id}`,
          license: 'CC0',
          bytes: 0,
        });
        console.log(`[MODEL] Cached ${id}/${gltfName}, skipping download.`);
        continue;
      }
      await fetchGltfModel(id);
    } catch (err) {
      console.warn(`  ! Failed to download ${id}: ${err.message}`);
    }
  }

  // Write CREDITS.md
  const lines = [
    '# Midnight Wok — Asset Credits & Licenses',
    '',
    'All external textures, HDRIs, and glTF props below were downloaded programmatically from **Poly Haven** (CC0 Public Domain — no attribution strictly required, credited here for transparency).',
    '',
    '| Type | Asset | Local Path | Source | License | Size |',
    '|---|---|---|---|---|---|',
    ...CREDITS.map(
      (c) => `| ${c.type} | \`${c.name}\` | \`${c.path}\` | ${c.source} | ${c.license} | ${Math.round(c.bytes / 1024)} KB |`,
    ),
    '',
    '## Custom Procedural GLB Assets (MIT / Original)',
    '- Hero stalls, kitchen props, delivery scooter, Midnight Supplier Van, paper lanterns, and Mixamo-bone-named rigged animated characters in `public/assets/models/props/` and `public/assets/models/characters/` were built procedurally via `scripts/build-assets.mjs` using Three.js (`three@0.175.0`) `GLTFExporter`.',
    '',
  ];
  await fs.writeFile(path.join(ROOT, 'CREDITS.md'), lines.join('\n'));
  console.log(`\nDone! Downloaded ${CREDITS.length} Poly Haven asset bundles and wrote CREDITS.md.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

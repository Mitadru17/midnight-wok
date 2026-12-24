import fs from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// Polyfill FileReader for Node 22 GLTFExporter binary output
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class NodeFileReader {
    constructor() {
      this.onload = null;
      this.onloadend = null;
      this.onerror = null;
      this.result = null;
    }
    readAsArrayBuffer(blob) {
      blob
        .arrayBuffer()
        .then((buf) => {
          this.result = buf;
          const ev = { target: this };
          if (this.onload) this.onload(ev);
          if (this.onloadend) this.onloadend(ev);
        })
        .catch((err) => {
          if (this.onerror) this.onerror(err);
        });
    }
    readAsDataURL(blob) {
      blob
        .arrayBuffer()
        .then((buf) => {
          const b64 = Buffer.from(buf).toString('base64');
          const mime = blob.type || 'application/octet-stream';
          this.result = `data:${mime};base64,${b64}`;
          const ev = { target: this };
          if (this.onload) this.onload(ev);
          if (this.onloadend) this.onloadend(ev);
        })
        .catch((err) => {
          if (this.onerror) this.onerror(err);
        });
    }
  };
}

const ROOT = process.cwd();
const PROPS_DIR = path.join(ROOT, 'public', 'assets', 'models', 'props');
const CHARS_DIR = path.join(ROOT, 'public', 'assets', 'models', 'characters');

await fs.mkdir(PROPS_DIR, { recursive: true });
await fs.mkdir(CHARS_DIR, { recursive: true });

// Helpers
function ensureUv1(geo) {
  if (geo.attributes.uv && !geo.attributes.uv1) {
    geo.setAttribute('uv1', geo.attributes.uv);
  }
  return geo;
}

function beveledBox(w, h, d, bevel = 0.015) {
  const b = Math.min(bevel, w * 0.2, h * 0.2, d * 0.2);
  const shape = new THREE.Shape();
  const hw = w / 2 - b;
  const hh = h / 2 - b;
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.005, d - b * 2),
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: b,
    bevelThickness: b,
  });
  geo.center();
  return ensureUv1(geo);
}

function makeMat(name, color, props = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: props.roughness ?? 0.65,
    metalness: props.metalness ?? 0.05,
    emissive: props.emissive ? new THREE.Color(props.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: props.emissiveIntensity ?? 0,
    side: props.side ?? THREE.FrontSide,
  });
  mat.name = name;
  return mat;
}

function createMats() {
  return {
    cedar: makeMat('cedar_wood', 0x5c3a24, { roughness: 0.78 }),
    darkTimber: makeMat('dark_timber', 0x382419, { roughness: 0.82 }),
    castIron: makeMat('cast_iron', 0x22252b, { roughness: 0.36, metalness: 0.86 }),
    steel: makeMat('brushed_steel', 0x9aa4b2, { roughness: 0.28, metalness: 0.9 }),
    brass: makeMat('brass_trim', 0xc99c4c, { roughness: 0.26, metalness: 0.92 }),
    tin: makeMat('corrugated_tin', 0x5d6772, { roughness: 0.44, metalness: 0.78 }),
    tarp: makeMat('rain_tarp', 0x2d4a5e, { roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide }),
    noren: makeMat('noren_cloth', 0x9c2c24, { roughness: 0.9, side: THREE.DoubleSide }),
    norenBlue: makeMat('noren_cloth_blue', 0x1e354d, { roughness: 0.9, side: THREE.DoubleSide }),
    paperLantern: makeMat('paper_lantern', 0xffb35c, { roughness: 0.72, emissive: 0xff7b24, emissiveIntensity: 1.55 }),
    paperRed: makeMat('paper_lantern_red', 0xff6247, { roughness: 0.72, emissive: 0xff3b2f, emissiveIntensity: 1.6 }),
    enamelTeal: makeMat('enamel_paint_teal', 0x2b6e6c, { roughness: 0.38, metalness: 0.15 }),
    enamelCream: makeMat('enamel_paint_cream', 0xd8d0be, { roughness: 0.42 }),
    enamelAmber: makeMat('enamel_paint_amber', 0xd17e2c, { roughness: 0.4 }),
    ceramic: makeMat('ceramic_glaze', 0xdad2c4, { roughness: 0.28 }),
    broth: makeMat('broth_liquid', 0x944f1c, { roughness: 0.16 }),
    neonCyan: makeMat('neon_glass_cyan', 0x4ae8ff, { roughness: 0.12, emissive: 0x1ec8ff, emissiveIntensity: 2.2 }),
    neonAmber: makeMat('neon_glass_amber', 0xffb347, { roughness: 0.12, emissive: 0xff8c24, emissiveIntensity: 2.1 }),
    neonMagenta: makeMat('neon_glass_magenta', 0xff5fa2, { roughness: 0.12, emissive: 0xff3a88, emissiveIntensity: 2.1 }),
    bamboo: makeMat('bamboo_wood', 0xb58d53, { roughness: 0.76 }),
    glass: makeMat('display_glass', 0x8bb6c9, { roughness: 0.12, metalness: 0.1 }),
    rubber: makeMat('rubber_tire', 0x1c1e22, { roughness: 0.88 }),
    flame: makeMat('burner_flame', 0xff8c24, { roughness: 0.2, emissive: 0xff6a12, emissiveIntensity: 2.4 }),
  };
}

function groundGroup(group) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (isFinite(box.min.y)) {
    group.position.y -= box.min.y;
  }
  const root = new THREE.Group();
  root.name = `${group.name}_root`;
  root.add(group);
  return root;
}

function addMesh(parent, geo, mat, name, pos = [0, 0, 0], rot = [0, 0, 0]) {
  const m = new THREE.Mesh(ensureUv1(geo), mat);
  m.name = name;
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// Reusable ribbed paper lantern mesh
function createPaperLantern(mats, color = 'amber', radius = 0.14, height = 0.34) {
  const g = new THREE.Group();
  g.name = 'paper_lantern_assembly';
  const pts = [];
  const segs = 14;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const angle = t * Math.PI;
    const rib = 1 + Math.sin(t * Math.PI * 10) * 0.055;
    const r = Math.max(0.032, Math.sin(angle) * radius * rib);
    pts.push(new THREE.Vector2(r, (t - 0.5) * height));
  }
  const bodyGeo = new THREE.LatheGeometry(pts, 18);
  addMesh(g, bodyGeo, color === 'red' ? mats.paperRed : mats.paperLantern, 'lantern_body');
  addMesh(g, new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, 0.032, 16), mats.darkTimber, 'lantern_cap_top', [0, height / 2, 0]);
  addMesh(g, new THREE.CylinderGeometry(radius * 0.38, radius * 0.38, 0.032, 16), mats.darkTimber, 'lantern_cap_bottom', [0, -height / 2, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6), mats.darkTimber, 'lantern_cord', [0, height / 2 + 0.11, 0]);
  return g;
}

// Reusable ceramic bowl
function createRamenBowl(mats) {
  const g = new THREE.Group();
  g.name = 'ramen_bowl';
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.055, 0.0),
    new THREE.Vector2(0.06, 0.018),
    new THREE.Vector2(0.095, 0.048),
    new THREE.Vector2(0.115, 0.095),
    new THREE.Vector2(0.106, 0.097),
    new THREE.Vector2(0.088, 0.052),
    new THREE.Vector2(0.0, 0.03),
  ];
  addMesh(g, new THREE.LatheGeometry(pts, 20), mats.ceramic, 'bowl_shell');
  addMesh(g, new THREE.CylinderGeometry(0.095, 0.088, 0.01, 18), mats.broth, 'broth_surface', [0, 0.072, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.025, 0.025, 0.014, 10), mats.enamelCream, 'naruto_slice', [0.03, 0.08, 0.02]);
  addMesh(g, new THREE.BoxGeometry(0.038, 0.012, 0.028), mats.bamboo, 'noodle_crest', [-0.02, 0.079, -0.01], [0.1, 0.4, 0]);
  // Chopsticks
  addMesh(g, new THREE.CylinderGeometry(0.003, 0.002, 0.24, 6), mats.bamboo, 'chopstick_1', [0.02, 0.105, 0.0], [0.18, 0.3, Math.PI / 2 - 0.12]);
  addMesh(g, new THREE.CylinderGeometry(0.003, 0.002, 0.24, 6), mats.bamboo, 'chopstick_2', [0.02, 0.105, 0.016], [0.16, 0.3, Math.PI / 2 - 0.12]);
  return g;
}

// 1. Wok Stall (Hero asset — counter height 0.95m, 2.35m wide x 1.35m deep)
function buildWokStall(mats) {
  const g = new THREE.Group();
  g.name = 'wok_stall';

  // Lower cart body with paneling & brass corner brackets
  addMesh(g, beveledBox(2.2, 0.86, 1.15, 0.02), mats.cedar, 'cart_base', [0, 0.48, 0]);
  addMesh(g, beveledBox(2.28, 0.06, 1.24, 0.015), mats.darkTimber, 'cart_plinth', [0, 0.04, 0]);
  // Vertical slat trim on front (+Z)
  for (let i = -4; i <= 4; i++) {
    addMesh(g, beveledBox(0.04, 0.72, 0.03, 0.005), mats.darkTimber, `front_slat_${i}`, [i * 0.22, 0.48, 0.575]);
  }
  // Brass corner brackets
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMesh(g, beveledBox(0.07, 0.12, 0.07, 0.008), mats.brass, `corner_brass_${sx}_${sz}`, [sx * 1.09, 0.82, sz * 0.56]);
    }
  }

  // Countertop (0.95m height)
  addMesh(g, beveledBox(2.38, 0.07, 1.36, 0.02), mats.darkTimber, 'counter_top', [0, 0.93, 0.06]);
  // Stainless prep strip behind counter
  addMesh(g, beveledBox(1.2, 0.03, 0.56, 0.008), mats.steel, 'prep_tray', [-0.42, 0.975, -0.05]);

  // Recessed burner ring & seasoned cast-iron wok
  addMesh(g, new THREE.CylinderGeometry(0.28, 0.31, 0.09, 20), mats.castIron, 'burner_collar', [0.55, 0.98, 0.02]);
  addMesh(g, new THREE.TorusGeometry(0.21, 0.025, 10, 20), mats.flame, 'burner_ring', [0.55, 1.01, 0.02], [Math.PI / 2, 0, 0]);
  const wokPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.12, 0.015),
    new THREE.Vector2(0.22, 0.06),
    new THREE.Vector2(0.28, 0.14),
    new THREE.Vector2(0.268, 0.145),
    new THREE.Vector2(0.2, 0.065),
    new THREE.Vector2(0.0, 0.012),
  ];
  addMesh(g, new THREE.LatheGeometry(wokPts, 24), mats.castIron, 'seasoned_wok', [0.55, 1.02, 0.02]);
  // Brass wok handles
  addMesh(g, new THREE.TorusGeometry(0.045, 0.01, 8, 14), mats.brass, 'wok_handle_l', [0.27, 1.15, 0.02], [0, Math.PI / 2, 0]);
  addMesh(g, new THREE.TorusGeometry(0.045, 0.01, 8, 14), mats.brass, 'wok_handle_r', [0.83, 1.15, 0.02], [0, Math.PI / 2, 0]);

  // 4 Corner structural posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const h = sz > 0 ? 1.48 : 1.62;
      addMesh(g, beveledBox(0.09, h, 0.09, 0.012), mats.darkTimber, `post_${sx}_${sz}`, [sx * 1.04, 0.96 + h / 2, sz * 0.52]);
    }
  }
  // Roof crossbeams & sloped corrugated iron awning with ribs
  addMesh(g, beveledBox(2.55, 0.09, 0.1, 0.012), mats.darkTimber, 'front_beam', [0, 2.38, 0.55]);
  addMesh(g, beveledBox(2.55, 0.09, 0.1, 0.012), mats.darkTimber, 'back_beam', [0, 2.58, -0.52]);
  addMesh(g, beveledBox(2.72, 0.06, 1.72, 0.015), mats.tin, 'roof_deck', [0, 2.52, 0.08], [0.16, 0, 0]);
  // Corrugation ribs on roof
  for (let i = -8; i <= 8; i++) {
    addMesh(g, new THREE.CylinderGeometry(0.018, 0.018, 1.72, 6), mats.tin, `roof_rib_${i}`, [i * 0.155, 2.555, 0.08], [Math.PI / 2 + 0.16, 0, 0]);
  }
  // Draped front rain tarp lip
  addMesh(g, beveledBox(2.68, 0.24, 0.025, 0.008), mats.tarp, 'rain_tarp_flap', [0, 2.28, 0.92], [-0.14, 0, 0]);

  // Noren cloth curtains hanging across front beam
  for (let i = 0; i < 4; i++) {
    const nx = -0.82 + i * 0.55;
    addMesh(g, beveledBox(0.49, 0.42, 0.018, 0.004), i % 2 === 0 ? mats.noren : mats.norenBlue, `noren_${i}`, [nx, 2.13, 0.58]);
  }

  // Ticket rail + thermal receipt strip
  addMesh(g, beveledBox(1.5, 0.04, 0.04, 0.005), mats.steel, 'ticket_rail', [-0.1, 2.02, 0.48]);
  addMesh(g, beveledBox(0.11, 0.2, 0.006, 0.002), mats.enamelCream, 'ticket_1', [-0.55, 1.9, 0.49]);
  addMesh(g, beveledBox(0.11, 0.15, 0.006, 0.002), mats.enamelCream, 'ticket_2', [-0.28, 1.92, 0.49]);

  // Counter clutter: stacked bowls, chopstick jar, sauce bottles, bamboo steamer
  const bowl = createRamenBowl(mats);
  bowl.position.set(-0.78, 0.97, 0.36);
  g.add(bowl);

  for (let s = 0; s < 3; s++) {
    addMesh(g, new THREE.CylinderGeometry(0.088, 0.068, 0.07, 16), mats.ceramic, `stack_bowl_${s}`, [-0.94, 1.0 + s * 0.052, 0.12]);
  }
  addMesh(g, new THREE.CylinderGeometry(0.048, 0.042, 0.15, 12), mats.bamboo, 'chopstick_jar', [-0.55, 1.04, 0.34]);
  addMesh(g, new THREE.CylinderGeometry(0.032, 0.036, 0.18, 12), mats.enamelTeal, 'sauce_bottle_1', [-0.36, 1.06, 0.3]);
  addMesh(g, new THREE.CylinderGeometry(0.028, 0.032, 0.16, 12), mats.enamelAmber, 'sauce_bottle_2', [-0.24, 1.05, 0.36]);
  // Stacked bamboo steamer basket on left side
  for (let b = 0; b < 3; b++) {
    addMesh(g, new THREE.CylinderGeometry(0.18, 0.18, 0.085, 18), mats.bamboo, `steamer_tier_${b}`, [-0.74, 1.01 + b * 0.086, -0.18]);
    addMesh(g, new THREE.TorusGeometry(0.181, 0.008, 6, 18), mats.darkTimber, `steamer_rim_${b}`, [-0.74, 1.05 + b * 0.086, -0.18], [Math.PI / 2, 0, 0]);
  }

  // Hanging corner lanterns
  const lLeft = createPaperLantern(mats, 'amber', 0.13, 0.32);
  lLeft.position.set(-1.12, 1.98, 0.62);
  g.add(lLeft);
  const lRight = createPaperLantern(mats, 'red', 0.13, 0.32);
  lRight.position.set(1.12, 1.98, 0.62);
  g.add(lRight);

  // Small neon accent bar under awning
  addMesh(g, beveledBox(1.15, 0.04, 0.04, 0.01), mats.neonAmber, 'stall_neon_tube', [0.0, 2.34, 0.63]);

  return groundGroup(g);
}

// 2. Drink Bar (Matcha / Boba)
function buildDrinkBar(mats) {
  const g = new THREE.Group();
  g.name = 'drink_bar';
  addMesh(g, beveledBox(2.05, 0.88, 1.08, 0.025), mats.enamelTeal, 'bar_body', [0, 0.46, 0]);
  addMesh(g, beveledBox(2.2, 0.07, 1.24, 0.02), mats.cedar, 'bar_counter', [0, 0.93, 0.04]);
  // Display case glass box
  addMesh(g, beveledBox(0.9, 0.36, 0.42, 0.015), mats.glass, 'boba_case', [-0.45, 1.15, 0.16]);
  // Glowing syrup bottles
  for (let i = 0; i < 4; i++) {
    const mat = i % 2 === 0 ? mats.neonCyan : mats.enamelAmber;
    addMesh(g, new THREE.CylinderGeometry(0.036, 0.04, 0.24, 12), mat, `syrup_${i}`, [0.22 + i * 0.14, 1.09, -0.05]);
  }
  // Brushed steel shaker & espresso tap
  addMesh(g, new THREE.CylinderGeometry(0.05, 0.038, 0.2, 12), mats.steel, 'shaker_tin', [0.76, 1.07, 0.18]);
  // Canopy posts & pitched tin roof
  for (const sx of [-1, 1]) {
    addMesh(g, beveledBox(0.08, 1.55, 0.08, 0.012), mats.castIron, `bar_post_${sx}`, [sx * 0.94, 1.72, -0.38]);
  }
  addMesh(g, beveledBox(2.38, 0.06, 1.48, 0.015), mats.tin, 'bar_roof', [0, 2.48, 0.08], [0.12, 0, 0]);
  addMesh(g, beveledBox(1.3, 0.05, 0.05, 0.01), mats.neonCyan, 'bar_neon_strip', [0, 2.34, 0.7]);
  return groundGroup(g);
}

// 3. Lantern Arch (Utility adjacency prop)
function buildLanternArch(mats) {
  const g = new THREE.Group();
  g.name = 'lantern_arch';
  for (const sx of [-1, 1]) {
    addMesh(g, new THREE.CylinderGeometry(0.09, 0.11, 0.26, 12), mats.castIron, `base_collar_${sx}`, [sx * 0.92, 0.13, 0]);
    addMesh(g, beveledBox(0.14, 2.75, 0.14, 0.02), mats.darkTimber, `arch_post_${sx}`, [sx * 0.92, 1.5, 0]);
    addMesh(g, beveledBox(0.24, 0.08, 0.24, 0.015), mats.brass, `cap_ring_${sx}`, [sx * 0.92, 2.72, 0]);
  }
  addMesh(g, beveledBox(2.55, 0.14, 0.22, 0.02), mats.noren, 'arch_crossbar_top', [0, 2.95, 0]);
  addMesh(g, beveledBox(2.15, 0.09, 0.14, 0.015), mats.darkTimber, 'arch_crossbar_mid', [0, 2.55, 0]);
  for (let i = -1; i <= 1; i++) {
    const l = createPaperLantern(mats, i === 0 ? 'red' : 'amber', 0.15, 0.36);
    l.position.set(i * 0.56, 2.15, 0);
    g.add(l);
  }
  return groundGroup(g);
}

// 4. Scooter Dispatch Pad
function buildScooterPad(mats) {
  const g = new THREE.Group();
  g.name = 'scooter_pad';
  addMesh(g, beveledBox(2.2, 0.08, 1.6, 0.02), mats.castIron, 'pad_deck', [0, 0.04, 0]);
  addMesh(g, beveledBox(2.05, 0.02, 0.06, 0.005), mats.neonCyan, 'pad_edge_l', [0, 0.09, 0.72]);
  addMesh(g, beveledBox(2.05, 0.02, 0.06, 0.005), mats.neonCyan, 'pad_edge_r', [0, 0.09, -0.72]);
  // Charging bollard
  addMesh(g, beveledBox(0.26, 1.08, 0.22, 0.025), mats.enamelCream, 'bollard', [-0.82, 0.58, -0.45]);
  addMesh(g, beveledBox(0.18, 0.14, 0.03, 0.005), mats.neonCyan, 'bollard_screen', [-0.82, 0.85, -0.33]);
  // Stacked thermal boxes
  addMesh(g, beveledBox(0.46, 0.36, 0.42, 0.02), mats.enamelAmber, 'delivery_box_1', [0.72, 0.26, -0.42]);
  addMesh(g, beveledBox(0.42, 0.32, 0.38, 0.02), mats.enamelTeal, 'delivery_box_2', [0.72, 0.6, -0.42]);
  // Dispatch sign post
  addMesh(g, new THREE.CylinderGeometry(0.035, 0.04, 2.05, 10), mats.steel, 'sign_pole', [0.95, 1.05, 0.62]);
  addMesh(g, beveledBox(0.68, 0.34, 0.06, 0.015), mats.neonCyan, 'dispatch_sign', [0.75, 2.0, 0.62]);
  return groundGroup(g);
}

// 5. Auto-Flavor Mixer (Tier 3 sci-fi culinary synthesizer)
function buildAutoMixer(mats) {
  const g = new THREE.Group();
  g.name = 'auto_mixer';
  addMesh(g, beveledBox(1.85, 0.92, 1.08, 0.03), mats.steel, 'mixer_cabinet', [0, 0.48, 0]);
  addMesh(g, beveledBox(1.94, 0.08, 1.16, 0.02), mats.castIron, 'mixer_base', [0, 0.04, 0]);
  // Three glowing reagent glass cylinders
  for (let i = -1; i <= 1; i++) {
    const colMat = i === -1 ? mats.neonMagenta : i === 0 ? mats.neonCyan : mats.neonAmber;
    addMesh(g, new THREE.CylinderGeometry(0.14, 0.14, 0.72, 18), colMat, `reagent_tube_${i}`, [i * 0.46, 1.32, -0.14]);
    addMesh(g, new THREE.CylinderGeometry(0.16, 0.16, 0.06, 18), mats.brass, `reagent_cap_top_${i}`, [i * 0.46, 1.69, -0.14]);
    addMesh(g, new THREE.CylinderGeometry(0.16, 0.16, 0.06, 18), mats.brass, `reagent_cap_bot_${i}`, [i * 0.46, 0.95, -0.14]);
  }
  // Curved brass conduit pipe
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.46, 1.7, -0.14),
    new THREE.Vector3(-0.22, 1.98, -0.14),
    new THREE.Vector3(0.22, 1.98, -0.14),
    new THREE.Vector3(0.46, 1.7, -0.14),
  ]);
  addMesh(g, new THREE.TubeGeometry(curve, 20, 0.026, 8, false), mats.brass, 'conduit_pipe');
  // Central mixing bowl
  addMesh(g, new THREE.CylinderGeometry(0.26, 0.18, 0.24, 18), mats.brass, 'mixer_hopper', [0, 1.06, 0.3]);
  return groundGroup(g);
}

// 6. Delivery Scooter
function buildDeliveryScooter(mats) {
  const g = new THREE.Group();
  g.name = 'delivery_scooter';
  // Wheels
  addMesh(g, new THREE.CylinderGeometry(0.22, 0.22, 0.11, 18), mats.rubber, 'wheel_front', [0, 0.22, 0.56], [0, 0, Math.PI / 2]);
  addMesh(g, new THREE.CylinderGeometry(0.11, 0.11, 0.12, 14), mats.steel, 'hub_front', [0, 0.22, 0.56], [0, 0, Math.PI / 2]);
  addMesh(g, new THREE.CylinderGeometry(0.22, 0.22, 0.11, 18), mats.rubber, 'wheel_rear', [0, 0.22, -0.54], [0, 0, Math.PI / 2]);
  // Floorboard & sculpted body fairing
  addMesh(g, beveledBox(0.46, 0.1, 0.95, 0.025), mats.castIron, 'floorboard', [0, 0.28, 0]);
  addMesh(g, beveledBox(0.48, 0.42, 0.62, 0.05), mats.enamelTeal, 'rear_fairing', [0, 0.54, -0.34]);
  addMesh(g, beveledBox(0.4, 0.68, 0.28, 0.05), mats.enamelTeal, 'front_shield', [0, 0.62, 0.42], [-0.18, 0, 0]);
  // Seat
  addMesh(g, beveledBox(0.32, 0.12, 0.54, 0.04), mats.rubber, 'scooter_seat', [0, 0.78, -0.18]);
  // Handlebars
  addMesh(g, new THREE.CylinderGeometry(0.022, 0.022, 0.62, 10), mats.steel, 'handlebar', [0, 0.98, 0.34], [0, 0, Math.PI / 2]);
  // Glowing headlight & rear thermal food box
  addMesh(g, new THREE.CylinderGeometry(0.075, 0.075, 0.06, 14), mats.neonAmber, 'headlight', [0, 0.88, 0.52], [Math.PI / 2, 0, 0]);
  addMesh(g, beveledBox(0.42, 0.38, 0.42, 0.03), mats.enamelAmber, 'thermal_box', [0, 1.0, -0.58]);
  addMesh(g, beveledBox(0.32, 0.06, 0.03, 0.008), mats.neonMagenta, 'taillight', [0, 0.64, -0.68]);
  return groundGroup(g);
}

// 7. Midnight Supplier Van (Kei-van with open shutter cargo bay & hazard lights)
function buildMidnightVan(mats) {
  const g = new THREE.Group();
  g.name = 'midnight_van';
  // Chassis & 4 wheels
  addMesh(g, beveledBox(1.66, 0.26, 3.65, 0.04), mats.castIron, 'van_chassis', [0, 0.42, 0]);
  const wheelCoords = [
    [-0.82, 0.34, 1.12],
    [0.82, 0.34, 1.12],
    [-0.82, 0.34, -1.12],
    [0.82, 0.34, -1.12],
  ];
  wheelCoords.forEach((wc, idx) => {
    addMesh(g, new THREE.CylinderGeometry(0.34, 0.34, 0.2, 20), mats.rubber, `van_wheel_${idx}`, wc, [0, 0, Math.PI / 2]);
    addMesh(g, new THREE.CylinderGeometry(0.18, 0.18, 0.22, 14), mats.steel, `van_hub_${idx}`, wc, [0, 0, Math.PI / 2]);
  });
  // Front cab
  addMesh(g, beveledBox(1.68, 1.48, 1.38, 0.08), mats.darkTimber, 'van_cab', [0, 1.24, 1.1]);
  addMesh(g, beveledBox(1.48, 0.56, 0.06, 0.015), mats.glass, 'van_windshield', [0, 1.5, 1.79], [-0.12, 0, 0]);
  // Headlights
  addMesh(g, beveledBox(0.28, 0.16, 0.06, 0.015), mats.neonAmber, 'van_hl_l', [-0.56, 0.78, 1.8]);
  addMesh(g, beveledBox(0.28, 0.16, 0.06, 0.015), mats.neonAmber, 'van_hl_r', [0.56, 0.78, 1.8]);
  // Rear corrugated cargo bay with glowing open spice display side
  addMesh(g, beveledBox(1.72, 1.56, 2.28, 0.06), mats.castIron, 'van_cargo_shell', [0, 1.28, -0.72]);
  addMesh(g, beveledBox(0.06, 1.05, 1.88, 0.01), mats.enamelCream, 'van_interior_back', [0.76, 1.35, -0.72]);
  // Spice rack neon sign glow inside open hatch
  addMesh(g, beveledBox(0.12, 0.2, 1.65, 0.02), mats.neonMagenta, 'van_spice_glow', [0.85, 1.55, -0.72]);
  addMesh(g, beveledBox(0.18, 0.08, 1.98, 0.015), mats.cedar, 'van_counter_flap', [0.92, 0.92, -0.72]);
  // Raised shutter awning
  addMesh(g, beveledBox(1.1, 0.05, 1.96, 0.01), mats.tin, 'van_shutter_awning', [1.3, 1.92, -0.72], [0, 0, -0.25]);
  // Roof amber hazard lightbar
  addMesh(g, beveledBox(1.05, 0.14, 0.26, 0.03), mats.neonAmber, 'van_hazard_bar', [0, 2.09, 0.95]);
  // Black-market kanji plaque stripe
  addMesh(g, beveledBox(1.76, 0.22, 0.06, 0.01), mats.neonMagenta, 'van_rear_sign', [0, 1.52, -1.87]);
  return groundGroup(g);
}

// 8. Standalone Paper Lantern & Ramen Bowl
function buildLanternProp(mats) {
  const g = createPaperLantern(mats, 'amber', 0.16, 0.38);
  g.name = 'paper_lantern';
  return groundGroup(g);
}

function buildBowlProp(mats) {
  return groundGroup(createRamenBowl(mats));
}

// =========================================================================
// Mixamo-bone-named Rigged Character Builder with 6 AnimationClips
// =========================================================================
function buildCharacter(mats, cfg) {
  const root = new THREE.Group();
  root.name = cfg.name;

  // Mixamo-named bone hierarchy
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 0.92, 0);
  const spine = new THREE.Bone(); spine.name = 'mixamorigSpine'; spine.position.set(0, 0.16, 0);
  const spine1 = new THREE.Bone(); spine1.name = 'mixamorigSpine1'; spine1.position.set(0, 0.22, 0);
  const neck = new THREE.Bone(); neck.name = 'mixamorigNeck'; neck.position.set(0, 0.18, 0);
  const head = new THREE.Bone(); head.name = 'mixamorigHead'; head.position.set(0, 0.11, 0);

  const lArm = new THREE.Bone(); lArm.name = 'mixamorigLeftArm'; lArm.position.set(-0.22, 0.14, 0);
  const lFore = new THREE.Bone(); lFore.name = 'mixamorigLeftForeArm'; lFore.position.set(0, -0.26, 0);
  const rArm = new THREE.Bone(); rArm.name = 'mixamorigRightArm'; rArm.position.set(0.22, 0.14, 0);
  const rFore = new THREE.Bone(); rFore.name = 'mixamorigRightForeArm'; rFore.position.set(0, -0.26, 0);

  const lUpLeg = new THREE.Bone(); lUpLeg.name = 'mixamorigLeftUpLeg'; lUpLeg.position.set(-0.1, -0.04, 0);
  const lLeg = new THREE.Bone(); lLeg.name = 'mixamorigLeftLeg'; lLeg.position.set(0, -0.44, 0);
  const rUpLeg = new THREE.Bone(); rUpLeg.name = 'mixamorigRightUpLeg'; rUpLeg.position.set(0.1, -0.04, 0);
  const rLeg = new THREE.Bone(); rLeg.name = 'mixamorigRightLeg'; rLeg.position.set(0, -0.44, 0);

  root.add(hips);
  hips.add(spine);
  spine.add(spine1);
  spine1.add(neck);
  neck.add(head);
  spine1.add(lArm);
  lArm.add(lFore);
  spine1.add(rArm);
  rArm.add(rFore);
  hips.add(lUpLeg);
  lUpLeg.add(lLeg);
  hips.add(rUpLeg);
  rUpLeg.add(rLeg);

  const matCoat = makeMat('char_coat', cfg.coat, { roughness: 0.72 });
  const matPants = makeMat('char_pants', cfg.pants, { roughness: 0.85 });
  const matSkin = makeMat('char_skin', cfg.skin, { roughness: 0.62 });
  const matAccent = makeMat('char_accent', cfg.accent, { roughness: 0.55 });
  const matHair = makeMat('char_hair', cfg.hair, { roughness: 0.82 });

  // Attach sculpted rounded parts directly onto Mixamo bones so GLTFExporter preserves full hierarchy animation
  addMesh(hips, beveledBox(0.28, 0.16, 0.19, 0.04), matPants, 'pelvis_mesh', [0, 0.0, 0]);
  addMesh(spine, beveledBox(0.3, 0.24, 0.2, 0.04), matCoat, 'abdomen_mesh', [0, 0.08, 0]);
  addMesh(spine1, beveledBox(0.36, 0.26, 0.22, 0.045), matCoat, 'chest_mesh', [0, 0.06, 0]);

  if (cfg.role === 'chef') {
    addMesh(hips, beveledBox(0.3, 0.42, 0.03, 0.008), matAccent, 'chef_apron', [0, -0.14, 0.11]);
  }
  if (cfg.role === 'vip') {
    addMesh(spine1, beveledBox(0.34, 0.11, 0.24, 0.03), matAccent, 'vip_scarf', [0, 0.16, 0.0]);
    addMesh(hips, beveledBox(0.35, 0.44, 0.24, 0.03), matCoat, 'trench_skirt', [0, -0.16, 0]);
  }

  addMesh(neck, new THREE.CylinderGeometry(0.055, 0.065, 0.1, 10), matSkin, 'neck_mesh', [0, 0.03, 0]);
  addMesh(head, new THREE.SphereGeometry(0.115, 16, 14), matSkin, 'head_mesh', [0, 0.08, 0]);
  addMesh(head, new THREE.SphereGeometry(0.12, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), matHair, 'hair_cap', [0, 0.1, -0.01]);

  if (cfg.role === 'chef') {
    addMesh(head, new THREE.TorusGeometry(0.112, 0.018, 8, 18), matAccent, 'hachimaki', [0, 0.125, 0], [Math.PI / 2, 0, 0]);
  }
  if (cfg.role === 'courier') {
    addMesh(head, new THREE.SphereGeometry(0.142, 18, 16), matAccent, 'courier_helmet', [0, 0.09, 0]);
    addMesh(head, beveledBox(0.18, 0.075, 0.07, 0.02), mats.castIron, 'helmet_visor', [0, 0.08, 0.12]);
  }

  // Arms
  addMesh(lArm, new THREE.CylinderGeometry(0.052, 0.045, 0.24, 10), matCoat, 'l_upper_arm', [0, -0.12, 0]);
  addMesh(lFore, new THREE.CylinderGeometry(0.042, 0.035, 0.24, 10), matSkin, 'l_forearm', [0, -0.12, 0]);
  addMesh(rArm, new THREE.CylinderGeometry(0.052, 0.045, 0.24, 10), matCoat, 'r_upper_arm', [0, -0.12, 0]);
  addMesh(rFore, new THREE.CylinderGeometry(0.042, 0.035, 0.24, 10), matSkin, 'r_forearm', [0, -0.12, 0]);

  // Role hand props
  if (cfg.role === 'chef') {
    addMesh(rFore, new THREE.CylinderGeometry(0.01, 0.01, 0.34, 8), mats.steel, 'ladle_handle', [0, -0.24, 0.14], [Math.PI / 2, 0, 0]);
    addMesh(rFore, new THREE.SphereGeometry(0.045, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), mats.brass, 'ladle_cup', [0, -0.24, 0.31]);
  }
  if (cfg.role === 'vip') {
    addMesh(rFore, beveledBox(0.14, 0.09, 0.09, 0.015), mats.castIron, 'vip_camera', [0, -0.24, 0.08]);
    addMesh(rFore, new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), mats.neonCyan, 'vip_lens', [0, -0.24, 0.14], [Math.PI / 2, 0, 0]);
  }

  // Legs + shoes
  addMesh(lUpLeg, new THREE.CylinderGeometry(0.072, 0.058, 0.42, 10), matPants, 'l_thigh', [0, -0.21, 0]);
  addMesh(lLeg, new THREE.CylinderGeometry(0.056, 0.048, 0.4, 10), matPants, 'l_shin', [0, -0.2, 0]);
  addMesh(lLeg, beveledBox(0.095, 0.07, 0.19, 0.02), mats.castIron, 'l_shoe', [0, -0.41, 0.045]);

  addMesh(rUpLeg, new THREE.CylinderGeometry(0.072, 0.058, 0.42, 10), matPants, 'r_thigh', [0, -0.21, 0]);
  addMesh(rLeg, new THREE.CylinderGeometry(0.056, 0.048, 0.4, 10), matPants, 'r_shin', [0, -0.2, 0]);
  addMesh(rLeg, beveledBox(0.095, 0.07, 0.19, 0.02), mats.castIron, 'r_shoe', [0, -0.41, 0.045]);

  // Helper for quaternion track from Euler keyframes
  function qTrack(nodeName, times, eulers) {
    const values = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const [x, y, z] of eulers) {
      e.set(x, y, z, 'XYZ');
      q.setFromEuler(e);
      values.push(q.x, q.y, q.z, q.w);
    }
    return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values);
  }
  function pTrack(nodeName, times, positions) {
    const values = [];
    for (const [x, y, z] of positions) values.push(x, y, z);
    return new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, values);
  }

  // 6 Embedded AnimationClips
  const clips = [
    new THREE.AnimationClip('Idle', 2.0, [
      pTrack('mixamorigHips', [0, 1, 2], [[0, 0.92, 0], [0, 0.90, 0], [0, 0.92, 0]]),
      qTrack('mixamorigSpine1', [0, 1, 2], [[0.03, 0, 0], [0.06, 0.03, 0], [0.03, 0, 0]]),
      qTrack('mixamorigLeftArm', [0, 1, 2], [[0, 0, 0.12], [0.05, 0, 0.16], [0, 0, 0.12]]),
      qTrack('mixamorigRightArm', [0, 1, 2], [[0, 0, -0.12], [0.05, 0, -0.16], [0, 0, -0.12]]),
    ]),
    new THREE.AnimationClip('Walk', 1.0, [
      pTrack('mixamorigHips', [0, 0.25, 0.5, 0.75, 1.0], [[0, 0.92, 0], [0, 0.96, 0], [0, 0.92, 0], [0, 0.96, 0], [0, 0.92, 0]]),
      qTrack('mixamorigLeftUpLeg', [0, 0.5, 1.0], [[0.5, 0, 0], [-0.5, 0, 0], [0.5, 0, 0]]),
      qTrack('mixamorigRightUpLeg', [0, 0.5, 1.0], [[-0.5, 0, 0], [0.5, 0, 0], [-0.5, 0, 0]]),
      qTrack('mixamorigLeftLeg', [0, 0.25, 0.5, 0.75, 1.0], [[0.15, 0, 0], [0.45, 0, 0], [0.1, 0, 0], [0.05, 0, 0], [0.15, 0, 0]]),
      qTrack('mixamorigRightLeg', [0, 0.25, 0.5, 0.75, 1.0], [[0.1, 0, 0], [0.05, 0, 0], [0.15, 0, 0], [0.45, 0, 0], [0.1, 0, 0]]),
      qTrack('mixamorigLeftArm', [0, 0.5, 1.0], [[-0.45, 0, 0.1], [0.45, 0, 0.1], [-0.45, 0, 0.1]]),
      qTrack('mixamorigRightArm', [0, 0.5, 1.0], [[0.45, 0, -0.1], [-0.45, 0, -0.1], [0.45, 0, -0.1]]),
    ]),
    new THREE.AnimationClip('Sit_Eat', 1.6, [
      pTrack('mixamorigHips', [0, 0.8, 1.6], [[0, 0.58, 0], [0, 0.57, 0], [0, 0.58, 0]]),
      qTrack('mixamorigLeftUpLeg', [0, 1.6], [[-1.35, 0.1, 0], [-1.35, 0.1, 0]]),
      qTrack('mixamorigRightUpLeg', [0, 1.6], [[-1.35, -0.1, 0], [-1.35, -0.1, 0]]),
      qTrack('mixamorigLeftLeg', [0, 1.6], [[1.35, 0, 0], [1.35, 0, 0]]),
      qTrack('mixamorigRightLeg', [0, 1.6], [[1.35, 0, 0], [1.35, 0, 0]]),
      qTrack('mixamorigSpine1', [0, 0.8, 1.6], [[0.15, 0, 0], [0.28, 0, 0], [0.15, 0, 0]]),
      qTrack('mixamorigRightArm', [0, 0.4, 0.8, 1.2, 1.6], [[-0.6, 0, -0.1], [-1.05, 0.25, -0.05], [-0.55, 0, -0.1], [-1.05, 0.25, -0.05], [-0.6, 0, -0.1]]),
      qTrack('mixamorigRightForeArm', [0, 0.4, 0.8, 1.2, 1.6], [[-0.4, 0, 0], [-1.1, 0, 0], [-0.4, 0, 0], [-1.1, 0, 0], [-0.4, 0, 0]]),
      qTrack('mixamorigLeftArm', [0, 1.6], [[-0.75, 0, 0.2], [-0.75, 0, 0.2]]),
    ]),
    new THREE.AnimationClip('Cook_WokToss', 1.2, [
      pTrack('mixamorigHips', [0, 0.3, 0.6, 0.9, 1.2], [[0, 0.92, 0], [0, 0.88, 0], [0, 0.95, 0], [0, 0.90, 0], [0, 0.92, 0]]),
      qTrack('mixamorigSpine1', [0, 0.3, 0.6, 1.2], [[0.12, -0.08, 0], [0.22, 0.06, 0], [-0.04, 0.08, 0], [0.12, -0.08, 0]]),
      qTrack('mixamorigRightArm', [0, 0.3, 0.6, 0.9, 1.2], [[-0.7, 0, -0.18], [-0.4, 0.1, -0.1], [-1.35, -0.1, -0.1], [-0.8, 0, -0.12], [-0.7, 0, -0.18]]),
      qTrack('mixamorigRightForeArm', [0, 0.3, 0.6, 1.2], [[-0.6, 0, 0], [-0.3, 0, 0], [-1.1, 0, 0], [-0.6, 0, 0]]),
      qTrack('mixamorigLeftArm', [0, 0.3, 0.6, 1.2], [[-0.65, 0, 0.15], [-0.45, 0, 0.1], [-1.05, 0, 0.12], [-0.65, 0, 0.15]]),
    ]),
    new THREE.AnimationClip('React_Cheer', 1.4, [
      pTrack('mixamorigHips', [0, 0.35, 0.7, 1.05, 1.4], [[0, 0.92, 0], [0, 1.06, 0], [0, 0.92, 0], [0, 1.06, 0], [0, 0.92, 0]]),
      qTrack('mixamorigLeftArm', [0, 0.7, 1.4], [[-2.5, 0, 0.35], [-2.2, 0, 0.25], [-2.5, 0, 0.35]]),
      qTrack('mixamorigRightArm', [0, 0.7, 1.4], [[-2.5, 0, -0.35], [-2.2, 0, -0.25], [-2.5, 0, -0.35]]),
      qTrack('mixamorigHead', [0, 0.7, 1.4], [[-0.12, 0, 0], [0.05, 0.15, 0], [-0.12, 0, 0]]),
    ]),
    new THREE.AnimationClip('TakePhoto', 1.8, [
      pTrack('mixamorigHips', [0, 0.9, 1.8], [[0, 0.92, 0], [0, 0.90, 0], [0, 0.92, 0]]),
      qTrack('mixamorigSpine1', [0, 0.9, 1.8], [[0.08, 0, 0], [0.16, 0.08, 0], [0.08, 0, 0]]),
      qTrack('mixamorigRightArm', [0, 0.4, 1.2, 1.8], [[-0.3, 0, -0.1], [-1.35, 0.2, -0.15], [-1.35, 0.2, -0.15], [-0.3, 0, -0.1]]),
      qTrack('mixamorigLeftArm', [0, 0.4, 1.2, 1.8], [[-0.3, 0, 0.1], [-1.15, -0.2, 0.15], [-1.15, -0.2, 0.15], [-0.3, 0, 0.1]]),
      qTrack('mixamorigHead', [0, 0.9, 1.8], [[0, 0, 0], [0.12, -0.05, 0], [0, 0, 0]]),
    ]),
  ];

  return { scene: root, animations: clips };
}

function countTriangles(obj) {
  let tris = 0;
  obj.traverse((child) => {
    if (child.isMesh && child.geometry) {
      const geo = child.geometry;
      tris += geo.index ? geo.index.count / 3 : (geo.attributes.position?.count ?? 0) / 3;
    }
  });
  return Math.round(tris);
}

const exporter = new GLTFExporter();
async function exportGlb(object, outPath, animations = []) {
  const result = await exporter.parseAsync(object, {
    binary: true,
    animations,
  });
  const buf = Buffer.from(result);
  // Check GLB magic bytes "glTF" (0x46546c67 little-endian)
  const magic = buf.toString('ascii', 0, 4);
  if (magic !== 'glTF') {
    throw new Error(`Invalid GLB magic header "${magic}" for ${outPath}`);
  }
  await fs.writeFile(outPath, buf);
  const tris = countTriangles(object);
  console.log(`  -> ${path.relative(ROOT, outPath)} | ${(buf.length / 1024).toFixed(1)} KB | ${tris} tris | ${animations.length} clips`);
  return { file: path.relative(ROOT, outPath), kb: +(buf.length / 1024).toFixed(1), tris, clips: animations.length };
}

async function main() {
  const mats = createMats();
  const report = [];

  console.log('[PROPS] Exporting sculpted beveled hero props...');
  report.push(await exportGlb(buildWokStall(mats), path.join(PROPS_DIR, 'wok_stall.glb')));
  report.push(await exportGlb(buildDrinkBar(mats), path.join(PROPS_DIR, 'drink_bar.glb')));
  report.push(await exportGlb(buildLanternArch(mats), path.join(PROPS_DIR, 'lantern_arch.glb')));
  report.push(await exportGlb(buildScooterPad(mats), path.join(PROPS_DIR, 'scooter_pad.glb')));
  report.push(await exportGlb(buildAutoMixer(mats), path.join(PROPS_DIR, 'auto_mixer.glb')));
  report.push(await exportGlb(buildDeliveryScooter(mats), path.join(PROPS_DIR, 'delivery_scooter.glb')));
  report.push(await exportGlb(buildMidnightVan(mats), path.join(PROPS_DIR, 'midnight_van.glb')));
  report.push(await exportGlb(buildLanternProp(mats), path.join(PROPS_DIR, 'paper_lantern.glb')));
  report.push(await exportGlb(buildBowlProp(mats), path.join(PROPS_DIR, 'ramen_bowl.glb')));

  console.log('[CHARS] Exporting Mixamo-bone-named rigged animated characters...');
  const chars = [
    { name: 'chef', role: 'chef', coat: 0x22262e, pants: 0x17191f, skin: 0xd9a882, accent: 0x9c2c24, hair: 0x1a1715 },
    { name: 'customer_a', role: 'customer', coat: 0x233852, pants: 0x1b1e24, skin: 0xe0b48d, accent: 0xeab308, hair: 0x261d17 },
    { name: 'customer_b', role: 'customer', coat: 0x3b4d38, pants: 0x2a2420, skin: 0xd29c72, accent: 0xd97706, hair: 0x181513 },
    { name: 'customer_c', role: 'customer', coat: 0x5c2432, pants: 0x1f2229, skin: 0xe5bc98, accent: 0x38bdf8, hair: 0x2e2119 },
    { name: 'vip_critic', role: 'vip', coat: 0x2b2d34, pants: 0x18191e, skin: 0xdfb28b, accent: 0xc084fc, hair: 0x1e1a18 },
    { name: 'courier', role: 'courier', coat: 0xd17e2c, pants: 0x1a1d24, skin: 0xd4a17b, accent: 0xfacc15, hair: 0x171514 },
  ];
  for (const cfg of chars) {
    const { scene, animations } = buildCharacter(mats, cfg);
    report.push(await exportGlb(scene, path.join(CHARS_DIR, `${cfg.name}.glb`), animations));
  }

  // Append summary to ASSETS_LOG.md
  const logAppend = [
    '',
    '## Phase 2 Asset Build Summary',
    '- Downloaded Poly Haven CC0 HDRI (`shanghai_bund_1k.hdr`), 4 PBR 1K texture sets (`asphalt_06`, `brick_4`, `weathered_brown_planks`, `corrugated_iron_02`), and 4 CC0 glTF prop bundles (`bar_chair_round_01`, `Lantern_01`, `ceramic_pot`, `Barrel_01`).',
    '- Generated 9 beveled, multi-material-zone hero props + 6 Mixamo-bone-named rigged animated character GLBs (`Idle`, `Walk`, `Sit_Eat`, `Cook_WokToss`, `React_Cheer`, `TakePhoto`) verified with `glTF` binary magic headers:',
    '',
    '| GLB File | Size (KB) | Triangles | Clips |',
    '|---|---|---|---|',
    ...report.map((r) => `| \`${r.file}\` | ${r.kb} | ${r.tris} | ${r.clips} |`),
    '',
  ].join('\n');
  const existingLog = await fs.readFile(path.join(ROOT, 'ASSETS_LOG.md'), 'utf8');
  if (!existingLog.includes('## Phase 2 Asset Build Summary')) {
    await fs.writeFile(path.join(ROOT, 'ASSETS_LOG.md'), existingLog + logAppend);
  }
  console.log(`\nSuccessfully built ${report.length} GLB assets!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

# Midnight Wok — Asset & Tooling Log

## Phase 0 Discovery
- **Poly Haven API (`api.polyhaven.com` / `dl.polyhaven.org`):** Reachable with custom `User-Agent` header. Will download CC0 night HDRI (`shanghai_bund_1k.hdr`), 4 PBR 1K texture sets (asphalt, brick, wood, corrugated metal), and verified CC0 GLTF street props in Phase 2.
- **Poly Pizza API (`api.poly.pizza`):** Returned `HTTP 401` (requires API key). Automated fallback active: build sculpted multi-zone beveled hero props via Node `three@0.175.0` `GLTFExporter`.
- **Sketchfab:** Unattended CLI access requires auth token / rate-limited API. Automated fallback active: Poly Haven CC0 + custom procedural GLB hero props.
- **Mixamo:** Web login required; headless download blocked. Automated fallback + GitHub research:
  - Discovered open-source GitHub references:
    - `EL4CTEO/blender-skills` (requires local Blender, not installed in VM)
    - `dcc-mcp/dcc-mcp-blender` (requires local Blender MCP)
    - `brunoimbrizi/tutorial-threejs-mixamo` (Mixamo bone naming & Three.js `AnimationMixer` workflow reference)
    - `Alex-DG/threejs-character-controls` (`AnimationMixer` crossfade state controller reference)
  - Phase 2 will generate Mixamo-bone-named (`mixamorigHips`, `mixamorigSpine`, `mixamorigRightArm`, etc.) articulated rigged `.glb` characters with 6 embedded `AnimationClip`s (`Idle`, `Walk`, `Sit_Eat`, `Cook_WokToss`, `React_Cheer`, `TakePhoto`) so any drop-in Mixamo `.glb` can swap straight into `AnimationMixer` without code changes.

## Phase 2 Asset Build Summary
- Downloaded Poly Haven CC0 HDRI (`shanghai_bund_1k.hdr`), 4 PBR 1K texture sets (`asphalt_06`, `brick_4`, `weathered_brown_planks`, `corrugated_iron_02`), and 4 CC0 glTF prop bundles (`bar_chair_round_01`, `Lantern_01`, `ceramic_pot`, `Barrel_01`).
- Generated 9 beveled, multi-material-zone hero props + 6 Mixamo-bone-named rigged animated character GLBs (`Idle`, `Walk`, `Sit_Eat`, `Cook_WokToss`, `React_Cheer`, `TakePhoto`) verified with `glTF` binary magic headers:

| GLB File | Size (KB) | Triangles | Clips |
|---|---|---|---|
| `public/assets/models/props/wok_stall.glb` | 381.5 | 6040 | 0 |
| `public/assets/models/props/drink_bar.glb` | 55.9 | 548 | 0 |
| `public/assets/models/props/lantern_arch.glb` | 112.1 | 2328 | 0 |
| `public/assets/models/props/scooter_pad.glb` | 45.2 | 392 | 0 |
| `public/assets/models/props/auto_mixer.glb` | 70.1 | 1128 | 0 |
| `public/assets/models/props/delivery_scooter.glb` | 53.7 | 560 | 0 |
| `public/assets/models/props/midnight_van.glb` | 101 | 1072 | 0 |
| `public/assets/models/props/paper_lantern.glb` | 25.1 | 656 | 0 |
| `public/assets/models/props/ramen_bowl.glb` | 24.5 | 452 | 0 |
| `public/assets/models/characters/chef.glb` | 118.3 | 1878 | 6 |
| `public/assets/models/characters/customer_a.glb` | 96.7 | 1364 | 6 |
| `public/assets/models/characters/customer_b.glb` | 96.7 | 1364 | 6 |
| `public/assets/models/characters/customer_c.glb` | 96.7 | 1364 | 6 |
| `public/assets/models/characters/vip_critic.glb` | 115.4 | 1536 | 6 |
| `public/assets/models/characters/courier.glb` | 116.2 | 1948 | 6 |

## v2.0 Blender 4.0.2 & Poly Haven `hidden_alley` Overhaul
Following `Mitadru17/browser-game-skills` (`release/v2.0.0`), replaced the initial Three.js primitive blocks with sculpted Blender 4.0.2 GLBs, custom generated textures, and real Poly Haven CC0 photogrammetry props:

- **Tooling Note:** Installed Blender `4.0.2` headless in the VM (with `numpy==1.26.4` in `/home/antigravity/.config/blender/4.0/scripts/addons/modules` for `io_scene_gltf2`). Local PC Godot Editor and `mable.gg/mcp` are not reachable inside this isolated remote Linux VM, so the web Three.js/R3F build was upgraded directly with real 3D GLBs and GLSL shaders.
- **Custom Textures (`public/assets/textures/custom/`):** `noren_indigo.png` (1024×512), `lantern_washi.png` (1024×512), `ramen_top_texture.png` (512×512), `izakaya_window.png` (512×512), `alley_sign_sheet.png` (1024×1024) + sliced 512×512 lightbox signs (`sign_ramen.jpg`, `sign_yakitori.jpg`, `sign_dumpling.jpg`, `sign_boba.jpg`).
- **16 New Poly Haven CC0 1K glTF Models (`CREDITS.md`):** `exterior_aircon_unit`, `rollershutter_door`, `rollershutter_window_01`, `metal_trash_can`, `water_manhole_cover`, `utility_box_01`, `street_lamp_01`, `industrial_wall_lamp`, `modular_metal_gutter`, `chinese_stool`, `brass_pan_01`, `pot_enamel_01`, `plastic_crate_01`, `small_lpg_tank`, `standing_chalkboard_01`, `barrel_stove`.
- **Re-sculpted Blender 4.0.2 Props (`scripts/blender_props.py` + `scripts/optimize-props.py`, grounded `min.y = 0`, Cycles-inspected):**
  Static mesh sub-objects were merged (`540 → 99` primitives) with normalized `UVMap` channels and `paper_lantern.glb` decimated (`ratio=0.38`) since 12 instances hang overhead.

| GLB File | Size (KB) | Triangles | Prims | Embedded Imgs |
|---|---|---|---|---|
| `public/assets/models/props/wok_stall.glb` | 869.7 | 12,826 | 23 (was 182) | 4 |
| `public/assets/models/props/drink_bar.glb` | 288.7 | 6,914 | 17 (was 62) | 0 |
| `public/assets/models/props/lantern_arch.glb` | 483.6 | 10,202 | 7 (was 45) | 2 |
| `public/assets/models/props/scooter_pad.glb` | 120.7 | 2,492 | 8 (was 23) | 0 |
| `public/assets/models/props/auto_mixer.glb` | 189.5 | 6,024 | 10 (was 46) | 0 |
| `public/assets/models/props/delivery_scooter.glb` | 204.4 | 5,778 | 10 (was 46) | 0 |
| `public/assets/models/props/midnight_van.glb` | 483.1 | 12,050 | 15 (was 119) | 0 |
| `public/assets/models/props/paper_lantern.glb` | 133.0 | 941 (was 2,478) | 4 (was 9) | 1 |
| `public/assets/models/props/ramen_bowl.glb` | 131.1 | 1,346 | 5 (was 8) | 1 |

- **Poly Haven GLB Decimation (`scripts/optimize-polyhaven.py`):** Decimated & packed the **15 mounted** Poly Haven CC0 props into single-file 512px JPEG `.glb`s (`28,594` tris total, `3.84 MB` total — down from `~160k` tris & multi-file `.gltf`/`.bin` bundles) and pruned 5 unmounted directories (`bar_chair_round_01`, `Lantern_01`, `modular_metal_gutter`, `brass_pan_01`, `pot_enamel_01`). Production `dist/` shrunk from **`71 MB` → `25 MB`**.
- **Runtime Shader & Compositor Optimization:** Loaded `shanghai_bund_1k.hdr` via R3F `useLoader` + synchronous `useLayoutEffect` PMREM assignment to eliminate double shader compilation (`programs: 149 → 56`), shared `IzakayaWindow` geometries across 24 windows, removed `backdrop-filter` blur readbacks over WebGL2, and trimmed non-essential shadow casters (`LightboxSign`, `IzakayaWindow`, locked barricades).

- **Re-sculpted Subsurf Mixamo-Rigged Characters (`scripts/blender_characters.py`, 13/13 bones, 6/6 clips, non-black embedded PBR PNGs, `min.y = 0`, EEVEE-inspected):**

| GLB File | Size (KB) | Triangles | Clips | Non-Black Imgs |
|---|---|---|---|---|
| `public/assets/models/characters/chef.glb` | 631.8 | 9,282 | 6 | 11/11 |
| `public/assets/models/characters/customer_a.glb` | 553.6 | 8,370 | 6 | 8/8 |
| `public/assets/models/characters/customer_b.glb` | 529.8 | 8,530 | 6 | 6/6 |
| `public/assets/models/characters/customer_c.glb` | 580.4 | 8,576 | 6 | 8/8 |
| `public/assets/models/characters/vip_critic.glb` | 571.7 | 8,780 | 6 | 8/8 |
| `public/assets/models/characters/courier.glb` | 573.4 | 8,744 | 6 | 7/7 |

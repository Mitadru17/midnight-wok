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

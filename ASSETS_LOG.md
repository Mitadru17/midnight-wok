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

# Midnight Wok — DEVLOG

## Phase 0 — Workspace Setup & Skill Discovery
- Created project root at `/home/antigravity/midnight-wok` with isolated git repository (`main`).
- Verified toolchain: Node `v22.23.5`, npm `12.2.2`, Python `3.12.16`, Python `playwright 1.65.2` (`/opt/pyenv/shims/playwright`) with Chromium WebGL2 verified via SwiftShader (`--use-gl=angle --use-angle=swiftshader --enable-webgl --ignore-gpu-blocklist`).
- Confirmed no local Blender binary installed in the remote VM; using headless Node `three@0.175.0` `GLTFExporter` asset builder + Poly Haven CC0 downloads.
- **Dependency Compatibility Decision:** Pinned `three@0.175.0` and `@types/three@0.175.0` because `postprocessing@6.39.6` specifies peerDependency `three >=0.168.0 <0.188.0`.
- **Skill Gate:** Reserved `/home/antigravity/upload/72e5c5c6-4c81-4616-bfc8-4612c9b2c2d1/SKILL.md` (`game-visual-polish`) strictly for **Phase 6**. Phases 0–5 build the functional baseline game with zero post-processing/polish shaders.

## Phase 1–4 — Simulation, Assets, Living Alley & Audio UI
- Decoupled all deterministic math into `src/sim/` (`Date.now()` timestamps, 8-hour AFK cap, 20s receipt threshold, 16 order-sensitive Spice Lab ingredients, Mulberry32 seeded matrix shuffle, 12-slot adjacency synergies, 40s VIP Rush state machine with tab-switch auto-freeze & real-dt 1.5s resume countdown, 4 franchise cities).
- Downloaded Poly Haven CC0 HDRI (`shanghai_bund_1k.hdr`), 4 PBR 1K texture sets, and 4 CC0 glTF prop bundles (`scripts/fetch-assets.mjs`). Built 15 binary GLB assets (`scripts/build-assets.mjs`) including 6 Mixamo-bone-named rigged animated characters with 6 embedded `AnimationClip`s each.
- Built procedural Web Audio synthesizer (`src/audio/soundEngine.ts`) requiring zero external audio files.
- Implemented Steam Strip (`D`) mode with `frameloop="demand"`, `dpr={0.75}`, and ~24 FPS `SteamFrameThrottler` invalidation cadence.

## Phase 5 — Core QA Gate (`8af93dc`)
- Caught and fixed VIP Rush resume countdown running slowly on low-FPS software WebGL by draining `resumeCountdownSec` with real elapsed frame delta (capped at `2.0s`) while preserving `0.25s` physics clamping.
- Passed `18/18` Vitest unit tests, `npm run build`, and `7/7` Playwright headless Chromium E2E checks (`scripts/qa-e2e.py`) with zero console/page/WebGL errors before entering Phase 6.

## Phase 6 — `game-visual-polish` Execution Notes
- **GPU Optimization 1 (Texture/Material Caching):** Caching `usePbrTextureSet` repeats globally and sharing upgraded GLB material caches eliminated per-stall texture duplication and shader recompiles across 12 slots.
- **GPU Optimization 2 (Grounded Contact Decals vs `<ContactShadows>`):** Replaced heavy `<ContactShadows>` full-scene bake pass (which stalled SwiftShader compositor >60s) with zero-overhead radial grounded contact shadow decals + screen-space `<N8AO aoSamples={8} denoiseSamples={4} />`.
- **GPU Optimization 3 (Planar Reflection Blur):** Set `MeshReflectorMaterial` `blur={[0, 0]}` (`resolution={256}` High / `192` Med) so Poly Haven asphalt normal/roughness maps break up real mirrored neon/lantern reflections without a heavy 10-pass Kawase blur.
- **Restraint Polish Tuning:** Replaced regular `sin*cos` caustic wave with organic counter-scrolling value-noise FBM filament webs (`alpha <= 0.08`) masked to macro puddle patches, preventing repeating dot-grid artifacts. Added `whitespace-nowrap` to BottomDock buttons.
- **Tooling Fix:** Launched `node node_modules/vite/bin/vite.js preview` directly in `qa-e2e.py` and `polish-capture.py` so `proc.terminate()` cleanly releases ports without orphan child servers.


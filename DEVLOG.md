# Midnight Wok — DEVLOG

## Phase 0 — Workspace Setup & Skill Discovery
- Created project root at `/home/antigravity/midnight-wok` with isolated git repository (`main`).
- Verified toolchain: Node `v22.23.5`, npm `12.2.2`, Python `3.12.16`, Python `playwright 1.65.2` (`/opt/pyenv/shims/playwright`) with Chromium WebGL2 verified via SwiftShader (`--use-gl=angle --use-angle=swiftshader --enable-webgl --ignore-gpu-blocklist`).
- Confirmed no local Blender binary installed in the remote VM; using headless Node `three@0.175.0` `GLTFExporter` asset builder + Poly Haven CC0 downloads.
- **Dependency Compatibility Decision:** Pinned `three@0.175.0` and `@types/three@0.175.0` because `postprocessing@6.39.6` specifies peerDependency `three >=0.168.0 <0.188.0`.
- **Skill Gate:** Reserved `/home/antigravity/upload/72e5c5c6-4c81-4616-bfc8-4612c9b2c2d1/SKILL.md` (`game-visual-polish`) strictly for **Phase 6**. Phases 0–5 build the functional baseline game with zero post-processing/polish shaders.

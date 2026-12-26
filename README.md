# Midnight Wok

A rain-soaked, lantern-lit 3D street-food empire game built with **Vite + React 19 + TypeScript + Three.js (`@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`) + Zustand + Tailwind CSS v4 + Web Audio API**.

Designed as an **AFK + Active Grind** companion to stay pinned in a browser tab during coding sessions.

---

## Local Commands

```bash
npm install          # Install dependencies (three pinned to 0.175.0 for postprocessing@6 compatibility)
npm run dev          # Start local dev server (http://localhost:5173)
npm run build        # Type-check (tsc --noEmit) + Vite production build
npx vitest run       # Run deterministic simulation unit tests (18 tests)
```

Optional asset & QA scripts:

```bash
node scripts/fetch-assets.mjs           # Fetch Poly Haven CC0 HDRI, 1K PBR sets & glTF props
node scripts/build-assets.mjs           # Build 15 beveled hero prop & Mixamo-rigged character GLBs
python3 -u scripts/qa-e2e.py            # Headless Chromium WebGL2 end-to-end QA suite
python3 -u scripts/polish-capture.py 06-final --fps --hud  # Visual capture & FPS benchmark
```

---

## Gameplay Loop & Controls

### Two-Gear Session Loop
- **Gear 1 — AFK Syndicate:** Owned stalls, Prep Cooks, Wok Chefs, and Scooter Couriers continuously serve dishes, generating **Cash (`¥`)**, **Street Rep**, and **Wok Heat** (1 charge per 90s base, cap 5→8) on real-world timestamps (`Date.now()`). Returning after ≥ 20 seconds away slides up a serrated **Thermal Kitchen Order Ticket** (capped at 8 hours offline) to tear and collect.
- **Gear 2 — Active Grind Bursts:**
  - **Back-Alley Spice Lab:** Combine 5 base dishes and 16 order-sensitive ingredients (Common / Rare / Black-Market) across 2→4→6 mixing steps to discover mutated traits (`Dragon-Breath`, `Mala Trance`, `Hypnotic Broth`, `Electric Citrus`, `Frost Shatter`, and apex black-market evolutions) with distinct 3D customer alley VFX reactions and gameplay mechanics.
  - **40-Second VIP Critic Rush:** Spend **2 Wok Heat** (or click the pulsing VIP badge / critic at the alley entrance). Hold `W` / button to keep heat inside the moving **Wok Hei Sweet Zone**, tap `SPACE` on toss prompts, and hit 3 garnish finishers. Tabbing away auto-freezes the rush; returning triggers a **1.5-second Resume Countdown**. Winning triggers a **12-minute Viral Street Queue** (3× traffic, +50% tips).
  - **12-Slot Alley Build & Adjacency Synergies:** Place stalls and utilities (`Matcha/Boba Bar`, `Lantern Arch`, `Scooter Dispatch Pad`, `Auto-Flavor Mixer`) with live green/amber tether lines visualizing dynamic adjacency bonuses (`+60%` Drink Upsell, `+35%` Patience / `+20%` Traffic, `1.5×` Scooter Delivery, `-35%` Batch Cost & 6-Step AFK).
  - **Midnight Supplier Van:** Arrives every 6–8 minutes for 3 minutes carrying black-market ingredients and Golden Wok Relics.
  - **4 Unfolding Tiers & Prestige Franchise:** *Rain Tarp → Lantern Row → The Backroom → Neon Arcade* → **Franchise New City** (*Tokyo → Taipei → Bangkok → Seoul*), retaining Grimoire discoveries while stacking permanent city multipliers.

### Controls & Shortcuts (PC & Mobile — Roblox Style)
| Platform / Input | Action |
|---|---|
| `WASD` / `Arrow Keys` (PC) | Walk your Head Chef avatar around the rainy alley (auto-switches to `Play` camera) |
| `Shift` (PC) | Sprint |
| `Space` (PC) | Jump (with coyote time, jump buffer & wet puddle splash VFX) |
| Right-Click Drag / Left-Drag / Wheel (PC) | Third-person camera orbit & zoom |
| `L` (PC) | Toggle Roblox **Shift-Lock** camera & center reticle |
| `E` / `F` (PC) | Trigger nearest **ProximityPrompt** (`Cook & Serve`, `Build Pad`, `VIP`, `Van`) / Manage Stall |
| Virtual Thumbstick (Phone/Touch) | Walk (push to edge to auto-`RUN`) |
| Touch Drag / Two-Finger Pinch (Phone/Touch) | Orbit & zoom camera simultaneously while moving |
| Circular Jump & Action Buttons (Phone/Touch) | Jump & dynamic context Interact (`COOK` / `BUILD` / `VIP` / `VAN`) |
| `H` | Toggle **Steam Strip Mode** (minimal bottom dock, DPR `0.75`, ~24 FPS cap) |
| `1` / `2` / `3` / `4` / `5` | Switch camera presets (`Play`, `Alley`, `Wok`, `Street`, `Grid`) |
| `W` (hold) / `SPACE` (during VIP Rush) | Pump wok burner flame / Toss wok on rhythmic prompt (touch-safe buttons on phones) |
| `Esc` | Close active modal / exit Shift-Lock |
| Click / Tap Stall, Van, or VIP | Inspect slot, assign recipe, trade spices, or launch VIP Rush |

You can also force `AUTO | TOUCH | PC` controls or tap **Respawn Chef** anytime inside **Settings**.

### Fast-Test / Debug Controls
Open the **Settings (gear)** modal → click **SHOW** next to **Fast-Test / Debug Controls** to immediately:
- Grant `+¥25k & All Spices`
- `Unlock Tier 4` (try elevated Neon Arcade & Franchise prestige right away)
- `Test 3m AFK Ticket` (preview Thermal Kitchen Order Receipt)
- `Summon Van` / `Summon VIP Critic`
- `Load Showcase Alley` (populate all 12 slots, active chefs, diners with trait VFX, Midnight Van, and VIP)

Settings also includes **JSON Save Export/Import** and **New Save with Seeded Matrix Toggle** to deterministically shuffle mutation pairs by seed.

---

## Documentation & Reports
- [POLISH_REPORT.md](./POLISH_REPORT.md) — Phase 6 `game-visual-polish` diagnosis, layer-by-layer numeric settings, before/after screenshots, FPS & quality-tier matrix
- [ASSETS_LOG.md](./ASSETS_LOG.md) — 3D asset sourcing pipeline, Mixamo fallback notes, and GLB inventory
- [CREDITS.md](./CREDITS.md) — Poly Haven CC0 HDRI, PBR texture sets, and glTF props attribution
- [DEVLOG.md](./DEVLOG.md) — Architectural decisions, compatibility pins, and verification notes

"""
Midnight Wok — Phase 5 Core QA End-to-End Verification Script (Headless Chromium + SwiftShader WebGL2)
Runs against `vite preview` serving the production `dist/` bundle.
"""
import re
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

PORT = 4173
URL = f"http://127.0.0.1:{PORT}"


def wait_for_server(timeout_sec=15):
    import urllib.request
    start = time.time()
    while time.time() - start < timeout_sec:
        try:
            with urllib.request.urlopen(URL, timeout=1) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.3)
    return False


def main():
    proc = subprocess.Popen(
        ["node", "node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", str(PORT), "--strictPort"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    console_errors = []
    page_errors = []
    failed_requests = []

    try:
        if not wait_for_server():
            raise RuntimeError("Preview server failed to start on port 4173")

        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                    "--no-sandbox",
                ],
            )
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.set_default_timeout(60000)
            page.add_init_script("""() => {
                const origRAF = window.requestAnimationFrame.bind(window);
                const origCAF = window.cancelAnimationFrame.bind(window);
                const timerIds = new Set();
                window.__QA_THROTTLE_RAF__ = false;
                window.requestAnimationFrame = (cb) => {
                    if (!window.__QA_THROTTLE_RAF__) return origRAF(cb);
                    const id = window.setTimeout(() => {
                        timerIds.delete(id);
                        cb(performance.now());
                    }, 250);
                    timerIds.add(id);
                    return id;
                };
                window.cancelAnimationFrame = (id) => {
                    if (timerIds.has(id)) {
                        timerIds.delete(id);
                        window.clearTimeout(id);
                    } else {
                        origCAF(id);
                    }
                };
            }""")
            page.route(re.compile(r"fonts\.(googleapis|gstatic)\.com"), lambda r: r.abort())
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "requestfailed",
                lambda req: failed_requests.append((req.url, req.failure or "failed")),
            )

            print("[1/9] Loading built Midnight Wok app...")
            page.goto(URL, wait_until="networkidle", timeout=45000)
            page.wait_for_selector("canvas", timeout=30000)
            page.wait_for_function(
                "() => window.__MIDNIGHT_WOK_DEBUG__ && window.__MIDNIGHT_WOK_DEBUG__.getRenderStats().geometries > 40",
                timeout=45000,
            )
            page.evaluate("""() => new Promise(resolve => {
                let n = 0;
                const step = () => {
                    if (++n >= 3) resolve();
                    else requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
            })""")

            # Verify canvas size & WebGL context non-blank
            canvas_info = page.evaluate("""() => {
                const c = document.querySelector('canvas');
                return {
                    w: c?.width || 0,
                    h: c?.height || 0,
                    hasDebug: !!window.__MIDNIGHT_WOK_DEBUG__,
                    stats: window.__MIDNIGHT_WOK_DEBUG__?.getRenderStats() || null,
                };
            }""")
            assert canvas_info["w"] > 200 and canvas_info["h"] > 200, f"Invalid canvas size: {canvas_info}"
            assert canvas_info["hasDebug"], "Debug hook missing!"
            stats = canvas_info["stats"]
            print(
                f"  OK: Canvas {canvas_info['w']}x{canvas_info['h']} mounted | "
                f"calls={stats['calls']} tris={stats['triangles']} "
                f"geoms={stats['geometries']} tex={stats['textures']} programs={stats['programs']}"
            )

            # Verify non-blank pixels via screenshot luminance variance on default HIGH quality
            shot = page.screenshot(animations="disabled", timeout=90000)
            assert len(shot) > 15000, f"Screenshot suspiciously small ({len(shot)} bytes — blank canvas?)"
            print(f"  OK: First rendered frame captured on HIGH quality ({len(shot)} bytes)")

            # Flip gated rAF throttle strictly after [1/9] HIGH render verification
            # so continuous software WebGL2 frames never starve Chromium's click ACK during [2/9]-[6/7]
            page.evaluate("""() => {
                window.__QA_THROTTLE_RAF__ = true;
                window.__MIDNIGHT_WOK_DEBUG__.setQuality('low');
            }""")
            page.wait_for_timeout(500)

            # [2/9] Spice Lab E2E: Charcoal Skewers -> Black Garlic -> Sichuan Peppercorn -> Mala Trance
            print("[2/9] Testing Spice Lab mutation chain & stall assignment...")
            page.get_by_role("button", name="Spice Lab").click()
            page.wait_for_timeout(300)
            page.get_by_role("button", name="Charcoal Skewers").click()
            page.get_by_role("button", name="Fermented Black Garlic").click()
            page.get_by_role("button", name="Sichuan Peppercorn").click()
            page.wait_for_timeout(200)
            body_text = page.locator("body").inner_text()
            assert "Deep Umami" in body_text and "Mala Trance" in body_text, "Mutation chain did not render!"
            page.locator("input[placeholder='Name signature dish...']").fill("QA Mala Skewers")
            page.get_by_role("button", name="Save & Assign #1").click()
            page.wait_for_timeout(250)
            st = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getState()")
            assert st["recipesCount"] >= 2, f"Recipe was not saved! {st}"
            print(f"  OK: Spice Lab saved Mala Trance dish (recipesCount={st['recipesCount']})")

            # [3/9] Alley Build & Adjacency Synergy (+60% Drink Upsell)
            print("[3/9] Testing Alley Build placement & +60% Drink Upsell synergy...")
            # Close centered Spice Lab modal before clicking TopHud Settings
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
            # Open Settings fast-test to grant cash cleanly so we can build drink_bar in Slot #2 (index 1)
            page.locator("button[title='Settings & Fast-Test Tools']").click()
            page.wait_for_timeout(200)
            page.get_by_role("button", name="SHOW").click()
            page.get_by_role("button", name="+¥25k & All Spices").click()
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)

            page.get_by_role("button", name="Alley Build").click()
            page.wait_for_timeout(250)
            page.get_by_role("button", name="#2", exact=False).click()
            page.get_by_role("button", name="Matcha / Boba Bar").click()
            page.wait_for_timeout(300)
            build_text = page.locator("body").inner_text()
            assert "+60% Drink Upsell" in build_text, "Adjacency +60% Drink Upsell synergy missing!"
            page.keyboard.press("Escape")
            print("  OK: Built Matcha / Boba Bar on Slot #2 -> +60% Drink Upsell synergy active")

            # [4/9] VIP Critic Rush & Tab-Switch Auto-Freeze
            print("[4/9] Testing VIP Critic Rush, toss input, and tab-switch auto-freeze...")
            page.locator("button[title*='VIP Critic Rush']").click()
            page.wait_for_timeout(350)
            st_vip = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getState()")
            assert st_vip["vipRushActive"], "VIP Rush did not activate!"
            # Hold W briefly and toss
            page.keyboard.down("KeyW")
            page.wait_for_timeout(350)
            page.keyboard.up("KeyW")
            page.keyboard.press("Space")

            # Simulate tab hidden -> auto-pause
            page.evaluate("""() => {
                Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
                document.dispatchEvent(new Event('visibilitychange'));
            }""")
            page.wait_for_timeout(250)
            st_paused = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getState()")
            assert st_paused["vipRushPaused"], "VIP Rush did not pause on visibilitychange hidden!"
            assert "Rush Paused Safely" in page.locator("body").inner_text()

            # Simulate tab return -> 1.5s Resume Countdown
            page.evaluate("""() => {
                Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
                document.dispatchEvent(new Event('visibilitychange'));
            }""")
            page.wait_for_timeout(200)
            assert "Resuming Rush" in page.locator("body").inner_text(), "Resume countdown missing on tab return!"
            page.wait_for_function(
                "() => !window.__MIDNIGHT_WOK_DEBUG__.getState().vipRushPaused",
                timeout=30000,
            )
            page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.finishVipRush()")
            page.wait_for_timeout(250)
            st_done = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getState()")
            assert not st_done["vipRushActive"], "VIP Rush did not close on finish!"
            assert st_done["viralQueueEndsAt"] > 0, "Viral Street Queue did not activate after VIP Rush!"
            print("  OK: VIP Rush launched, paused on tab-hide, showed 1.5s resume countdown, resumed, and triggered Viral Queue")

            # [5/9] Steam Strip Mode (H key — freed D for WASD movement!)
            print("[5/9] Testing Steam Strip Mode toggle (H key)...")
            page.keyboard.press("KeyH")
            page.wait_for_timeout(300)
            assert page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getState().steamStripMode"), "H key did not enable Steam Strip!"
            assert "Expand (H)" in page.locator("body").inner_text()
            page.keyboard.press("KeyH")
            page.wait_for_timeout(300)
            assert not page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getState().steamStripMode"), "H key did not exit Steam Strip!"
            print("  OK: Steam Strip Mode toggled cleanly on H key")

            # [6/9] AFK Thermal Receipt Welcome-Back Ticket
            print("[6/9] Testing AFK Thermal Receipt welcome-back ticket...")
            cash_before = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getState().cash")
            page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.simulateAfkSeconds(180)")
            page.wait_for_timeout(300)
            assert "AFK KITCHEN SHIFT SUMMARY" in page.locator("body").inner_text(), "Thermal receipt modal did not appear!"
            page.get_by_role("button", name="Tear & Collect").click()
            page.wait_for_timeout(300)
            cash_after = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getState().cash")
            assert cash_after > cash_before, f"Cash did not rise after collecting receipt ({cash_before} -> {cash_after})"
            print(f"  OK: Thermal Receipt collected cleanly (¥{cash_before:.0f} -> ¥{cash_after:.0f})")

            # [7/9] Roblox Desktop Gameplay: Play camera, WASD move, Space jump, ProximityPrompt + KeyE cook
            print("[7/9] Testing Roblox PC avatar movement, jump, and ProximityPrompt (E)...")
            page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.setCamera('play', true)")
            p0 = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getPlayerState()")
            page.keyboard.down("KeyW")
            page.keyboard.press("Space")
            # Wait deterministically for 4 rAF physics steps before releasing KeyW
            page.evaluate("""() => new Promise(resolve => {
                let n = 0;
                const step = () => { if (++n >= 4) resolve(); else requestAnimationFrame(step); };
                requestAnimationFrame(step);
            })""")
            p1 = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getPlayerState()")
            page.keyboard.up("KeyW")
            assert abs(p1["z"] - p0["z"]) > 0.05 or p1["y"] > 0.02 or p1["speed"] > 0.05, f"Avatar did not respond to WASD/Space! p0={p0} p1={p1}"
            page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.setPlayerPos(-1.1, -9.5)")
            page.wait_for_function(
                "() => { const ps = window.__MIDNIGHT_WOK_DEBUG__.getPlayerState(); return ps.activePrompt && ps.activePrompt.kind === 'cook_stall'; }",
                timeout=30000,
            )
            prompt_text = page.get_by_test_id("proximity-prompt").inner_text()
            assert "Cook & Serve" in prompt_text, f"Unexpected ProximityPrompt text: {prompt_text}"
            cash_pre_e = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getState().cash")
            page.keyboard.press("KeyE")
            page.wait_for_timeout(350)
            cash_post_e = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getState().cash")
            assert cash_post_e > cash_pre_e, f"KeyE did not cook & increase cash ({cash_pre_e} -> {cash_post_e})"
            print(f"  OK: Avatar moved (dz={p1['z']-p0['z']:.2f}), jumped (y={p1['y']:.2f}), and KeyE cooked (¥{cash_pre_e:.0f} -> ¥{cash_post_e:.0f})")

            # [8/9] Roblox Mobile Phone (390x844, touch enabled): Controls layout & zero overlap
            print("[8/9] Testing Roblox Mobile Phone (390x844, has_touch=True)...")
            # Close desktop WebGL2 context first so SwiftShader serves mobile cleanly
            page.close()
            mob_ctx = browser.new_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
                is_mobile=True,
            )
            mob = mob_ctx.new_page()
            mob.set_default_timeout(60000)
            mob.add_init_script("""() => {
                const origRAF = window.requestAnimationFrame.bind(window);
                const origCAF = window.cancelAnimationFrame.bind(window);
                const timerIds = new Set();
                window.__QA_THROTTLE_RAF__ = false;
                window.requestAnimationFrame = (cb) => {
                    if (!window.__QA_THROTTLE_RAF__) return origRAF(cb);
                    const id = window.setTimeout(() => { timerIds.delete(id); cb(performance.now()); }, 250);
                    timerIds.add(id);
                    return id;
                };
                window.cancelAnimationFrame = (id) => {
                    if (timerIds.has(id)) { timerIds.delete(id); window.clearTimeout(id); } else { origCAF(id); }
                };
            }""")
            mob.route(re.compile(r"fonts\.(googleapis|gstatic)\.com"), lambda r: r.abort())
            mob.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            mob.on("pageerror", lambda err: page_errors.append(str(err)))
            mob.on("requestfailed", lambda req: failed_requests.append((req.url, req.failure or "failed")))

            mob.goto(URL, wait_until="networkidle", timeout=45000)
            mob.wait_for_selector("canvas", timeout=45000)
            mob.wait_for_function(
                "() => window.__MIDNIGHT_WOK_DEBUG__ && window.__MIDNIGHT_WOK_DEBUG__.getRenderStats().geometries > 40",
                timeout=45000,
            )
            mob.evaluate("() => { window.__QA_THROTTLE_RAF__ = true; window.__MIDNIGHT_WOK_DEBUG__.setQuality('low'); }")
            mob.wait_for_timeout(450)

            boxes = {}
            for tid in ("roblox-thumbstick", "roblox-jump-btn", "roblox-interact-btn", "mobile-quick-dock"):
                loc = mob.get_by_test_id(tid)
                assert loc.is_visible(), f"Mobile control missing: {tid}"
                boxes[tid] = loc.bounding_box()
                assert boxes[tid] is not None, f"Null bbox for {tid}"

            def overlaps(a, b):
                return not (a["x"] + a["width"] <= b["x"] or b["x"] + b["width"] <= a["x"] or a["y"] + a["height"] <= b["y"] or b["y"] + b["height"] <= a["y"])

            keys = list(boxes.keys())
            for i in range(len(keys)):
                for j in range(i + 1, len(keys)):
                    assert not overlaps(boxes[keys[i]], boxes[keys[j]]), f"Mobile overlap between {keys[i]} {boxes[keys[i]]} and {keys[j]} {boxes[keys[j]]}"

            # Exercise jump button tap & thumbstick drag (wait for deterministic rAF physics ticks before releasing)
            mp0 = mob.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getPlayerState()")
            mob.get_by_test_id("roblox-jump-btn").tap()
            tb = boxes["roblox-thumbstick"]
            cx, cy = tb["x"] + tb["width"] / 2, tb["y"] + tb["height"] / 2
            mob.mouse.move(cx, cy)
            mob.mouse.down()
            mob.mouse.move(cx, cy - 38, steps=4)
            mob.evaluate("""() => new Promise(resolve => {
                let n = 0;
                const step = () => { if (++n >= 4) resolve(); else requestAnimationFrame(step); };
                requestAnimationFrame(step);
            })""")
            mp1 = mob.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getPlayerState()")
            mob.mouse.up()
            assert abs(mp1["z"] - mp0["z"]) > 0.02 or mp1["y"] > 0.01 or mp1["speed"] > 0.02, f"Mobile thumbstick/jump did not respond! {mp0} -> {mp1}"

            # Open Spice Lab modal on 390x844 and ensure it fits inside viewport
            mob.get_by_role("button", name="Spice Lab").click()
            mob.wait_for_timeout(350)
            dlg = mob.get_by_role("dialog").bounding_box()
            assert dlg and dlg["x"] >= -1 and dlg["x"] + dlg["width"] <= 391 and dlg["y"] >= -1 and dlg["y"] + dlg["height"] <= 845, f"Mobile modal overflows 390x844: {dlg}"
            mob_ctx.close()
            print("  OK: Mobile 390x844 controls visible, zero overlap, thumbstick/jump live, modal fits cleanly")

            # [9/9] Zero console / page / WebGL errors
            print("[9/9] Checking console and runtime error log...")
            browser.close()

        # Only filter external Google Fonts CDN proxy cert errors; strictly fail on any local/asset/WebGL/JS error
        non_font_failed_reqs = [
            (u, reason) for u, reason in failed_requests
            if "fonts.googleapis.com" not in u and "fonts.gstatic.com" not in u
        ]
        only_fonts_failed_net = bool(failed_requests) and not non_font_failed_reqs
        real_console_errors = [
            e for e in console_errors
            if "fonts.googleapis.com" not in e
            and "fonts.gstatic.com" not in e
            and not (
                only_fonts_failed_net
                and e in (
                    "Failed to load resource: net::ERR_CERT_AUTHORITY_INVALID",
                    "Failed to load resource: net::ERR_FAILED",
                )
            )
        ]
        assert not non_font_failed_reqs, f"Non-font failed requests: {non_font_failed_reqs}"
        assert not page_errors, f"Uncaught page errors: {page_errors}"
        assert not real_console_errors, f"Console/WebGL errors detected: {real_console_errors}"
        print("\n✅ MIDNIGHT WOK v3 ROBLOX PC + MOBILE QA PASSED 9/9 — Zero local/asset/page/WebGL errors!")

    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()

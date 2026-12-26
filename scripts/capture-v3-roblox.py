"""
Capture 4 Roblox-style v3 verification screenshots across Desktop PC, Phone Portrait,
Phone Landscape, and Phone centered modal on HIGH quality (aborting blocked Google Fonts CDN).
Uses a gated rAF throttle strictly during screenshot readback so SwiftShader returns cleanly.
"""
import os
import re
import subprocess
import time
from playwright.sync_api import sync_playwright

PORT = 4176
URL = f"http://127.0.0.1:{PORT}"
OUT_DIR = "polish-screenshots"

THROTTLE_INIT_JS = """() => {
    const origRAF = window.requestAnimationFrame.bind(window);
    const origCAF = window.cancelAnimationFrame.bind(window);
    const timerIds = new Set();
    window.__QA_THROTTLE_RAF__ = false;
    window.requestAnimationFrame = (cb) => {
        if (!window.__QA_THROTTLE_RAF__) return origRAF(cb);
        const id = window.setTimeout(() => { timerIds.delete(id); cb(performance.now()); }, 400);
        timerIds.add(id);
        return id;
    };
    window.cancelAnimationFrame = (id) => {
        if (timerIds.has(id)) { timerIds.delete(id); window.clearTimeout(id); } else { origCAF(id); }
    };
}"""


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


def wait_ready(page):
    page.goto(URL, wait_until="networkidle", timeout=45000)
    page.wait_for_selector("canvas", timeout=30000)
    page.wait_for_function(
        "() => window.__MIDNIGHT_WOK_DEBUG__ && window.__MIDNIGHT_WOK_DEBUG__.getRenderStats().geometries > 40",
        timeout=45000,
    )
    wait_rafs(page, 3)


def wait_rafs(page, count=2):
    page.evaluate(f"""() => new Promise(resolve => {{
        let n = 0;
        const step = () => {{ if (++n >= {count}) resolve(); else requestAnimationFrame(step); }};
        requestAnimationFrame(step);
    }})""")


def snap(page, filename):
    wait_rafs(page, 2)
    page.evaluate("() => { window.__QA_THROTTLE_RAF__ = true; }")
    page.wait_for_timeout(150)
    page.screenshot(path=f"{OUT_DIR}/{filename}", animations="disabled", timeout=120000)
    page.evaluate("() => { window.__QA_THROTTLE_RAF__ = false; }")
    print(f"  -> saved {filename}")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    proc = subprocess.Popen(
        ["node", "node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", str(PORT), "--strictPort"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    console_errors = []
    page_errors = []
    try:
        if not wait_for_server():
            raise RuntimeError(f"Preview server failed to start on port {PORT}")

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

            # 1. Desktop PC Roblox third-person view (1280x720) with avatar near Stall #1 for ProximityPrompt
            print("[1/4] Capturing v3-roblox-pc.png (1280x720)...")
            ctx_pc = browser.new_context(viewport={"width": 1280, "height": 720})
            page_pc = ctx_pc.new_page()
            page_pc.set_default_timeout(60000)
            page_pc.add_init_script(THROTTLE_INIT_JS)
            page_pc.route(re.compile(r"fonts\.(googleapis|gstatic)\.com"), lambda r: r.abort())
            page_pc.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page_pc.on("pageerror", lambda e: page_errors.append(str(e)))
            wait_ready(page_pc)
            page_pc.evaluate("() => { window.__MIDNIGHT_WOK_DEBUG__.setPlayerPos(-0.7, -8.2, 2.35); window.__MIDNIGHT_WOK_DEBUG__.setCamera('play', true); }")
            page_pc.wait_for_timeout(200)
            snap(page_pc, "v3-roblox-pc.png")
            ctx_pc.close()

            # 2-4. Mobile Phone Context (390x844 portrait + 844x390 landscape + Spice Lab modal)
            print("[2/4] Capturing v3-roblox-mobile-portrait.png (390x844)...")
            ctx_mob = browser.new_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
                is_mobile=True,
            )
            page_mob = ctx_mob.new_page()
            page_mob.set_default_timeout(60000)
            page_mob.add_init_script(THROTTLE_INIT_JS)
            page_mob.route(re.compile(r"fonts\.(googleapis|gstatic)\.com"), lambda r: r.abort())
            page_mob.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page_mob.on("pageerror", lambda e: page_errors.append(str(e)))
            wait_ready(page_mob)
            page_mob.evaluate("() => { window.__MIDNIGHT_WOK_DEBUG__.setPlayerPos(-0.5, -7.8, 2.5); window.__MIDNIGHT_WOK_DEBUG__.setCamera('play', true); }")
            page_mob.wait_for_timeout(200)
            snap(page_mob, "v3-roblox-mobile-portrait.png")

            print("[3/4] Capturing v3-roblox-mobile-modal.png (390x844 Spice Lab)...")
            page_mob.evaluate("() => { window.__QA_THROTTLE_RAF__ = true; }")
            page_mob.get_by_role("button", name="Spice Lab").click()
            page_mob.wait_for_timeout(250)
            page_mob.screenshot(path=f"{OUT_DIR}/v3-roblox-mobile-modal.png", animations="disabled", timeout=120000)
            print("  -> saved v3-roblox-mobile-modal.png")
            page_mob.keyboard.press("Escape")
            page_mob.evaluate("() => { window.__QA_THROTTLE_RAF__ = false; }")

            print("[4/4] Capturing v3-roblox-mobile-landscape.png (844x390)...")
            page_mob.set_viewport_size({"width": 844, "height": 390})
            page_mob.wait_for_timeout(250)
            snap(page_mob, "v3-roblox-mobile-landscape.png")
            ctx_mob.close()

            browser.close()

        real_errors = [
            e for e in console_errors
            if "fonts.googleapis.com" not in e
            and "fonts.gstatic.com" not in e
            and e != "Failed to load resource: net::ERR_FAILED"
        ]
        print(f"\nPage errors: {len(page_errors)} | Console errors: {len(real_errors)}")
        for e in page_errors:
            print("  PAGEERROR:", e)
        for e in real_errors[:15]:
            print("  CONSOLE ERROR:", e)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()

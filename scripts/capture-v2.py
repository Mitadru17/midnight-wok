"""
Capture 6 visual QA screenshots of Midnight Wok v2 across angles, centered modals, and viewports.
"""
import os
import re
import subprocess
import time
from playwright.sync_api import sync_playwright

PORT = 4174
URL = f"http://127.0.0.1:{PORT}"
OUT_DIR = "polish-screenshots"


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
            raise RuntimeError("Preview server failed to start on port 4174")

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
            page.route(re.compile(r"fonts\.(googleapis|gstatic)\.com"), lambda r: r.abort())
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            def wait_rafs(count=2):
                page.evaluate(f"""() => new Promise(resolve => {{
                    let n = 0;
                    const step = () => {{
                        if (++n >= {count}) resolve();
                        else requestAnimationFrame(step);
                    }};
                    requestAnimationFrame(step);
                }})""")

            print("[1] Loading Midnight Wok v2 at 1280x720...")
            page.goto(URL, wait_until="networkidle", timeout=45000)
            page.wait_for_selector("canvas", timeout=20000)
            page.wait_for_function(
                "() => window.__MIDNIGHT_WOK_DEBUG__ && window.__MIDNIGHT_WOK_DEBUG__.getRenderStats().geometries > 40",
                timeout=45000,
            )
            wait_rafs(3)
            stats = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.getRenderStats()")
            print(f"  Render stats: {stats}")

            page.screenshot(path=f"{OUT_DIR}/v2-overview.png", animations="disabled", timeout=90000)
            print("  -> saved v2-overview.png")

            # Wok Close-Up (exact preset 2 matching user screenshot!)
            page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.setCamera('wok', true)")
            wait_rafs(2)
            page.screenshot(path=f"{OUT_DIR}/v2-wok-closeup.png", animations="disabled", timeout=120000)
            print("  -> saved v2-wok-closeup.png")

            # Street Level (preset 3)
            page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.setCamera('street', true)")
            wait_rafs(2)
            page.screenshot(path=f"{OUT_DIR}/v2-street.png", animations="disabled", timeout=120000)
            print("  -> saved v2-street.png")

            # Back to Overview + Spice Lab centered hovering modal
            page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.setCamera('overview', true)")
            wait_rafs(2)
            page.get_by_role("button", name="Spice Lab").click()
            wait_rafs(2)
            page.get_by_role("button", name="Charcoal Skewers").click()
            page.get_by_role("button", name="Fermented Black Garlic").click()
            wait_rafs(2)
            page.screenshot(path=f"{OUT_DIR}/v2-modal-spicelab.png", animations="disabled", timeout=120000)
            print("  -> saved v2-modal-spicelab.png")
            page.keyboard.press("Escape")
            wait_rafs(2)

            # Alley Build centered hovering modal
            page.get_by_role("button", name="Alley Build").click()
            wait_rafs(2)
            page.screenshot(path=f"{OUT_DIR}/v2-modal-build.png", animations="disabled", timeout=120000)
            print("  -> saved v2-modal-build.png")

            # Short laptop viewport check (1024x600) with Spice Lab modal open
            page.keyboard.press("Escape")
            page.set_viewport_size({"width": 1024, "height": 600})
            wait_rafs(2)
            page.get_by_role("button", name="Spice Lab").click()
            wait_rafs(2)
            page.screenshot(path=f"{OUT_DIR}/v2-laptop-1024x600.png", animations="disabled", timeout=120000)
            print("  -> saved v2-laptop-1024x600.png")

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

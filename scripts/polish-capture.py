"""
Midnight Wok — Phase 6 Visual Polish Screenshot & FPS Capture Harness
Captures deterministic 1280x720 screenshots from 3 fixed camera angles (overview, wok, street)
with HUD hidden, plus optional HUD-on readability shot and FPS measurement across quality tiers.

Usage:
  python3 scripts/polish-capture.py <prefix> [--fps] [--hud]
Example:
  python3 scripts/polish-capture.py 00-baseline --fps
"""
import os
import subprocess
import sys
import time
import urllib.request
from playwright.sync_api import sync_playwright

PORT = 4184
URL = f"http://127.0.0.1:{PORT}"
OUT_DIR = os.path.join(os.getcwd(), "polish-screenshots")
os.makedirs(OUT_DIR, exist_ok=True)


def wait_for_server(timeout_sec=15):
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
    prefix = sys.argv[1] if len(sys.argv) > 1 else "capture"
    measure_fps = "--fps" in sys.argv
    capture_hud = "--hud" in sys.argv

    proc = subprocess.Popen(
        ["node", "node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", str(PORT), "--strictPort"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    console_errors = []
    page_errors = []

    try:
        if not wait_for_server():
            raise RuntimeError("Preview server failed to start")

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
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            page.goto(URL, wait_until="networkidle", timeout=30000)
            page.wait_for_selector("canvas", timeout=30000)
            page.wait_for_timeout(2000)

            # Load rich showcase alley so every layer uses identical composition
            page.evaluate("""() => {
                window.__MIDNIGHT_WOK_DEBUG__.triggerShowcaseAlley();
                window.__MIDNIGHT_WOK_DEBUG__.setHudHidden(true);
            }""")
            page.wait_for_timeout(1600)

            for preset in ["overview", "wok", "street"]:
                page.evaluate(f"() => window.__MIDNIGHT_WOK_DEBUG__.setCamera('{preset}', true)")
                page.wait_for_timeout(900)
                out_path = os.path.join(OUT_DIR, f"{prefix}-{preset}.png")
                page.screenshot(path=out_path, animations="disabled", timeout=90000)
                print(f"Captured {out_path} ({os.path.getsize(out_path)} bytes)")

            if capture_hud:
                page.evaluate("""() => {
                    window.__MIDNIGHT_WOK_DEBUG__.setCamera('overview', true);
                    window.__MIDNIGHT_WOK_DEBUG__.setHudHidden(false);
                }""")
                page.wait_for_timeout(700)
                hud_path = os.path.join(OUT_DIR, f"{prefix}-hud-readability.png")
                page.screenshot(path=hud_path, animations="disabled", timeout=90000)
                print(f"Captured {hud_path} ({os.path.getsize(hud_path)} bytes)")

            if measure_fps:
                page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.setCamera('overview', true)")
                for tier in ["high", "medium", "low"]:
                    page.evaluate(f"() => {{ window.__MIDNIGHT_WOK_DEBUG__.setSteamStrip(false); window.__MIDNIGHT_WOK_DEBUG__.setQuality('{tier}'); }}")
                    page.wait_for_timeout(700)
                    res = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.measureFps(8)")
                    print(f"FPS [{prefix} / {tier}]: {res['fps']} fps ({res['avgFrameMs']} ms/frame)")
                page.evaluate("() => { window.__MIDNIGHT_WOK_DEBUG__.setQuality('low'); window.__MIDNIGHT_WOK_DEBUG__.setSteamStrip(true); }")
                page.wait_for_timeout(700)
                res_steam = page.evaluate("() => window.__MIDNIGHT_WOK_DEBUG__.measureFps(8)")
                print(f"FPS [{prefix} / steam]: {res_steam['fps']} fps ({res_steam['avgFrameMs']} ms/frame)")

            browser.close()

        real_errors = [
            e for e in console_errors
            if "fonts.googleapis.com" not in e and "fonts.gstatic.com" not in e
        ]
        if page_errors or real_errors:
            print("ERRORS:", page_errors, real_errors, file=sys.stderr)
            sys.exit(1)
        print("Capture clean — zero console/WebGL errors.")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()

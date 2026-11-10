"""Screenshot the new dashboard pages against the running demo (tools/demo.py or tools/soak.py).

    .venv\\Scripts\\python tools\\shot_setup.py
Starts a second dashboard on 127.0.0.1:8092 with the demo config (new code), logs in, draws a
mask and a tripwire on /setup, labels one event, and saves PNGs to bench/shots/.
"""

from __future__ import annotations

import os
import secrets
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tests")]

import uvicorn  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

from camwatch.config import load_config  # noqa: E402
from camwatch.web.app import create_app  # noqa: E402
from camwatch.web.auth import hash_password  # noqa: E402
from rtsp_camera import TEST_PASS, TEST_USER  # noqa: E402

OUT = ROOT / "bench" / "shots"
PW = "shot-" + secrets.token_hex(4)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, CAM_USER=TEST_USER, CAM_PASS=TEST_PASS, ADMIN_PASSWORD_HASH=hash_password(PW),
               LINK_SIGNING_KEY=secrets.token_urlsafe(48), ZALO_BOT_TOKEN="1:x", ZALO_CHAT_ID="x")
    cfg = load_config(ROOT / "storage" / "demo" / "config.yaml", env=env)
    srv = uvicorn.Server(uvicorn.Config(create_app(cfg), host="127.0.0.1", port=8092, log_level="warning"))
    threading.Thread(target=srv.run, daemon=True).start()
    time.sleep(2)
    cam = cfg.cameras[-1].name
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1280, "height": 860})
        pg.goto("http://127.0.0.1:8092/login")
        pg.fill("input[name=password]", PW)
        pg.click("button[type=submit], form button")
        pg.goto(f"http://127.0.0.1:8092/setup/{cam}")
        pg.wait_for_timeout(1500)
        box = pg.locator("#draw").bounding_box()
        pts = [(0.05, 0.05), (0.45, 0.05), (0.45, 0.18), (0.05, 0.18)]
        for x, y in pts:
            pg.mouse.click(box["x"] + x * box["width"], box["y"] + y * box["height"])
        pg.click("[data-act=close]")
        pg.click("[data-tool=wire]")
        for x, y in ((0.55, 0.3), (0.55, 0.95)):
            pg.mouse.click(box["x"] + x * box["width"], box["y"] + y * box["height"])
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(OUT / "setup.png"), full_page=True)
        pg.goto("http://127.0.0.1:8092/")
        first = pg.locator("a.card").first.get_attribute("href")
        pg.goto(f"http://127.0.0.1:8092{first}")
        pg.click("button[value=real]")
        pg.wait_for_timeout(500)
        pg.screenshot(path=str(OUT / "label.png"), full_page=True)
        b.close()
    srv.should_exit = True
    print("saved", OUT / "setup.png", OUT / "label.png")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

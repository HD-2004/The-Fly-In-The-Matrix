"""Record a walk-through of the running local demo (tools/demo.py) to mp4.

    .venv\\Scripts\\python -m pip install playwright      # Apache-2.0, dev tool only
    .venv\\Scripts\\python tools\\demo_record.py [--out data/demo/camwatch_demo.mp4]

Drives the installed Edge (or Chrome) through Playwright with video recording.
"""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = "http://127.0.0.1:8080"
INBOX = "http://127.0.0.1:8091/"
PASSWORD = "demo-password-2026"
SIZE = {"width": 1280, "height": 720}

CAPTION_JS = """(t) => {
  let d = document.getElementById('__cap');
  if (!d) { d = document.createElement('div'); d.id = '__cap'; document.documentElement.appendChild(d); }
  d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;padding:14px 22px;'
    + 'background:rgba(10,20,40,.88);color:#fff;font:600 22px system-ui;text-align:center';
  d.textContent = t;
}"""


def cap(page, text, hold=3.0):
    try:
        page.evaluate(CAPTION_JS, text)
    except Exception:
        pass
    page.wait_for_timeout(int(hold * 1000))


def play(page, seconds=6.0, seek_to=None):
    page.evaluate("() => { const v = document.querySelector('video'); if (v) { v.muted = true; v.play(); } }")
    page.wait_for_timeout(int(seconds * 1000))
    if seek_to is not None:
        page.evaluate(f"() => {{ const v = document.querySelector('video'); if (v) v.currentTime = {seek_to}; }}")
        page.wait_for_timeout(3000)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "data" / "demo" / "camwatch_demo.mp4"))
    args = ap.parse_args()
    vids = ROOT / "data" / "demo" / "rec"
    shutil.rmtree(vids, ignore_errors=True)
    vids.mkdir(parents=True)
    shots = ROOT / "data" / "demo" / "shots"
    shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(channel="msedge", headless=True)
        except Exception:
            browser = p.chromium.launch(channel="chrome", headless=True)

        # ---- part 1: the owner, logged in
        ctx = browser.new_context(viewport=SIZE, record_video_dir=str(vids / "1"), record_video_size=SIZE, color_scheme="dark")
        page = ctx.new_page()
        page.goto(BASE + "/")
        cap(page, "camwatch demo · everything runs on this PC · a fake camera plays a real street video")
        cap(page, "1 · Log in (password hashed with argon2, login is rate-limited)", 2)
        page.fill("input[name=password]", PASSWORD)
        page.wait_for_timeout(800)
        page.click("button")
        page.wait_for_load_state()
        cap(page, "2 · Event list: each card is one event the detector found (running_avg)", 4)
        page.screenshot(path=str(shots / "1_events.png"))
        page.goto(BASE + "/live")
        cap(page, "3 · Live view through go2rtc (camera passwords never reach the browser)", 7)
        page.screenshot(path=str(shots / "2_live.png"))
        page.goto(BASE + "/health")
        cap(page, "4 · Health: camera online, last frame age, disk, retention", 4)
        page.screenshot(path=str(shots / "3_health.png"))
        # newest event whose clip is ready
        page.goto(BASE + "/")
        ids = re.findall(r'href="/events/([A-Za-z0-9_-]+)"', page.content())
        ready = None
        for eid in ids:
            r = page.request.get(f"{BASE}/events/{eid}/clip.mp4", headers={"Range": "bytes=0-1"})
            if r.status == 206:
                ready = eid
                break
        page.goto(BASE + "/")
        try:  # hover preview (desktop)
            page.hover(f'a[href="/events/{ready}"] .thumb')
            cap(page, "   hover a card: a short silent preview plays", 3)
        except Exception:
            pass
        page.goto(f"{BASE}/events/{ready}")
        cap(page, "5 · Event page: full-resolution clip with 5 s before and 10 s after the motion", 2)
        play(page, 4)
        try:
            page.click("button[data-seek-to]")
            cap(page, "   orange bar = motion · 'Jump to motion' · older/newer arrows", 4)
        except Exception:
            play(page, 2, seek_to=12)
        page.screenshot(path=str(shots / "4_event.png"))
        # theme switch: Auto -> Dark -> Pastel
        page.goto(BASE + "/")
        page.click("[data-theme-toggle]")
        page.click("[data-theme-toggle]")
        cap(page, "   Theme button: Auto · Dark · Pastel (remembered in this browser)", 3)
        page.screenshot(path=str(shots / "p1_events.png"))
        page.goto(f"{BASE}/events/{ready}")
        page.wait_for_timeout(1500)
        page.screenshot(path=str(shots / "p4_event.png"))
        page.goto(BASE + "/health")
        page.wait_for_timeout(800)
        page.screenshot(path=str(shots / "p3_health.png"))
        page.goto(INBOX)
        cap(page, "6 · The alert: snapshot + signed link, as the Zalo bot sends it (local fake inbox)", 5)
        page.screenshot(path=str(shots / "5_zalo.png"))
        html = page.content()
        links = re.findall(r'href="(http://127\.0\.0\.1:8080/events/[^"]+)"', html)
        link = links[1 if len(links) > 1 else 0].replace("&amp;", "&")  # newest may still be saving
        ctx.close()

        # phone-size screenshots (not in the video)
        ph = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, color_scheme="dark")
        pp = ph.new_page()
        pp.goto(link)
        pp.wait_for_timeout(1500)
        pp.screenshot(path=str(shots / "7_phone_link.png"))
        pp.evaluate("() => localStorage.setItem('cw-theme', 'pastel')")
        pp.reload()
        pp.wait_for_timeout(1500)
        pp.screenshot(path=str(shots / "p7_phone_link.png"))
        ph.close()

        # ---- part 2: a phone that is NOT logged in opens the link
        ctx2 = browser.new_context(viewport=SIZE, record_video_dir=str(vids / "2"), record_video_size=SIZE, color_scheme="dark")
        page = ctx2.new_page()
        page.goto(link)
        cap(page, "7 · Tap the link on a phone with no login: the signed link opens THIS event only", 2)
        play(page, 5)
        page.screenshot(path=str(shots / "6_link.png"))
        bad = re.sub(r"(t=[^&]{10})(.)", lambda m: m.group(1) + ("A" if m.group(2) != "A" else "B"), link, count=1)
        page.goto(bad)
        cap(page, "8 · Change one letter of the link: refused (403)", 3)
        page.goto(BASE + "/?" + link.split("?", 1)[1])
        cap(page, "9 · The same link cannot open the event list: back to login", 3)
        page.goto(BASE + "/login")
        cap(page, "Next: real camera · real Zalo bot · Cloudflare tunnel", 3)
        ctx2.close()
        browser.close()

    parts = sorted(vids.rglob("*.webm"), key=lambda f: f.parent.name)
    lst = vids / "list.txt"
    lst.write_text("".join(f"file '{f.as_posix()}'\n" for f in parts))
    ff = shutil.which("ffmpeg")
    subprocess.run([ff, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c:v", "libx264",
                    "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", args.out],
                   check=True)
    print("saved", args.out)
    return 0


if __name__ == "__main__":
    time.sleep(0)
    raise SystemExit(main())

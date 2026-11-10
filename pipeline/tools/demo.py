"""Local end-to-end demo: fake camera -> camwatch -> fake Zalo inbox.

    .venv\\Scripts\\python tools\\demo.py            # runs until Ctrl+C

* Fake camera: mediamtx on 127.0.0.1 with throwaway credentials, fed by ffmpeg
  looping a source built from CDnet `baseline/pedestrians`: 14 s of people
  walking, then 26 s of the empty scene (so each event closes and is promoted).
  Main stream 1280x720, sub stream 640x360, H.264, keyframe every 1 s.
* Fake Zalo: a local server that accepts the Bot API calls camwatch makes and
  shows the received messages at http://127.0.0.1:8091/ .
* camwatch itself runs unchanged (`python -m camwatch run`), dashboard at
  http://127.0.0.1:8080, password printed on start. Demo-only settings: merge
  window 8 s, no quiet hours, cooldown 20 s.
Nothing here leaves the machine.
"""

from __future__ import annotations

import html
import json
import os
import secrets
import shutil
import signal
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tests")]

from camwatch.web.auth import hash_password  # noqa: E402
from rtsp_camera import MediaMTX, free_port  # noqa: E402

DEMO = ROOT / "storage" / "demo"
SRC = ROOT / "data" / "demo" / "source.mp4"
DATASET = ROOT / "data" / "dataset" / "baseline" / "pedestrians" / "input"
PASSWORD = "demo-password-2026"  # local demo only


def build_source() -> Path:
    if SRC.is_file():
        return SRC
    SRC.parent.mkdir(parents=True, exist_ok=True)
    ff = shutil.which("ffmpeg")
    walk = SRC.parent / "walk.mp4"
    still = SRC.parent / "still.mp4"
    # frames 300..650 have people walking through; frame 1 is the empty street
    subprocess.run([ff, "-y", "-loglevel", "error", "-framerate", "25", "-start_number", "300", "-i",
                    str(DATASET / "in%06d.jpg"), "-frames:v", "350", "-vf", "scale=640:360", "-pix_fmt", "yuv420p",
                    "-c:v", "libx264", "-g", "25", str(walk)], check=True)
    subprocess.run([ff, "-y", "-loglevel", "error", "-loop", "1", "-framerate", "25", "-i", str(DATASET / "in000001.jpg"),
                    "-t", "26", "-vf", "scale=640:360,noise=alls=3:allf=t", "-pix_fmt", "yuv420p", "-c:v", "libx264",
                    "-g", "25", str(still)], check=True)
    lst = SRC.parent / "list.txt"
    lst.write_text(f"file '{walk.as_posix()}'\nfile '{still.as_posix()}'\n")
    subprocess.run([ff, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(SRC)],
                   check=True)
    return SRC


class Inbox:
    def __init__(self, port: int, token: str):
        self.messages: list[dict] = []
        inbox = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"{}")
                method = self.path.rsplit("/", 1)[-1]
                ok = self.path.startswith(f"/bot{token}/")
                if ok and method in ("sendMessage", "sendPhoto"):
                    inbox.messages.append({"t": time.strftime("%H:%M:%S"), "method": method, **body})
                out = json.dumps({"ok": ok, "result": {"message_id": str(len(inbox.messages)), "date": 0}} if ok
                                 else {"ok": False, "error_code": 401, "description": "Unauthorized"}).encode()
                self.send_response(200 if ok else 401)
                self.send_header("content-type", "application/json")
                self.end_headers()
                self.wfile.write(out)

            def do_GET(self):
                if self.path == "/api/messages":  # message list, for tools/soak.py
                    data = json.dumps([{"t": m["t"], "method": m["method"]} for m in inbox.messages]).encode()
                    self.send_response(200)
                    self.send_header("content-type", "application/json")
                    self.end_headers()
                    self.wfile.write(data)
                    return
                rows = []
                for m in reversed(inbox.messages):
                    text = m.get("caption") or m.get("text") or ""
                    lines = html.escape(text).split("\n")
                    link = lines[-1] if lines and lines[-1].startswith("http") else ""
                    img = f'<img src="{html.escape(m["photo"])}">' if m.get("photo") else ""
                    rows.append(f'<div class="msg"><div class="t">{m["t"]} · {m["method"]}</div>{img}'
                                f'<p>{"<br>".join(lines[:-1] if link else lines)}</p>'
                                + (f'<a class="link" href="{link}">{link[:70]}…</a>' if link else "") + "</div>")
                page = f"""<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=3>
<title>Zalo (demo inbox)</title><style>body{{font:16px system-ui;background:#e9edf2;margin:0}}
header{{background:#0068ff;color:#fff;padding:12px 16px;font-weight:600}}
.msg{{background:#fff;margin:12px auto;max-width:520px;border-radius:12px;padding:12px;box-shadow:0 1px 3px #0002}}
.msg img{{max-width:100%;border-radius:8px}} .t{{color:#888;font-size:13px}} a.link{{word-break:break-all}}</style>
<header>Bot camwatch · demo inbox (local fake of the Zalo Bot API)</header>
{''.join(rows) or '<p style="text-align:center;color:#888">No messages yet.</p>'}"""
                data = page.encode()
                self.send_response(200)
                self.send_header("content-type", "text/html; charset=utf-8")
                self.end_headers()
                self.wfile.write(data)

        self.server = ThreadingHTTPServer(("127.0.0.1", port), H)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()


def camera_block(name: str, port: int, detector: str) -> str:
    return f"""  - name: {name}
    main_url: rtsp://${{CAM_USER}}:${{CAM_PASS}}@127.0.0.1:{port}/main
    sub_url: rtsp://${{CAM_USER}}:${{CAM_PASS}}@127.0.0.1:{port}/sub
    detector: {detector}
"""


def main() -> int:
    import argparse

    ap = argparse.ArgumentParser()
    ap.add_argument("--detector", default="running_avg", help="detector of the demo camera")
    ap.add_argument("--compare", help="also add a second camera on the SAME stream with this detector")
    args = ap.parse_args()
    DEMO.mkdir(parents=True, exist_ok=True)
    src = build_source()
    srv = MediaMTX(DEMO).start()
    ff = shutil.which("ffmpeg")
    pubs = []
    for path, scale, gop in (("main", "1280:720", 25), ("sub", "640:360", 25)):
        pubs.append(subprocess.Popen(
            [ff, "-hide_banner", "-loglevel", "error", "-re", "-stream_loop", "-1", "-i", str(src),
             "-vf", f"scale={scale}", "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency",
             "-g", str(gop), "-keyint_min", str(gop), "-sc_threshold", "0", "-pix_fmt", "yuv420p",
             "-f", "rtsp", "-rtsp_transport", "tcp", srv.url(path)],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    # loop phase for tools/demo_compare.py: the source restarts every 40 s from this moment
    (DEMO / "publish_start.txt").write_text(f"{time.time():.3f}")
    token = "1234:demo-" + secrets.token_hex(6)
    zport = 8091
    Inbox(zport, token)
    from rtsp_camera import TEST_PASS, TEST_USER

    env = dict(os.environ, CAM_USER=TEST_USER, CAM_PASS=TEST_PASS, ADMIN_PASSWORD_HASH=hash_password(PASSWORD),
               LINK_SIGNING_KEY=secrets.token_urlsafe(48), ZALO_BOT_TOKEN=token, ZALO_CHAT_ID="demo-chat")
    cfg = DEMO / "config.yaml"
    cams = camera_block("street" if not args.compare else f"street_{args.detector}"[:32], srv.port, args.detector)
    if args.compare:
        cams += camera_block(f"street_{args.compare}"[:32], srv.port, args.compare)
    cfg.write_text(f"""cameras:
{cams.rstrip()}
record:
  merge_window_seconds: 8
  min_free_gb: 0
live:
  go2rtc: {{binary: {(ROOT / 'bin' / 'go2rtc.exe').as_posix()}, api_port: {free_port()}}}
web:
  bind: 127.0.0.1:8080
  public_base_url: http://127.0.0.1:8080
  admin_password_hash: ${{ADMIN_PASSWORD_HASH}}
  link_signing_key: ${{LINK_SIGNING_KEY}}
notify:
  zalo:
    bot_token: "${{ZALO_BOT_TOKEN}}"
    chat_id: "${{ZALO_CHAT_ID}}"
    api_base: http://127.0.0.1:{zport}
  cooldown_seconds: 20
  quiet_hours: null
storage:
  root: {(DEMO / 'data').as_posix()}
""")
    app = subprocess.Popen([sys.executable, "-m", "camwatch", "run", "-c", str(cfg)], cwd=ROOT, env=env)
    print(f"demo up: dashboard http://127.0.0.1:8080 (password {PASSWORD}), Zalo inbox http://127.0.0.1:{zport}/",
          flush=True)
    (DEMO / "ready").write_text("1")
    stop = threading.Event()
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    try:
        while not stop.is_set() and app.poll() is None:
            time.sleep(1)
    finally:
        (DEMO / "ready").unlink(missing_ok=True)
        app.terminate()
        try:
            app.wait(15)
        except subprocess.TimeoutExpired:
            app.kill()
        for p in pubs:
            p.kill()
        srv.stop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

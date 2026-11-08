"""go2rtc for live view.

go2rtc (MIT) pulls each camera once and re-streams it. It is bound to
127.0.0.1 with its RTSP and WebRTC listeners disabled; the dashboard proxies
`/api/stream.mp4` and `/api/frame.jpeg` behind login, so camera URLs never reach
the browser.

The generated go2rtc.yaml holds no secrets: camera URLs are written with
`${ENV}` references, which go2rtc expands itself (checked with go2rtc 1.9.15,
see FINDINGS.md). The RTSP URL template from our config is reused as-is.
"""

from __future__ import annotations

import logging
import os
import re
import subprocess
import threading
from pathlib import Path

import yaml

from ..redact import redact

log = logging.getLogger(__name__)


def stream_name(camera: str, which: str) -> str:
    return f"{camera}_{which}"


def go2rtc_config(raw_cameras: list[dict], api_port: int) -> dict:
    """Build go2rtc config from the *unsubstituted* camera entries (with ${VAR} kept)."""
    streams = {}
    for cam in raw_cameras:
        streams[stream_name(cam["name"], "sub")] = cam["sub_url"]
        streams[stream_name(cam["name"], "main")] = cam["main_url"]
    return {
        "api": {"listen": f"127.0.0.1:{api_port}", "origin": ""},
        "rtsp": {"listen": ""},
        "webrtc": {"listen": ""},
        "srtp": {"listen": ""},
        "log": {"level": "warn"},
        "streams": streams,
    }


def raw_cameras(config_path: Path) -> list[dict]:
    data = yaml.safe_load(Path(config_path).read_text(encoding="utf-8"))
    for cam in data["cameras"]:
        for k in ("main_url", "sub_url"):
            if not re.search(r"\$\{[A-Za-z_]", cam[k]) and "@" in cam[k]:
                raise ValueError(f"camera {cam['name']}: put credentials in ${{ENV}} references, not in the file")
    return data["cameras"]


class Go2rtc:
    def __init__(self, binary: str, config_path: Path, workdir: Path, api_port: int):
        self.binary = binary
        self.config_path = config_path
        self.workdir = workdir
        self.api_port = api_port
        self.proc: subprocess.Popen | None = None

    @property
    def base_url(self) -> str:
        return f"http://127.0.0.1:{self.api_port}"

    def write_config(self) -> Path:
        self.workdir.mkdir(parents=True, exist_ok=True)
        out = self.workdir / "go2rtc.yaml"
        out.write_text(yaml.safe_dump(go2rtc_config(raw_cameras(self.config_path), self.api_port)), encoding="utf-8")
        return out

    def start(self, env: dict | None = None) -> None:
        cfg = self.write_config()
        self.proc = subprocess.Popen([self.binary, "-c", str(cfg)], cwd=self.workdir, env=env or os.environ.copy(),
                                     stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        threading.Thread(target=self._pump, daemon=True).start()

    def _pump(self) -> None:
        assert self.proc and self.proc.stdout
        for raw in self.proc.stdout:
            line = raw.decode("utf-8", "replace").rstrip()
            if line:
                log.info("go2rtc: %s", redact(line))

    def alive(self) -> bool:
        return self.proc is not None and self.proc.poll() is None

    def stop(self) -> None:
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(5)
            except subprocess.TimeoutExpired:
                self.proc.kill()


def free_port_for_tests() -> int:
    import socket

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]

"""A local fake IP camera for tests: mediamtx (RTSP server, bound to 127.0.0.1
with a throwaway test password) plus an ffmpeg publisher fed with Python frames.

Each frame carries its index as a 24-bit barcode (20x20 px blocks along the top
row), so a recorded clip can be mapped back to the wall-clock time each frame
was published.
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import threading
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MEDIAMTX = ROOT / "bin" / "mediamtx" / "mediamtx.exe"
BITS, BLOCK = 24, 20
W, H = 640, 360
TEST_USER, TEST_PASS = "camuser", "TestOnly-Pw-4821"  # local throwaway credentials, test server only


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def encode_index(img: np.ndarray, idx: int) -> None:
    for b in range(BITS):
        img[0:BLOCK, b * BLOCK:(b + 1) * BLOCK] = 255 if (idx >> b) & 1 else 0


def decode_index(gray: np.ndarray) -> int:
    idx = 0
    for b in range(BITS):
        blk = gray[3:BLOCK - 3, b * BLOCK + 3:(b + 1) * BLOCK - 3]
        if blk.mean() > 128:
            idx |= 1 << b
    return idx


class MediaMTX:
    def __init__(self, workdir: Path):
        if not MEDIAMTX.is_file():
            raise RuntimeError("bin/mediamtx/mediamtx.exe missing")
        self.port = free_port()
        self.workdir = workdir
        self.proc: subprocess.Popen | None = None

    def url(self, path: str, creds: bool = True) -> str:
        auth = f"{TEST_USER}:{TEST_PASS}@" if creds else ""
        return f"rtsp://{auth}127.0.0.1:{self.port}/{path}"

    def start(self) -> "MediaMTX":
        cfg = self.workdir / "mediamtx.yml"
        cfg.write_text(f"""logLevel: warn
authMethod: internal
authInternalUsers:
  - user: {TEST_USER}
    pass: {TEST_PASS}
    ips: ["127.0.0.1"]
    permissions:
      - action: publish
      - action: read
rtsp: true
rtspTransports: [tcp]
rtspAddress: 127.0.0.1:{self.port}
rtpAddress: 127.0.0.1:{free_port()}
rtcpAddress: 127.0.0.1:{free_port()}
rtspsAddress: 127.0.0.1:{free_port()}
srtpAddress: 127.0.0.1:{free_port()}
srtcpAddress: 127.0.0.1:{free_port()}
rtmp: false
hls: false
webrtc: false
srt: false
moq: false
api: false
paths:
  all_others:
""")
        self.proc = subprocess.Popen([str(MEDIAMTX), str(cfg)], cwd=self.workdir,
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        deadline = time.time() + 10
        while time.time() < deadline:
            try:
                socket.create_connection(("127.0.0.1", self.port), timeout=0.5).close()
                return self
            except OSError:
                time.sleep(0.1)
        raise RuntimeError("mediamtx did not start")

    def stop(self) -> None:
        if self.proc and self.proc.poll() is None:
            self.proc.kill()
            self.proc.wait(5)


class Publisher:
    """Publishes synthetic frames in real time. `motion` toggles a moving block."""

    def __init__(self, url: str, fps: int = 10, gop: int = 10, codec: str = "libx264"):
        self.url, self.fps, self.gop, self.codec = url, fps, gop, codec
        self.motion = threading.Event()
        self.times: dict[int, float] = {}  # frame index -> wall time sent
        self._stop = threading.Event()
        self.proc: subprocess.Popen | None = None
        self.thread: threading.Thread | None = None

    def start(self) -> "Publisher":
        ffmpeg = shutil.which("ffmpeg")
        enc = ["-c:v", self.codec, "-preset", "ultrafast", "-g", str(self.gop), "-keyint_min", str(self.gop),
               "-sc_threshold", "0", "-pix_fmt", "yuv420p"]
        if self.codec == "libx264":
            enc += ["-tune", "zerolatency"]
        else:
            enc += ["-x265-params", f"keyint={self.gop}:min-keyint={self.gop}:scenecut=0:log-level=error"]
        cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray",
               "-s", f"{W}x{H}", "-r", str(self.fps), "-i", "pipe:0", *enc,
               "-f", "rtsp", "-rtsp_transport", "tcp", self.url]
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()
        return self

    def _run(self) -> None:
        rng = np.random.default_rng(0)
        bg = np.tile(np.linspace(50, 170, W, dtype=np.float32), (H, 1)) + rng.normal(0, 6, (H, W)).astype(np.float32)
        t0 = time.time()
        i = 0
        x = 40
        while not self._stop.is_set():
            img = bg + rng.normal(0, 2, (H, W)).astype(np.float32)
            if self.motion.is_set():
                x = (x + 12) % (W - 100)
                img[150:230, x:x + 80] = 235
            frame = np.clip(img, 0, 255).astype(np.uint8)
            encode_index(frame, i)
            due = t0 + i / self.fps
            delay = due - time.time()
            if delay > 0:
                time.sleep(delay)
            try:
                self.proc.stdin.write(frame.tobytes())
                self.proc.stdin.flush()
            except (OSError, ValueError):
                return
            self.times[i] = time.time()
            i += 1

    def stop(self) -> None:
        self._stop.set()
        if self.thread:
            self.thread.join(5)
        if self.proc:
            try:
                self.proc.stdin.close()
            except OSError:
                pass
            try:
                self.proc.wait(5)
            except subprocess.TimeoutExpired:
                self.proc.kill()


def wait_for_stream(url: str, timeout: float = 15.0) -> None:
    ffprobe = shutil.which("ffprobe")
    deadline = time.time() + timeout
    while time.time() < deadline:
        r = subprocess.run([ffprobe, "-v", "error", "-rtsp_transport", "tcp", "-timeout", "3000000",
                            "-show_entries", "stream=codec_name", "-of", "csv=p=0", url],
                           capture_output=True, text=True, timeout=10)
        if r.returncode == 0 and r.stdout.strip():
            return
        time.sleep(0.5)
    raise RuntimeError("stream did not come up")


__all__ = ["MediaMTX", "Publisher", "decode_index", "wait_for_stream", "W", "H", "os"]

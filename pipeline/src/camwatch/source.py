"""Frame sources. Every source yields `Frame(ts, gray, index)`.

* `FileSource` replays a video file; `ts` comes from the frame's own
  presentation timestamp, never the wall clock, so replays are deterministic.
* `ImageSequenceSource` replays a folder of images (CDnet layout) at a fixed fps.
* `RtspSource` decodes an RTSP stream to grayscale through an ffmpeg subprocess
  (rawvideo on stdout). TCP is forced. ffmpeg stderr is redacted before logging.
"""

from __future__ import annotations

import json
import logging
import queue
import shutil
import subprocess
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Iterator, Protocol

import cv2
import numpy as np

from .redact import redact

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Frame:
    ts: float  # seconds
    gray: np.ndarray  # uint8, HxW
    index: int


class FrameSource(Protocol):
    def frames(self) -> Iterator[Frame]: ...
    def close(self) -> None: ...


class SourceError(RuntimeError):
    pass


class SourceStalled(SourceError):
    pass


def _resize(gray: np.ndarray, height: int | None) -> np.ndarray:
    if not height or gray.shape[0] == height:
        return gray
    width = max(2, round(gray.shape[1] * height / gray.shape[0]))
    return cv2.resize(gray, (width, height), interpolation=cv2.INTER_AREA)


class FileSource:
    def __init__(self, path: str | Path, height: int | None = None, fps_fallback: float = 25.0):
        self.path = Path(path)
        self.height = height
        self.fps_fallback = fps_fallback
        self._cap: cv2.VideoCapture | None = None

    def frames(self) -> Iterator[Frame]:
        if not self.path.is_file():
            raise SourceError(f"no such file: {self.path}")
        cap = cv2.VideoCapture(str(self.path))
        if not cap.isOpened():
            raise SourceError(f"cannot open {self.path}")
        self._cap = cap
        fps = cap.get(cv2.CAP_PROP_FPS) or self.fps_fallback
        last_ts = -1.0
        i = 0
        try:
            while True:
                ok, img = cap.read()
                if not ok:
                    break
                ts = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000.0
                if ts <= last_ts:  # container without usable pts
                    ts = i / fps
                last_ts = ts
                gray = img if img.ndim == 2 else cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
                yield Frame(ts, _resize(gray, self.height), i)
                i += 1
        finally:
            self.close()

    def close(self) -> None:
        if self._cap is not None:
            self._cap.release()
            self._cap = None


class ImageSequenceSource:
    def __init__(self, folder: str | Path, fps: float = 25.0, height: int | None = None,
                 pattern: str = "in*.jpg", start: int = 0, stop: int | None = None):
        self.files = sorted(Path(folder).glob(pattern))[start:stop]
        self.fps = fps
        self.height = height
        self.start = start

    def frames(self) -> Iterator[Frame]:
        for i, f in enumerate(self.files):
            gray = cv2.imread(str(f), cv2.IMREAD_GRAYSCALE)
            if gray is None:
                raise SourceError(f"cannot read {f.name}")
            yield Frame((self.start + i) / self.fps, _resize(gray, self.height), self.start + i)

    def close(self) -> None:
        pass


def _ffbin(name: str) -> str:
    path = shutil.which(name)
    if not path:
        raise SourceError(f"{name} not found on PATH")
    return path


def probe_size(url: str, timeout_s: float = 15.0) -> tuple[int, int]:
    cmd = [_ffbin("ffprobe"), "-v", "error", "-rtsp_transport", "tcp", "-timeout", str(int(timeout_s * 1e6)),
           "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", url]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_s + 5)
    except subprocess.TimeoutExpired:
        raise SourceStalled("ffprobe timed out") from None
    if res.returncode != 0:
        raise SourceError("ffprobe failed: " + redact(res.stderr.strip())[-300:])
    s = json.loads(res.stdout)["streams"][0]
    return int(s["width"]), int(s["height"])


def rtsp_input_args(url: str, timeout_s: float) -> list[str]:
    # TCP: UDP packet loss shows up as block artefacts, which look like motion.
    return ["-rtsp_transport", "tcp", "-timeout", str(int(timeout_s * 1e6)), "-i", url]


class RtspSource:
    """Decode an RTSP stream to gray frames. Raises SourceStalled if no frame
    arrives within `stall_timeout_s` (heartbeat watchdog)."""

    def __init__(self, url: str, height: int = 180, stall_timeout_s: float = 10.0, max_fps: float | None = None):
        self.url = url
        self.height = height
        self.stall_timeout_s = stall_timeout_s
        self.max_fps = max_fps
        self._proc: subprocess.Popen | None = None

    def _stderr_pump(self, proc: subprocess.Popen) -> None:
        assert proc.stderr is not None
        for raw in proc.stderr:
            line = raw.decode("utf-8", "replace").rstrip()
            if line:
                log.warning("ffmpeg: %s", redact(line))

    def frames(self) -> Iterator[Frame]:
        w0, h0 = probe_size(self.url, self.stall_timeout_s)
        h = self.height if self.height else h0
        h -= h % 2
        w = max(2, round(w0 * h / h0))
        w -= w % 2
        vf = f"scale={w}:{h}"
        if self.max_fps:
            vf = f"fps={self.max_fps}," + vf
        # Frame-threaded decoding holds back one frame per thread (16 threads at
        # 10 fps measured as 1.75 s of lag here); a sub stream decodes fine on
        # one thread with low_delay. See FINDINGS.md, M3.
        cmd = [_ffbin("ffmpeg"), "-hide_banner", "-loglevel", "error", "-nostdin",
               "-fflags", "nobuffer", "-flags", "low_delay", "-threads", "1",
               *rtsp_input_args(self.url, self.stall_timeout_s),
               "-an", "-vf", vf, "-pix_fmt", "gray", "-f", "rawvideo", "pipe:1"]
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL)
        self._proc = proc
        threading.Thread(target=self._stderr_pump, args=(proc,), daemon=True).start()
        size = w * h
        q: queue.Queue = queue.Queue(maxsize=4)

        def reader() -> None:
            assert proc.stdout is not None
            while True:
                buf = proc.stdout.read(size)
                if len(buf) < size:
                    q.put(None)
                    return
                try:
                    q.put(buf, timeout=self.stall_timeout_s)
                except queue.Full:  # consumer stuck; drop
                    pass

        threading.Thread(target=reader, daemon=True).start()
        i = 0
        try:
            while True:
                try:
                    buf = q.get(timeout=self.stall_timeout_s)
                except queue.Empty:
                    raise SourceStalled(f"no frame for {self.stall_timeout_s:.0f} s") from None
                if buf is None:
                    raise SourceError(f"ffmpeg exited (code {proc.poll()})")
                yield Frame(time.time(), np.frombuffer(buf, np.uint8).reshape(h, w), i)
                i += 1
        finally:
            self.close()

    def close(self) -> None:
        p, self._proc = self._proc, None
        if p and p.poll() is None:
            p.kill()
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:  # pragma: no cover
                pass

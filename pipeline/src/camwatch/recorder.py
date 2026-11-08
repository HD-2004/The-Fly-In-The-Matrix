"""ffmpeg `-c copy` segment writers.

Per camera: the main stream goes to a short ring (`ring/<cam>/`), the sub stream
to the idle tier (`idle/<cam>/`). Segments are MPEG-TS: a crash leaves at most
one damaged segment, unlike a half-written mp4 without its moov atom. File
names carry the local wall-clock start (`%Y%m%d-%H%M%S.ts`, clock-aligned by
`-segment_atclocktime`).
"""

from __future__ import annotations

import logging
import shutil
import subprocess
import threading
import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from .redact import redact
from .source import rtsp_input_args

log = logging.getLogger(__name__)

SEGMENT_PATTERN = "%Y%m%d-%H%M%S.ts"


def segment_start(path: Path) -> float | None:
    try:
        return datetime.strptime(path.name, SEGMENT_PATTERN).timestamp()
    except ValueError:
        return None


@dataclass(frozen=True)
class Segment:
    path: Path
    start: float  # unix seconds (from file name)
    complete: bool


def list_segments(folder: Path) -> list[Segment]:
    """Segments sorted by start. The newest one is still being written."""
    items = sorted((s, p) for p in folder.glob("*.ts") if (s := segment_start(p)) is not None)
    return [Segment(p, s, i < len(items) - 1) for i, (s, p) in enumerate(items)]


def segment_command(url: str, out_dir: Path, segment_seconds: int, timeout_s: float = 10.0,
                    audio: bool = True) -> list[str]:
    ffmpeg = shutil.which("ffmpeg") or "ffmpeg"
    # Segment names are the wall clock when ffmpeg cut the segment, i.e. packet
    # arrival time. The detector also stamps frames at arrival, so both share one clock.
    cmd = [ffmpeg, "-hide_banner", "-loglevel", "warning", "-nostdin",
           *rtsp_input_args(url, timeout_s), "-map", "0:v:0"]
    if audio:
        cmd += ["-map", "0:a:0?"]
    cmd += ["-c", "copy", "-f", "segment", "-segment_time", str(segment_seconds),
            "-segment_atclocktime", "1", "-segment_format", "mpegts", "-reset_timestamps", "1",
            "-strftime", "1", str(out_dir / SEGMENT_PATTERN)]
    return cmd


class SegmentWriter:
    """Runs one ffmpeg segment process. `start()`/`stop()`; `alive()` and
    `last_write()` feed the supervisor's watchdog."""

    def __init__(self, name: str, url: str, out_dir: Path, segment_seconds: int, audio: bool = True):
        self.name = name
        self.url = url
        self.out_dir = Path(out_dir)
        self.segment_seconds = segment_seconds
        self.audio = audio
        self.proc: subprocess.Popen | None = None
        self.started_at = 0.0

    def start(self) -> None:
        self.out_dir.mkdir(parents=True, exist_ok=True)
        cmd = segment_command(self.url, self.out_dir, self.segment_seconds, audio=self.audio)
        self.proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                     stderr=subprocess.PIPE)
        self.started_at = time.time()
        threading.Thread(target=self._pump, args=(self.proc,), daemon=True).start()
        log.info("recorder %s started", self.name)

    def _pump(self, proc: subprocess.Popen) -> None:
        assert proc.stderr is not None
        for raw in proc.stderr:
            line = raw.decode("utf-8", "replace").rstrip()
            if line:
                log.warning("recorder %s: %s", self.name, redact(line))

    def alive(self) -> bool:
        return self.proc is not None and self.proc.poll() is None

    def last_write(self) -> float:
        """mtime of the newest segment, or start time if none yet."""
        newest = max((p.stat().st_mtime for p in self.out_dir.glob("*.ts")), default=0.0)
        return max(newest, self.started_at)

    def stop(self) -> None:
        p, self.proc = self.proc, None
        if p and p.poll() is None:
            # 'q' on stdin is not available (DEVNULL); terminate lets ffmpeg close the segment
            p.terminate()
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait(timeout=5)

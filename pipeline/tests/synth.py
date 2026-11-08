"""Synthetic test clips: static scene, moving block, global brightness jump."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path
from typing import Callable, Iterator

import numpy as np

W, H, FPS = 320, 180, 10


def _background(seed: int = 0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    base = np.tile(np.linspace(60, 160, W, dtype=np.float32), (H, 1))
    base += rng.normal(0, 8, (H, W)).astype(np.float32)  # static texture
    return base


def frames(kind: str, seconds: float = 20.0, seed: int = 0) -> Iterator[np.ndarray]:
    rng = np.random.default_rng(seed + 1)
    bg = _background(seed)
    n = int(seconds * FPS)
    for i in range(n):
        t = i / FPS
        img = bg.copy()
        if kind == "moving_block" and 5.0 <= t < 8.0:
            x = int(20 + (t - 5.0) / 3.0 * (W - 80))
            img[70:110, x:x + 40] = 230.0
        if kind == "brightness_jump" and t >= 5.0:
            img += 70.0
        if kind == "light_toggle" and (5.0 <= t < 10.0 or t >= 15.0):
            img *= 0.35
        img += rng.normal(0, 2.0, (H, W)).astype(np.float32)  # sensor noise
        yield np.clip(img, 0, 255).astype(np.uint8)


def write_clip(path: Path, kind: str, seconds: float = 20.0, gop: int = 10,
               frame_fn: Callable[[], Iterator[np.ndarray]] | None = None) -> Path:
    """Encode gray frames to H.264 mp4 through ffmpeg (yuv420p)."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg not on PATH")
    cmd = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray",
           "-s", f"{W}x{H}", "-r", str(FPS), "-i", "pipe:0", "-c:v", "libx264", "-preset", "veryfast",
           "-g", str(gop), "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(path)]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert p.stdin is not None
    for f in (frame_fn() if frame_fn else frames(kind, seconds)):
        p.stdin.write(f.tobytes())
    p.stdin.close()
    if p.wait() != 0:
        raise RuntimeError("ffmpeg failed")
    return path

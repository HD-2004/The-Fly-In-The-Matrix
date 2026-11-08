"""Promote ring segments into an event clip: H.264 (+AAC) mp4 with faststart.

The segments overlapping [clip_start, clip_end] are concatenated. H.264 input
is stream-copied; anything else (H.265) is transcoded, because H.265 playback
in browsers and in-app webviews is inconsistent. Stream copy can only cut at
keyframes, so the clip starts at the keyframe at or before `clip_start` and the
result covers at least the requested window.
"""

from __future__ import annotations

import json
import logging
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

from .recorder import Segment
from .redact import redact

log = logging.getLogger(__name__)


# A segment named T starts at the first keyframe after T (up to one GOP later),
# names have 1 s resolution, and decode lag is ~0.2 s. The spec requires GOP <= 2 s.
SAFETY_S = 2.5


class PromoteError(RuntimeError):
    pass


@dataclass
class ClipInfo:
    clip: Path
    snapshot: Path | None
    codec_in: str
    codec_out: str
    start_ts: float  # wall-clock start of the clip content (approximate to a keyframe)
    duration_s: float
    transcoded: bool
    faststart: bool


def _bin(name: str) -> str:
    p = shutil.which(name)
    if not p:
        raise PromoteError(f"{name} not found on PATH")
    return p


def _run(cmd: list[str], timeout: float = 600) -> subprocess.CompletedProcess:
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if res.returncode != 0:
        raise PromoteError(redact(res.stderr.strip())[-500:])
    return res


def probe(path: Path) -> dict:
    res = _run([_bin("ffprobe"), "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)], 60)
    return json.loads(res.stdout)


def has_faststart(path: Path) -> bool:
    """True if the moov atom comes before mdat (top-level box scan)."""
    with open(path, "rb") as f:
        while True:
            hdr = f.read(8)
            if len(hdr) < 8:
                return False
            size = int.from_bytes(hdr[:4], "big")
            kind = hdr[4:8]
            if kind == b"moov":
                return True
            if kind == b"mdat":
                return False
            if size == 1:
                size = int.from_bytes(f.read(8), "big") - 8
            elif size == 0:
                return False
            f.seek(size - 8, 1)


def select_segments(segments: list[Segment], start: float, end: float, segment_seconds: float) -> list[Segment]:
    """Segments overlapping [start, end]. The end of a segment is the start of the next one."""
    out = []
    for i, s in enumerate(segments):
        s_end = segments[i + 1].start if i + 1 < len(segments) else s.start + segment_seconds
        if s_end > start and s.start <= end:
            out.append(s)
    return out


def pick_encoder(preference: str) -> list[str]:
    if preference == "h264_nvenc":
        return ["-c:v", "h264_nvenc", "-preset", "p4", "-cq", "26"]
    return ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23"]


def promote(segments: list[Segment], out_dir: Path, clip_start: float, clip_end: float,
            snapshot_ts: float | None = None, encoder: str = "auto") -> ClipInfo:
    if not segments:
        raise PromoteError("no segments cover the clip window")
    out_dir.mkdir(parents=True, exist_ok=True)
    info = probe(segments[0].path)
    v = next((s for s in info["streams"] if s["codec_type"] == "video"), None)
    if v is None:
        raise PromoteError("no video stream in segment")
    a = next((s for s in info["streams"] if s["codec_type"] == "audio"), None)
    codec_in = v["codec_name"]
    transcode = codec_in != "h264"
    first = segments[0].start
    # take SAFETY_S extra on both ends (see the constant).
    offset = max(0.0, clip_start - SAFETY_S - first)
    duration = clip_end + SAFETY_S - (first + offset)
    clip = out_dir / "clip.mp4"
    tmp_clip = out_dir / "clip.tmp.mp4"
    with tempfile.TemporaryDirectory() as td:
        lst = Path(td) / "list.txt"
        lst.write_text("".join(f"file '{s.path.as_posix()}'\n" for s in segments), encoding="utf-8")
        cmd = [_bin("ffmpeg"), "-hide_banner", "-loglevel", "error", "-y",
               "-f", "concat", "-safe", "0", "-ss", f"{offset:.3f}", "-i", str(lst),
               "-t", f"{duration:.3f}", "-map", "0:v:0"]
        if a is not None:
            cmd += ["-map", "0:a:0"]
        if transcode:
            enc = pick_encoder(encoder)
            cmd += [*enc, "-pix_fmt", "yuv420p"]
        else:
            cmd += ["-c:v", "copy"]
        if a is not None:
            cmd += ["-c:a", "copy"] if a["codec_name"] == "aac" else ["-c:a", "aac", "-b:a", "96k"]
        cmd += ["-movflags", "+faststart", "-f", "mp4", str(tmp_clip)]
        _run(cmd)
    tmp_clip.replace(clip)
    out = probe(clip)
    vout = next(s for s in out["streams"] if s["codec_type"] == "video")
    dur = float(out["format"].get("duration", 0.0))
    # With input seeking and stream copy, output starts at the keyframe at or before the
    # requested offset. Transcoding starts exactly at the offset.
    content_start = first + offset - (0.0 if transcode else _keyframe_slack(segments, offset))
    snap = None
    if snapshot_ts is not None:
        snap = out_dir / "snapshot.jpg"
        at = min(max(0.0, snapshot_ts - content_start), max(0.0, dur - 0.1))
        try:
            _run([_bin("ffmpeg"), "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{at:.3f}", "-i", str(clip),
                  "-frames:v", "1", "-vf", "scale='min(960,iw)':-2", "-q:v", "4", str(snap)], 60)
        except PromoteError as exc:
            log.warning("snapshot failed: %s", exc)
            snap = None
    return ClipInfo(clip, snap, codec_in, vout["codec_name"], content_start, dur, transcode, has_faststart(clip))


def _keyframe_slack(segments: list[Segment], offset: float) -> float:
    """How far before `offset` the copy really starts: distance back to the
    previous keyframe. Measured from the first segment's packet flags."""
    if offset <= 0:
        return 0.0
    try:
        res = _run([_bin("ffprobe"), "-v", "error", "-select_streams", "v:0", "-skip_frame", "nokey",
                    "-show_entries", "frame=pts_time", "-of", "csv=p=0", str(segments[0].path)], 60)
    except PromoteError:
        return 0.0
    keys = sorted(float(x) for x in res.stdout.split() if x.strip())
    if not keys:
        return 0.0
    base = keys[0]
    before = [k - base for k in keys if k - base <= offset + 1e-3]
    return offset - before[-1] if before else 0.0

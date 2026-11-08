"""Measurements from 03-risks-and-checks.md "Must measure".

    python tools/measure.py transcode [--seconds 30] [--size 2560x1440]
        H.265 -> H.264 transcode time/CPU for a clip, libx264 and h264_nvenc.
    python tools/measure.py streams --n 4 [--minutes 10] [--size 640x360] [--fps 10]
        CPU and RAM for N decoded sub streams (camera worker decode + detector),
        against local test RTSP streams (mediamtx).
    python tools/measure.py probe <rtsp-url-env-var>
        codec, resolution, fps, bitrate and GOP of a real camera stream.
        Pass the NAME of an environment variable holding the URL, never the URL.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tests")]


def _handle_cpu(handle) -> float:
    """CPU seconds of a (possibly finished) Windows process handle."""
    import ctypes
    from ctypes import wintypes

    k32 = ctypes.windll.kernel32
    k32.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
    k32.GetProcessTimes.restype = wintypes.BOOL
    c, e, k, u = (wintypes.FILETIME() for _ in range(4))
    if not k32.GetProcessTimes(wintypes.HANDLE(int(handle)), ctypes.byref(c), ctypes.byref(e),
                               ctypes.byref(k), ctypes.byref(u)):
        raise OSError("GetProcessTimes failed")
    ft = lambda f: ((f.dwHighDateTime << 32) | f.dwLowDateTime) / 1e7  # noqa: E731
    return ft(k) + ft(u)


def _cpu_times(pid: int) -> float:
    """User+kernel CPU seconds of a process (Windows: via PowerShell; else /proc)."""
    if pid == os.getpid() and sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        k32 = ctypes.windll.kernel32
        k32.GetCurrentProcess.restype = wintypes.HANDLE
        return _handle_cpu(k32.GetCurrentProcess())
    if sys.platform == "win32":
        out = subprocess.run(["powershell", "-NoProfile", "-Command",
                              f"(Get-Process -Id {pid}).TotalProcessorTime.TotalSeconds"],
                             capture_output=True, text=True).stdout.strip()
        return float(out or 0)
    with open(f"/proc/{pid}/stat") as f:
        parts = f.read().split()
    return (int(parts[13]) + int(parts[14])) / os.sysconf("SC_CLK_TCK")


def transcode(args) -> None:
    ff = shutil.which("ffmpeg")
    w, h = args.size.split("x")
    with tempfile.TemporaryDirectory(dir=os.environ.get("KIROCREW_SCRATCH")) as td:
        src = Path(td) / "src_hevc.mp4"
        subprocess.run([ff, "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
                        f"testsrc2=size={w}x{h}:rate=20:duration={args.seconds}", "-c:v", "libx265",
                        "-preset", "fast", "-x265-params", "keyint=40:log-level=error", "-b:v", "4M", str(src)],
                       check=True)
        rows = []
        for name, enc in [("libx264 veryfast crf23", ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23"]),
                          ("h264_nvenc p4 cq26", ["-c:v", "h264_nvenc", "-preset", "p4", "-cq", "26"])]:
            out = Path(td) / "out.mp4"
            t0 = time.perf_counter()
            p = subprocess.Popen([ff, "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), *enc,
                                  "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)])
            p.wait()
            wall = time.perf_counter() - t0
            cpu = _handle_cpu(p._handle) if sys.platform == "win32" else 0.0
            ok = p.returncode == 0
            rows.append((name, ok, wall, cpu, out.stat().st_size if ok else 0))
        print(f"source: {args.seconds} s H.265 {w}x{h} 20 fps 4 Mbit/s (ffmpeg testsrc2)")
        print("| Encoder | ok | wall s | CPU s (all cores) | realtime factor | output MB |")
        print("|---|---|---|---|---|---|")
        for name, ok, wall, cpu, size in rows:
            print(f"| {name} | {ok} | {wall:.1f} | {cpu:.1f} | {args.seconds / wall:.1f}x | {size / 1e6:.1f} |")


def streams(args) -> None:
    from camwatch.config import DetectConfig
    from camwatch.detector import make_detector
    from camwatch.source import RtspSource
    from rtsp_camera import MediaMTX

    w, h = (int(x) for x in args.size.split("x"))
    ff = shutil.which("ffmpeg")
    with tempfile.TemporaryDirectory(dir=os.environ.get("KIROCREW_SCRATCH")) as td:
        srv = MediaMTX(Path(td)).start()
        pubs = []
        for i in range(args.n):
            # moving test pattern, H.264, 1 s GOP, ~ a typical sub stream
            pubs.append(subprocess.Popen(
                [ff, "-hide_banner", "-loglevel", "error", "-re", "-f", "lavfi", "-i",
                 f"testsrc2=size={w}x{h}:rate={args.fps}", "-c:v", "libx264", "-preset", "ultrafast",
                 "-tune", "zerolatency", "-g", str(args.fps), "-b:v", "512k", "-f", "rtsp",
                 "-rtsp_transport", "tcp", srv.url(f"s{i}")],
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        time.sleep(3)
        stop = threading.Event()
        stats = {i: {"frames": 0, "det_s": 0.0} for i in range(args.n)}
        sources = []

        def run(i):
            src = RtspSource(srv.url(f"s{i}"), height=360)
            sources.append(src)
            det = make_detector("running_avg", DetectConfig())
            for fr in src.frames():
                t0 = time.perf_counter()
                det.process(fr.gray, fr.ts)
                stats[i]["det_s"] += time.perf_counter() - t0
                stats[i]["frames"] += 1
                if stop.is_set():
                    break

        threads = [threading.Thread(target=run, args=(i,), daemon=True) for i in range(args.n)]
        for t in threads:
            t.start()
        time.sleep(5)
        dec_pids = [s._proc.pid for s in sources if s._proc]
        me = os.getpid()
        c0 = {p: _cpu_times(p) for p in dec_pids + [me]}
        f0 = {i: stats[i]["frames"] for i in stats}
        d0 = {i: stats[i]["det_s"] for i in stats}
        t0 = time.time()
        time.sleep(args.minutes * 60)
        c1 = {p: _cpu_times(p) for p in dec_pids + [me]}
        dt = time.time() - t0
        f1 = {i: stats[i]["frames"] for i in stats}
        rss = ""
        if sys.platform == "win32":
            ids = ",".join(str(p) for p in dec_pids + [me])
            rss = subprocess.run(["powershell", "-NoProfile", "-Command",
                                  f"Get-Process -Id {ids} | % {{ [math]::Round($_.WorkingSet64/1MB) }}"],
                                 capture_output=True, text=True).stdout.split()
        stop.set()
        for s in sources:
            s.close()
        for p in pubs:
            p.kill()
        srv.stop()
        dec_cpu = [(c1[p] - c0[p]) / dt * 100 for p in dec_pids]
        py_cpu = (c1[me] - c0[me]) / dt * 100
        fps = [(f1[i] - f0[i]) / dt for i in stats]
        print(f"{args.n} streams {w}x{h} @ {args.fps} fps H.264, decoded to gray 360 rows, running_avg; {dt:.0f} s")
        print("| Measure | Value |\n|---|---|")
        print(f"| ffmpeg decode CPU per stream (% of one core) | {', '.join(f'{c:.1f}' for c in dec_cpu)} |")
        print(f"| Python process CPU, all {args.n} detectors (% of one core) | {py_cpu:.1f} |")
        print(f"| Frames/s processed per stream | {', '.join(f'{f:.1f}' for f in fps)} |")
        det_ms = [1000 * (stats[i]["det_s"] - d0[i]) / max(1, f1[i] - f0[i]) for i in stats]
        print(f"| Detector time per frame, ms (running_avg, 360-row input) | {', '.join(f'{d:.2f}' for d in det_ms)} |")
        print(f"| Working set MB (decoders..., python) | {', '.join(rss)} |")


def probe(args) -> None:
    url = os.environ.get(args.env)
    if not url:
        sys.exit(f"set {args.env} first")
    from camwatch.redact import redact, register_secret

    register_secret(url)
    ffprobe = shutil.which("ffprobe")
    r = subprocess.run([ffprobe, "-v", "error", "-rtsp_transport", "tcp", "-timeout", "10000000",
                        "-show_streams", "-of", "json", url], capture_output=True, text=True, timeout=30)
    if r.returncode:
        sys.exit(redact(r.stderr))
    for s in json.loads(r.stdout)["streams"]:
        print({k: s.get(k) for k in ("codec_type", "codec_name", "profile", "width", "height",
                                     "avg_frame_rate", "r_frame_rate", "bit_rate")})
    r = subprocess.run([ffprobe, "-v", "error", "-rtsp_transport", "tcp", "-select_streams", "v:0",
                        "-read_intervals", f"%+{args.seconds}", "-show_entries", "packet=pts_time,size,flags",
                        "-of", "csv=p=0", url], capture_output=True, text=True, timeout=args.seconds + 30)
    pk = [line.split(",") for line in r.stdout.split() if line.count(",") >= 2]
    keys = [float(p[0]) for p in pk if "K" in p[2] and p[0] != "N/A"]
    total = sum(int(p[1]) for p in pk)
    span = float(pk[-1][0]) - float(pk[0][0]) if len(pk) > 1 else 0
    gops = [b - a for a, b in zip(keys, keys[1:])]
    print(f"packets {len(pk)} over {span:.1f} s, video bitrate {total * 8 / span / 1e6 if span else 0:.2f} Mbit/s "
          f"= {total / span * 86400 / 1e9 if span else 0:.1f} GB/day")
    if gops:
        print(f"keyframe interval s: min {min(gops):.2f} mean {sum(gops) / len(gops):.2f} max {max(gops):.2f}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("transcode")
    t.add_argument("--seconds", type=int, default=30)
    t.add_argument("--size", default="2560x1440")
    s = sub.add_parser("streams")
    s.add_argument("--n", type=int, default=4)
    s.add_argument("--minutes", type=float, default=10)
    s.add_argument("--size", default="640x360")
    s.add_argument("--fps", type=int, default=10)
    p = sub.add_parser("probe")
    p.add_argument("env")
    p.add_argument("--seconds", type=int, default=30)
    args = ap.parse_args()
    {"transcode": transcode, "streams": streams, "probe": probe}[args.cmd](args)


if __name__ == "__main__":
    main()

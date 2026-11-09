"""Score the live side-by-side demo (tools/demo.py --compare) against ground truth.

    .venv\\Scripts\\python tools\\demo_compare.py [--warmup 60]

The demo source loops every 40 s: 14 s of CDnet baseline/pedestrians frames
300-649, then 26 s of the empty scene. Ground truth per loop = the CDnet
labels of those frames (motion = labelled pixels >= 0.1 % of the frame),
merged across gaps shorter than the demo's merge window (8 s). Both cameras
read the SAME RTSP stream at the same time, so they see identical frames.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from camwatch.config import DetectConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402

DEMO = ROOT / "storage" / "demo"
GT_DIR = ROOT / "data" / "dataset" / "baseline" / "pedestrians" / "groundtruth"
LOOP_S, FPS, FIRST, N = 40.0, 25.0, 300, 350
MERGE_S, TOL_S = 8.0, 1.0


def truth_intervals() -> list[tuple[float, float]]:
    flags = []
    for k in range(N):
        g = cv2.imread(str(GT_DIR / f"gt{FIRST + k:06d}.png"), cv2.IMREAD_GRAYSCALE)
        flags.append(float((g == 255).mean()) >= 0.001)
    out: list[list[float]] = []
    for k, f in enumerate(flags):
        if not f:
            continue
        t = k / FPS
        if out and t - out[-1][1] <= MERGE_S:
            out[-1][1] = t
        else:
            out.append([t, t])
    return [(a, b + 1 / FPS) for a, b in out]


def cost_ms(name: str) -> float:
    cap = cv2.VideoCapture(str(ROOT / "data" / "demo" / "source.mp4"))
    frames = []
    while len(frames) < 500:
        ok, img = cap.read()
        if not ok:
            break
        g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        frames.append(cv2.resize(g, (640, 360), interpolation=cv2.INTER_AREA))
    d = make_detector(name, DetectConfig())
    t0 = time.perf_counter()
    for i, f in enumerate(frames):
        d.process(f, i / FPS)
    return 1000 * (time.perf_counter() - t0) / len(frames)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--warmup", type=float, default=60.0)
    args = ap.parse_args()
    t0 = float((DEMO / "publish_start.txt").read_text())
    truth = truth_intervals()
    con = sqlite3.connect(f"file:{(DEMO / 'data' / 'events.db').as_posix()}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    cams = [r[0] for r in con.execute("SELECT DISTINCT camera FROM events WHERE start_ts>=?", (t0,))]
    now = time.time()
    first_loop = int(np.ceil(args.warmup / LOOP_S))
    last_loop = int((now - t0 - 15) // LOOP_S) - 1  # loops whose event has had time to close
    gt = [(t0 + k * LOOP_S + a, t0 + k * LOOP_S + b) for k in range(first_loop, last_loop + 1) for a, b in truth]
    lo, hi = t0 + first_loop * LOOP_S, t0 + (last_loop + 1) * LOOP_S
    rows = {}
    for cam in sorted(cams):
        det = con.execute("SELECT detector FROM events WHERE camera=? LIMIT 1", (cam,)).fetchone()[0]
        evs = [dict(r) for r in con.execute(
            "SELECT start_ts, end_ts, score, clip_status FROM events WHERE camera=? AND start_ts>=? AND start_ts<? "
            "ORDER BY start_ts", (cam, lo, hi))]
        hit = lambda e, g: e["start_ts"] - TOL_S <= g[1] and g[0] - TOL_S <= (e["end_ts"] or e["start_ts"])  # noqa: E731
        tp_gt = [g for g in gt if any(hit(e, g) for e in evs)]
        fa = [e for e in evs if not any(hit(e, g) for g in gt)]
        lat, end_err, frag = [], [], []
        for g in gt:
            m = [e for e in evs if hit(e, g)]
            if m:
                lat.append(m[0]["start_ts"] - g[0])
                end_err.append((m[-1]["end_ts"] or m[-1]["start_ts"]) - g[1])
                frag.append(len(m))
        hours = (hi - lo) / 3600
        p = (len(evs) - len(fa)) / len(evs) if evs else float("nan")
        r = len(tp_gt) / len(gt) if gt else float("nan")
        rows[cam] = {
            "detector": det, "loops": last_loop - first_loop + 1, "truth_events": len(gt), "events": len(evs),
            "precision": p, "recall": r, "f1": 2 * p * r / (p + r) if p + r else 0.0,
            "false_alarms": len(fa), "false_alarms_per_hour": len(fa) / hours,
            "latency_s_median": float(np.median(lat)) if lat else None,
            "end_error_s_median": float(np.median(end_err)) if end_err else None,
            "events_per_truth": float(np.mean(frag)) if frag else None,
            "false_alarm_times_s": [round((e["start_ts"] - t0) % LOOP_S, 1) for e in fa],
            "ms_per_frame": cost_ms(det),
        }
    out = {"publish_start": t0, "minutes": (hi - lo) / 60, "truth_per_loop": truth, "cameras": rows}
    (ROOT / "bench" / "edges" / "demo_compare.json").write_text(json.dumps(out, indent=1))
    print(f"{(hi - lo) / 60:.1f} min scored, {len(gt)} true events, truth per loop: "
          + ", ".join(f"{a:.1f}-{b:.1f} s" for a, b in truth))
    print("| Detector | Found | Missed | False alarms | Precision | F1 | Starts after truth (s) | Ends vs truth (s) | Events per walk | ms/frame |")
    print("|---|---|---|---|---|---|---|---|---|---|")
    for cam, v in rows.items():
        f = lambda x, d=2: "n/a" if x is None or x != x else f"{x:.{d}f}"  # noqa: E731
        print(f"| {v['detector']} | {round(v['recall'] * v['truth_events'])}/{v['truth_events']} | "
              f"{v['truth_events'] - round(v['recall'] * v['truth_events'])} | {v['false_alarms']} "
              f"({v['false_alarms_per_hour']:.0f}/h) | {f(v['precision'])} | {f(v['f1'])} | {f(v['latency_s_median'], 1)} | "
              f"{f(v['end_error_s_median'], 1)} | {f(v['events_per_truth'], 2)} | {v['ms_per_frame']:.2f} |")
        if v["false_alarm_times_s"]:
            print(f"  {v['detector']} false alarms at loop time (s): {v['false_alarm_times_s']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

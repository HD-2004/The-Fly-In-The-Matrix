"""Trace the onset error on the N5 night set (S2): ground-truth events vs predicted events, per detector.

    python tools/diag_onset2.py            # prints unit 0 in detail, then the onset summary over all 12 units
Read-only. Same frames, seeds and settings as N5 S2 (200 rows, min area 0.02 %, threshold 45).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import bench  # noqa: E402
import edge8  # noqa: E402
import fly42 as F  # noqa: E402
import fly_n5 as N5  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from tune import make_factory  # noqa: E402

DETS = ["running_avg", "running_avg_local"]


def factories():
    d = DetectConfig().model_copy(update=N5.S200)
    return {"running_avg": make_factory("running_avg", 45, d),
            "running_avg_local": lambda: make_detector("running_avg_local", d.model_copy(update={"threshold": 45}))}


def run(case, unit, seed):
    cv2.setNumThreads(1)
    frames = list(F.syn_frames(case, edge8.median_bg(unit), seed, 0.6))
    return bench.run_clip({"name": unit, "scene": "diag", "fps": 25}, DetectConfig(), RecordConfig(merge_window_seconds=5),
                          StateConfig(), DETS, factories=factories(), frames=frames)


def matches(r, n):
    """For each GT event: the best overlapping prediction (largest IoU), its start and IoU."""
    out = []
    for g in r.gt_events:
        best = None
        for p in r.pred[n]:
            if bench.overlaps(p, g, bench.MATCH_TOL_S):
                inter = min(p[1], g[1]) - max(p[0], g[0])
                union = max(p[1], g[1]) - min(p[0], g[0])
                iou = max(0.0, inter) / max(union, 1e-9)
                if best is None or iou > best[1]:
                    best = (p, iou)
        out.append((g, best))
    return out


def main():
    r = run(1, edge8.STATIC_BG[0], 5700)
    print("unit 0 ground truth:", [(round(a, 2), round(b, 2)) for a, b in r.gt_events])
    for n in DETS:
        print(f"\n{n} predicted events:", [(round(a, 2), round(b, 2)) for a, b in r.pred[n]])
        for g, best in matches(r, n):
            if best is None:
                print(f"  GT {g[0]:.2f}-{g[1]:.2f}: no match")
            else:
                p, iou = best
                print(f"  GT {g[0]:.2f}-{g[1]:.2f}: pred {p[0]:.2f}-{p[1]:.2f}  onset error {abs(p[0] - g[0]):.2f} s  IoU {iou:.2f}")

    print("\nSummary over the 12 units (per GT event):")
    summary = {}
    for n in DETS:
        errs, late, n_gt, nomatch = [], 0, 0, 0
        for ci, case in enumerate((1, 13)):
            for bi, unit in enumerate(edge8.STATIC_BG):
                rr = run(case, unit, 5700 + 10 * ci + bi)
                for g, best in matches(rr, n):
                    n_gt += 1
                    if best is None:
                        nomatch += 1
                        continue
                    p, _ = best
                    e = abs(p[0] - g[0])
                    errs.append(e)
                    late += e > 1.0
        summary[n] = {"gt_events": n_gt, "no_match": nomatch, "onset_median_s": float(np.median(errs)),
                      "onset_mean_s": float(np.mean(errs)), "onset_over_1s": late}
        print(n, summary[n])
    out = ROOT / "bench" / "diag_onset2.json"
    out.write_text(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()

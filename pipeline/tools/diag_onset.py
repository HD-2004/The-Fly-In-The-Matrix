"""Diagnose late alerts on the synthetic night set (N5 S2, first unit). Read-only: prints intervals.

    python tools/diag_onset.py
Prints ground-truth intervals, the detector's raw motion intervals, and its gated frames, for
running_avg and running_avg_local at 200 rows + min area 0.02 %.
"""

from __future__ import annotations

import sys
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import edge8  # noqa: E402
import fly42 as F  # noqa: E402
import fly_n5 as N5  # noqa: E402
from camwatch.config import DetectConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402


def runs(flags):
    out, start = [], None
    for ts, on in flags:
        if on and start is None:
            start = ts
        if not on and start is not None:
            out.append((round(start, 2), round(prev, 2)))
            start = None
        prev = ts
    if start is not None:
        out.append((round(start, 2), round(prev, 2)))
    return out


def main():
    cv2.setNumThreads(1)
    case, unit = 1, edge8.STATIC_BG[0]
    seed = 5700  # the same seed N5 uses for this unit
    frames = list(F.syn_frames(case, edge8.median_bg(unit), seed, 0.6))
    gt = [(ts, g) for ts, _, g, _ in frames]
    print("GT (walker) intervals:", runs(gt)[:6])
    d200 = DetectConfig().model_copy(update=N5.S200)
    for name, det in (("running_avg", N5.make_factory("running_avg", 45, d200)() if hasattr(N5, "make_factory")
                       else __import__("tune").make_factory("running_avg", 45, d200)()),
                      ("running_avg_local", make_detector("running_avg_local", d200.model_copy(update={"threshold": 45})))):
        mot, gat, score = [], [], []
        for ts, img, _, _ in frames:
            r = det.process(img, ts)
            mot.append((ts, r.motion))
            gat.append((ts, bool(r.gated)))
            score.append((ts, round(float(r.score), 3)))
        print(f"\n{name}")
        print("  motion intervals:", runs(mot)[:8])
        print("  gated intervals:", runs(gat)[:8])
        print("  max changed fraction during first 10 s:", max(s for t, s in score if t < 10))
        print("  motion true on GT frames:", sum(m for (t, m), (_, g) in zip(mot, gt) if g), "of", sum(g for _, g in gt))


if __name__ == "__main__":
    main()

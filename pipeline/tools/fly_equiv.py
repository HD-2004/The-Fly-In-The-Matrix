"""Speed changes must not change results: record every detector output on fixed clips, then compare.

    python tools/fly_equiv.py record   # before the change -> bench/fly_equiv/before.json
    python tools/fly_equiv.py check    # after the change: same motion flags, same boxes, scores within 1e-4
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import bench  # noqa: E402
from camwatch.config import DetectConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402

OUT = ROOT / "bench" / "fly_equiv"
CLIPS = ["baseline/pedestrians", "dynamicBackground/fountain02", "nightVideos/winterStreet"]
DETS = ["reichardt", "fly_hybrid", "fly_coherent", "night_mode"]
CFGS = {"100": {}, "200s": {"analysis_height": 200, "min_area_pct": 0.02}}


def outputs():
    cv2.setNumThreads(1)
    res = {}
    for clip in CLIPS:
        frames = list(bench._cdnet_frames(bench.Path(ROOT / "data" / "dataset" / clip), 25.0, None))[:600]
        for ck, upd in CFGS.items():
            for n in DETS:
                kw = {"camera_gain": False} if n == "night_mode" else {}
                d = make_detector(n, DetectConfig().model_copy(update=upd), **kw)
                seq = []
                for ts, img, _, _ in frames:
                    r = d.process(img, ts)
                    seq.append([int(r.motion), round(float(r.score), 6), [list(b) for b in r.boxes]])
                res[f"{clip}|{ck}|{n}"] = seq
    return res


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    if sys.argv[1] == "record":
        (OUT / "before.json").write_text(json.dumps(outputs()))
        print("recorded")
        return 0
    before = json.loads((OUT / "before.json").read_text())
    after = outputs()
    bad = 0
    for k, a in after.items():
        b = before[k]
        flags = sum(x[0] != y[0] for x, y in zip(a, b))
        boxes = sum(x[2] != y[2] for x, y in zip(a, b))
        score = max(abs(x[1] - y[1]) for x, y in zip(a, b))
        ok = flags == 0 and boxes == 0 and score <= 1e-4
        bad += not ok
        print(f"{'ok ' if ok else 'BAD'} {k}: flag diffs {flags}, box diffs {boxes}, max score diff {score:.2e}")
    print("EQUIVALENT" if not bad else f"{bad} differ")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())

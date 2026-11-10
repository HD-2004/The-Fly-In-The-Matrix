"""ms per 640x360 frame, one thread, for each fly and classic detector at 100 rows and at 200 rows + min area 0.02 %.

    python tools/fly_speed.py   # -> bench/fly_speed.json
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import fly_kr as K  # noqa: E402
from camwatch.config import DetectConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402

DETS = ["running_avg", "running_avg_local", "mog2", "reichardt", "fly_hybrid", "fly_coherent", "night_mode"]


def main():
    cv2.setNumThreads(1)
    frames = K._frames640(400)
    out = {}
    for ck, upd in (("100", {}), ("200s", {"analysis_height": 200, "min_area_pct": 0.02})):
        for n in DETS:
            kw = {"camera_gain": False} if n == "night_mode" else {}
            d = make_detector(n, DetectConfig().model_copy(update=upd), **kw)
            ts = []
            for i, f in enumerate(frames):
                s = time.perf_counter()
                d.process(f, i / 10)
                ts.append(time.perf_counter() - s)
            t = np.array(ts[20:]) * 1000
            out[f"{n}@{ck}"] = {"mean_ms": round(float(t.mean()), 3), "p95_ms": round(float(np.percentile(t, 95)), 3)}
            print(f"{n:18s} {ck:4s} mean {t.mean():.2f} ms  p95 {np.percentile(t, 95):.2f} ms", flush=True)
    (ROOT / "bench" / "fly_speed.json").write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()

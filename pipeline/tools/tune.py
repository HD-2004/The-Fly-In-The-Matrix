"""Equal-budget tuning for the detector comparison.

    python tools/tune.py bench/cdnet_manifest.json --out bench/tuned.json

Each detector gets the same budget: 6 values of its main sensitivity knob,
scored on the TUNING clips only (one short clip per CDnet category). The best
value (event F1, then frame F1) is written to the output; `bench.py --tuned`
then reports every detector on the remaining HELD-OUT clips.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import cv2  # noqa: E402

from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from camwatch.detector.reichardt import ReichardtDetector  # noqa: E402

TUNING_CLIPS = {"baseline/pedestrians", "badWeather/skating", "nightVideos/fluidHighway", "shadow/busStation",
                "thermal/park", "dynamicBackground/canoe"}

GRID = {
    "running_avg": ("threshold", [15, 20, 25, 30, 35, 45]),
    "frame_diff": ("threshold", [8, 12, 16, 20, 25, 30]),
    "mog2": ("varThreshold", [8, 12, 16, 25, 40, 64]),
    "knn": ("dist2Threshold", [100, 200, 400, 600, 900, 1400]),
    "reichardt": ("emd_threshold", [0.002, 0.004, 0.008, 0.016, 0.032, 0.064]),
}


def is_tuning(spec: dict) -> bool:
    """Tuning clips and anything derived from them (augmented copies) are held back."""
    return spec["name"].split("+")[0] in TUNING_CLIPS


def make_factory(name: str, value: float, detect: DetectConfig | None = None):
    detect = detect or DetectConfig()
    if name in ("running_avg", "frame_diff"):
        cfg = detect.model_copy(update={"threshold": int(value)})
        return lambda: make_detector(name, cfg)
    if name == "reichardt":
        return lambda: ReichardtDetector(detect, threshold=float(value))
    if name == "mog2":
        def f():
            d = make_detector("mog2", detect)
            d._make = lambda: cv2.createBackgroundSubtractorMOG2(history=500, varThreshold=float(value),
                                                                 detectShadows=True)
            return d
        return f
    if name == "knn":
        def f():
            d = make_detector("knn", detect)
            d._make = lambda: cv2.createBackgroundSubtractorKNN(history=500, dist2Threshold=float(value),
                                                                detectShadows=True)
            return d
        return f
    raise ValueError(name)


def main() -> int:
    import bench

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("manifest")
    ap.add_argument("--out", required=True)
    ap.add_argument("--detectors", default=",".join(GRID))
    args = ap.parse_args()
    base = Path(args.manifest).resolve().parent
    specs = [s for s in json.loads(Path(args.manifest).read_text()) if is_tuning(s) and "augment" not in s]
    for s in specs:
        s["cdnet"] = str(base / s["cdnet"]) if not Path(s["cdnet"]).is_absolute() else s["cdnet"]
    detect, record, state = DetectConfig(), RecordConfig(), StateConfig()
    names = args.detectors.split(",")
    variants = {f"{n}={v}": (n, v) for n in names for v in GRID[n][1]}
    factories = {k: make_factory(n, v, detect) for k, (n, v) in variants.items()}
    results = []
    for s in specs:
        t0 = time.time()
        frames = bench.load_frames(s)
        r = bench.run_clip(s, detect, record, state, list(variants), factories=factories, frames=frames)
        results.append(r)
        print(f"{s['name']:28s} {r.frames:5d} fr gt={len(r.gt_events)} ({time.time() - t0:.0f} s)", file=sys.stderr,
              flush=True)
    table = {}
    for k, (n, v) in variants.items():
        m = bench.pooled([bench.clip_counts(r, k) for r in results])
        table.setdefault(n, []).append((v, m))
    best = {}
    print("| Detector | knob | value | event F1 | false alarms/h | frame F1 |\n|---|---|---|---|---|---|")
    for n, rows in table.items():
        for v, m in rows:
            print(f"| {n} | {GRID[n][0]} | {v} | {m['event_f1']:.3f} | {m['false_alarms_per_hour']:.1f} | "
                  f"{m['frame_f1']:.3f} |")
        v, m = max(rows, key=lambda vm: (round(vm[1]["event_f1"], 3), -vm[1]["false_alarms_per_hour"],
                                         vm[1]["frame_f1"]))
        best[n] = {"knob": GRID[n][0], "value": v, "tuning_event_f1": m["event_f1"], "tuning_frame_f1": m["frame_f1"]}
    Path(args.out).write_text(json.dumps({"tuning_clips": sorted(TUNING_CLIPS), "best": best}, indent=1))
    print("\nbest:", json.dumps(best))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

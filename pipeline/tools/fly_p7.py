"""Plan phase 7: night mode with fly_coherent at night. Protocol: FINDINGS.md "Plan phase 7".

    python tools/fly_p7.py run [--workers 3]
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import bench  # noqa: E402
import edge8  # noqa: E402
import fly42 as F  # noqa: E402
import fly_kr as K  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from camwatch.detector.fly import NightMode  # noqa: E402

OUT = ROOT / "bench" / "fly_p7"
DETS = ["nm_fly", "nm_old", "running_avg_local"]


def cfg():
    return DetectConfig().model_copy(update={"analysis_height": 200, "min_area_pct": 0.02, "threshold": 45})


def facs():
    c = cfg()
    return {"nm_fly": lambda: NightMode(c, camera_gain=False, night_detector="fly_coherent"),
            "nm_old": lambda: NightMode(c, camera_gain=False), "running_avg_local": lambda: make_detector("running_avg_local", c)}


def job(j):
    cv2.setNumThreads(1)
    if j["set"] == "night":
        fr = F.syn_frames(j["case"], edge8.median_bg(j["unit"]), j["seed"], 0.6)
        spec, rec = {"name": j["unit"], "scene": "p7", "fps": 25}, RecordConfig(merge_window_seconds=5)
    else:
        fr, spec, rec = None, j["spec"], RecordConfig()
    r = bench.run_clip(spec, DetectConfig(), rec, StateConfig(), DETS, factories=facs(), frames=fr)
    return {"set": j["set"], "unit": j["unit"], "rows": {n: bench.clip_counts(r, n) for n in DETS}}


def cost():
    cv2.setNumThreads(1)
    fr = K._frames640(300)
    d = facs()["nm_fly"]()
    ts = []
    for i, f in enumerate(fr):
        s = time.perf_counter()
        d.process(f, i / 10)
        ts.append(time.perf_counter() - s)
    return 1000 * float(np.mean(ts[20:]))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("cmd", choices=["run", "report"])
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if a.cmd == "run":
        jobs = [{"set": "night", "case": c, "unit": b, "seed": 7900 + 6 * ci + bi}
                for ci, c in enumerate((1, 13)) for bi, b in enumerate(edge8.STATIC_BG)]
        jobs += [{"set": "sunset", "unit": c, "spec": edge8._spec(c, "sunset", "sunset")} for c in edge8.CLIPS]
        jobs += [{"set": "cdnet", "unit": s["name"], "spec": s} for s in K.heldout_specs()]
        (OUT / "cost.json").write_text(json.dumps({"nm_fly_ms": cost()}))
        (OUT / "raw.json").write_text(json.dumps(K.run_pool(job, jobs, a.workers), default=float))
    res = json.loads((OUT / "raw.json").read_text())
    ms = json.loads((OUT / "cost.json").read_text())["nm_fly_ms"]
    fn = lambda x, y: [x["frame_f1"] - y["frame_f1"], x["event_f1"] - y["event_f1"],  # noqa: E731
                       x["false_alarms_per_hour"] - y["false_alarms_per_hour"]]
    col = lambda s, n: [r["rows"][n] for r in res if r["set"] == s]  # noqa: E731
    L = ["### Phase 7: night mode with fly_coherent at night (200 rows, camera_gain false)", "",
         "| set | detector | frame F1 | event F1 | FA/h |", "|---|---|---|---|---|"]
    for s in ("night", "sunset", "cdnet"):
        for n in DETS:
            m = K.pool_rows(col(s, n))
            L.append(f"| {s} | {n} | {m['frame_f1']:.3f} | {m['event_f1']:.3f} | {m['false_alarms_per_hour']:.1f} |")
    A1, a1l, _ = K.boot_rows(col("night", "nm_fly"), col("night", "nm_old"), fn)
    A2, a2l, _ = K.boot_rows(col("night", "nm_fly"), col("night", "running_avg_local"), fn)
    B, _, _ = K.boot_rows(col("sunset", "nm_fly"), col("sunset", "running_avg_local"), fn)
    C, _, _ = K.boot_rows(col("cdnet", "nm_fly"), col("cdnet", "running_avg_local"), fn)
    ok = {"a": A1[0] >= 0.03 and a1l[0] > 0 and A2[0] >= 0.03 and a2l[0] > 0, "b": B[0] >= -0.01 and B[2] <= 1.0,
          "c": C[1] >= -0.01 and C[2] <= 1.0, "d": ms <= 2.0}
    L += ["", f"(a) night Δ vs nm_old {A1[0]:+.3f} [{a1l[0]:+.3f}, …], vs running_avg_local {A2[0]:+.3f} [{a2l[0]:+.3f}, …]; "
              f"(b) sunset Δ frame F1 {B[0]:+.3f}, Δ FA/h {B[2]:+.1f}; (c) CDnet Δ event F1 {C[1]:+.3f}, Δ FA/h {C[2]:+.1f}; "
              f"(d) {ms:.2f} ms → " + ", ".join(f"{k}: {'ok' if v else 'no'}" for k, v in ok.items())
          + f" → **{'PASS' if all(ok.values()) else 'FAIL'}**"]
    t = "\n".join(L)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    print(t)


if __name__ == "__main__":
    main()

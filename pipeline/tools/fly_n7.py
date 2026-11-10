"""N7: two fixes for N6 (Reichardt half at 100 rows; 1 s hold). Protocol: FINDINGS.md "N7".

    python tools/fly_n7.py run [--workers 6]
    python tools/fly_n7.py report
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import bench  # noqa: E402
import edge8  # noqa: E402
import fly42 as F  # noqa: E402
import fly_kr as K  # noqa: E402
import fly_n5 as N5  # noqa: E402
import fly_n6 as N6  # noqa: E402
import fly_r8 as R8  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from camwatch.detector.fly import FlyCoherent  # noqa: E402
from tune import make_factory  # noqa: E402

OUT = ROOT / "bench" / "fly_n7"
NAMES = ["coh_mog2_n7", "coh_local_n7", "fly_coherent", "mog2", "running_avg_local"]  # all at 200s
SETS = N6.SETS


def fac(n):
    d = DetectConfig().model_copy(update=N5.S200)
    if n == "coh_mog2_n7":
        return lambda: FlyCoherent(d, presence="mog2", fly_height=100, hold_s=1.0)
    if n == "coh_local_n7":
        return lambda: FlyCoherent(d, fly_height=100, hold_s=1.0)
    if n == "fly_coherent":
        return lambda: FlyCoherent(d)
    if n == "mog2":
        return make_factory("mog2", 64, d)
    c = d.model_copy(update={"threshold": 45})
    return lambda: make_detector("running_avg_local", c)


def job(j):
    cv2.setNumThreads(1)
    facs = {k: fac(k) for k in NAMES}
    kind = SETS[j["set"]]
    if kind == "syn":
        frames = F.syn_frames(j["case"], edge8.median_bg(j["unit"]), j["seed"], 0.6)
        spec, rec = {"name": j["unit"], "scene": "n7", "fps": 25}, RecordConfig(merge_window_seconds=5)
    elif kind == "las":
        frames, spec, rec = N5.las_bool(j["unit"]), {"name": j["unit"], "scene": "n7", "fps": 25}, RecordConfig()
    else:
        frames, spec, rec = None, j["spec"], RecordConfig()
    r = bench.run_clip(spec, DetectConfig(), rec, StateConfig(), NAMES, factories=facs, frames=frames)
    return {"set": j["set"], "unit": j["unit"], "rows": {k: bench.clip_counts(r, k) for k in NAMES}}


def jobs():
    J = []
    for s, cases, s0 in (("B busy", (21, 24, 33), 6000), ("N synthetic night", (1, 13), 6100), ("C control", (0,), 6150)):
        J += [{"set": s, "case": c, "unit": b, "seed": s0 + 10 * ci + bi}
              for ci, c in enumerate(cases) for bi, b in enumerate(edge8.STATIC_BG)]
    J += [{"set": "R1 held-out CDnet", "unit": s["name"], "spec": s} for s in K.heldout_specs()]
    J += [{"set": "R2 real night", "unit": c, "spec": edge8._spec(c, "night")} for c in edge8.NIGHT]
    J += [{"set": "R3 LASIESTA", "unit": s} for s in R8.SEQ]
    return J


def cost():
    import time

    import numpy as np
    cv2.setNumThreads(1)
    frames = K._frames640(400)
    out = {}
    for k in NAMES:
        d = fac(k)()
        ts = []
        for i, f in enumerate(frames):
            s = time.perf_counter()
            d.process(f, i / 10)
            ts.append(time.perf_counter() - s)
        out[k] = 1000 * float(np.mean(ts[20:]))
    return out


def report():
    res = json.loads((OUT / "raw.json").read_text())
    ms = json.loads((OUT / "cost.json").read_text())
    fn = lambda x, y: [x["frame_f1"] - y["frame_f1"], x["false_alarms_per_hour"] - y["false_alarms_per_hour"]]  # noqa: E731
    L = ["### N7 (all at 200 rows + min area 0.02 %)", "",
         "| set | coh_mog2_n7 | mog2 | coh_local_n7 | fly_coherent | running_avg_local | A: Δ vs mog2 [95 %] | A: Δ FA/h | B: Δ n7 − fly_coherent [95 %] | B: Δ FA/h |",
         "|---|---|---|---|---|---|---|---|---|---|"]
    a_checks, b_checks = [], []
    for s in SETS:
        rows = [r for r in res if r["set"] == s]
        col = lambda n: [r["rows"][n] for r in rows]  # noqa: E731
        f1 = {n: K.pool_rows(col(n))["frame_f1"] for n in NAMES}
        P, Pl, Pu = K.boot_rows(col("coh_mog2_n7"), col("mog2"), fn)
        Q, Ql, Qu = K.boot_rows(col("coh_mog2_n7"), col("running_avg_local"), fn)
        B, Bl, Bu = K.boot_rows(col("coh_local_n7"), col("fly_coherent"), fn)
        L.append(f"| {s} | {f1['coh_mog2_n7']:.3f} | {f1['mog2']:.3f} | {f1['coh_local_n7']:.3f} | {f1['fly_coherent']:.3f} | "
                 f"{f1['running_avg_local']:.3f} | {P[0]:+.3f} [{Pl[0]:+.3f}, {Pu[0]:+.3f}] | {P[1]:+.1f} | "
                 f"{B[0]:+.3f} [{Bl[0]:+.3f}, {Bu[0]:+.3f}] | {B[1]:+.1f} |")
        if s == "N synthetic night":
            a_checks.append((s, P[0] >= 0.03 and Pl[0] > 0))
        else:
            a_checks.append((s, P[0] >= -0.02 and P[1] <= 1.0))
        if s == "B busy":
            a_checks.append(("B busy vs running_avg_local", Q[0] >= 0.03 and Ql[0] > 0))
        b_checks.append((s, B[0] >= -0.01 and B[1] <= 0.0))
    a_cost, b_cost = ms["coh_mog2_n7"] <= 2.0, ms["coh_local_n7"] <= 1.7
    a_ok = all(ok for _, ok in a_checks) and a_cost
    b_ok = all(ok for _, ok in b_checks) and b_cost
    L += ["", "Cost ms/frame: " + ", ".join(f"{n} {v:.2f}" for n, v in ms.items()),
          "Test A checks failed: " + (", ".join(s for s, ok in a_checks if not ok) or "none") +
          f"; cost {'ok' if a_cost else 'over 2 ms'} → **{'PASS' if a_ok else 'FAIL'}**",
          "Test B checks failed: " + (", ".join(s for s, ok in b_checks if not ok) or "none") +
          f"; cost {'ok' if b_cost else 'over 1.7 ms'} → **{'PASS' if b_ok else 'FAIL'}**"]
    t = "\n".join(L)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    return t


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["run", "report"])
    ap.add_argument("--workers", type=int, default=6)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if a.cmd == "run":
        (OUT / "cost.json").write_text(json.dumps(cost()))
        (OUT / "raw.json").write_text(json.dumps(K.run_pool(job, jobs(), a.workers), default=float))
    print(report())


if __name__ == "__main__":
    main()

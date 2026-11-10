"""N6: coherence filter on MOG2 presence. Protocol: FINDINGS.md "N6".

    python tools/fly_n6.py run [--workers 6]
    python tools/fly_n6.py report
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
import fly_n5 as N5  # noqa: E402
import fly_r8 as R8  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from camwatch.detector.fly import FlyCoherent  # noqa: E402
from tune import make_factory  # noqa: E402

OUT = ROOT / "bench" / "fly_n6"
BASE = ["fly_coherent_mog2", "mog2", "fly_coherent", "running_avg_local"]
NAMES = [f"{n}@{c}" for c in ("100", "200s") for n in BASE]
SETS = {"B busy": "syn", "N synthetic night": "syn", "C control": "syn", "R1 held-out CDnet": "real",
        "R2 real night": "real", "R3 LASIESTA": "las"}


def fac(key):
    n, ck = key.split("@")
    d = DetectConfig().model_copy(update=N5.S200 if ck == "200s" else {})
    if n == "fly_coherent_mog2":
        return lambda: FlyCoherent(d, presence="mog2")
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
        spec, rec = {"name": j["unit"], "scene": "n6", "fps": 25}, RecordConfig(merge_window_seconds=5)
    elif kind == "las":
        frames, spec, rec = N5.las_bool(j["unit"]), {"name": j["unit"], "scene": "n6", "fps": 25}, RecordConfig()
    else:
        frames, spec, rec = None, j["spec"], RecordConfig()
    r = bench.run_clip(spec, DetectConfig(), rec, StateConfig(), NAMES, factories=facs, frames=frames)
    return {"set": j["set"], "unit": j["unit"], "rows": {k: bench.clip_counts(r, k) for k in NAMES}}


def jobs():
    J = []
    for s, cases, s0 in (("B busy", (21, 24, 33), 5800), ("N synthetic night", (1, 13), 5900), ("C control", (0,), 5950)):
        J += [{"set": s, "case": c, "unit": b, "seed": s0 + 10 * ci + bi}
              for ci, c in enumerate(cases) for bi, b in enumerate(edge8.STATIC_BG)]
    J += [{"set": "R1 held-out CDnet", "unit": s["name"], "spec": s} for s in K.heldout_specs()]
    J += [{"set": "R2 real night", "unit": c, "spec": edge8._spec(c, "night")} for c in edge8.NIGHT]
    J += [{"set": "R3 LASIESTA", "unit": s} for s in R8.SEQ]
    return J


def cost():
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
    lines = ["### N6 coherence filter on MOG2 presence", "",
             "| setting | set | fly_coherent_mog2 | mog2 | fly_coherent | running_avg_local | Δ vs mog2 [95 %] | Δ FA/h vs mog2 | Δ vs running_avg_local [95 %] |",
             "|---|---|---|---|---|---|---|---|---|"]
    verdict = {}
    for ck in ("100", "200s"):
        k = lambda n: f"{n}@{ck}"  # noqa: E731
        checks = []
        for s in SETS:
            rows = [r for r in res if r["set"] == s]
            col = lambda n: [r["rows"][k(n)] for r in rows]  # noqa: E731
            P, L, U = K.boot_rows(col("fly_coherent_mog2"), col("mog2"), fn)
            Q, ql, qh = K.boot_rows(col("fly_coherent_mog2"), col("running_avg_local"), fn)
            f1 = {n: K.pool_rows(col(n))["frame_f1"] for n in BASE}
            lines.append(f"| {ck} | {s} | {f1['fly_coherent_mog2']:.3f} | {f1['mog2']:.3f} | {f1['fly_coherent']:.3f} | "
                         f"{f1['running_avg_local']:.3f} | {P[0]:+.3f} [{L[0]:+.3f}, {U[0]:+.3f}] | {P[1]:+.1f} | "
                         f"{Q[0]:+.3f} [{ql[0]:+.3f}, {qh[0]:+.3f}] |")
            if s == "N synthetic night":
                checks.append(P[0] >= 0.03 and L[0] > 0)
            else:
                checks.append(P[0] >= -0.02 and P[1] <= 1.0)
            if s == "B busy":
                checks.append(Q[0] >= 0.03 and ql[0] > 0)
        cost_ok = ms[k("fly_coherent_mog2")] <= 2.0
        verdict[ck] = (all(checks) and cost_ok, cost_ok, sum(checks), len(checks))
    lines += ["", "Cost ms/frame: " + ", ".join(f"{n} {v:.2f}" for n, v in ms.items())]
    for ck, (ok, cok, n, m) in verdict.items():
        lines.append(f"{ck}: {n}/{m} accuracy checks, cost {'ok' if cok else 'over 2 ms'} → **{'PASS' if ok else 'FAIL'}**")
    t = "\n".join(lines)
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

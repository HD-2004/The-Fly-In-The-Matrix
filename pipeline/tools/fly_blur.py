"""Rougher blur for fly_coherent (21x21 box instead of sigma-6 Gaussian). Protocol: FINDINGS.md "Rougher blur".

    python tools/fly_blur.py speed            # -> bench/fly_blur/speed.json
    python tools/fly_blur.py run [--workers 6]
    python tools/fly_blur.py report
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
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from camwatch.detector.fly import FlyCoherent  # noqa: E402

OUT = ROOT / "bench" / "fly_blur"
NAMES = ["coh_gauss", "coh_box", "running_avg_local"]  # all at 200 rows + min area 0.02 %
SETS = N5.SETS


def fac(n):
    d = DetectConfig().model_copy(update=N5.S200)
    if n == "coh_gauss":
        return lambda: FlyCoherent(d)
    if n == "coh_box":
        return lambda: FlyCoherent(d, local_blur="box")
    c = d.model_copy(update={"threshold": 45})
    return lambda: make_detector("running_avg_local", c)


def job(j):
    cv2.setNumThreads(1)
    facs = {k: fac(k) for k in NAMES}
    kind = SETS[j["set"]]
    if kind == "syn":
        frames = F.syn_frames(j["case"], edge8.median_bg(j["unit"]), j["seed"], 0.6)
        spec, rec = {"name": j["unit"], "scene": "blur", "fps": 25}, RecordConfig(merge_window_seconds=5)
    elif kind == "las":
        frames, spec, rec = N5.las_bool(j["unit"]), {"name": j["unit"], "scene": "blur", "fps": 25}, RecordConfig()
    else:
        frames, spec, rec = None, j["spec"], RecordConfig()
    r = bench.run_clip(spec, DetectConfig(), rec, StateConfig(), NAMES, factories=facs, frames=frames)
    return {"set": j["set"], "unit": j["unit"], "rows": {k: bench.clip_counts(r, k) for k in NAMES}}


def speed():
    cv2.setNumThreads(1)
    frames = K._frames640(400)
    out = {}
    for k in ("coh_gauss", "coh_box"):
        d = fac(k)()
        ts = []
        for i, f in enumerate(frames):
            s = time.perf_counter()
            d.process(f, i / 10)
            ts.append(time.perf_counter() - s)
        out[k] = round(1000 * float(np.mean(ts[20:])), 3)
        print(k, out[k], "ms", flush=True)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "speed.json").write_text(json.dumps(out))
    return out


def report():
    res = json.loads((OUT / "raw.json").read_text())
    sp = json.loads((OUT / "speed.json").read_text())
    fn = lambda x, y: [x["frame_f1"] - y["frame_f1"], x["false_alarms_per_hour"] - y["false_alarms_per_hour"]]  # noqa: E731
    L = [f"### Rougher blur for fly_coherent (200 rows). Speed: gauss {sp['coh_gauss']:.2f} ms, box {sp['coh_box']:.2f} ms", "",
         "| set | gauss F1 | box F1 | ral F1 | Δ box − gauss [95 %] | Δ FA/h | box − ral [95 %] |",
         "|---|---|---|---|---|---|---|"]
    a_ok, b_ok, c_ok = [], [], False
    for s in SETS:
        rows = [r for r in res if r["set"] == s]
        col = lambda n: [r["rows"][n] for r in rows]  # noqa: E731
        P, lo, hi = K.boot_rows(col("coh_box"), col("coh_gauss"), fn)
        Q, ql, qh = K.boot_rows(col("coh_box"), col("running_avg_local"), fn)
        f1 = {n: K.pool_rows(col(n))["frame_f1"] for n in NAMES}
        L.append(f"| {s} | {f1['coh_gauss']:.3f} | {f1['coh_box']:.3f} | {f1['running_avg_local']:.3f} | "
                 f"{P[0]:+.3f} [{lo[0]:+.3f}, {hi[0]:+.3f}] | {P[1]:+.1f} | {Q[0]:+.3f} [{ql[0]:+.3f}, {qh[0]:+.3f}] |")
        a_ok.append(P[0] >= -0.01)
        b_ok.append(P[1] <= 1.0)
        if s == "S2 synthetic night":
            c_ok = Q[0] >= 0.03 and ql[0] > 0
    speed_ok = sp["coh_box"] <= 1.5
    ok = speed_ok and all(a_ok) and all(b_ok) and c_ok
    L += ["", f"Speed bar (box ≤ 1.5 ms): {'ok' if speed_ok else 'no'}; (a) every set F1 loss ≤ 0.01: {'ok' if all(a_ok) else 'no'}; "
              f"(b) FA/h ≤ +1.0: {'ok' if all(b_ok) else 'no'}; (c) night beats running_avg_local by ≥ 0.03: "
              f"{'ok' if c_ok else 'no'} → **{'PASS' if ok else 'FAIL'}**"]
    t = "\n".join(L)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    return t


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["speed", "run", "report"])
    ap.add_argument("--workers", type=int, default=6)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if a.cmd == "speed":
        speed()
    elif a.cmd == "run":
        speed()
        (OUT / "raw.json").write_text(json.dumps(K.run_pool(job, N5.jobs(), a.workers), default=float))
        print(report())
    else:
        print(report())


if __name__ == "__main__":
    main()

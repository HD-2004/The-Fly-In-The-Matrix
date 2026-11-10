"""N5: fly detectors at 200 analysis rows + min area 0.02 %. Protocol: FINDINGS.md "N5".

    python tools/fly_n5.py run [--workers 6]
    python tools/fly_n5.py report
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
import fly_r8 as R8  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from tune import make_factory  # noqa: E402

OUT = ROOT / "bench" / "fly_n5"
S200 = {"analysis_height": 200, "min_area_pct": 0.02}
FLY = ["reichardt", "fly_hybrid", "fly_coherent"]
CLASSIC = ["running_avg", "running_avg_local", "mog2"]
NAMES = [f"{n}@200s" for n in FLY + CLASSIC] + ["fly_coherent@100"]
SETS = {"S1 bird+ball": "syn", "S2 synthetic night": "syn", "S3 control": "syn", "R1 held-out CDnet": "real",
        "R2 real night": "real", "R3 LASIESTA": "las"}


def fac(key):
    n, ck = key.split("@")
    d = DetectConfig().model_copy(update=S200 if ck == "200s" else {})
    if n in ("running_avg", "mog2"):
        return make_factory(n, 45 if n == "running_avg" else 64, d)
    if n == "reichardt":
        return make_factory(n, 0.016, d)
    if n == "running_avg_local":
        c = d.model_copy(update={"threshold": 45})
        return lambda: make_detector("running_avg_local", c)
    return lambda: make_detector(n, d)


def las_bool(sid):
    for ts, im, gt in R8.seq_frames(sid):
        m, still = R8.objects(gt)
        import numpy as np
        fg = still | np.logical_or.reduce(list(m.values()))
        yield ts, im, bool(fg.mean() >= 0.001), True


def job(j):
    cv2.setNumThreads(1)
    facs = {k: fac(k) for k in NAMES}
    kind = SETS[j["set"]]
    if kind == "syn":
        frames = F.syn_frames(j["case"], edge8.median_bg(j["unit"]), j["seed"], 0.6)
        spec, rec = {"name": j["unit"], "scene": "n5", "fps": 25}, RecordConfig(merge_window_seconds=5)
    elif kind == "las":
        frames, spec, rec = las_bool(j["unit"]), {"name": j["unit"], "scene": "n5", "fps": 25}, RecordConfig()
    else:
        frames, spec, rec = None, j["spec"], RecordConfig()
    r = bench.run_clip(spec, DetectConfig(), rec, StateConfig(), NAMES, factories=facs, frames=frames)
    return {"set": j["set"], "unit": j["unit"], "rows": {k: bench.clip_counts(r, k) for k in NAMES}}


def jobs():
    J = []
    for s, cases, s0 in (("S1 bird+ball", (34, 35), 5600), ("S2 synthetic night", (1, 13), 5700), ("S3 control", (0,), 5650)):
        J += [{"set": s, "case": c, "unit": b, "seed": s0 + 10 * ci + bi}
              for ci, c in enumerate(cases) for bi, b in enumerate(edge8.STATIC_BG)]
    J += [{"set": "R1 held-out CDnet", "unit": s["name"], "spec": s} for s in K.heldout_specs()]
    J += [{"set": "R2 real night", "unit": c, "spec": edge8._spec(c, "night")} for c in edge8.NIGHT]
    J += [{"set": "R3 LASIESTA", "unit": s} for s in R8.SEQ]
    return J


def verdict(rows, case_kind="real"):
    shim = [{"rows": {k.split("@")[0]: v for k, v in r["rows"].items() if k.endswith("@200s")}} for r in rows]
    fb = F.pick(shim, FLY)
    cb = F.pick(shim, CLASSIC)
    a, b = [r["rows"][fb] for r in shim], [r["rows"][cb] for r in shim]
    fn = lambda x, y: [x["event_f1"] - y["event_f1"], x["false_alarms_per_hour"] - y["false_alarms_per_hour"],  # noqa: E731
                       x["frame_f1"] - y["frame_f1"]]
    P, L, U = K.boot_rows(a, b, fn)
    fly_ok = [P[0] >= 0.03 and L[0] > 0, P[1] <= -1.0 and U[1] < 0, P[2] >= 0.03 and L[2] > 0]
    cls_ok = [P[0] <= -0.03 and U[0] < 0, P[1] >= 1.0 and L[1] > 0, P[2] <= -0.03 and U[2] < 0]
    v = "mixed" if any(fly_ok) and any(cls_ok) else "fly" if any(fly_ok) else "classic" if any(cls_ok) else "tie"
    c2 = [r["rows"]["fly_coherent@200s"] for r in rows]
    c1 = [r["rows"]["fly_coherent@100"] for r in rows]
    Q, ql, qh = K.boot_rows(c2, c1, fn)
    return fb, cb, K.pool_rows(a), K.pool_rows(b), P, L, U, v, Q, ql, qh


def report():
    res = json.loads((OUT / "raw.json").read_text())
    speed = json.loads((ROOT / "bench" / "fly_speed.json").read_text())
    lines = ["### N5 fly vs classic, all at 200 rows + min area 0.02 %", "",
             "| set | units | fly best | classic best | fly: event F1 / FA/h / frame F1 | classic | Δ event F1 [95 %] | Δ FA/h | Δ frame F1 [95 %] | verdict | fly_coherent 200s − 100: Δ frame F1 |",
             "|---|---|---|---|---|---|---|---|---|---|---|"]
    vs = {}
    for s in SETS:
        rows = [r for r in res if r["set"] == s]
        fb, cb, pa, pb, P, L, U, v, Q, ql, qh = verdict(rows)
        vs[s] = (v, fb)
        lines.append(f"| {s} | {len(rows)} | {fb} | {cb} | {pa['event_f1']:.2f} / {pa['false_alarms_per_hour']:.1f} / {pa['frame_f1']:.3f} | "
                     f"{pb['event_f1']:.2f} / {pb['false_alarms_per_hour']:.1f} / {pb['frame_f1']:.3f} | "
                     f"{P[0]:+.3f} [{L[0]:+.3f}, {U[0]:+.3f}] | {P[1]:+.1f} [{L[1]:+.1f}, {U[1]:+.1f}] | "
                     f"{P[2]:+.3f} [{L[2]:+.3f}, {U[2]:+.3f}] | **{v}** | {Q[2]:+.3f} [{ql[2]:+.3f}, {qh[2]:+.3f}] |")
    wins = [s for s, (v, _) in vs.items() if v == "fly"]
    cost_ok = all(speed.get(f"{vs[s][1]}@200s", {}).get("mean_ms", 99) <= 2.0 for s in wins)
    ok = (bool(wins) and all(vs[s][0] not in ("classic", "mixed") for s in ("R1 held-out CDnet", "R2 real night", "R3 LASIESTA"))
          and vs["S3 control"][0] == "tie" and cost_ok)
    lines += ["", f"Fly wins: {', '.join(wins) or 'none'}. Claim 'fly helps at 200s' → **{'PASS' if ok else 'FAIL'}**"]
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
        (OUT / "raw.json").write_text(json.dumps(K.run_pool(job, jobs(), a.workers), default=float))
    print(report())


if __name__ == "__main__":
    main()

"""Plan phase 1: alerts for people who arrive during nuisance motion. Protocol: FINDINGS.md "Plan phase 1".

    python tools/fly_p1.py calib [--workers 3]   # seeds 7000-7019: pick N for fly_gate
    python tools/fly_p1.py test  [--workers 3]   # seeds 7100-7159 + 28 held-out CDnet runs
    python tools/fly_p1.py report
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
from camwatch.detector.fly import FlyCoherent  # noqa: E402
from tune import make_factory  # noqa: E402

OUT = ROOT / "bench" / "fly_p1"
S200 = {"analysis_height": 200, "min_area_pct": 0.02}
GATES = [1, 2, 4]
GAP = 1125  # 45 s at 25 fps, longer than the 30 s product merge window
CALIB = {"insects": 13, "fan": 21}
TEST = {"insects": 13, "headlights": 1, "control": 0, "fan": 21, "road": 24}


def factories(names):
    d = DetectConfig().model_copy(update=S200)
    f = {"running_avg_local": lambda: make_detector("running_avg_local", d.model_copy(update={"threshold": 45})),
         "mog2": make_factory("mog2", 64, d), "fly_coherent": lambda: FlyCoherent(d)}
    for g in GATES:
        f[f"fly_gate{g}"] = (lambda g=g: FlyCoherent(d, gate_s=float(g)))
    return {n: f[n] for n in names}


def alert_counts(r, n):
    """Alert recall and false opens for one detector on one clip (product state machine)."""
    starts = [p[0] for p in r.pred[n]]
    gt = r.gt_events
    hit = sum(1 for g in gt if any(g[0] - 1.0 <= s <= g[0] + 3.0 for s in starts))
    false_open = sum(1 for s in starts if not any(g[0] - 1.0 <= s <= g[1] + 1.0 for g in gt))
    return {"gt": len(gt), "alert_hit": hit, "false_open": false_open, "hours": r.seconds / 3600.0}


def job(j):
    cv2.setNumThreads(1)
    names = j["dets"]
    if j["kind"] == "syn":
        frames = F.syn_frames(j["case"], edge8.median_bg(j["unit"]), j["seed"], 0.6, gap=GAP)
        spec = {"name": j["unit"], "scene": "p1", "fps": 25}
    else:
        frames, spec = None, j["spec"]
    r = bench.run_clip(spec, DetectConfig(), RecordConfig(), StateConfig(), names, factories=factories(names), frames=frames)
    return {"set": j["set"], "unit": j["unit"], "alert": {n: alert_counts(r, n) for n in names},
            "rows": {n: bench.clip_counts(r, n) for n in names}}


def syn_jobs(sets, seed0, dets):
    return [{"set": s, "kind": "syn", "case": c, "unit": b, "seed": seed0 + 6 * si + bi, "dets": dets}
            for si, (s, c) in enumerate(sets.items()) for bi, b in enumerate(edge8.STATIC_BG)]


def pool_alert(rows, n):
    gt = sum(r["alert"][n]["gt"] for r in rows)
    hit = sum(r["alert"][n]["alert_hit"] for r in rows)
    fo = sum(r["alert"][n]["false_open"] for r in rows)
    h = sum(r["alert"][n]["hours"] for r in rows)
    return (hit / gt if gt else float("nan")), (fo / h if h else float("nan"))


def boot_alert(a_rows, n_a, n_b, boot=1000):
    rng = np.random.default_rng(0)
    point = pool_alert(a_rows, n_a)[0] - pool_alert(a_rows, n_b)[0]
    bs = []
    for _ in range(boot):
        pk = [a_rows[i] for i in rng.integers(0, len(a_rows), len(a_rows))]
        bs.append(pool_alert(pk, n_a)[0] - pool_alert(pk, n_b)[0])
    lo, hi = np.percentile(bs, [2.5, 97.5])
    return point, lo, hi


def cost(name):
    cv2.setNumThreads(1)
    frames = K._frames640(400)
    d = factories([name])[name]()
    ts = []
    for i, f in enumerate(frames):
        s = time.perf_counter()
        d.process(f, i / 10)
        ts.append(time.perf_counter() - s)
    return 1000 * float(np.mean(ts[20:]))


def cmd_calib(w):
    dets = ["running_avg_local"] + [f"fly_gate{g}" for g in GATES]
    res = K.run_pool(job, syn_jobs(CALIB, 7000, dets), w)
    (OUT / "calib.json").write_text(json.dumps(res, default=float))
    scores = {g: float(np.mean([pool_alert([r for r in res if r["set"] == s], f"fly_gate{g}")[0] for s in CALIB]))
              for g in GATES}
    best = max(GATES, key=lambda g: (round(scores[g], 6), g))  # ties go to the larger N
    (OUT / "chosen.json").write_text(json.dumps({"scores": scores, "gate_s": best}, indent=1))
    print("calibration mean alert recall:", scores, "-> N =", best)


def cmd_test(w):
    g = json.loads((OUT / "chosen.json").read_text())["gate_s"]
    dets = ["running_avg_local", "mog2", "fly_coherent", f"fly_gate{g}"]
    jobs = syn_jobs(TEST, 7100, dets)
    jobs += [{"set": "cdnet", "kind": "real", "unit": s["name"], "spec": s, "dets": dets} for s in K.heldout_specs()]
    res = K.run_pool(job, jobs, w)
    (OUT / "test.json").write_text(json.dumps(res, default=float))
    (OUT / "cost.json").write_text(json.dumps({n: cost(n) for n in ("fly_coherent", f"fly_gate{g}")}))
    print(report())


def report():
    ch = json.loads((OUT / "chosen.json").read_text())
    g = ch["gate_s"]
    res = json.loads((OUT / "test.json").read_text())
    ms = json.loads((OUT / "cost.json").read_text())
    dets = ["running_avg_local", "mog2", "fly_coherent", f"fly_gate{g}"]
    L = [f"### Phase 1 test (gap 45 s, product merge window 30 s). Calibration alert recall {ch['scores']} -> N = {g}", "",
         "| set | detector | alert recall | false opens/h | event F1 | o2o F1 |", "|---|---|---|---|---|---|"]
    for s in list(TEST) + ["cdnet"]:
        rows = [r for r in res if r["set"] == s]
        for n in dets:
            ar, fo = pool_alert(rows, n)
            m = K.pool_rows([r["rows"][n] for r in rows])
            L.append(f"| {s} | {n} | {ar:.3f} | {fo:.1f} | {m['event_f1']:.3f} | {m['o2o_f1']:.3f} |")
    ins = [r for r in res if r["set"] == "insects"]
    cand = max(("fly_coherent", f"fly_gate{g}"), key=lambda n: pool_alert(ins, n)[0])
    P, lo, hi = boot_alert(ins, cand, "running_avg_local")
    a = P >= 0.25 and lo > 0
    b_fail = []
    for s in ("control", "headlights", "fan", "road"):
        rows = [r for r in res if r["set"] == s]
        ca, cf = pool_alert(rows, cand)
        ra, rf = pool_alert(rows, "running_avg_local")
        if ca < ra - 0.05 or cf > rf + 1.0:
            b_fail.append(s)
    cd = [r for r in res if r["set"] == "cdnet"]
    mc, mr = K.pool_rows([r["rows"][cand] for r in cd]), K.pool_rows([r["rows"]["running_avg_local"] for r in cd])
    c = mc["event_f1"] >= mr["event_f1"] - 0.01 and mc["false_alarms_per_hour"] <= mr["false_alarms_per_hour"] + 1.0
    d = ms[cand] <= 2.0
    ok = a and not b_fail and c and d
    L += ["", f"Candidate {cand}: (a) insects alert recall Δ {P:+.3f} [{lo:+.3f}, {hi:+.3f}] {'ok' if a else 'no'}; "
              f"(b) fails on: {', '.join(b_fail) or 'none'}; (c) CDnet event F1 {mc['event_f1']:.3f} vs {mr['event_f1']:.3f}, "
              f"FA/h {mc['false_alarms_per_hour']:.1f} vs {mr['false_alarms_per_hour']:.1f} {'ok' if c else 'no'}; "
              f"(d) {ms[cand]:.2f} ms {'ok' if d else 'no'} → **{'PASS' if ok else 'FAIL'}**"]
    t = "\n".join(L)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    return t


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["calib", "test", "report"])
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"calib": lambda: cmd_calib(a.workers), "test": lambda: cmd_test(a.workers), "report": lambda: print(report())}[a.cmd]()


if __name__ == "__main__":
    main()

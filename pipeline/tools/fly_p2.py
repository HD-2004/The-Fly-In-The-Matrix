"""Plan phase 2: fly motion detector bake-off. Protocol: FINDINGS.md "Plan phase 2".

    python tools/fly_p2.py speed
    python tools/fly_p2.py calib   [--workers 3]
    python tools/fly_p2.py confirm [--workers 3]
    python tools/fly_p2.py report
"""

from __future__ import annotations

import argparse
import functools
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
import fly_r1 as R1  # noqa: E402
import fly_r2 as R2  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector.experimental import ReichardtPlus  # noqa: E402
from camwatch.detector.fly import FlyCoherent  # noqa: E402

OUT = ROOT / "bench" / "fly_p2"
S200 = {"analysis_height": 200, "min_area_pct": 0.02}
VARIANTS = {"V0": {}, "V1": {"mixed_w": 0.0}, "V2": {"mixed_w": 0.5}, "V3": {"arm3_k": 4.0},
            "V4": {"offsets": (1, 2, 4)}, "V5": {"adapt_s": 2.0}}


def wire_job(j):
    cv2.setNumThreads(1)
    R1.ReichardtPlus = functools.partial(ReichardtPlus, **VARIANTS[j["v"]])  # the stream's correlator becomes the variant
    name = j["bg"]
    bg = edge8.dyn_seq(name) if (name in edge8.DYN_BG or name in R1.TEST_DYN) else edge8.median_bg(name)
    pr, meth, src, st = R2.r1_sets()["reichardt"]
    gts, out = R1.stream(bg, j["case"], j["trials"], j["seed"], {"w": (pr, meth, src, st)})
    return {"kind": "wire", "v": j["v"], "bg": name, "case": j["case"], "gts": gts, "out": out}


def night_job(j):
    cv2.setNumThreads(1)
    d = DetectConfig().model_copy(update=S200)
    frames = F.syn_frames(j["case"], edge8.median_bg(j["unit"]), j["seed"], 0.6)
    names = list(j["vs"])
    facs = {v: (lambda v=v: FlyCoherent(d, fly_kw=VARIANTS[v])) for v in names}
    r = bench.run_clip({"name": j["unit"], "scene": "p2", "fps": 25}, DetectConfig(), RecordConfig(merge_window_seconds=5),
                       StateConfig(), names, factories=facs, frames=frames)
    return {"kind": "night", "unit": j["unit"], "case": j["case"], "rows": {v: bench.clip_counts(r, v) for v in names}}


def any_job(j):
    return wire_job(j) if j["kind"] == "wire" else night_job(j)


def jobs(vs, bgs, seed0):
    J = [{"kind": "wire", "v": v, "case": c, "bg": b, "seed": seed0 + 20 * ci + bi, "trials": K.TRIALS[c]}
         for v in vs for ci, c in enumerate(K.CASES) for bi, b in enumerate(bgs)]
    J += [{"kind": "night", "vs": vs, "case": c, "unit": b, "seed": seed0 + 90 + 6 * ci + bi}
          for ci, c in enumerate((1, 13)) for bi, b in enumerate(edge8.STATIC_BG)]
    return J


def wire_acc(res, v):
    recs = []
    for r in res:
        if r["kind"] == "wire" and r["v"] == v:
            recs += K.score_tripwire(r["gts"], r["out"]["w"])[0]
    return sum(x["correct"] for x in recs) / max(1, len(recs)), len(recs)


def night_f1(res, v):
    return K.pool_rows([r["rows"][v] for r in res if r["kind"] == "night"])["frame_f1"]


def cmd_speed():
    cv2.setNumThreads(1)
    frames = K._frames640(300)
    out = {}
    for v, kw in VARIANTS.items():
        d = ReichardtPlus(DetectConfig().model_copy(update=S200), threshold=0.002, **kw)
        ts = []
        for i, f in enumerate(frames):
            s = time.perf_counter()
            d.process(f, i / 10)
            ts.append(time.perf_counter() - s)
        out[v] = round(1000 * float(np.mean(ts[20:])), 3)
        print(v, out[v], "ms", flush=True)
    (OUT / "speed.json").write_text(json.dumps(out))


def cmd_calib(w):
    sp = json.loads((OUT / "speed.json").read_text())
    vs = [v for v in VARIANTS if sp[v] <= 1.5]
    res = K.run_pool(any_job, jobs(vs, R1.SEEN_BG, 7600), w)
    (OUT / "calib.json").write_text(json.dumps(res, default=float))
    score = {v: (wire_acc(res, v)[0] + night_f1(res, v)) / 2 for v in vs}
    ok = [v for v in vs if v != "V0" and score[v] >= score["V0"] + 0.01]
    pick = max(ok, key=lambda v: score[v]) if ok else None
    (OUT / "pick.json").write_text(json.dumps({"speed": sp, "kept": vs, "score": score, "pick": pick,
                                               "dir": {v: wire_acc(res, v)[0] for v in vs},
                                               "night": {v: night_f1(res, v) for v in vs}}, indent=1))
    print(json.dumps(json.loads((OUT / "pick.json").read_text()), indent=1))


def cmd_confirm(w):
    pk = json.loads((OUT / "pick.json").read_text())["pick"]
    if pk is None:
        print("no variant picked: phase 2 ends at calibration")
        return
    res = K.run_pool(any_job, jobs(["V0", pk], R1.TEST_STATIC + R1.TEST_DYN, 7700), w)
    (OUT / "confirm.json").write_text(json.dumps(res, default=float))
    print(report())


def report():
    p = json.loads((OUT / "pick.json").read_text())
    L = ["### Phase 2 bake-off", "", "| variant | ms/frame | calib direction | calib night F1 | calib score |", "|---|---|---|---|---|"]
    for v in VARIANTS:
        if v in p["kept"]:
            L.append(f"| {v} {VARIANTS[v]} | {p['speed'][v]:.2f} | {p['dir'][v]:.3f} | {p['night'][v]:.3f} | {p['score'][v]:.3f} |")
        else:
            L.append(f"| {v} {VARIANTS[v]} | {p['speed'][v]:.2f} | dropped (speed) | | |")
    L += ["", f"Pick: {p['pick'] or 'none (no variant beats V0 by 0.01)'}"]
    cp = OUT / "confirm.json"
    if p["pick"] and cp.is_file():
        res = json.loads(cp.read_text())
        pk = p["pick"]
        a0, n = wire_acc(res, "V0")
        a1, _ = wire_acc(res, pk)
        wires = [r for r in res if r["kind"] == "wire"]
        units = sorted({(r["bg"], r["case"]) for r in wires})
        rng = np.random.default_rng(0)
        bs = []
        for _ in range(K.BOOT):
            pick_u = [units[i] for i in rng.integers(0, len(units), len(units))]
            sub = [r for u in pick_u for r in wires if (r["bg"], r["case"]) == u]
            bs.append(wire_acc(sub, pk)[0] - wire_acc(sub, "V0")[0])
        lo, hi = np.percentile(bs, [2.5, 97.5])
        nf = night_f1(res, pk) - night_f1(res, "V0")
        a = a1 - a0 >= 0.02 and lo > 0
        b = nf >= -0.01
        L += [f"Confirm ({n} crossings): direction {a1:.3f} vs {a0:.3f}, Δ {a1 - a0:+.3f} [{lo:+.3f}, {hi:+.3f}] (a: {'ok' if a else 'no'}); "
              f"night F1 Δ {nf:+.3f} (b: {'ok' if b else 'no'}); (c) real crossings: "
              + ("run `fly_p2.py real`" if a and b else "not run, (a) or (b) failed") + f" → **{'go to (c)' if a and b else 'FAIL'}**"]
    t = "\n".join(L)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    return t


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["speed", "calib", "confirm", "report"])
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"speed": cmd_speed, "calib": lambda: cmd_calib(a.workers), "confirm": lambda: cmd_confirm(a.workers),
     "report": lambda: print(report())}[a.cmd]()


if __name__ == "__main__":
    main()

"""Plan phase 8: tripwire split into segments. Protocol: FINDINGS.md "Plan phase 8".

    python tools/fly_p8.py run [--workers 3]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import edge8  # noqa: E402
import fly_kr as K  # noqa: E402
import fly_r1 as R1  # noqa: E402
import fly_r2 as R2  # noqa: E402
from camwatch.tripwire import Tripwire  # noqa: E402

OUT = ROOT / "bench" / "fly_p8"
W, H = edge8.W, edge8.H
SEGS = {"S1": 1, "S4": 4}
MH = edge8.walker_mask().shape[0]


def seg_wires(setting, method):
    s = {k: v for k, v in setting.items() if k not in ("segments", "presence")}
    n = setting["segments"]
    x = K.X_LINE / (W - 1)
    return [Tripwire(f"seg{k}", (x, k / n), (x, (k + 1) / n), allowed="positive", method=method, **s) for k in range(n)]


def seg_of(lane, n):
    cy = K.LANES[lane][0] + 2 + MH / 2
    return min(n - 1, int(cy / H * n))


def job(j):
    cv2.setNumThreads(1)
    R1.make_wires = seg_wires  # the stream builds our segmented lines instead of the two lane lines
    name = j["bg"]
    bg = edge8.dyn_seq(name) if name in R1.TEST_DYN else edge8.median_bg(name)
    pr, meth, src, st = R2.r1_sets()["reichardt"]
    ws = {k: (pr, meth, src, {**st, "segments": n}) for k, n in SEGS.items()}
    gts, out = R1.stream(bg, j["case"], j["trials"], j["seed"], ws)
    res = {}
    for k, n in SEGS.items():
        g = [{**x, "wire": f"seg{seg_of(int(x['wire'][4:]), n)}"} for x in gts]
        res[k] = {"gts": g, "out": out[k]}
    return {"bg": name, "case": j["case"], "res": res}


def acc(rows, k, cases):
    recs, sp = [], 0
    for r in rows:
        if r["case"] in cases:
            a, b = K.score_tripwire(r["res"][k]["gts"], r["res"][k]["out"])
            recs += a
            sp += b["spurious_alerts"]
    return sum(x["correct"] for x in recs) / max(1, len(recs)), len(recs), 100 * sp / max(1, len(recs))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("cmd", choices=["run", "report"])
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if a.cmd == "run":
        bgs = R1.TEST_STATIC + R1.TEST_DYN
        pairs = [(c, b) for c in K.CASES for b in bgs]
        jobs = [{"case": c, "bg": b, "seed": 8000 + i, "trials": K.TRIALS[c]} for i, (c, b) in enumerate(pairs)]  # 8000-8047
        (OUT / "raw.json").write_text(json.dumps(K.run_pool(job, jobs, a.workers), default=float))
    rows = json.loads((OUT / "raw.json").read_text())
    L = ["### Phase 8: one full-height tripwire, unsplit (S1) vs 4 segments (S4)", "",
         "| case | S1 direction | S4 direction | crossings | S1 spurious/100 | S4 spurious/100 |", "|---|---|---|---|---|---|"]
    for c in K.CASES:
        a1, n, s1 = acc(rows, "S1", [c])
        a4, _, s4 = acc(rows, "S4", [c])
        L.append(f"| {c} | {a1:.3f} | {a4:.3f} | {n} | {s1:.1f} | {s4:.1f} |")
    tw = [r for r in rows if r["case"] == "two-way"]
    P = acc(tw, "S4", ["two-way"])[0] - acc(tw, "S1", ["two-way"])[0]
    rng = np.random.default_rng(0)
    bs = []
    for _ in range(K.BOOT):
        pk = [tw[i] for i in rng.integers(0, len(tw), len(tw))]
        bs.append(acc(pk, "S4", ["two-way"])[0] - acc(pk, "S1", ["two-way"])[0])
    lo, hi = np.percentile(bs, [2.5, 97.5])
    rest = ["one-way", "flicker", "dim"]
    b = acc(rows, "S4", rest)[0] >= acc(rows, "S1", rest)[0] - 0.02
    c = acc(rows, "S4", K.CASES)[2] <= acc(rows, "S1", K.CASES)[2] + 10
    ok = P >= 0.10 and lo > 0
    L += ["", f"(a) two-way Δ {P:+.3f} [{lo:+.3f}, {hi:+.3f}] {'ok' if ok else 'no'}; (b) other cases "
              f"{acc(rows, 'S4', rest)[0]:.3f} vs {acc(rows, 'S1', rest)[0]:.3f} {'ok' if b else 'no'}; (c) spurious "
              f"{acc(rows, 'S4', K.CASES)[2]:.1f} vs {acc(rows, 'S1', K.CASES)[2]:.1f} per 100 {'ok' if c else 'no'} → "
              f"**{'PASS' if ok and b and c else 'FAIL'}**"]
    t = "\n".join(L)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    print(t)


if __name__ == "__main__":
    main()

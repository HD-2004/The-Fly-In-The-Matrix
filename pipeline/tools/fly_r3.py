"""Improvement round R3: two-cue agreement (flow sign must match the centroid path).
Protocol: FINDINGS.md "Improvement round R3".

    python tools/fly_r3.py test [--workers 8]
    python tools/fly_r3.py report
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import fly_kr as K  # noqa: E402
import fly_r1 as R1  # noqa: E402
import fly_r2 as R2  # noqa: E402

OUT = ROOT / "bench" / "fly_r3"
STATIC = R1.TEST_STATIC + R2.TEST_STATIC
DYN = R1.TEST_DYN + R2.TEST_DYN


def wiresets():
    b = R2.r1_sets()
    pr, _, src, st = b["reichardt"]
    fpr, _, fsrc, fst = b["farneback"]
    return {"reichardt": (pr, "coherent", src, st), "fused": (pr, "fused", src, st),
            "farneback": (fpr, "coherent", fsrc, fst), "farneback_fused": (fpr, "fused", fsrc, fst),
            "centroid": tuple(b["centroid"])}


def cmd_test(args):
    ws = wiresets()
    jobs = [{"case": c, "bg": bg, "seed": 9500 + 100 * ci + bi, "trials": K.TRIALS[c], "wiresets": ws}
            for ci, c in enumerate(K.CASES) for bi, bg in enumerate(STATIC + DYN)]
    print(f"R3: {len(jobs)} streams", flush=True)
    res = K.run_pool(R2.job, jobs, args.workers)
    (OUT / "test.json").write_text(json.dumps({"wiresets": ws, "res": res}, default=float))
    print(report())


def report():
    p = OUT / "test.json"
    if not p.is_file():
        return "R3: not run"
    d = json.loads(p.read_text())
    res = d["res"]
    f = lambda w: f"{w[0] * 100:.1f} % [{w[1] * 100:.1f}, {w[2] * 100:.1f}]"  # noqa: E731
    sets = {"ALL": lambda r: True, "static": lambda r: r["bg"] in STATIC, "dynamic": lambda r: r["bg"] in DYN}
    lines = ["### R3 two-cue agreement, 25 backgrounds, seeds 9500+", "",
             "| method | set | crossings | direction correct [95 %] | wrong-way quiet [95 %] | allowed alerted | spurious (alerts) |",
             "|---|---|---|---|---|---|---|"]
    summ = {}
    for m in d["wiresets"]:
        for name, flt in sets.items():
            s = R1.score_all(res, m, flt)
            summ[(m, name)] = s
            lines.append(f"| {m} | {name} | {s['n']} | {f(s['acc'])} | {f(s['wrong_quiet'])} | {f(s['allowed_recall'])} | "
                         f"{s['spurious']} ({s['spurious_alerts']}) |")
    s, r0 = summ[("fused", "ALL")], summ[("reichardt", "ALL")]
    ok = s["acc"][0] >= 0.95 and s["wrong_quiet"][0] >= 0.95
    weak = s["acc"][1] < 0.95 or s["wrong_quiet"][1] < 0.95
    v1 = ("WEAK PASS" if weak else "PASS") if ok else "FAIL"
    rate = lambda x: 100 * x["spurious_alerts"] / max(1, x["n"])  # noqa: E731
    cut = 1 - rate(s) / rate(r0) if rate(r0) else float("nan")
    v2 = "PASS" if cut >= 0.30 else "FAIL"

    def acc(rs, m):
        recs = []
        for r in rs:
            recs += K.score_tripwire(r["gts"], r["out"][m])[0]
        return sum(x["correct"] for x in recs) / max(1, len(recs))

    rng = np.random.default_rng(0)
    point = acc(res, "fused") - acc(res, "farneback_fused")
    bs = [acc(pk, "fused") - acc(pk, "farneback_fused") for pk in
          ([res[i] for i in rng.integers(0, len(res), len(res))] for _ in range(K.BOOT))]
    lo, hi = np.percentile(bs, [2.5, 97.5])
    edge = "YES" if lo > 0 else ("classic ahead" if hi < 0 else "no")
    return "\n".join(lines + [
        "", f"Bar 1 (fused, ALL): direction {s['acc'][0] * 100:.1f} %, wrong-way quiet {s['wrong_quiet'][0] * 100:.1f} % → **{v1}**",
        f"Bar 2: spurious alerts per 100 crossings {rate(s):.1f} vs coherent {rate(r0):.1f} (cut {cut * 100:.0f} %) → **{v2}**",
        f"Edge vs farneback_fused: Δ direction {point * 100:+.1f} pts [{lo * 100:+.1f}, {hi * 100:+.1f}] → **{edge}**"])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for c in ("test", "report"):
        sub.add_parser(c).add_argument("--workers", type=int, default=8)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if args.cmd == "test":
        cmd_test(args)
    else:
        t = report()
        (OUT / "report.md").write_text(t, encoding="utf-8")
        print(t)


if __name__ == "__main__":
    main()

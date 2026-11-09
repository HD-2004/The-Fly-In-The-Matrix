"""Improvement round R5: filter operating point. Protocol: FINDINGS.md "Improvement round R5".

    python tools/fly_r5.py tau  [--workers 8]   # re-run R4 training streams, pick tau per method
    python tools/fly_r5.py test [--workers 8]   # seeds 9900+ on the 25 backgrounds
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
import fly_r3 as R3  # noqa: E402
import fly_r4 as R4  # noqa: E402

OUT = ROOT / "bench" / "fly_r5"
TAUS = [round(0.05 * i, 2) for i in range(1, 11)]


def models():
    return json.loads((ROOT / "bench" / "fly_r4" / "models.json").read_text())


def with_p(res, mods):
    for r in res:
        for m in R4.METHODS:
            for c in r["out"][m]:
                c["p"] = float(R4.predict(mods[m], [[c["features"][i] for i in R4.FEATS[m]]])[0])
    return res


def at_tau(res, m, tau):
    for r in res:
        r["out"]["_t"] = [{**c, "alert": bool(c["alert"] and c["p"] >= tau)} for c in r["out"][m]]
    return R1.score_all(res, "_t")


def cmd_tau(args):
    ws = R4.wiresets()
    jobs = [{"case": c, "bg": bg, "seed": 9100 + 100 * ci + bi, "trials": K.TRIALS[c], "wiresets": ws}
            for ci, c in enumerate(K.CASES) for bi, bg in enumerate(R1.TEST_STATIC + R1.TEST_DYN)]
    jobs += [{"case": c, "bg": bg, "seed": 9300 + 100 * ci + bi, "trials": K.TRIALS[c], "wiresets": ws}
             for ci, c in enumerate(K.CASES) for bi, bg in enumerate(R2.TEST_STATIC + R2.TEST_DYN)]
    res = with_p(K.run_pool(R2.job, jobs, args.workers), models())
    taus = {}
    for m in R4.METHODS:
        base = R1.score_all(res, m)["allowed_recall"][0]
        ok = [t for t in TAUS if at_tau(res, m, t)["allowed_recall"][0] >= base - 0.02]
        taus[m] = max(ok) if ok else TAUS[0]
        print(m, "unfiltered allowed", round(base, 3), "tau", taus[m], flush=True)
    (OUT / "tau.json").write_text(json.dumps(taus, indent=1))


def matched_spurious(res, m):
    base = R1.score_all(res, m)["allowed_recall"][0] - 0.03
    pts = []
    for t in np.arange(0.0, 1.0001, 0.01):
        s = at_tau(res, m, float(t))
        pts.append((s["allowed_recall"][0], 100 * s["spurious_alerts"] / max(1, s["n"])))
    pts.sort()
    xs, ys = np.array([p[0] for p in pts]), np.array([p[1] for p in pts])
    return float(np.interp(base, xs, ys))


def cmd_test(args):
    ws = R4.wiresets()
    jobs = [{"case": c, "bg": bg, "seed": 9900 + 100 * ci + bi, "trials": K.TRIALS[c], "wiresets": ws}
            for ci, c in enumerate(K.CASES) for bi, bg in enumerate(R3.STATIC + R3.DYN)]
    res = with_p(K.run_pool(R2.job, jobs, args.workers), models())
    (OUT / "test.json").write_text(json.dumps({"res": res}, default=float))
    taus = json.loads((OUT / "tau.json").read_text())
    rate = lambda x: 100 * x["spurious_alerts"] / max(1, x["n"])  # noqa: E731
    f = lambda w: f"{w[0] * 100:.1f} % [{w[1] * 100:.1f}, {w[2] * 100:.1f}]"  # noqa: E731
    lines = [f"### R5 filter at chosen cut-off (tau = {taus}), 25 backgrounds, seeds 9900+", "",
             "| method | set | wrong-way quiet [95 %] | allowed alerted [95 %] | spurious / 100 | unfiltered allowed | unfiltered spurious / 100 |",
             "|---|---|---|---|---|---|---|"]
    sets = {"ALL": lambda r: True, "static": lambda r: r["bg"] in R3.STATIC, "dynamic": lambda r: r["bg"] in R3.DYN}
    summ = {}
    for m in R4.METHODS:
        for name, flt in sets.items():
            sub = [r for r in res if flt(r)]
            a, b = at_tau(sub, m, taus[m]), R1.score_all(sub, m)
            summ[(m, name)] = (a, b)
            lines.append(f"| {m} | {name} | {f(a['wrong_quiet'])} | {f(a['allowed_recall'])} | {rate(a):.1f} | "
                         f"{b['allowed_recall'][0] * 100:.1f} % | {rate(b):.1f} |")
    a, b = summ[("reichardt", "ALL")]
    ca, cb, cc = rate(a) <= 0.5 * rate(b), a["allowed_recall"][0] >= b["allowed_recall"][0] - 0.03, a["wrong_quiet"][0] >= 0.95
    v = "PASS" if ca and cb and cc else "FAIL"
    point = matched_spurious(res, "reichardt") - matched_spurious(res, "farneback")
    rng = np.random.default_rng(0)
    bs = []
    for _ in range(200):  # each resample re-scans 101 cut-offs; 200 resamples
        pk = [res[i] for i in rng.integers(0, len(res), len(res))]
        bs.append(matched_spurious(pk, "reichardt") - matched_spurious(pk, "farneback"))
    lo, hi = np.percentile(bs, [2.5, 97.5])
    edge = "YES" if hi < 0 else ("classic ahead" if lo > 0 else "no")
    lines += ["", f"Bars: spurious {rate(a):.1f} vs {rate(b):.1f} {'ok' if ca else 'no'}; allowed {a['allowed_recall'][0] * 100:.1f} % vs "
                  f"{b['allowed_recall'][0] * 100:.1f} % {'ok' if cb else 'no'}; wrong-way quiet {a['wrong_quiet'][0] * 100:.1f} % "
                  f"{'ok' if cc else 'no'} → **{v}**",
              f"Edge, spurious / 100 at matched recall (reichardt − farneback): {point:+.1f} [{lo:+.1f}, {hi:+.1f}] → **{edge}**"]
    t = "\n".join(lines)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    print(t)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for c in ("tau", "test"):
        sub.add_parser(c).add_argument("--workers", type=int, default=8)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"tau": cmd_tau, "test": cmd_test}[args.cmd](args)


if __name__ == "__main__":
    main()

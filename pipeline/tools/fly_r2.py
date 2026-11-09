"""Improvement round R2: background-motion map for tripwires. Protocol: FINDINGS.md "Improvement round R2".

    python tools/fly_r2.py calib [--workers 8]   # strength s per method; R1 settings fixed; seen streams only
    python tools/fly_r2.py test  [--workers 8]   # 13 fresh backgrounds, seeds 9300+
    python tools/fly_r2.py report
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import edge8  # noqa: E402
import fly_kr as K  # noqa: E402
import fly_r1 as R1  # noqa: E402

OUT = ROOT / "bench" / "fly_r2"
S_GRID = [0.0, 0.5, 1.0, 2.0]
TEST_DYN = ["badWeather/blizzard", "badWeather/snowFall", "badWeather/wetSnow", "cameraJitter/badminton",
            "cameraJitter/boulevard", "cameraJitter/sidewalk", "cameraJitter/traffic"]
TEST_STATIC = ["shadow/copyMachine", "shadow/cubicle", "shadow/peopleInShade", "thermal/corridor", "thermal/diningRoom",
               "thermal/library"]


def r1_sets():
    best = json.loads((ROOT / "bench" / "fly_r1" / "calib.json").read_text())
    return {m: b["wireset"] for m, b in best.items()}


def with_s(sets, grid):
    out = {}
    for m, (pr, meth, src, st) in sets.items():
        for s in grid:
            out[f"{m}|s={s}"] = (pr, meth, src, {**st, "bg_strength": s})
    return out


def job(j):
    import cv2

    cv2.setNumThreads(1)
    name = j["bg"]
    if name == "texture":
        bg = K.texture_bg(j["seed"])
    elif name in TEST_DYN or name in R1.TEST_DYN or name in edge8.DYN_BG:
        bg = edge8.dyn_seq(name)
    else:
        bg = edge8.median_bg(name)
    gts, out = R1.stream(bg, j["case"], j["trials"], j["seed"], j["wiresets"])
    return {"case": j["case"], "bg": name, "gts": gts, "out": out}


def cmd_calib(args):
    ws = with_s(r1_sets(), S_GRID)
    jobs = [{"case": c, "bg": "texture", "seed": 200 + 10 * ci + k, "trials": 5, "wiresets": ws}
            for ci, c in enumerate(("one-way", "two-way")) for k in range(2)]
    jobs += [{"case": c, "bg": b, "seed": 300 + 20 * ci + bi, "trials": 5, "wiresets": ws}
             for ci, c in enumerate(("one-way", "two-way")) for bi, b in enumerate(R1.SEEN_BG)]
    jobs += [{"case": c, "bg": b, "seed": 9100 + 100 * ci + bi, "trials": K.TRIALS[c], "wiresets": ws}
             for ci, c in enumerate(K.CASES) for bi, b in enumerate(R1.TEST_STATIC + R1.TEST_DYN)]
    print(f"calib: {len(jobs)} streams x {len(ws)} wire sets", flush=True)
    res = K.run_pool(job, jobs, args.workers)
    best = {}
    for m in r1_sets():
        summ = {s: R1.score_all(res, f"{m}|s={s}") for s in S_GRID}
        for s, x in summ.items():
            print(m, s, f"acc {x['acc'][0]:.3f} quiet {x['wrong_quiet'][0]:.3f} spurious alerts {x['spurious_alerts']}")
        s = max(S_GRID, key=lambda s: (round(summ[s]["acc"][0], 3), round(summ[s]["wrong_quiet"][0], 3),
                                       -summ[s]["spurious_alerts"]))
        best[m] = s
    print("best s:", best)
    (OUT / "calib.json").write_text(json.dumps({"best": best, "summ": {f"{m}|{s}": R1.score_all(res, f"{m}|s={s}")
                                                                      for m in r1_sets() for s in S_GRID}},
                                               indent=1, default=float))


def cmd_test(args):
    best = json.loads((OUT / "calib.json").read_text())["best"]
    base = r1_sets()
    ws = {m: (pr, meth, src, {**st, "bg_strength": best[m]}) for m, (pr, meth, src, st) in base.items()}
    ws["reichardt_r1"] = (*base["reichardt"][:3], {**base["reichardt"][3], "bg_strength": 0.0})
    bgs = TEST_STATIC + TEST_DYN
    jobs = [{"case": c, "bg": b, "seed": 9300 + 100 * ci + bi, "trials": K.TRIALS[c], "wiresets": ws}
            for ci, c in enumerate(K.CASES) for bi, b in enumerate(bgs)]
    print(f"R2 test: {len(jobs)} streams; s = {best}", flush=True)
    res = K.run_pool(job, jobs, args.workers)
    (OUT / "test.json").write_text(json.dumps({"wiresets": ws, "s": best, "res": res}, default=float))
    print(report())


def report():
    p = OUT / "test.json"
    if not p.is_file():
        return "R2: not run"
    d = json.loads(p.read_text())
    res = d["res"]
    f = lambda w: f"{w[0] * 100:.1f} % [{w[1] * 100:.1f}, {w[2] * 100:.1f}]"  # noqa: E731
    sets = {"ALL": lambda r: True, "static": lambda r: r["bg"] in TEST_STATIC, "dynamic": lambda r: r["bg"] in TEST_DYN}
    lines = [f"### R2 tripwire with background-motion map, 13 fresh backgrounds (s = {d['s']})", "",
             "| method | set | crossings | direction correct [95 %] | wrong-way quiet [95 %] | allowed alerted | spurious (alerts) |",
             "|---|---|---|---|---|---|---|"]
    summ = {}
    for m in d["wiresets"]:
        for name, flt in sets.items():
            s = R1.score_all(res, m, flt)
            summ[(m, name)] = s
            lines.append(f"| {m} | {name} | {s['n']} | {f(s['acc'])} | {f(s['wrong_quiet'])} | {f(s['allowed_recall'])} | "
                         f"{s['spurious']} ({s['spurious_alerts']}) |")
    s = summ[("reichardt", "ALL")]
    ok = s["acc"][0] >= 0.95 and s["wrong_quiet"][0] >= 0.95
    weak = s["acc"][1] < 0.95 or s["wrong_quiet"][1] < 0.95
    v1 = ("WEAK PASS" if weak else "PASS") if ok else "FAIL"
    r0 = summ[("reichardt_r1", "ALL")]
    rate = lambda x: 100 * x["spurious_alerts"] / max(1, x["n"])  # noqa: E731
    cut = 1 - rate(s) / rate(r0) if rate(r0) else float("nan")
    v2 = "PASS" if cut >= 0.30 else "FAIL"
    classic = max(("centroid", "farneback"), key=lambda m: summ[(m, "ALL")]["acc"][0])

    def acc(rs, m):
        recs = []
        for r in rs:
            recs += K.score_tripwire(r["gts"], r["out"][m])[0]
        return sum(x["correct"] for x in recs) / max(1, len(recs))

    rng = np.random.default_rng(0)
    point = acc(res, "reichardt") - acc(res, classic)
    bs = [acc(pk, "reichardt") - acc(pk, classic) for pk in
          ([res[i] for i in rng.integers(0, len(res), len(res))] for _ in range(K.BOOT))]
    lo, hi = np.percentile(bs, [2.5, 97.5])
    edge = "YES" if lo > 0 else ("classic ahead" if hi < 0 else "no")
    return "\n".join(lines + [
        "", f"Bar 1 (reichardt, ALL): direction {s['acc'][0] * 100:.1f} %, wrong-way quiet {s['wrong_quiet'][0] * 100:.1f} % → **{v1}**",
        f"Bar 2: spurious alerts per 100 crossings {rate(s):.1f} vs R1 {rate(r0):.1f} (cut {cut * 100:.0f} %, need ≥ 30 %) → **{v2}**",
        f"Edge vs best classic ({classic}): Δ direction {point * 100:+.1f} pts [{lo * 100:+.1f}, {hi * 100:+.1f}] → **{edge}**"])


def cmd_report(args):
    t = report()
    (OUT / "report.md").write_text(t, encoding="utf-8")
    print(t)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for c in ("calib", "test", "report"):
        sub.add_parser(c).add_argument("--workers", type=int, default=8)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"calib": cmd_calib, "test": cmd_test, "report": cmd_report}[args.cmd](args)


if __name__ == "__main__":
    main()

"""Improvement round R4: learned crossing filter. Protocol: FINDINGS.md "Improvement round R4".

    python tools/fly_r4.py train [--workers 8]   # streams of the R1/R2 tests (seen), fit logistic filters
    python tools/fly_r4.py test  [--workers 8]   # seeds 9700+ on the 25 backgrounds
    python tools/fly_r4.py report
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

OUT = ROOT / "bench" / "fly_r4"
METHODS = ("reichardt", "farneback", "centroid")
FEATS = {"reichardt": list(range(8)), "farneback": list(range(8)), "centroid": [0, 1, 4, 5, 6]}


def wiresets():
    b = R2.r1_sets()
    return {m: tuple(b[m]) for m in METHODS}


def labelled(gts, crossings, tol=0.5):
    real = set()
    for g in gts:
        for i, c in enumerate(crossings):
            if c["wire"] == g["wire"] and c["start_ts"] <= g["t1"] + tol and c["end_ts"] >= g["t0"] - tol:
                real.add(i)
    return [(c, i in real) for i, c in enumerate(crossings)]


def fit_logreg(X, y, l2=1e-2, iters=3000, lr=0.5):
    mu, sd = X.mean(0), X.std(0) + 1e-9
    Z = (X - mu) / sd
    w, b = np.zeros(Z.shape[1]), 0.0
    for _ in range(iters):
        p = 1 / (1 + np.exp(-(Z @ w + b)))
        g = p - y
        w -= lr * (Z.T @ g / len(y) + l2 * w)
        b -= lr * g.mean()
    return {"mu": mu.tolist(), "sd": sd.tolist(), "w": w.tolist(), "b": float(b)}


def predict(model, X):
    Z = (np.asarray(X, float) - np.array(model["mu"])) / np.array(model["sd"])
    return 1 / (1 + np.exp(-(Z @ np.array(model["w"]) + model["b"])))


def cmd_train(args):
    ws = wiresets()
    jobs = [{"case": c, "bg": bg, "seed": 9100 + 100 * ci + bi, "trials": K.TRIALS[c], "wiresets": ws}
            for ci, c in enumerate(K.CASES) for bi, bg in enumerate(R1.TEST_STATIC + R1.TEST_DYN)]
    jobs += [{"case": c, "bg": bg, "seed": 9300 + 100 * ci + bi, "trials": K.TRIALS[c], "wiresets": ws}
             for ci, c in enumerate(K.CASES) for bi, bg in enumerate(R2.TEST_STATIC + R2.TEST_DYN)]
    print(f"R4 train: {len(jobs)} streams", flush=True)
    res = K.run_pool(R2.job, jobs, args.workers)
    models = {}
    for m in METHODS:
        rows = [(c["features"], lab) for r in res for c, lab in labelled(r["gts"], r["out"][m])]
        X = np.array([[f[i] for i in FEATS[m]] for f, _ in rows], float)
        y = np.array([float(lab) for _, lab in rows])
        models[m] = fit_logreg(X, y)
        p = predict(models[m], X)
        print(f"{m}: {len(y)} crossings, {int(y.sum())} real; train accuracy {((p >= 0.5) == (y > 0.5)).mean():.3f}", flush=True)
    (OUT / "models.json").write_text(json.dumps(models, indent=1))


def apply(res, models):
    for r in res:
        for m in METHODS:
            key = f"{m}+filter"
            out = []
            for c in r["out"][m]:
                c = dict(c)
                p = float(predict(models[m], [[c["features"][i] for i in FEATS[m]]])[0])
                c["alert"] = bool(c["alert"] and p >= 0.5)
                out.append(c)
            r["out"][key] = out
    return res


def cmd_test(args):
    ws = wiresets()
    jobs = [{"case": c, "bg": bg, "seed": 9700 + 100 * ci + bi, "trials": K.TRIALS[c], "wiresets": ws}
            for ci, c in enumerate(K.CASES) for bi, bg in enumerate(R3.STATIC + R3.DYN)]
    print(f"R4 test: {len(jobs)} streams", flush=True)
    res = K.run_pool(R2.job, jobs, args.workers)
    (OUT / "test.json").write_text(json.dumps({"wiresets": ws, "res": res}, default=float))
    print(report())


def report():
    p = OUT / "test.json"
    if not p.is_file():
        return "R4: not run"
    res = apply(json.loads(p.read_text())["res"], json.loads((OUT / "models.json").read_text()))
    f = lambda w: f"{w[0] * 100:.1f} % [{w[1] * 100:.1f}, {w[2] * 100:.1f}]"  # noqa: E731
    rate = lambda x: 100 * x["spurious_alerts"] / max(1, x["n"])  # noqa: E731
    sets = {"ALL": lambda r: True, "static": lambda r: r["bg"] in R3.STATIC, "dynamic": lambda r: r["bg"] in R3.DYN}
    lines = ["### R4 learned crossing filter, 25 backgrounds, seeds 9700+", "",
             "| method | set | crossings | direction correct | wrong-way quiet [95 %] | allowed alerted [95 %] | spurious alerts / 100 |",
             "|---|---|---|---|---|---|---|"]
    keys = [k for m in METHODS for k in (m, f"{m}+filter")]
    summ = {}
    for k in keys:
        for name, flt in sets.items():
            s = R1.score_all(res, k, flt)
            summ[(k, name)] = s
            lines.append(f"| {k} | {name} | {s['n']} | {s['acc'][0] * 100:.1f} % | {f(s['wrong_quiet'])} | {f(s['allowed_recall'])} | "
                         f"{rate(s):.1f} |")
    a, b = summ[("reichardt+filter", "ALL")], summ[("reichardt", "ALL")]
    ca = rate(a) <= 0.5 * rate(b)
    cb = a["allowed_recall"][0] >= b["allowed_recall"][0] - 0.03
    cc = a["wrong_quiet"][0] >= 0.95
    v = "PASS" if ca and cb and cc else "FAIL"

    def sp(rs, k):
        s = R1.score_all(rs, k)
        return rate(s)

    rng = np.random.default_rng(0)
    point = sp(res, "reichardt+filter") - sp(res, "farneback+filter")
    bs = []
    for _ in range(K.BOOT):
        pk = [res[i] for i in rng.integers(0, len(res), len(res))]
        bs.append(sp(pk, "reichardt+filter") - sp(pk, "farneback+filter"))
    lo, hi = np.percentile(bs, [2.5, 97.5])
    edge = "YES" if hi < 0 and v == "PASS" else ("classic ahead" if lo > 0 else "no")
    return "\n".join(lines + [
        "", f"Bars: spurious {rate(a):.1f} vs {rate(b):.1f} per 100 (need ≤ half) {'ok' if ca else 'no'}; allowed alerted "
            f"{a['allowed_recall'][0] * 100:.1f} % vs {b['allowed_recall'][0] * 100:.1f} % (need ≥ −3 pts) {'ok' if cb else 'no'}; "
            f"wrong-way quiet {a['wrong_quiet'][0] * 100:.1f} % {'ok' if cc else 'no'} → **{v}**",
        f"Edge (spurious per 100, reichardt+filter − farneback+filter): {point:+.1f} [{lo:+.1f}, {hi:+.1f}] → **{edge}**"])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for c in ("train", "test", "report"):
        sub.add_parser(c).add_argument("--workers", type=int, default=8)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if args.cmd == "train":
        cmd_train(args)
    elif args.cmd == "test":
        cmd_test(args)
    else:
        t = report()
        (OUT / "report.md").write_text(t, encoding="utf-8")
        print(t)


if __name__ == "__main__":
    main()

"""Improvement round R6: tripwire on real CDnet footage. Protocol: FINDINGS.md "Improvement round R6".

    python tools/fly_r6.py run [--workers 8]
    python tools/fly_r6.py report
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
from camwatch.config import DetectConfig  # noqa: E402
from camwatch.detector.experimental import ReichardtPlus, RunningAvgLocal  # noqa: E402
from camwatch.tripwire import Tripwire  # noqa: E402

OUT = ROOT / "bench" / "fly_r6"
LINES = [("v", 0.3), ("v", 0.5), ("v", 0.7), ("h", 0.3), ("h", 0.5), ("h", 0.7)]


def clips():
    out = []
    for cat in sorted(p for p in edge8.DATA.iterdir() if p.is_dir()):
        if cat.name == "PTZ":
            continue
        out += [f"{cat.name}/{c.name}" for c in sorted(cat.iterdir()) if (c / "temporalROI.txt").is_file()]
    return out


def ends(kind, v):
    return ((v, 0.0), (v, 1.0)) if kind == "v" else ((0.0, v), (1.0, v))


def frames(clip):
    d = edge8.DATA / clip
    first, last = (int(x) for x in (d / "temporalROI.txt").read_text().split()[:2])
    for i in range(first, last + 1):
        im = cv2.imread(str(d / "input" / f"in{i:06d}.jpg"), 0)
        g = cv2.imread(str(d / "groundtruth" / f"gt{i:06d}.png"), 0)
        if im is None or g is None:
            break
        yield (i - first) / 25.0, im, g


def run_clip(clip):
    cv2.setNumThreads(1)
    d = DetectConfig()
    emd = ReichardtPlus(d, threshold=0.002)
    ral30 = RunningAvgLocal(d.model_copy(update={"threshold": 30}))
    sets = R2.r1_sets()
    for m, (pr, _, _, _) in sets.items():
        assert pr == "ral30", (m, pr)  # all R1 settings use presence ral30
    gt_w = {k: Tripwire(f"{k[0]}{k[1]}", *ends(*k), allowed="positive", method="centroid", half_width=6, min_px=6,
                        gap_s=0.3) for k in LINES}
    gt_out = {k: [] for k in LINES}
    det_w = {(k, m): Tripwire(f"{k[0]}{k[1]}", *ends(*k), allowed="positive", method=meth, **st)
             for k in LINES for m, (_, meth, _, st) in sets.items()}
    det_out = {(k, m): [] for k in LINES for m in sets}
    prev = None
    ts = 0.0
    for ts, im, g in frames(clip):
        emd.process(im, ts)
        ral30.process(im, ts)
        small = emd.preprocess(im)
        fb = (None, None)
        if prev is not None:
            f = cv2.calcOpticalFlowFarneback(prev, small, None, 0.5, 2, 9, 3, 5, 1.1, 0)
            fb = (f[..., 0], f[..., 1])
        prev = small
        fg = ral30.last_fg
        if fg is None:
            continue
        gmask = (cv2.resize(g, (fg.shape[1], fg.shape[0]), interpolation=cv2.INTER_NEAREST) == 255).astype(np.uint8) * 255
        flows = {"reichardt": (emd.last_rh, emd.last_rv), "farneback": fb, "none": (None, None)}
        for k in LINES:
            gt_out[k] += gt_w[k].update(gmask, None, None, ts)
            for m, (_, _, src, _) in sets.items():
                det_out[(k, m)] += det_w[(k, m)].update(fg, *flows[src], ts)
    for k in LINES:
        gt_out[k] += gt_w[k].flush(ts)
        for m in sets:
            det_out[(k, m)] += det_w[(k, m)].flush(ts)

    def gts(k):
        return [{"wire": c.wire, "dir": c.sign, "t0": c.start_ts, "t1": c.end_ts} for c in gt_out[k]
                if c.sign != 0 and c.features[5] >= 6]

    best = max(LINES, key=lambda k: len(gts(k)))  # first wins ties
    return {"clip": clip, "line": list(best), "hours": ts / 3600.0, "gts": gts(best),
            "out": {m: [c.__dict__ for c in det_out[(best, m)]] for m in sets}}


def cmd_run(args):
    cl = clips()
    print(f"R6: {len(cl)} clips", flush=True)
    res = K.run_pool(run_clip, cl, args.workers)
    (OUT / "raw.json").write_text(json.dumps(res, default=float))
    print(report())


def report(p: Path | None = None, title: str = "R6 tripwire on real CDnet footage (49 clips, no fitting)"):
    p = p or OUT / "raw.json"
    if not p.is_file():
        return "R6: not run"
    res = [r for r in json.loads(p.read_text())]
    methods = list(res[0]["out"])
    f = lambda w: f"{w[0] * 100:.1f} % [{w[1] * 100:.1f}, {w[2] * 100:.1f}]"  # noqa: E731

    def summ(rs, m):
        recs, sp = [], {"spurious": 0, "spurious_alerts": 0}
        for r in rs:
            a, b = K.score_tripwire(r["gts"], r["out"][m])
            recs += a
            sp = {x: sp[x] + b[x] for x in sp}
        s = K.summarise(recs, sp)
        s["sp_h"] = sp["spurious_alerts"] / max(1e-9, sum(r["hours"] for r in rs))
        return s

    groups = {"ALL": res}
    for r in res:
        groups.setdefault(r["clip"].split("/")[0], []).append(r)
    lines = [f"### {title}", "",
             "| set | clips | method | GT crossings | direction correct [95 %] | wrong-way quiet [95 %] | allowed alerted | spurious alerts / h |",
             "|---|---|---|---|---|---|---|---|"]
    S = {}
    for g, rs in groups.items():
        for m in methods:
            s = summ(rs, m)
            S[(g, m)] = s
            lines.append(f"| {g} | {len(rs)} | {m} | {s['n']} | {f(s['acc'])} | {f(s['wrong_quiet'])} (n={s['n_wrong']}) | "
                         f"{f(s['allowed_recall'])} | {s['sp_h']:.1f} |")
    s = S[("ALL", "reichardt")]
    ok = s["acc"][0] >= 0.95 and s["wrong_quiet"][0] >= 0.95
    weak = s["acc"][1] < 0.95 or s["wrong_quiet"][1] < 0.95
    v = ("WEAK PASS" if weak else "PASS") if ok else "FAIL"
    classic = max(("farneback", "centroid"), key=lambda m: S[("ALL", m)]["acc"][0])

    def stat(rs):
        a, b = summ(rs, "reichardt"), summ(rs, classic)
        return a["acc"][0] - b["acc"][0], a["sp_h"] - b["sp_h"]

    point = stat(res)
    rng = np.random.default_rng(0)
    bs = np.array([stat([res[i] for i in rng.integers(0, len(res), len(res))]) for _ in range(K.BOOT)])
    lo, hi = np.nanpercentile(bs, 2.5, axis=0), np.nanpercentile(bs, 97.5, axis=0)
    edge = "YES (direction)" if lo[0] > 0 else ("YES (fewer false alerts)" if hi[1] < 0 and hi[0] > 0 else
                                               ("classic ahead" if hi[0] < 0 else "no"))
    used = sum(1 for r in res if r["gts"])
    lines += ["", f"Clips with ≥ 1 GT crossing: {used} of {len(res)}. Lines: " +
              ", ".join(f"{r['clip'].split('/')[-1]} {r['line'][0]}{r['line'][1]}" for r in res if r["gts"]),
              "", f"Bar (reichardt, ALL): direction {s['acc'][0] * 100:.1f} %, wrong-way quiet {s['wrong_quiet'][0] * 100:.1f} % → **{v}**",
              f"Edge vs {classic}: Δ direction {point[0] * 100:+.1f} pts [{lo[0] * 100:+.1f}, {hi[0] * 100:+.1f}]; "
              f"Δ spurious/h {point[1]:+.1f} [{lo[1]:+.1f}, {hi[1]:+.1f}] → **{edge}**"]
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for c in ("run", "report"):
        sub.add_parser(c).add_argument("--workers", type=int, default=8)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if args.cmd == "run":
        cmd_run(args)
    else:
        t = report()
        (OUT / "report.md").write_text(t, encoding="utf-8")
        print(t)


if __name__ == "__main__":
    main()

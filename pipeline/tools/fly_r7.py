"""Round R7: person check (NanoDet) on tripwire crossings. Protocol: FINDINGS.md "Round R7".

    python tools/fly_r7.py run [--workers 8]   # all 49 R6 clips, Reichardt crossings with person scores
    python tools/fly_r7.py report
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from collections import deque
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import fly_kr as K  # noqa: E402
import fly_r2 as R2  # noqa: E402
import fly_r6 as R6  # noqa: E402
from camwatch.config import DetectConfig  # noqa: E402
from camwatch.detector.experimental import ReichardtPlus, RunningAvgLocal  # noqa: E402
from camwatch.tripwire import Tripwire  # noqa: E402

OUT = ROOT / "bench" / "fly_r7"
PERSON = sorted(["baseline/office", "baseline/pedestrians", "baseline/PETS2006", "badWeather/skating",
                 "cameraJitter/badminton", "cameraJitter/sidewalk", "dynamicBackground/overpass",
                 "intermittentObjectMotion/sofa", "intermittentObjectMotion/tramstop", "nightVideos/tramStation",
                 "shadow/backdoor", "shadow/busStation", "shadow/copyMachine", "shadow/cubicle", "shadow/peopleInShade",
                 "thermal/corridor", "thermal/diningRoom", "thermal/lakeSide", "thermal/library", "thermal/park"])
CALIB, TEST = PERSON[0::2], PERSON[1::2]
W0_GRID = [0.1, 0.2, 0.3, 0.4, 0.5]
MODEL = ROOT / "data" / "models" / "nanodet_2022nov.onnx"
_DET = None


def person_score(img, line) -> float:
    """Highest NanoDet 'person' confidence of a box the tripwire passes through (amended R7 design)."""
    global _DET
    if _DET is None:
        from camwatch.objcheck import NanoDet
        _DET = NanoDet(MODEL)
    p1, p2 = R6.ends(*line)
    return _DET.best_on_line(img, p1, p2)


def run_clip(clip, scorer=None, n_frames=3, frames_fn=None):
    """`scorer(frame, line)`, `n_frames` (2 or 3) and `frames_fn(clip)` let N4 reuse this unchanged path."""
    cv2.setNumThreads(1)
    scorer = scorer or person_score
    frames_fn = frames_fn or R6.frames
    d = DetectConfig()
    emd = ReichardtPlus(d, threshold=0.002)
    ral30 = RunningAvgLocal(d.model_copy(update={"threshold": 30}))
    _, meth, _, st = R2.r1_sets()["reichardt"]
    gt_w = {k: Tripwire(f"{k[0]}{k[1]}", *R6.ends(*k), allowed="positive", method="centroid", half_width=6, min_px=6,
                        gap_s=0.3) for k in R6.LINES}
    gt_out = {k: [] for k in R6.LINES}
    det_w = {k: Tripwire(f"{k[0]}{k[1]}", *R6.ends(*k), allowed="positive", method=meth, **st) for k in R6.LINES}
    det_out = {k: [] for k in R6.LINES}
    buf: deque = deque(maxlen=40)  # 5 fps x 8 s of original frames
    hog_ms: list[float] = []
    ts, n = 0.0, 0

    def score(c, k):
        fr = [f for t, f in buf if c.start_ts - 0.1 <= t <= c.end_ts + 0.1]
        if not fr:
            return -9.0
        idx = {0, len(fr) // 2, len(fr) - 1} if n_frames >= 3 else {len(fr) // 3, (2 * len(fr)) // 3}
        pick = [fr[i] for i in sorted(idx)]
        t0 = time.perf_counter()
        s = max(scorer(f, k) for f in pick)
        hog_ms.append(1000 * (time.perf_counter() - t0))
        return s

    for ts, im, g in frames_fn(clip):
        if n % 5 == 0:
            buf.append((ts, im))
        n += 1
        emd.process(im, ts)
        ral30.process(im, ts)
        fg = ral30.last_fg
        if fg is None:
            continue
        gmask = (cv2.resize(g, (fg.shape[1], fg.shape[0]), interpolation=cv2.INTER_NEAREST) == 255).astype(np.uint8) * 255
        for k in R6.LINES:
            gt_out[k] += gt_w[k].update(gmask, None, None, ts)
            for c in det_w[k].update(fg, emd.last_rh, emd.last_rv, ts):
                det_out[k].append({**c.__dict__, "person": score(c, k)})
    for k in R6.LINES:
        gt_out[k] += gt_w[k].flush(ts)
        det_out[k] += [{**c.__dict__, "person": score(c, k)} for c in det_w[k].flush(ts)]

    def gts(k):
        return [{"wire": c.wire, "dir": c.sign, "t0": c.start_ts, "t1": c.end_ts} for c in gt_out[k]
                if c.sign != 0 and c.features[5] >= 6]

    best = max(R6.LINES, key=lambda k: len(gts(k)))  # same rule as R6
    return {"clip": clip, "line": list(best), "hours": ts / 3600.0, "gts": gts(best), "out": det_out[best],
            "hog_ms": hog_ms}


def cmd_run(args):
    cl = R6.clips()
    print(f"R7: {len(cl)} clips", flush=True)
    res = K.run_pool(run_clip, cl, args.workers)
    (OUT / "raw.json").write_text(json.dumps(res, default=float))
    print(report())


def summ(rs, w0=None):
    recs, sp = [], {"spurious": 0, "spurious_alerts": 0}
    for r in rs:
        out = [{**c, "alert": bool(c["alert"] and (w0 is None or c["person"] >= w0))} for c in r["out"]]
        a, b = K.score_tripwire(r["gts"], out)
        recs += a
        sp = {x: sp[x] + b[x] for x in sp}
    s = K.summarise(recs, sp)
    s["sp_h"] = sp["spurious_alerts"] / max(1e-9, sum(r["hours"] for r in rs))
    return s


def report():
    p = OUT / "raw.json"
    if not p.is_file():
        return "R7: not run"
    res = json.loads(p.read_text())
    by = {r["clip"]: r for r in res}
    cal, test = [by[c] for c in CALIB], [by[c] for c in TEST]
    other = [r for r in res if r["clip"] not in PERSON]
    base_c = summ(cal)["allowed_recall"][0]
    ok = [w for w in W0_GRID if summ(cal, w)["allowed_recall"][0] >= base_c - 0.05]
    w0 = max(ok) if ok else min(W0_GRID)
    f = lambda w: f"{w[0] * 100:.1f} % [{w[1] * 100:.1f}, {w[2] * 100:.1f}]"  # noqa: E731
    lines = [f"### R7 person check (NanoDet) on coherent-Reichardt crossings; w0 = {w0} (calibration clips)", "",
             "| clips | check | GT crossings | allowed alerted [95 %] | wrong-way quiet | spurious alerts / h |",
             "|---|---|---|---|---|---|"]
    for name, rs in (("calibration (10)", cal), ("test (10)", test), ("non-person (29)", other)):
        for lab, w in (("none", None), (f"person ≥ {w0}", w0)):
            s = summ(rs, w)
            lines.append(f"| {name} | {lab} | {s['n']} | {f(s['allowed_recall'])} | {s['wrong_quiet'][0] * 100:.1f} % | {s['sp_h']:.1f} |")
    lines.append("")
    lines.append("Calibration sweep (allowed alerted / spurious per h): " + "; ".join(
        f"{w}: {summ(cal, w)['allowed_recall'][0] * 100:.1f} % / {summ(cal, w)['sp_h']:.1f}" for w in W0_GRID))
    a, b = summ(test, w0), summ(test)
    ca = a["sp_h"] <= 0.5 * b["sp_h"]
    cb = a["allowed_recall"][0] >= b["allowed_recall"][0] - 0.05
    ms = [m for r in test for m in r["hog_ms"]]
    cc = (np.mean(ms) if ms else 0) <= 300
    v = "PASS" if ca and cb and cc else "FAIL"
    lines += ["", f"Test bars: spurious/h {a['sp_h']:.1f} vs {b['sp_h']:.1f} (≤ half) {'ok' if ca else 'no'}; allowed alerted "
                  f"{a['allowed_recall'][0] * 100:.1f} % vs {b['allowed_recall'][0] * 100:.1f} % (≥ −5 pts) {'ok' if cb else 'no'}; "
                  f"check {np.mean(ms) if ms else 0:.0f} ms per crossing (n = {len(ms)}) {'ok' if cc else 'no'} → **{v}**"]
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

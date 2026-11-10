"""Round R8: fresh public data (LASIESTA, CC BY-SA 4.0). Protocol: FINDINGS.md "Round R8".

    python tools/fly_r8.py detect [--workers 8]   # R8-D frame/event F1 at fixed settings
    python tools/fly_r8.py wire   [--workers 8]   # R8-T tripwire direction from per-object ground truth
    python tools/fly_r8.py report
Data: data/lasiesta/<Id>/<Id>-<n>.bmp and <Id>-GT/<Id>-GT_<n>.png (see FINDINGS.md R8).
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

import bench  # noqa: E402
import edge8  # noqa: E402
import fly_kr as K  # noqa: E402
import fly_r2 as R2  # noqa: E402
import fly_r6 as R6  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector.experimental import ReichardtPlus, RunningAvgLocal  # noqa: E402
from camwatch.detector.fly import FlyCoherent, FlyHybrid  # noqa: E402
from camwatch.tripwire import Tripwire  # noqa: E402

DATA = ROOT / "data" / "lasiesta"
OUT = ROOT / "bench" / "fly_r8"
SEQ = [f"I_{c}_0{i}" for c in ("SI", "CA", "OC", "IL", "MB", "BS") for i in (1, 2)] + \
      [f"O_{c}_0{i}" for c in ("CL", "RA", "SN", "SU") for i in (1, 2)]
OBJ_BGR = {1: (0, 0, 255), 2: (0, 255, 0), 3: (0, 255, 255)}  # red, green, yellow (OpenCV loads BGR)
DETS = ["fly_coherent", "fly_hybrid", "running_avg_local", "running_avg", "mog2"]


def seq_frames(sid):
    d, g = DATA / sid, DATA / f"{sid}-GT"
    n = len(list(d.glob("*.bmp")))
    for i in range(1, n + 1):
        im = cv2.imread(str(d / f"{sid}-{i}.bmp"), cv2.IMREAD_GRAYSCALE)
        gt = cv2.imread(str(g / f"{sid}-GT_{i}.png"), cv2.IMREAD_COLOR)
        if im is None or gt is None:
            break
        yield (i - 1) / 25.0, im, gt


def objects(gt):
    masks = {k: np.all(gt == np.array(c, np.uint8), axis=2) for k, c in OBJ_BGR.items()}
    still = np.all(gt == 255, axis=2)
    return masks, still


def factory(name):
    d = DetectConfig()
    return {"fly_coherent": lambda: FlyCoherent(d, coherence=0.3), "fly_hybrid": lambda: FlyHybrid(d, vote_threshold=0.002),
            "running_avg_local": edge8.factory("running_avg_local", 45), "running_avg": edge8.factory("running_avg", 45),
            "mog2": edge8.factory("mog2", 64)}[name]


def detect_job(sid):
    cv2.setNumThreads(1)
    frames = []
    for ts, im, gt in seq_frames(sid):
        m, still = objects(gt)
        fg = still | np.logical_or.reduce(list(m.values()))
        frames.append((ts, im, bool(fg.mean() >= 0.001), True))
    r = bench.run_clip({"name": sid, "scene": "lasiesta", "fps": 25}, DetectConfig(), RecordConfig(), StateConfig(), DETS,
                       factories={k: factory(k) for k in DETS}, frames=frames)
    return {"seq": sid, **{k: bench.clip_counts(r, k) for k in DETS}}


def wire_job(sid):
    cv2.setNumThreads(1)
    d = DetectConfig()
    emd = ReichardtPlus(d, threshold=0.002)
    ral30 = RunningAvgLocal(d.model_copy(update={"threshold": 30}))
    sets = R2.r1_sets()
    gt_w = {(k, o): Tripwire(f"{k[0]}{k[1]}", *R6.ends(*k), allowed="positive", method="centroid", half_width=6,
                             min_px=6, gap_s=0.3) for k in R6.LINES for o in OBJ_BGR}
    gt_out = {k: [] for k in R6.LINES}
    det_w = {(k, m): Tripwire(f"{k[0]}{k[1]}", *R6.ends(*k), allowed="positive", method=meth, **st)
             for k in R6.LINES for m, (_, meth, _, st) in sets.items()}
    det_out = {(k, m): [] for k in R6.LINES for m in sets}
    prev, ts = None, 0.0
    for ts, im, gt in seq_frames(sid):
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
        masks, _ = objects(gt)
        flows = {"reichardt": (emd.last_rh, emd.last_rv), "farneback": fb, "none": (None, None)}
        for k in R6.LINES:
            for o, mk in masks.items():
                gm = cv2.resize(mk.astype(np.uint8) * 255, (fg.shape[1], fg.shape[0]), interpolation=cv2.INTER_NEAREST)
                gt_out[k] += gt_w[(k, o)].update(gm, None, None, ts)
            for m, (_, _, src, _) in sets.items():
                det_out[(k, m)] += det_w[(k, m)].update(fg, *flows[src], ts)
    for k in R6.LINES:
        for o in OBJ_BGR:
            gt_out[k] += gt_w[(k, o)].flush(ts)
        for m in sets:
            det_out[(k, m)] += det_w[(k, m)].flush(ts)

    def gts(k):
        return [{"wire": c.wire, "dir": c.sign, "t0": c.start_ts, "t1": c.end_ts} for c in gt_out[k]
                if c.sign != 0 and c.features[5] >= 6]

    best = max(R6.LINES, key=lambda k: len(gts(k)))
    return {"clip": sid, "line": list(best), "hours": ts / 3600.0, "gts": gts(best),
            "out": {m: [c.__dict__ for c in det_out[(best, m)]] for m in sets}}


def report_d():
    p = OUT / "detect.json"
    if not p.is_file():
        return "R8-D: not run"
    rows = json.loads(p.read_text())
    lines = ["### R8-D LASIESTA (20 static sequences), fixed settings", "",
             "| detector | frame F1 [95 %] | event F1 | FA/h |", "|---|---|---|---|"]
    for k in DETS:
        rs = [r[k] for r in rows]
        m, ci = K.pool_rows(rs), bench.bootstrap(rs, K.BOOT)
        lines.append(f"| {k} | {m['frame_f1']:.3f} [{ci['frame_f1'][0]:.3f}, {ci['frame_f1'][1]:.3f}] | {m['event_f1']:.3f} | "
                     f"{m['false_alarms_per_hour']:.1f} |")
    best = max(("running_avg_local", "running_avg", "mog2"), key=lambda k: K.pool_rows([r[k] for r in rows])["frame_f1"])
    fn = lambda a, b: [a["frame_f1"] - b["frame_f1"], a["event_f1"] - b["event_f1"]]  # noqa: E731
    P, L, U = K.boot_rows([r["fly_coherent"] for r in rows], [r[best] for r in rows], fn)
    edge = "YES" if L[0] > 0 else ("classic ahead" if U[0] < 0 else "no")
    return "\n".join(lines + ["", f"Edge (fly_coherent − {best}): Δ frame F1 {P[0]:+.3f} [{L[0]:+.3f}, {U[0]:+.3f}], "
                                  f"Δ event F1 {P[1]:+.3f} → **{edge}**"])


def report_t():
    p = OUT / "wire.json"
    if not p.is_file():
        return "R8-T: not run"
    return R6.report(p, "R8-T tripwire on LASIESTA (20 sequences, no fitting)")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for c in ("detect", "wire", "report"):
        sub.add_parser(c).add_argument("--workers", type=int, default=8)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if a.cmd == "detect":
        (OUT / "detect.json").write_text(json.dumps(K.run_pool(detect_job, SEQ, a.workers), default=float))
    elif a.cmd == "wire":
        (OUT / "wire.json").write_text(json.dumps(K.run_pool(wire_job, SEQ, a.workers), default=float))
    t = report_d() + "\n\n" + report_t()
    (OUT / "report.md").write_text(t, encoding="utf-8")
    print(t)


if __name__ == "__main__":
    main()

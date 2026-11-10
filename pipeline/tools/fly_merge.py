"""Merge-window test with one-to-one matching. Protocol: FINDINGS.md "One-to-one matching and merge-window test".

    python tools/fly_merge.py run [--workers 6]
    python tools/fly_merge.py report

Each detector runs once per unit; a replay detector feeds the saved outputs to the state machine
for each merge window, so only the event grouping changes between windows.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import bench  # noqa: E402
import edge8  # noqa: E402
import fly42 as F  # noqa: E402
import fly_kr as K  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from tune import make_factory  # noqa: E402

OUT = ROOT / "bench" / "fly_merge"
WINDOWS = [5, 10, 20, 30]
REF = 30
DETS = ["running_avg_local", "running_avg"]
SETS = {"I insects": ("syn", 13, 5710), "H headlights": ("syn", 1, 5700), "C control": ("syn", 0, 5650)}


class Replay:
    """Returns saved Detection objects in order, so run_clip() can be reused with any merge window."""

    def __init__(self, dets):
        self.dets = dets
        self.i = 0

    def process(self, img, ts):
        d = self.dets[self.i]
        self.i += 1
        return d


def detectors():
    d = DetectConfig().model_copy(update={"analysis_height": 200, "min_area_pct": 0.02})
    return {"running_avg_local": lambda: make_detector("running_avg_local", d.model_copy(update={"threshold": 45})),
            "running_avg": make_factory("running_avg", 45, d)}


def job(j):
    cv2.setNumThreads(1)
    if j["set"] == "R":
        spec = j["spec"]
        # Keep one flag per frame, not the full ground-truth mask (memory). Same rule as run_clip: 0.1 % of pixels.
        frames = [(ts, img, None if gt is None else bool(float((gt == 255).mean()) >= 0.001), ev)
                  for ts, img, gt, ev in bench._cdnet_frames(Path(spec["cdnet"]), 25.0, None)]
        rec_base = RecordConfig()
    else:
        spec = {"name": j["unit"], "scene": "merge", "fps": 25}
        frames = list(F.syn_frames(j["case"], edge8.median_bg(j["unit"]), j["seed"], 0.6))
        rec_base = RecordConfig(merge_window_seconds=5)
    out = {}
    for name, fac in detectors().items():
        d = fac()
        dets = [d.process(img, ts) for ts, img, _, _ in frames]
        for w in WINDOWS:
            rec = rec_base.model_copy(update={"merge_window_seconds": w})
            r = bench.run_clip(spec, DetectConfig(), rec, StateConfig(), [name],
                               factories={name: (lambda dd=dets: Replay(dd))}, frames=frames)
            out[f"{name}|{w}"] = bench.clip_counts(r, name)
    return {"set": j["set"], "unit": j["unit"], "rows": out}


def jobs():
    J = []
    for s, (kind, case, s0) in SETS.items():
        J += [{"set": s[0], "case": case, "unit": b, "seed": s0 + bi} for bi, b in enumerate(edge8.STATIC_BG)]
    J += [{"set": "R", "unit": sp["name"], "spec": sp} for sp in K.heldout_specs()]
    return J


def report():
    res = json.loads((OUT / "raw.json").read_text())
    fn = lambda x, y: [x["o2o_f1"] - y["o2o_f1"], x["event_f1"] - y["event_f1"],  # noqa: E731
                       x["false_alarms_per_hour"] - y["false_alarms_per_hour"]]
    L = []
    verdict_lines = []
    for det in DETS:
        L += [f"### {det}, 200 rows, threshold 45, min area 0.02 %", "",
              "| set | window s | merged predicted events | o2o F1 [95 %] | old event F1 | FA/h |", "|---|---|---|---|---|---|"]
        sets = {}
        for s in ("I", "H", "C", "R"):
            rows = [r for r in res if r["set"] == s]
            sets[s] = rows
            for w in WINDOWS:
                col = [r["rows"][f"{det}|{w}"] for r in rows]
                m = K.pool_rows(col)
                ci = bench.bootstrap(col, K.BOOT)
                L.append(f"| {s} | {w} | {m['merged_pred']:.0f} | {m['o2o_f1']:.3f} [{ci['o2o_f1'][0]:.3f}, {ci['o2o_f1'][1]:.3f}] | "
                         f"{m['event_f1']:.3f} | {m['false_alarms_per_hour']:.1f} |")
        L.append("")
        for w in WINDOWS:
            if w == REF:
                continue
            def col(s, win):
                return [r["rows"][f"{det}|{win}"] for r in sets[s]]
            mI_ref = K.pool_rows(col("I", REF))["merged_pred"]
            mI = K.pool_rows(col("I", w))["merged_pred"]
            a = mI <= 0.5 * mI_ref
            P, lo, hi = K.boot_rows(col("I", w), col("I", REF), fn, boot=K.BOOT)
            b = P[0] >= 0.05 and lo[0] > 0
            Pc, _, _ = K.boot_rows(col("C", w), col("C", REF), fn, boot=K.BOOT)
            Ph, _, _ = K.boot_rows(col("H", w), col("H", REF), fn, boot=K.BOOT)
            c = Pc[0] >= -0.02 and Ph[0] >= -0.02
            Pr, _, _ = K.boot_rows(col("R", w), col("R", REF), fn, boot=K.BOOT)
            d = Pr[1] >= -0.01 and Pr[2] <= 1.0
            ok = a and b and c and d
            verdict_lines.append(f"- {det}, {w} s vs 30 s: merged {mI:.0f} vs {mI_ref:.0f} (a: {'ok' if a else 'no'}); "
                                 f"o2o Δ {P[0]:+.3f} [{lo[0]:+.3f}, {hi[0]:+.3f}] (b: {'ok' if b else 'no'}); "
                                 f"control Δ {Pc[0]:+.3f}, headlights Δ {Ph[0]:+.3f} (c: {'ok' if c else 'no'}); "
                                 f"held-out event F1 Δ {Pr[1]:+.3f}, FA/h Δ {Pr[2]:+.1f} (d: {'ok' if d else 'no'}) → "
                                 f"**{'CANDIDATE' if ok else 'no'}**")
    t = "\n".join(L + ["### Verdicts (30 s is the reference)"] + verdict_lines)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    return t


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["run", "report"])
    ap.add_argument("--workers", type=int, default=6)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if a.cmd == "run":
        (OUT / "raw.json").write_text(json.dumps(K.run_pool(job, jobs(), a.workers), default=float))
    print(report())


if __name__ == "__main__":
    main()

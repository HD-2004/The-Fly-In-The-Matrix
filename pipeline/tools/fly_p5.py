"""Plan phase 5: camera shake, fly-style. Protocol: FINDINGS.md "Plan phase 5".

    python tools/fly_p5.py run [--workers 3]
    python tools/fly_p5.py report
"""

from __future__ import annotations

import argparse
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
import fly_r8 as R8  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from camwatch.detector.fly import StabLocal  # noqa: E402

OUT = ROOT / "bench" / "fly_p5"
DETS = ["running_avg_local", "stab_fly", "stab_phase"]
AMPS = {"J0": 0, "J2": 2, "J5": 5}


def cfg():
    return DetectConfig().model_copy(update={"analysis_height": 200, "min_area_pct": 0.02, "threshold": 45})


def facs():
    c = cfg()
    return {"running_avg_local": lambda: make_detector("running_avg_local", c),
            "stab_fly": lambda: StabLocal(c, method="fly"), "stab_phase": lambda: StabLocal(c, method="phase")}


def frames(clip, amp, seed):
    rng = np.random.default_rng(seed)
    d = edge8.DATA / clip
    first = int((d / "temporalROI.txt").read_text().split()[0])
    for ts, img, gt, ev in bench._cdnet_frames(d, 25.0, None):
        if int(round(ts * 25)) + 1 > first + 1500:
            break
        flag = None if gt is None else bool(float((gt == 255).mean()) >= 0.001)
        if amp:
            dx, dy = rng.integers(-amp, amp + 1, 2)
            m = np.float32([[1, 0, dx], [0, 1, dy]])
            img = cv2.warpAffine(img, m, (img.shape[1], img.shape[0]), borderMode=cv2.BORDER_REPLICATE)
        yield ts, img, flag, ev


def las(sid):
    for ts, im, gt in R8.seq_frames(sid):
        m, still = R8.objects(gt)
        yield ts, im, bool((still | np.logical_or.reduce(list(m.values()))).mean() >= 0.001), True


def job(j):
    cv2.setNumThreads(1)
    if j["set"] == "las":
        fr, spec = las(j["unit"]), {"name": j["unit"], "scene": "p5", "fps": 25}
    else:
        fr, spec = frames(j["unit"], AMPS[j["set"]], j["seed"]), {"name": j["unit"], "scene": "p5", "fps": 25}
    r = bench.run_clip(spec, DetectConfig(), RecordConfig(), StateConfig(), DETS, factories=facs(), frames=fr)
    return {"set": j["set"], "unit": j["unit"], "rows": {n: bench.clip_counts(r, n) for n in DETS}}


def cost(n):
    cv2.setNumThreads(1)
    fr = K._frames640(300)
    d = facs()[n]()
    ts = []
    for i, f in enumerate(fr):
        s = time.perf_counter()
        d.process(f, i / 10)
        ts.append(time.perf_counter() - s)
    return 1000 * float(np.mean(ts[20:]))


def report():
    res = json.loads((OUT / "raw.json").read_text())
    ms = json.loads((OUT / "cost.json").read_text())
    fn = lambda x, y: [x["frame_f1"] - y["frame_f1"], x["false_alarms_per_hour"] - y["false_alarms_per_hour"]]  # noqa: E731
    L = ["### Phase 5: camera shake (200 rows, threshold 45)", "", "Cost ms/frame: " + ", ".join(f"{k} {v:.2f}" for k, v in ms.items()), "",
         "| set | detector | frame F1 | event F1 | FA/h |", "|---|---|---|---|---|"]
    for s in ("J0", "J2", "J5", "las"):
        rows = [r for r in res if r["set"] == s]
        for n in DETS:
            m = K.pool_rows([r["rows"][n] for r in rows])
            L.append(f"| {s} | {n} | {m['frame_f1']:.3f} | {m['event_f1']:.3f} | {m['false_alarms_per_hour']:.1f} |")
    sh = [r for r in res if r["set"] in ("J2", "J5")]
    col = lambda rs, n: [r["rows"][n] for r in rs]  # noqa: E731
    P, lo, hi = K.boot_rows(col(sh, "stab_fly"), col(sh, "running_avg_local"), fn)
    a = (P[1] <= -1.0 and hi[1] < 0) or (P[0] >= 0.03 and lo[0] > 0)
    j0 = [r for r in res if r["set"] == "J0"]
    B, _, _ = K.boot_rows(col(j0, "stab_fly"), col(j0, "running_avg_local"), fn)
    b = B[0] >= -0.01
    c = ms["stab_fly"] <= 2.0
    E, elo, ehi = K.boot_rows(col(sh, "stab_fly"), col(sh, "stab_phase"), fn)
    edge = "fly ahead" if E[0] >= 0.03 and elo[0] > 0 else ("tie, cheaper" if elo[0] <= 0 <= ehi[0] and ms["stab_fly"] < ms["stab_phase"]
                                                          else ("classic ahead" if ehi[0] < 0 else "tie"))
    L += ["", f"(a) shaken: Δ frame F1 {P[0]:+.3f} [{lo[0]:+.3f}, {hi[0]:+.3f}], Δ FA/h {P[1]:+.1f} [{lo[1]:+.1f}, {hi[1]:+.1f}] "
              f"{'ok' if a else 'no'}; (b) J0 Δ frame F1 {B[0]:+.3f} {'ok' if b else 'no'}; (c) {ms['stab_fly']:.2f} ms {'ok' if c else 'no'} "
              f"→ **{'PASS' if a and b and c else 'FAIL'}**",
          f"Edge vs stab_phase on shaken: Δ frame F1 {E[0]:+.3f} [{elo[0]:+.3f}, {ehi[0]:+.3f}] → **{edge}**"]
    t = "\n".join(L)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    return t


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["run", "report"])
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if a.cmd == "run":
        jobs = [{"set": s, "unit": c, "seed": 7800 + 10 * si + ci} for si, s in enumerate(AMPS) for ci, c in enumerate(F.REAL)]
        jobs += [{"set": "las", "unit": f"{p}_SM_{i:02d}"} for p in "IO" for i in range(1, 13)]
        (OUT / "cost.json").write_text(json.dumps({n: cost(n) for n in DETS}))
        (OUT / "raw.json").write_text(json.dumps(K.run_pool(job, jobs, a.workers), default=float))
    print(report())


if __name__ == "__main__":
    main()

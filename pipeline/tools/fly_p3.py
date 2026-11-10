"""Plan phase 3: small targets with ESTMD. Protocol: FINDINGS.md "Plan phase 3".

    python tools/fly_p3.py char                 # task 3.3, response vs size and speed
    python tools/fly_p3.py calib [--workers 3]  # pick T
    python tools/fly_p3.py test  [--workers 3]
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
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from camwatch.detector.experimental import ESTMD  # noqa: E402
from camwatch.detector.fly import FlyStmd  # noqa: E402
from tune import TUNING_CLIPS  # noqa: E402

OUT = ROOT / "bench" / "fly_p3"
S200 = {"analysis_height": 200, "min_area_pct": 0.02}
TS = [1e-6, 3e-6, 1e-5, 3e-5, 1e-4]


def facs(names):
    d = DetectConfig().model_copy(update=S200)
    f = {"running_avg_local": lambda: make_detector("running_avg_local", d.model_copy(update={"threshold": 45}))}
    for t in TS:
        f[f"stmd{t:g}"] = (lambda t=t: FlyStmd(d, stmd_threshold=t))
    return {n: f[n] for n in names}


def job(j):
    cv2.setNumThreads(1)
    names = j["dets"]
    if j["kind"] == "syn":
        frames = F.syn_frames(j["case"], edge8.median_bg(j["unit"]), j["seed"], 0.6)
        spec, rec = {"name": j["unit"], "scene": "p3", "fps": 25}, RecordConfig(merge_window_seconds=5)
    else:
        frames, spec, rec = None, j["spec"], RecordConfig()
    r = bench.run_clip(spec, DetectConfig(), rec, StateConfig(), names, factories=facs(names), frames=frames)
    return {"set": j["set"], "unit": j["unit"], "rows": {n: bench.clip_counts(r, n) for n in names}}


def syn(sets, seed0, dets):
    return [{"set": s, "kind": "syn", "case": c, "unit": b, "seed": seed0 + 6 * si + bi, "dets": dets}
            for si, (s, c) in enumerate(sets.items()) for bi, b in enumerate(edge8.STATIC_BG)]


def P(rows, n):
    return K.pool_rows([r["rows"][n] for r in rows])


def cmd_char():
    cv2.setNumThreads(1)
    rng = np.random.default_rng(1)
    H, W = 200, 267
    bg = np.clip(120 + rng.normal(0, 8, (H, W)), 0, 255).astype(np.float32)
    out = []
    for size in (2, 3, 6, 12, 24):
        for speed in (1, 3, 6, 12):
            e = ESTMD(fps=25.0)
            peaks, bgp = [], []
            n = min(60, int((W - 30 - size) / speed))
            for f in range(n):
                img = bg + rng.normal(0, 2, (H, W))
                x, y = int(10 + speed * f), 100
                img[y:y + size, x:x + size] -= 60
                r = e.process(np.clip(img, 0, 255).astype(np.uint8), f / 25)
                if f > 8:
                    peaks.append(float(r[y:y + size, max(0, x - 6):x + size + 6].max()))
                    bgp.append(float(np.percentile(r, 99.9)))
            if peaks:
                out.append({"size": size, "speed": speed, "peak": float(np.median(peaks)), "bg999": float(np.median(bgp))})
    e = ESTMD()
    small = np.zeros((200, 267), np.uint8)
    t = time.perf_counter()
    for i in range(100):
        e.process(small, i / 25)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "char.json").write_text(json.dumps({"rows": out, "ms": 10 * (time.perf_counter() - t)}, indent=1))
    for o in out:
        print(f"size {o['size']:2d} speed {o['speed']:2d}: peak {o['peak']:.2e}  bg p99.9 {o['bg999']:.2e}  "
              f"ratio {o['peak'] / max(1e-12, o['bg999']):.0f}")
    print(f"ESTMD alone at 267x200: {10 * (time.perf_counter() - t):.2f} ms")


def cmd_calib(w):
    dets = ["running_avg_local"] + [f"stmd{t:g}" for t in TS]
    jobs = syn({"bird": 34, "ball": 35}, 7200, dets)
    jobs += [{"set": "tuning", "kind": "real", "unit": c, "spec": edge8._spec(c, "tune"), "dets": dets} for c in sorted(TUNING_CLIPS)]
    res = K.run_pool(job, jobs, w)
    (OUT / "calib.json").write_text(json.dumps(res, default=float))
    small = [r for r in res if r["set"] in ("bird", "ball")]
    tune = [r for r in res if r["set"] == "tuning"]
    base_fa = P(tune, "running_avg_local")["false_alarms_per_hour"]
    tab = {t: (P(small, f"stmd{t:g}")["frame_f1"], P(tune, f"stmd{t:g}")["false_alarms_per_hour"]) for t in TS}
    ok = [t for t in TS if tab[t][1] <= base_fa + 1.0]
    pick = max(ok, key=lambda t: tab[t][0]) if ok else None
    (OUT / "pick.json").write_text(json.dumps({"table": {f"{t:g}": v for t, v in tab.items()}, "base_fa": base_fa,
                                               "base_f1": P(small, "running_avg_local")["frame_f1"], "pick": pick}, indent=1))
    print(json.dumps(json.loads((OUT / "pick.json").read_text()), indent=1))


def cost(t):
    cv2.setNumThreads(1)
    frames = K._frames640(300)
    d = FlyStmd(DetectConfig().model_copy(update=S200), stmd_threshold=t)
    ts = []
    for i, f in enumerate(frames):
        s = time.perf_counter()
        d.process(f, i / 10)
        ts.append(time.perf_counter() - s)
    return 1000 * float(np.mean(ts[20:]))


def cmd_test(w):
    pk = json.loads((OUT / "pick.json").read_text())["pick"]
    if pk is None:
        print("no T passes the calibration false-alarm limit: phase 3 ends")
        return
    n = f"stmd{pk:g}"
    dets = ["running_avg_local", n]
    jobs = syn({"bird": 34, "ball": 35, "control": 0, "insects": 13}, 7300, dets)
    jobs += [{"set": "cdnet", "kind": "real", "unit": s["name"], "spec": s, "dets": dets} for s in K.heldout_specs()]
    res = K.run_pool(job, jobs, w)
    (OUT / "test.json").write_text(json.dumps(res, default=float))
    ms = cost(pk)
    fn = lambda x, y: [x["frame_f1"] - y["frame_f1"], x["event_f1"] - y["event_f1"],  # noqa: E731
                       x["false_alarms_per_hour"] - y["false_alarms_per_hour"]]

    def d(sets):
        rows = [r for r in res if r["set"] in sets]
        return K.boot_rows([r["rows"][n] for r in rows], [r["rows"]["running_avg_local"] for r in rows], fn)

    L = [f"### Phase 3 test, T = {pk:g}", "", "| set | running_avg_local frame F1 | fly_stmd frame F1 | event F1 (ral / stmd) | FA/h (ral / stmd) |",
         "|---|---|---|---|---|"]
    for s in ("bird", "ball", "control", "insects", "cdnet"):
        rows = [r for r in res if r["set"] == s]
        a, b = P(rows, "running_avg_local"), P(rows, n)
        L.append(f"| {s} | {a['frame_f1']:.3f} | {b['frame_f1']:.3f} | {a['event_f1']:.3f} / {b['event_f1']:.3f} | "
                 f"{a['false_alarms_per_hour']:.1f} / {b['false_alarms_per_hour']:.1f} |")
    A, Al, Ah = d(("bird", "ball"))
    B, _, _ = d(("control",))
    C, _, _ = d(("insects",))
    D, _, _ = d(("cdnet",))
    ok = {"a": A[0] >= 0.03 and Al[0] > 0, "b": B[0] >= -0.02, "c": C[0] >= -0.02, "d": D[1] >= -0.01 and D[2] <= 1.0,
          "e": ms <= 2.0}
    L += ["", f"(a) bird+ball Δ frame F1 {A[0]:+.3f} [{Al[0]:+.3f}, {Ah[0]:+.3f}]; (b) control Δ {B[0]:+.3f}; (c) insects Δ {C[0]:+.3f}; "
              f"(d) CDnet Δ event F1 {D[1]:+.3f}, Δ FA/h {D[2]:+.1f}; (e) {ms:.2f} ms → "
              + ", ".join(f"{k}: {'ok' if v else 'no'}" for k, v in ok.items()) + f" → **{'PASS' if all(ok.values()) else 'FAIL'}**"]
    t = "\n".join(L)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    print(t)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["char", "calib", "test"])
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"char": cmd_char, "calib": lambda: cmd_calib(a.workers), "test": lambda: cmd_test(a.workers)}[a.cmd]()


if __name__ == "__main__":
    main()

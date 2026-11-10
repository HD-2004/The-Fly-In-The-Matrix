"""Follow-up tests N1-N4. Protocol: FINDINGS.md "Follow-up tests N1-N4".

    python tools/fly_next.py n1|n2|n3|n4 [--workers 6]
    python tools/fly_next.py report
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
import fly_r7 as R7  # noqa: E402
import fly_r8 as R8  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector.fly import FlyCoherent  # noqa: E402
from tune import make_factory  # noqa: E402

OUT = ROOT / "bench" / "fly_next"
BIG = {"analysis_height": 200}
BIGSMALL = {"analysis_height": 200, "min_area_pct": 0.02}


def fac(name):
    d = DetectConfig()
    big, bs = d.model_copy(update=BIG), d.model_copy(update=BIGSMALL)
    return {"running_avg": make_factory("running_avg", 45), "running_avg_local": edge8.factory("running_avg_local", 45),
            "mog2": make_factory("mog2", 64), "fly_coherent": lambda: FlyCoherent(d, coherence=0.3),
            "running_avg@200": make_factory("running_avg", 45, big),
            "running_avg@200+small": make_factory("running_avg", 45, bs),
            "mog2@200+small": make_factory("mog2", 64, bs)}[name]


def job(j):
    cv2.setNumThreads(1)
    names = j["dets"]
    facs = {n: fac(n) for n in names}
    if j["kind"] == "syn":
        bg = edge8.median_bg(j["unit"])
        frames = F.syn_frames(j["case"], bg, j["seed"], 0.6)
        spec, rec = {"name": j["unit"], "scene": str(j["case"]), "fps": 25}, RecordConfig(merge_window_seconds=5)
    else:  # real CDnet clip, whole clip
        spec, frames, rec = j["spec"], None, RecordConfig()
    r = bench.run_clip(spec, DetectConfig(), rec, StateConfig(), names, factories=facs, frames=frames)
    return {"test": j["test"], "case": j.get("case"), "unit": j["unit"], "rows": {n: bench.clip_counts(r, n) for n in names}}


def syn_jobs(test, cases, seed0, dets):
    return [{"test": test, "kind": "syn", "case": c, "unit": b, "seed": seed0 + 10 * ci + bi, "dets": dets}
            for ci, c in enumerate(cases) for bi, b in enumerate(edge8.STATIC_BG)]


def delta(rows, a, b, boot=1000):
    fn = lambda x, y: [x["frame_f1"] - y["frame_f1"], x["false_alarms_per_hour"] - y["false_alarms_per_hour"],  # noqa: E731
                       x["event_recall"] - y["event_recall"]]
    return K.boot_rows([r["rows"][a] for r in rows], [r["rows"][b] for r in rows], fn, boot=boot)


def pooled(rows, n):
    return K.pool_rows([r["rows"][n] for r in rows])


def save(name, res):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps(res, default=float))


# ------------------------------------------------------------------ N1
def run_n1(w):
    dets = ["running_avg", "running_avg_local", "mog2"]
    save("n1", K.run_pool(job, syn_jobs("n1", [21, 24, 33, 0], 5200, dets), w))


def rep_n1():
    res = json.loads((OUT / "n1.json").read_text())
    busy = [r for r in res if r["case"] in (21, 24, 33)]
    ctrl = [r for r in res if r["case"] == 0]
    L = ["### N1 MOG2 for busy scenes (fan, road, pet; seeds 5200+)", "",
         "| set | detector | frame F1 | FA/h |", "|---|---|---|---|"]
    for name, rs in (("busy (3 cases)", busy), ("fan", [r for r in busy if r["case"] == 21]),
                     ("road", [r for r in busy if r["case"] == 24]), ("pet", [r for r in busy if r["case"] == 33]),
                     ("control", ctrl)):
        for n in ("running_avg", "running_avg_local", "mog2"):
            m = pooled(rs, n)
            L.append(f"| {name} | {n} | {m['frame_f1']:.3f} | {m['false_alarms_per_hour']:.1f} |")
    P, lo, hi = delta(busy, "mog2", "running_avg")
    C, _, _ = delta(ctrl, "mog2", "running_avg")
    ok = P[0] >= 0.05 and lo[0] > 0 and P[1] <= 0 and C[0] >= -0.02
    L += ["", f"Busy Δ frame F1 (mog2 − running_avg) {P[0]:+.3f} [{lo[0]:+.3f}, {hi[0]:+.3f}], Δ FA/h {P[1]:+.1f}; "
              f"control Δ frame F1 {C[0]:+.3f} → **{'PASS' if ok else 'FAIL'}**"]
    return "\n".join(L)


# ------------------------------------------------------------------ N2
def run_n2(w):
    dets = ["running_avg", "running_avg_local", "mog2", "fly_coherent"]
    jobs = syn_jobs("n2", [1, 13], 5300, dets)
    jobs += [{"test": "n2", "kind": "real", "unit": c, "spec": edge8._spec(c, "night"), "dets": dets} for c in edge8.NIGHT]
    save("n2", K.run_pool(job, jobs, w))


def rep_n2():
    res = json.loads((OUT / "n2.json").read_text())
    syn = [r for r in res if r["case"] in (1, 13)]
    real = [r for r in res if r["case"] is None]
    cls = ("running_avg", "running_avg_local", "mog2")
    L = ["### N2 fly filter for night (seeds 5300+; 6 real CDnet night clips)", "",
         "| set | detector | frame F1 | FA/h |", "|---|---|---|---|"]
    for name, rs in (("synthetic night", syn), ("real night", real)):
        for n in cls + ("fly_coherent",):
            m = pooled(rs, n)
            L.append(f"| {name} | {n} | {m['frame_f1']:.3f} | {m['false_alarms_per_hour']:.1f} |")
    bs = max(cls, key=lambda n: pooled(syn, n)["frame_f1"])
    br = max(cls, key=lambda n: pooled(real, n)["frame_f1"])
    P, lo, hi = delta(syn, "fly_coherent", bs)
    Q, qlo, qhi = delta(real, "fly_coherent", br)
    ok = P[0] >= 0.03 and lo[0] > 0 and Q[0] >= -0.02 and Q[1] <= 1.0
    L += ["", f"Synthetic: Δ frame F1 vs {bs} {P[0]:+.3f} [{lo[0]:+.3f}, {hi[0]:+.3f}]. Real: Δ frame F1 vs {br} "
              f"{Q[0]:+.3f} [{qlo[0]:+.3f}, {qhi[0]:+.3f}], Δ FA/h {Q[1]:+.1f} [{qlo[1]:+.1f}, {qhi[1]:+.1f}] → "
              f"**{'PASS' if ok else 'FAIL'}**"]
    return "\n".join(L)


# ------------------------------------------------------------------ N3
N3_DETS = ["running_avg", "running_avg@200", "running_avg@200+small", "mog2@200+small"]


def run_n3(w):
    jobs = syn_jobs("n3", [34, 35], 5400, N3_DETS) + syn_jobs("n3", [0], 5450, N3_DETS)
    jobs += [{"test": "n3", "kind": "real", "unit": s["name"], "spec": s, "dets": N3_DETS} for s in K.heldout_specs()]
    save("n3", K.run_pool(job, jobs, w))
    cv2.setNumThreads(1)
    frames = K._frames640(400)
    cost = {}
    for n in N3_DETS:
        d = fac(n)()
        ts = []
        for i, f in enumerate(frames):
            s = time.perf_counter()
            d.process(f, i / 10)
            ts.append(time.perf_counter() - s)
        cost[n] = 1000 * float(np.mean(ts[20:]))
    save("n3_cost", cost)


def rep_n3():
    res = json.loads((OUT / "n3.json").read_text())
    cost = json.loads((OUT / "n3_cost.json").read_text())
    small = [r for r in res if r["case"] in (34, 35)]
    ctrl = [r for r in res if r["case"] == 0]
    real = [r for r in res if r["case"] is None]
    L = ["### N3 larger analysis picture (bird+ball seeds 5400+, control 5450+, 28 held-out CDnet runs)", "",
         "| detector | bird+ball event recall | control frame F1 | held-out event F1 | held-out FA/h | ms/frame |",
         "|---|---|---|---|---|---|"]
    for n in N3_DETS:
        a, c, h = pooled(small, n), pooled(ctrl, n), pooled(real, n)
        L.append(f"| {n} | {a['event_recall']:.3f} | {c['frame_f1']:.3f} | {h['event_f1']:.3f} | "
                 f"{h['false_alarms_per_hour']:.1f} | {cost[n]:.2f} |")
    best = max(N3_DETS[1:3], key=lambda n: pooled(small, n)["event_recall"])
    P, lo, hi = delta(small, best, "running_avg")
    C, _, _ = delta(ctrl, best, "running_avg")
    R, rlo, rhi = delta(real, best, "running_avg")
    ok = P[2] >= 0.30 and lo[2] > 0 and C[0] >= -0.02 and R[1] <= 1.0 and cost[best] <= 2.0
    L += ["", f"Best 200-row variant {best}: Δ recall {P[2]:+.3f} [{lo[2]:+.3f}, {hi[2]:+.3f}]; control Δ frame F1 {C[0]:+.3f}; "
              f"held-out Δ FA/h {R[1]:+.1f} [{rlo[1]:+.1f}, {rhi[1]:+.1f}]; {cost[best]:.2f} ms → **{'PASS' if ok else 'FAIL'}**"]
    return "\n".join(L)


# ------------------------------------------------------------------ N4
def zoom_score(img, line):
    """Max NanoDet person score of a box the line passes through, over square tiles of a band around the line."""
    if R7._DET is None:
        from camwatch.objcheck import NanoDet
        R7._DET = NanoDet(R7.MODEL)
    kind, v = line
    h, w = img.shape
    best = 0.0
    if kind == "v":
        c = int(v * (w - 1))
        half = int(0.15 * w)
        x0, x1 = max(0, c - half), min(w, c + half)
        side = x1 - x0
        step = max(1, int(0.75 * side))
        for y0 in list(range(0, max(1, h - side), step)) + [max(0, h - side)]:
            tile = img[y0:y0 + side, x0:x1]
            p1, p2 = ((c - x0) / max(1, side - 1), 0.0), ((c - x0) / max(1, side - 1), 1.0)
            best = max(best, R7._DET.best_on_line(cv2.resize(tile, (416, 416)), p1, p2))
    else:
        c = int(v * (h - 1))
        half = int(0.15 * h)
        y0, y1 = max(0, c - half), min(h, c + half)
        side = y1 - y0
        step = max(1, int(0.75 * side))
        for x0 in list(range(0, max(1, w - side), step)) + [max(0, w - side)]:
            tile = img[y0:y1, x0:x0 + side]
            p1, p2 = (0.0, (c - y0) / max(1, side - 1)), (1.0, (c - y0) / max(1, side - 1))
            best = max(best, R7._DET.best_on_line(cv2.resize(tile, (416, 416)), p1, p2))
    return best


def las_union(sid):
    for ts, im, gt in R8.seq_frames(sid):
        m, _ = R8.objects(gt)
        yield ts, im, (np.logical_or.reduce(list(m.values())).astype(np.uint8) * 255)


def n4_job(j):
    if j["src"] == "las":
        return R7.run_clip(j["clip"], scorer=zoom_score, n_frames=2, frames_fn=las_union)
    return R7.run_clip(j["clip"], scorer=zoom_score, n_frames=2)


def run_n4(w):
    jobs = [{"src": "cdnet", "clip": c} for c in R7.PERSON] + [{"src": "las", "clip": s} for s in R8.SEQ]
    save("n4", K.run_pool(n4_job, jobs, w))


def rep_n4():
    res = json.loads((OUT / "n4.json").read_text())
    by = {r["clip"]: r for r in res}
    cal, test, las = [by[c] for c in R7.CALIB], [by[c] for c in R7.TEST], [by[s] for s in R8.SEQ]
    base = R7.summ(cal)["allowed_recall"][0]
    ok_w = [w for w in R7.W0_GRID if R7.summ(cal, w)["allowed_recall"][0] >= base - 0.05]
    w0 = max(ok_w) if ok_w else min(R7.W0_GRID)
    f = lambda x: f"{x[0] * 100:.1f} % [{x[1] * 100:.1f}, {x[2] * 100:.1f}]"  # noqa: E731
    L = [f"### N4 zoomed person check, w0 = {w0}", "",
         "| clips | check | GT crossings | allowed alerted [95 %] | spurious alerts / h |", "|---|---|---|---|---|"]
    verdicts = []
    for name, rs in (("calibration", cal), ("R7 test", test), ("LASIESTA", las)):
        a, b = R7.summ(rs, w0), R7.summ(rs)
        for lab, s in (("none", b), (f"person ≥ {w0}", a)):
            L.append(f"| {name} | {lab} | {s['n']} | {f(s['allowed_recall'])} | {s['sp_h']:.1f} |")
        if name != "calibration":
            ms = [m for r in rs for m in r["hog_ms"]]
            ok = (a["sp_h"] <= 0.5 * b["sp_h"] and a["allowed_recall"][0] >= b["allowed_recall"][0] - 0.05
                  and (np.mean(ms) if ms else 0) <= 300)
            verdicts.append(f"{name}: spurious {a['sp_h']:.1f} vs {b['sp_h']:.1f}/h, allowed {a['allowed_recall'][0] * 100:.1f} % vs "
                            f"{b['allowed_recall'][0] * 100:.1f} %, {np.mean(ms) if ms else 0:.0f} ms → {'ok' if ok else 'no'}")
    L += ["", "Calibration sweep (allowed / spurious per h): " + "; ".join(
        f"{w}: {R7.summ(cal, w)['allowed_recall'][0] * 100:.1f} % / {R7.summ(cal, w)['sp_h']:.1f}" for w in R7.W0_GRID), ""]
    L += verdicts + [f"→ **{'PASS' if all(v.endswith('ok') for v in verdicts) else 'FAIL'}**"]
    return "\n".join(L)


def report():
    parts = []
    for n, fn in (("n1", rep_n1), ("n2", rep_n2), ("n3", rep_n3), ("n4", rep_n4)):
        parts.append(fn() if (OUT / f"{n}.json").is_file() else f"{n}: not run")
    t = "\n\n".join(parts)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    return t


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["n1", "n2", "n3", "n4", "report"])
    ap.add_argument("--workers", type=int, default=6)
    a = ap.parse_args()
    if a.cmd != "report":
        {"n1": run_n1, "n2": run_n2, "n3": run_n3, "n4": run_n4}[a.cmd](a.workers)
    print(report())


if __name__ == "__main__":
    main()

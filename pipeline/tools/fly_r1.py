"""Improvement round R1: coherent motion. Protocol: FINDINGS.md "Improvement round R1".

    python tools/fly_r1.py train    [--workers 8]   # c of fly_coherent, seen clips only
    python tools/fly_r1.py testd    [--workers 8]   # R1-D on the 22 fresh CDnet clips
    python tools/fly_r1.py calib    [--workers 8]   # tripwire setting per method, seen backgrounds only
    python tools/fly_r1.py testt    [--workers 8]   # R1-T on 12 fresh backgrounds, seeds 9100+
    python tools/fly_r1.py report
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
import fly_kr as K  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector.experimental import ReichardtPlus, RunningAvgLocal  # noqa: E402
from camwatch.detector.fly import FlyCoherent  # noqa: E402
from camwatch.tripwire import Tripwire  # noqa: E402
from tune import TUNING_CLIPS  # noqa: E402

OUT = ROOT / "bench" / "fly_r1"
W, H = edge8.W, edge8.H
C_GRID = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6]
TRAIN = sorted(TUNING_CLIPS) + ["dynamicBackground/boats", "dynamicBackground/fall", "dynamicBackground/fountain02"]
FRESH = [f"{c}/{n}" for c, ns in {
    "cameraJitter": ["badminton", "boulevard", "sidewalk", "traffic"],
    "intermittentObjectMotion": ["abandonedBox", "parking", "sofa", "streetLight", "tramstop", "winterDriveway"],
    "lowFramerate": ["port_0_17fps", "tramCrossroad_1fps", "tunnelExit_0_35fps", "turnpike_0_5fps"],
    "PTZ": ["continuousPan", "intermittentPan", "twoPositionPTZCam", "zoomInZoomOut"],
    "turbulence": ["turbulence0", "turbulence1", "turbulence2", "turbulence3"]}.items() for n in ns]
SEEN_BG = edge8.STATIC_BG + edge8.DYN_BG
TEST_STATIC = [f"intermittentObjectMotion/{n}" for n in
               ("abandonedBox", "parking", "sofa", "streetLight", "tramstop", "winterDriveway")]
TEST_DYN = ["dynamicBackground/fountain01", "dynamicBackground/overpass"] + [f"turbulence/turbulence{i}" for i in range(4)]
PRESENCE = ["ral20", "ral30", "mog2"]
K_GRID = [0.0, 0.1, 0.2, 0.3, 0.5]


def fac(name, v=None):
    d = DetectConfig()
    if name == "fly_coherent":
        return lambda: FlyCoherent(d, coherence=float(v))
    return edge8.factory(name, v)


# ------------------------------------------------------------------ detector
def det_job(job):
    cv2.setNumThreads(1)
    keys = list(job["facs"])
    facs = {k: fac(*job["facs"][k]) for k in keys}
    r = bench.run_clip(edge8._spec(job["clip"], job["scene"]), DetectConfig(), RecordConfig(), StateConfig(), keys,
                       factories=facs)
    return {"clip": job["clip"], **{k: bench.clip_counts(r, k) for k in keys}}


def cmd_train(args):
    facs = {f"fly_coherent={c}": ("fly_coherent", c) for c in C_GRID}
    rows = K.run_pool(det_job, [{"clip": c, "scene": "r1train", "facs": facs} for c in TRAIN], args.workers)
    table = {k: bench.pooled([r[k] for r in rows]) for k in facs}
    best = edge8.pick([(c, table[f"fly_coherent={c}"]) for c in C_GRID])
    for k, m in table.items():
        print(f"{k}: event F1 {m['event_f1']:.3f}  FA/h {m['false_alarms_per_hour']:.1f}  frame F1 {m['frame_f1']:.3f}")
    print("c =", best)
    (OUT / "train.json").write_text(json.dumps({"c": best, "table": table}, indent=1, default=float))


def cmd_testd(args):
    c = json.loads((OUT / "train.json").read_text())["c"]
    facs = {"fly_coherent": ("fly_coherent", c), "running_avg_local": ("running_avg_local", 45), "mog2": ("mog2", 64)}
    rows = K.run_pool(det_job, [{"clip": cl, "scene": "r1test", "facs": facs} for cl in FRESH], args.workers)
    (OUT / "testd.json").write_text(json.dumps({"c": c, "rows": rows}, default=float))
    print(report_d())


def report_d():
    p = OUT / "testd.json"
    if not p.is_file():
        return "R1-D: not run"
    d = json.loads(p.read_text())
    rows = d["rows"]
    fn = lambda a, b: [a["event_f1"] - b["event_f1"], b["false_alarms_per_hour"] - a["false_alarms_per_hour"],  # noqa: E731
                       a["frame_f1"] - b["frame_f1"]]
    lines = [f"### R1-D fly_coherent (c = {d['c']}) on 22 fresh CDnet clips", "",
             "| set | vs | event F1 (coh · other) | Δ event F1 [95 %] | FA/h (coh · other) | FA/h saved [95 %] | Δ frame F1 [95 %] |",
             "|---|---|---|---|---|---|---|"]
    groups = {"ALL": rows}
    for r in rows:
        groups.setdefault(r["clip"].split("/")[0], []).append(r)
    verdict = ""
    for g, rs in groups.items():
        for other in ("running_avg_local", "mog2"):
            a, b = [r["fly_coherent"] for r in rs], [r[other] for r in rs]
            P, L, U = K.boot_rows(a, b, fn)
            pa, pb = K.pool_rows(a), K.pool_rows(b)
            lines.append(f"| {g} | {other} | {pa['event_f1']:.3f} · {pb['event_f1']:.3f} | {P[0]:+.3f} [{L[0]:+.3f}, {U[0]:+.3f}] | "
                         f"{pa['false_alarms_per_hour']:.1f} · {pb['false_alarms_per_hour']:.1f} | {P[1]:+.1f} [{L[1]:+.1f}, {U[1]:+.1f}] | "
                         f"{P[2]:+.3f} [{L[2]:+.3f}, {U[2]:+.3f}] |")
            if g == "ALL" and other == "running_avg_local":
                ok = P[0] >= 0 and P[1] >= 1.0
                v = ("PASS" if L[0] >= 0 and L[1] >= 1.0 else "WEAK PASS") if ok else "FAIL"
                verdict = f"Bar (vs running_avg_local, ALL): Δ event F1 {P[0]:+.3f}, FA/h saved {P[1]:+.1f} → **{v}**"
    return "\n".join(lines + ["", verdict])


# ------------------------------------------------------------------ tripwire
def wire_set(methods):
    ws = {}
    for pr in PRESENCE:
        for hw in (3, 5, 8):
            for mp_ in (3, 6, 12):
                base = {"half_width": hw, "min_px": mp_, "gap_s": 0.3}
                if "centroid" in methods:
                    ws[f"centroid|{pr}|{hw}|{mp_}|-"] = (pr, "centroid", "none", base)
                for src in ("reichardt", "farneback"):
                    if src in methods:
                        for k in K_GRID:
                            ws[f"{src}|{pr}|{hw}|{mp_}|{k}"] = (pr, "coherent", src, {**base, "min_coherence": k})
    return ws


def make_wires(setting, method):
    return [Tripwire(f"lane{i}", (K.X_LINE / (W - 1), (y0 - 6) / (H - 1)), (K.X_LINE / (W - 1), (y1 + 6) / (H - 1)),
                     allowed="positive", method=method, **setting) for i, (y0, y1) in enumerate(K.LANES)]


def stream(bg, case, n_trials, seed, wiresets):
    """As fly_kr.tripwire_stream, with presence and flow source chosen per wire set."""
    rng = np.random.default_rng(seed)
    mask = edge8.walker_mask()
    mh, mw = mask.shape
    d = DetectConfig()
    emd = ReichardtPlus(d, threshold=0.002)
    pres = {"ral20": RunningAvgLocal(d.model_copy(update={"threshold": 20})),
            "ral30": RunningAvgLocal(d.model_copy(update={"threshold": 30})),
            "mog2": edge8.factory("mog2", 64)()}
    need_fb = any(src == "farneback" for _, _, src, _ in wiresets.values())
    wires = {k: make_wires(s, m) for k, (_, m, _, s) in wiresets.items()}
    out = {k: [] for k in wiresets}
    dyn = isinstance(bg, tuple)
    gts = []
    state = {"t": 0, "prev": None}

    def frame():
        t = state["t"]
        if dyn:
            seq, _ = bg
            n = len(seq)
            j = t % (2 * n - 2)
            j = j if j < n else 2 * n - 2 - j
            img = seq[j].copy()
        else:
            img = bg + rng.normal(0, 2.0, bg.shape).astype(np.float32)
        if case == "dim":
            img = img * 0.15 + rng.normal(0, 1.5, img.shape).astype(np.float32)
        return img

    def step(img):
        if case == "flicker":
            img *= 1 + rng.uniform(-0.12, 0.12)
        ts = state["t"] / 25.0
        u8 = np.clip(img, 0, 255).astype(np.uint8)
        emd.process(u8, ts)
        fgs = {}
        for name, p in pres.items():
            p.process(u8, ts)
            fgs[name] = p.last_fg
        flows = {"reichardt": (emd.last_rh, emd.last_rv), "none": (None, None)}
        if need_fb:
            small = emd.preprocess(u8)
            if state["prev"] is not None:
                f = cv2.calcOpticalFlowFarneback(state["prev"], small, None, 0.5, 2, 9, 3, 5, 1.1, 0)
                flows["farneback"] = (f[..., 0], f[..., 1])
            else:
                flows["farneback"] = (None, None)
            state["prev"] = small
        for k, ws in wires.items():
            pr, _, src, _ = wiresets[k]
            rh, rv = flows[src]
            for w in ws:
                out[k].extend(w.update(fgs[pr], rh, rv, ts))
        state["t"] += 1

    for _ in range(75):
        step(frame())
    for _ in range(n_trials):
        if case == "two-way":
            d0 = 1 if rng.random() < 0.5 else -1
            movers = [(0, d0, 0), (1, -d0, int(rng.integers(-10, 11)))]
        else:
            movers = [(int(rng.integers(0, 2)), 1 if rng.random() < 0.5 else -1, 0)]
        mv = []
        for lane, dirn, off in movers:
            v = float(rng.uniform(1.5, 4.0))
            gain = 0.3 if rng.random() < 0.5 else -0.3
            x0 = -mw if dirn > 0 else W
            mv.append((lane, dirn, off, v, gain, x0, int((W + mw) / v) + 1))
        start = max(0, -min(m[2] for m in mv))
        span = max(m[6] + m[2] for m in mv) + start
        inz = {i: [] for i in range(len(mv))}
        for f in range(span + 60):
            img = frame()
            for i, (lane, dirn, off, v, gain, x0, n) in enumerate(mv):
                ff = f - start - off
                if 0 <= ff < n:
                    x = int(round(x0 + dirn * v * ff))
                    edge8.paste(img, mask, x, K.LANES[lane][0] + 2, gain)
                    if x < K.X_LINE + 15 and x + mw > K.X_LINE - 15:
                        inz[i].append(state["t"] / 25.0)
            step(img)
        for i, (lane, dirn, *_r) in enumerate(mv):
            if inz[i]:
                gts.append({"wire": f"lane{lane}", "dir": dirn, "t0": inz[i][0], "t1": inz[i][-1]})
    for k, ws in wires.items():
        for w in ws:
            out[k].extend(w.flush(state["t"] / 25.0))
    return gts, {k: [c.__dict__ for c in v] for k, v in out.items()}


def t_job(job):
    cv2.setNumThreads(1)
    if job["bg"] == "texture":
        bg = K.texture_bg(job["seed"])
    elif job["bg"] in TEST_DYN or job["bg"] in edge8.DYN_BG:
        bg = edge8.dyn_seq(job["bg"])
    else:
        bg = edge8.median_bg(job["bg"])
    gts, out = stream(bg, job["case"], job["trials"], job["seed"], job["wiresets"])
    return {"case": job["case"], "bg": job["bg"], "gts": gts, "out": out}


def score_all(res, key, filt=lambda r: True):
    recs, sp = [], {"spurious": 0, "spurious_alerts": 0}
    for r in res:
        if filt(r):
            a, b = K.score_tripwire(r["gts"], r["out"][key])
            recs += a
            sp = {x: sp[x] + b[x] for x in sp}
    return K.summarise(recs, sp)


def cmd_calib(args):
    ws = wire_set(("centroid", "reichardt", "farneback"))
    jobs = [{"case": c, "bg": "texture", "seed": 200 + 10 * ci + k, "trials": 5, "wiresets": ws}
            for ci, c in enumerate(("one-way", "two-way")) for k in range(2)]
    jobs += [{"case": c, "bg": b, "seed": 300 + 20 * ci + bi, "trials": 5, "wiresets": ws}
             for ci, c in enumerate(("one-way", "two-way")) for bi, b in enumerate(SEEN_BG)]
    print(f"calib: {len(jobs)} streams x {len(ws)} wire sets", flush=True)
    res = K.run_pool(t_job, jobs, args.workers)
    best = {}
    for m in ("centroid", "reichardt", "farneback"):
        ks = [k for k in ws if k.startswith(m + "|")]
        summ = {k: score_all(res, k) for k in ks}
        k = max(ks, key=lambda k: (round(summ[k]["acc"][0], 3), round(summ[k]["wrong_quiet"][0], 3),
                                   -summ[k]["spurious_alerts"]))
        best[m] = {"key": k, "wireset": ws[k], "calib": summ[k]}
        print(m, k, {x: summ[k][x] for x in ("acc", "wrong_quiet", "spurious_alerts")}, flush=True)
    (OUT / "calib.json").write_text(json.dumps(best, indent=1, default=float))


def cmd_testt(args):
    best = json.loads((OUT / "calib.json").read_text())
    ws = {m: tuple(b["wireset"]) for m, b in best.items()}
    bgs = TEST_STATIC + TEST_DYN
    jobs = [{"case": c, "bg": b, "seed": 9100 + 100 * ci + bi, "trials": K.TRIALS[c], "wiresets": ws}
            for ci, c in enumerate(K.CASES) for bi, b in enumerate(bgs)]
    print(f"R1-T: {len(jobs)} streams", flush=True)
    t0 = time.time()
    res = K.run_pool(t_job, jobs, args.workers)
    (OUT / "testt.json").write_text(json.dumps({"wiresets": ws, "res": res, "elapsed_s": time.time() - t0}, default=float))
    print(report_t())


def report_t():
    p = OUT / "testt.json"
    if not p.is_file():
        return "R1-T: not run"
    d = json.loads(p.read_text())
    res = d["res"]
    f = lambda w: f"{w[0] * 100:.1f} % [{w[1] * 100:.1f}, {w[2] * 100:.1f}]"  # noqa: E731
    lines = ["### R1-T tripwire on 12 fresh backgrounds (444 crossings planned)", "",
             "Settings (calibrated on seen data): " + "; ".join(f"{m}: {v}" for m, v in d["wiresets"].items()), "",
             "| method | set | crossings | direction correct [95 %] | wrong-way quiet [95 %] | allowed alerted | spurious (alerts) |",
             "|---|---|---|---|---|---|---|"]
    sets = {"ALL": lambda r: True, "static": lambda r: r["bg"] in TEST_STATIC, "dynamic": lambda r: r["bg"] in TEST_DYN}
    sets.update({c: (lambda c: lambda r: r["case"] == c)(c) for c in K.CASES})
    summ = {}
    for m in d["wiresets"]:
        for name, flt in sets.items():
            s = score_all(res, m, flt)
            summ[(m, name)] = s
            lines.append(f"| {m} | {name} | {s['n']} | {f(s['acc'])} | {f(s['wrong_quiet'])} | {f(s['allowed_recall'])} | "
                         f"{s['spurious']} ({s['spurious_alerts']}) |")
    s = summ[("reichardt", "ALL")]
    ok = s["acc"][0] >= 0.95 and s["wrong_quiet"][0] >= 0.95
    weak = s["acc"][1] < 0.95 or s["wrong_quiet"][1] < 0.95
    v = ("WEAK PASS" if weak else "PASS") if ok else "FAIL"
    classic = max(("centroid", "farneback"), key=lambda m: summ[(m, "ALL")]["acc"][0])

    def acc(rs, m):
        recs = []
        for r in rs:
            recs += K.score_tripwire(r["gts"], r["out"][m])[0]
        return sum(x["correct"] for x in recs) / max(1, len(recs))

    rng = np.random.default_rng(0)
    point = acc(res, "reichardt") - acc(res, classic)
    bs = []
    for _ in range(K.BOOT):
        pick = [res[i] for i in rng.integers(0, len(res), len(res))]
        bs.append(acc(pick, "reichardt") - acc(pick, classic))
    lo, hi = np.percentile(bs, [2.5, 97.5])
    edge = "YES" if lo > 0 else ("classic ahead" if hi < 0 else "no")
    return "\n".join(lines + ["", f"Bar (reichardt coherent, ALL): direction {s['acc'][0] * 100:.1f} %, wrong-way quiet "
                                  f"{s['wrong_quiet'][0] * 100:.1f} % → **{v}**",
                              f"Edge vs best classic ({classic}): Δ direction {point * 100:+.1f} pts [{lo * 100:+.1f}, {hi * 100:+.1f}] → **{edge}**"])


def cmd_report(args):
    text = report_d() + "\n\n" + report_t()
    (OUT / "report.md").write_text(text, encoding="utf-8")
    print(text)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for c in ("train", "testd", "calib", "testt", "report"):
        sub.add_parser(c).add_argument("--workers", type=int, default=8)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"train": cmd_train, "testd": cmd_testd, "calib": cmd_calib, "testt": cmd_testt, "report": cmd_report}[args.cmd](args)


if __name__ == "__main__":
    main()

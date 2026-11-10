"""KR1-KR5 of the goal "make Reichardt a useful, measured part of camwatch".
Protocol (pre-registered, do not change after results): FINDINGS.md, "## Goal: make Reichardt ...".

    python tools/fly_kr.py tune              # fly_hybrid vote threshold, 6 tuning clips only
    python tools/fly_kr.py kr1 [--workers 7] # fly_hybrid vs running_avg_local, 28 held-out + edge8 real tasks
    python tools/fly_kr.py kr2calib          # tripwire setting, seeds 100+, clean synthetic texture only
    python tools/fly_kr.py kr2 [--workers 7] # direction tripwire, >= 320 crossings, seeds 9000+
    python tools/fly_kr.py kr3 [--workers 7] # night_mode on t4_sunset and t2_night_real
    python tools/fly_kr.py kr4 [--workers 7] # small objects, real + synthetic
    python tools/fly_kr.py kr5               # cost
    python tools/fly_kr.py report            # bench/fly_kr/report.md
"""

from __future__ import annotations

import argparse
import json
import math
import multiprocessing as mp
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import bench  # noqa: E402
import edge8  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector.experimental import RunningAvgLocal  # noqa: E402
from camwatch.detector.fly import FlyHybrid, NightMode  # noqa: E402
from camwatch.detector.reichardt import ReichardtDetector  # noqa: E402
from camwatch.detector.running_avg import RunningAvgDetector  # noqa: E402
from camwatch.tripwire import Tripwire  # noqa: E402
from tune import TUNING_CLIPS, is_tuning  # noqa: E402

OUT = ROOT / "bench" / "fly_kr"
W, H = edge8.W, edge8.H
LOCAL = 45  # running_avg_local fixed threshold (bench/edge8/tuned.json)
FIXED = {"running_avg": 45, "running_avg_norm": 45, "running_avg_local": 45, "reichardt": 0.016}
VOTE_GRID = [0.002, 0.004, 0.008, 0.016, 0.032, 0.064, 0.128]
BOOT = 1000


# ------------------------------------------------------------------ helpers
def wilson(k, n, z=1.96):
    if n == 0:
        return float("nan"), float("nan"), float("nan")
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return p, c - h, c + h


def heldout_specs():
    out = []
    for s in json.loads((ROOT / "bench" / "cdnet_manifest.json").read_text()):
        if is_tuning(s):
            continue
        s = dict(s)
        s["cdnet"] = str((ROOT / "bench" / s["cdnet"]).resolve())
        out.append(s)
    return out


def vote_value():
    p = OUT / "tuned.json"
    if not p.is_file():
        raise SystemExit("run `fly_kr.py tune` first")
    return json.loads(p.read_text())["vote_threshold"]


def fac(name, v=None):
    d = DetectConfig()
    if name == "fly_hybrid":
        return lambda: FlyHybrid(d, local_threshold=LOCAL, vote_threshold=float(v))
    if name == "night_mode":
        return lambda: NightProbe(d, camera_gain=False)
    return edge8.factory(name, v)


class NightProbe(NightMode):
    """night_mode that also counts the frames spent in night state (reporting only)."""

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.n = self.n_night = 0

    def process(self, gray, ts):
        d = super().process(gray, ts)
        self.n += 1
        self.n_night += int(self.is_night)
        return d


def pool_rows(rows):
    return edge8._pool(rows)


def boot_rows(rows_a, rows_b, fn, boot=BOOT, seed=0):
    """Bootstrap over paired rows (clips). fn(pooled_a, pooled_b) -> vector."""
    n = len(rows_a)
    rng = np.random.default_rng(seed)
    point = np.array(fn(pool_rows(rows_a), pool_rows(rows_b)), float)
    bs = []
    for _ in range(boot):
        idx = rng.integers(0, n, n)
        bs.append(fn(pool_rows([rows_a[i] for i in idx]), pool_rows([rows_b[i] for i in idx])))
    bs = np.array(bs, float)
    return point, np.nanpercentile(bs, 2.5, axis=0), np.nanpercentile(bs, 97.5, axis=0)


def free_ram_gb() -> float:
    """Free physical memory in GB (Windows API; no psutil dependency). 99 if unknown."""
    try:
        import ctypes

        class MS(ctypes.Structure):
            _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                        ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                        ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                        ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                        ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]

        m = MS()
        m.dwLength = ctypes.sizeof(MS)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
        return m.ullAvailPhys / 2**30
    except Exception:  # not Windows or API missing
        return 99.0


GB_PER_WORKER = 1.5  # PLAN.md 0.2: the largest held-out CDnet clips need about 1 GB per worker
MAX_WORKERS = 3      # PLAN.md rule: at most 3 workers


def safe_workers(requested: int, per_gb: float = GB_PER_WORKER, keep_free_gb: float = 2.0) -> int:
    """Cap a worker count by the plan maximum and by free RAM (keep `keep_free_gb` for the OS)."""
    by_ram = int(max(0.0, free_ram_gb() - keep_free_gb) // per_gb)
    return max(1, min(requested, MAX_WORKERS, by_ram))


def run_pool(fn, jobs, workers):
    out = []
    ctx = mp.get_context("spawn")
    w = safe_workers(workers)
    if w != workers:
        print(f"  workers {workers} -> {w} (free RAM {free_ram_gb():.1f} GB, max {MAX_WORKERS})", flush=True)
    workers = w
    with ProcessPoolExecutor(workers, mp_context=ctx) as ex:
        for i, r in enumerate(ex.map(fn, jobs)):
            out.append(r)
            if (i + 1) % max(1, len(jobs) // 20) == 0 or i + 1 == len(jobs):
                print(f"  {i + 1}/{len(jobs)} jobs", flush=True)
    return out


# ------------------------------------------------------------------ tune (vote threshold)
def cmd_tune(args):
    OUT.mkdir(parents=True, exist_ok=True)
    keys = [f"fly_hybrid={v}" for v in VOTE_GRID] + [f"running_avg_local={LOCAL}"]
    facs = {f"fly_hybrid={v}": fac("fly_hybrid", v) for v in VOTE_GRID}
    facs[f"running_avg_local={LOCAL}"] = fac("running_avg_local", LOCAL)
    res = []
    for clip in sorted(TUNING_CLIPS):
        t0 = time.time()
        res.append(bench.run_clip(edge8._spec(clip, "tune"), DetectConfig(), RecordConfig(), StateConfig(), keys,
                                  factories=facs))
        print(f"tuned on {clip} ({time.time() - t0:.0f} s)", flush=True)
    table = {k: bench.pooled([bench.clip_counts(r, k) for r in res]) for k in keys}
    best = edge8.pick([(v, table[f"fly_hybrid={v}"]) for v in VOTE_GRID])
    lines = ["| variant | event F1 | FA/h | frame F1 |", "|---|---|---|---|"]
    for k in keys:
        m = table[k]
        lines.append(f"| {k} | {m['event_f1']:.3f} | {m['false_alarms_per_hour']:.1f} | {m['frame_f1']:.3f} |")
    print("\n".join(lines))
    print("vote_threshold =", best)
    (OUT / "tuned.json").write_text(json.dumps({"vote_threshold": best, "local_threshold": LOCAL,
                                                "table": {k: {x: table[k][x] for x in ("event_f1", "false_alarms_per_hour", "frame_f1")} for k in keys}},
                                               indent=1, default=float))


# ------------------------------------------------------------------ KR1
def kr1_jobs(vote):
    jobs = [{"task": "heldout", "clip": s["name"], "spec": s, "vote": vote} for s in heldout_specs()]
    for t in edge8.tasks():
        if not (t["test"] in (1, 2, 3, 4) or t["task"] in ("t6_real_cars", "t7_dynamic")):
            continue
        for clip in t["clips"]:
            if t["kind"] == "encoded":
                jobs.append({"task": t["task"], "clip": clip, "encoded": t["bitrate"], "vote": vote})
            else:
                jobs.append({"task": t["task"], "clip": clip, "spec": edge8._spec(clip, t["task"], t.get("augment")),
                             "vote": vote})
    return jobs


def kr1_job(job):
    cv2.setNumThreads(1)
    keys = ["fly_hybrid", "running_avg_local"]
    facs = {"fly_hybrid": fac("fly_hybrid", job["vote"]), "running_avg_local": fac("running_avg_local", LOCAL)}
    args = (DetectConfig(), RecordConfig(), StateConfig(), keys)
    if "encoded" in job:
        frames, _ = edge8.encoded_frames(job["clip"], job["encoded"])
        r = bench.run_clip({"name": job["clip"], "scene": job["task"], "fps": 25}, *args, factories=facs,
                           frames=[tuple(f) for f in frames])
    else:
        r = bench.run_clip(job["spec"], *args, factories=facs)
    return {"task": job["task"], "clip": job["clip"], **{k: bench.clip_counts(r, k) for k in keys}}


def cmd_kr1(args):
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = kr1_jobs(vote_value())
    print(f"KR1: {len(jobs)} clip runs, {args.workers} workers", flush=True)
    t0 = time.time()
    rows = run_pool(kr1_job, jobs, args.workers)
    (OUT / "kr1_rows.json").write_text(json.dumps({"vote": jobs[0]["vote"], "rows": rows, "elapsed_s": time.time() - t0},
                                                  default=float))
    print(kr1_report(), flush=True)


def kr1_report():
    p = OUT / "kr1_rows.json"
    if not p.is_file():
        return "KR1: not run"
    d = json.loads(p.read_text())
    rows = d["rows"]
    groups = {"ALL (bar)": rows, "heldout": [r for r in rows if r["task"] == "heldout"],
              "edge8 real": [r for r in rows if r["task"] != "heldout"]}
    for r in rows:
        if r["task"] != "heldout":
            groups.setdefault("  " + r["task"].split("_")[0], []).append(r)
    fn = lambda a, b: [a["event_f1"] - b["event_f1"], b["false_alarms_per_hour"] - a["false_alarms_per_hour"],  # noqa: E731
                       a["frame_f1"] - b["frame_f1"]]
    lines = [f"### KR1 fly_hybrid (vote {d['vote']}) vs running_avg_local ({LOCAL})", "",
             "| set | clips | event F1 hybrid · local | Δ event F1 [95 %] | FA/h hybrid · local | FA/h saved [95 %] | Δ frame F1 [95 %] |",
             "|---|---|---|---|---|---|---|"]
    verdict = None
    for name, rs in groups.items():
        a = [r["fly_hybrid"] for r in rs]
        b = [r["running_avg_local"] for r in rs]
        P, L, U = boot_rows(a, b, fn)
        pa, pb = pool_rows(a), pool_rows(b)
        lines.append(f"| {name} | {len(rs)} | {pa['event_f1']:.3f} · {pb['event_f1']:.3f} | {P[0]:+.3f} [{L[0]:+.3f}, {U[0]:+.3f}] | "
                     f"{pa['false_alarms_per_hour']:.1f} · {pb['false_alarms_per_hour']:.1f} | {P[1]:+.1f} [{L[1]:+.1f}, {U[1]:+.1f}] | "
                     f"{P[2]:+.3f} [{L[2]:+.3f}, {U[2]:+.3f}] |")
        if verdict is None:
            ok = P[0] >= 0 and P[1] >= 1.0
            strong = L[0] >= 0 and L[1] >= 1.0
            verdict = ("PASS" if strong else "WEAK PASS") if ok else "FAIL"
            lines_bar = (f"Bar: Δ event F1 ≥ 0 and FA/h saved ≥ 1.0 on ALL. Result: Δ F1 {P[0]:+.3f}, saved {P[1]:+.1f}/h → **{verdict}**")
    return "\n".join(lines + ["", lines_bar])


# ------------------------------------------------------------------ KR2 tripwire
LANES = [(55, 95), (150, 190)]
X_LINE = 160
CASES = ["one-way", "two-way", "flicker", "dim"]
TRIALS = {"one-way": 9, "two-way": 5, "flicker": 9, "dim": 9}
# presence = running_avg_local threshold of the line zone (the camera detector keeps 45)
CAL_GRID = [{"half_width": hw, "min_px": mp_, "gap_s": g, "presence": pr} for hw in (3, 5, 8) for mp_ in (3, 6, 12)
            for g in (0.3, 0.6) for pr in (20, 30, 45)]


def make_wires(setting, method):
    s = {k: v for k, v in setting.items() if k != "presence"}
    return [Tripwire(f"lane{i}", (X_LINE / (W - 1), (y0 - 6) / (H - 1)), (X_LINE / (W - 1), (y1 + 6) / (H - 1)),
                     allowed="positive", method=method, **s) for i, (y0, y1) in enumerate(LANES)]


def texture_bg(seed):
    rng = np.random.default_rng(seed)
    t = cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 3)
    return (120 + 25 * t / t.std()).astype(np.float32)


def tripwire_stream(bg, case, n_trials, seed, wiresets, vote):
    """One background, `n_trials` crossings scenes. wiresets: {key: (setting, method)}.
    Returns ground-truth crossings and the tripwire output of each wire set."""
    rng = np.random.default_rng(seed)
    mask = edge8.walker_mask()
    mh, mw = mask.shape
    det = FlyHybrid(DetectConfig(), local_threshold=LOCAL, vote_threshold=vote)
    pres = {s.get("presence", LOCAL) for s, _ in wiresets.values()} - {LOCAL}
    extra = {p: RunningAvgLocal(DetectConfig().model_copy(update={"threshold": int(p)})) for p in pres}
    wires = {k: make_wires(s, m) for k, (s, m) in wiresets.items()}
    wpres = {k: s.get("presence", LOCAL) for k, (s, m) in wiresets.items()}
    out = {k: [] for k in wiresets}
    dyn = isinstance(bg, tuple)
    gts = []
    t = 0

    def frame():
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
        nonlocal t
        if case == "flicker":
            img *= 1 + rng.uniform(-0.12, 0.12)
        ts = t / 25.0
        u8 = np.clip(img, 0, 255).astype(np.uint8)
        det.process(u8, ts)
        fgs = {LOCAL: det.local.last_fg}
        for p, e in extra.items():
            e.process(u8, ts)
            fgs[p] = e.last_fg
        rh, rv = det.fly.last_rh, det.fly.last_rv
        for k, ws in wires.items():
            for w in ws:
                out[k].extend(w.update(fgs[wpres[k]], rh, rv, ts))
        t += 1

    for _ in range(75):  # 3 s empty warm-up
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
            n = int((W + mw) / v) + 1
            mv.append((lane, dirn, off, v, gain, x0, n))
        start = max(0, -min(m[2] for m in mv))
        span = max(m[6] + m[2] for m in mv) + start
        inz = {i: [] for i in range(len(mv))}
        for f in range(span + 60):
            img = frame()
            for i, (lane, dirn, off, v, gain, x0, n) in enumerate(mv):
                ff = f - start - off
                if 0 <= ff < n:
                    x = int(round(x0 + dirn * v * ff))
                    edge8.paste(img, mask, x, LANES[lane][0] + 2, gain)
                    if x < X_LINE + 15 and x + mw > X_LINE - 15:
                        inz[i].append(t / 25.0)
            step(img)
        for i, (lane, dirn, *_r) in enumerate(mv):
            if inz[i]:
                gts.append({"wire": f"lane{lane}", "dir": dirn, "t0": inz[i][0], "t1": inz[i][-1]})
    for k, ws in wires.items():
        for w in ws:
            out[k].extend(w.flush(t / 25.0))
    return gts, {k: [c.__dict__ for c in v] for k, v in out.items()}


def score_tripwire(gts, crossings, tol=0.5):
    used = set()
    recs = []
    for g in gts:
        m = [i for i, c in enumerate(crossings) if c["wire"] == g["wire"] and c["start_ts"] <= g["t1"] + tol
             and c["end_ts"] >= g["t0"] - tol]
        used.update(m)
        signs = [crossings[i]["sign"] for i in m]
        recs.append({"dir": g["dir"], "detected": bool(m), "correct": bool(m) and all(s == g["dir"] for s in signs),
                     "alert": any(crossings[i]["alert"] for i in m), "fragments": len(m)})
    spur = [c for i, c in enumerate(crossings) if i not in used]
    return recs, {"spurious": len(spur), "spurious_alerts": sum(c["alert"] for c in spur)}


def summarise(recs, extra):
    n = len(recs)
    cor = sum(r["correct"] for r in recs)
    det = sum(r["detected"] for r in recs)
    cor_det = sum(r["correct"] for r in recs if r["detected"])
    wrong = [r for r in recs if r["dir"] < 0]
    right = [r for r in recs if r["dir"] > 0]
    quiet = sum(not r["alert"] for r in wrong)
    hit = sum(r["alert"] for r in right)
    return {"n": n, "acc": wilson(cor, n), "detected": wilson(det, n), "acc_detected": wilson(cor_det, det),
            "wrong_quiet": wilson(quiet, len(wrong)), "n_wrong": len(wrong), "allowed_recall": wilson(hit, len(right)),
            "n_allowed": len(right), **extra}


def kr2_job(job):
    cv2.setNumThreads(1)
    bg = texture_bg(job["seed"]) if job["bg"] == "texture" else _bg(job["bg"])
    gts, out = tripwire_stream(bg, job["case"], job["trials"], job["seed"], job["wiresets"], job["vote"])
    return {"case": job["case"], "bg": job["bg"], "gts": gts, "out": out}


def _bg(name):
    return edge8.dyn_seq(name) if name in edge8.DYN_BG else edge8.median_bg(name)


def cmd_kr2calib(args):
    OUT.mkdir(parents=True, exist_ok=True)
    vote = vote_value()
    wiresets = {f"{m}|{i}": (s, m) for i, s in enumerate(CAL_GRID) for m in ("reichardt", "centroid")}
    jobs = [{"case": c, "bg": "texture", "seed": 100 + 10 * ci + k, "trials": 5, "wiresets": wiresets, "vote": vote}
            for ci, c in enumerate(("one-way", "two-way")) for k in range(4)]
    res = run_pool(kr2_job, jobs, args.workers)
    table = {}
    for key in wiresets:
        recs, sp = [], {"spurious": 0, "spurious_alerts": 0}
        for r in res:
            a, b = score_tripwire(r["gts"], r["out"][key])
            recs += a
            sp = {k: sp[k] + b[k] for k in sp}
        table[key] = summarise(recs, sp)
    best = {}
    for m in ("reichardt", "centroid"):
        ks = [k for k in table if k.startswith(m + "|")]
        k = max(ks, key=lambda k: (round(table[k]["acc"][0], 3), round(table[k]["allowed_recall"][0], 3),
                                   -table[k]["spurious"]))
        best[m] = {"setting": CAL_GRID[int(k.split("|")[1])], "calib": table[k]}
        print(m, best[m], flush=True)
    (OUT / "kr2_calib.json").write_text(json.dumps({"best": best, "table": table}, indent=1, default=float))


def cmd_kr2(args):
    vote = vote_value()
    cal = json.loads((OUT / "kr2_calib.json").read_text())["best"]
    fixed = cal["reichardt"]["setting"]
    wiresets = {"reichardt": (fixed, "reichardt"), "centroid_same": (fixed, "centroid"),
                "centroid_own": (cal["centroid"]["setting"], "centroid")}
    names = edge8.STATIC_BG + edge8.DYN_BG
    jobs = [{"case": c, "bg": b, "seed": 9000 + 100 * ci + bi, "trials": TRIALS[c], "wiresets": wiresets, "vote": vote}
            for ci, c in enumerate(CASES) for bi, b in enumerate(names)]
    print(f"KR2: {len(jobs)} streams, setting {fixed}", flush=True)
    res = run_pool(kr2_job, jobs, args.workers)
    (OUT / "kr2_raw.json").write_text(json.dumps({"setting": fixed, "wiresets": wiresets, "res": res}, default=float))
    print(kr2_report(), flush=True)


def kr2_report():
    p = OUT / "kr2_raw.json"
    if not p.is_file():
        return "KR2: not run"
    d = json.loads(p.read_text())
    f = lambda w: f"{w[0] * 100:.1f} % [{w[1] * 100:.1f}, {w[2] * 100:.1f}]"  # noqa: E731
    lines = [f"### KR2 tripwire, one fixed setting {d['setting']} (calibrated on seeds 100+, clean texture)", "",
             "| method | case | crossings | direction correct [95 %] | correct if detected | detected | wrong-way quiet [95 %] | allowed alerted | spurious (alerts) |",
             "|---|---|---|---|---|---|---|---|---|"]
    verdict = ""
    for key in d["wiresets"]:
        allr, allsp = [], {"spurious": 0, "spurious_alerts": 0}
        for case in CASES + ["ALL"]:
            recs, sp = [], {"spurious": 0, "spurious_alerts": 0}
            for r in d["res"]:
                if case != "ALL" and r["case"] != case:
                    continue
                a, b = score_tripwire(r["gts"], r["out"][key])
                recs += a
                sp = {k: sp[k] + b[k] for k in sp}
            s = summarise(recs, sp)
            lines.append(f"| {key} | {case} | {s['n']} | {f(s['acc'])} | {f(s['acc_detected'])} | {f(s['detected'])} | "
                         f"{f(s['wrong_quiet'])} (n={s['n_wrong']}) | {f(s['allowed_recall'])} | {s['spurious']} ({s['spurious_alerts']}) |")
            if key == "reichardt" and case == "ALL":
                a_ok, q_ok = s["acc"][0] >= 0.95, s["wrong_quiet"][0] >= 0.95
                weak = s["acc"][1] < 0.95 or s["wrong_quiet"][1] < 0.95
                v = ("WEAK PASS" if weak else "PASS") if a_ok and q_ok else "FAIL"
                verdict = (f"Bar (reichardt, ALL): direction ≥ 95 % → {s['acc'][0] * 100:.1f} %; wrong-way quiet ≥ 95 % → "
                           f"{s['wrong_quiet'][0] * 100:.1f} % → **{v}**")
    return "\n".join(lines + ["", verdict])


# ------------------------------------------------------------------ KR3 night mode
KR3_DETS = ["night_mode", "running_avg", "running_avg_norm", "running_avg_local"]


def kr3_job(job):
    cv2.setNumThreads(1)
    holder = {}
    keys = KR3_DETS
    facs = {k: fac(k, FIXED.get(k)) for k in keys}
    base = facs["night_mode"]

    def nm():
        holder["d"] = base()
        return holder["d"]

    facs["night_mode"] = nm
    r = bench.run_clip(job["spec"], DetectConfig(), RecordConfig(), StateConfig(), keys, factories=facs)
    d = holder["d"]
    return {"task": job["task"], "clip": job["clip"], "night_share": d.n_night / max(1, d.n), "switches": d.switches,
            **{k: bench.clip_counts(r, k) for k in keys}}


def cmd_kr3(args):
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = []
    for t in edge8.tasks():
        if t["task"] in ("t4_sunset", "t2_night_real"):
            jobs += [{"task": t["task"], "clip": c, "spec": edge8._spec(c, t["task"], t.get("augment"))} for c in t["clips"]]
    rows = run_pool(kr3_job, jobs, args.workers)
    (OUT / "kr3_rows.json").write_text(json.dumps({"rows": rows}, default=float))
    print(kr3_report(), flush=True)


def kr3_report():
    p = OUT / "kr3_rows.json"
    if not p.is_file():
        return "KR3: not run"
    rows = json.loads(p.read_text())["rows"]
    lines = ["### KR3 night_mode (camera_gain false, on < 50, off > 60, tau 5 s) at fixed thresholds", "",
             "| task | detector | frame F1 | event F1 | FA/h | night share |", "|---|---|---|---|---|---|"]
    verdicts = []
    for task in ("t4_sunset", "t2_night_real"):
        rs = [r for r in rows if r["task"] == task]
        pooled = {k: pool_rows([r[k] for r in rs]) for k in KR3_DETS}
        share = float(np.mean([r["night_share"] for r in rs]))
        for k in KR3_DETS:
            m = pooled[k]
            lines.append(f"| {task} | {k} | {m['frame_f1']:.3f} | {m['event_f1']:.3f} | {m['false_alarms_per_hour']:.1f} | "
                         f"{share:.2f} |" if k == "night_mode" else
                         f"| {task} | {k} | {m['frame_f1']:.3f} | {m['event_f1']:.3f} | {m['false_alarms_per_hour']:.1f} | |")
        best = max(KR3_DETS[1:], key=lambda k: pooled[k]["frame_f1"])
        fn = lambda a, b: [a["frame_f1"] - b["frame_f1"], a["false_alarms_per_hour"] - b["false_alarms_per_hour"]]  # noqa: E731
        P, L, U = boot_rows([r["night_mode"] for r in rs], [r[best] for r in rs], fn)
        ok = P[0] >= 0 and P[1] <= 0
        weak = L[0] < 0 or U[1] > 0
        v = ("WEAK PASS" if weak else "PASS") if ok else "FAIL"
        verdicts.append(f"{task}: best classic {best}; Δ frame F1 {P[0]:+.3f} [{L[0]:+.3f}, {U[0]:+.3f}], "
                        f"Δ FA/h {P[1]:+.1f} [{L[1]:+.1f}, {U[1]:+.1f}] → **{v}**")
    return "\n".join(lines + [""] + verdicts)


# ------------------------------------------------------------------ KR4 small objects
KR4_DETS = ["running_avg_local", "reichardt"]


def _counts_init(keys):
    return {k: {"fp": 0, "neg": 0, "small_tp": 0, "small": 0, "large_tp": 0, "large": 0} for k in keys}


def _count(c, motion, cls):
    if cls == "neg":
        c["neg"] += 1
        c["fp"] += int(motion)
    elif cls in ("small", "large"):
        c[cls] += 1
        c[cls + "_tp"] += int(motion)


def kr4_real_job(spec):
    cv2.setNumThreads(1)
    keys, facs = edge8.keys_for(KR4_DETS)
    dets = {k: facs[k]() for k in keys}
    c = _counts_init(keys)
    aug = spec.get("augment")
    for ts, img, gt, ev in bench._cdnet_frames(Path(spec["cdnet"]), 25.0, aug):
        img = bench._augment(img, ts, aug)
        cls = None
        if ev and gt is not None:
            fr = float((gt == 255).mean())
            cls = "neg" if fr < 0.001 else ("small" if 0.002 <= fr <= 0.01 else ("large" if fr > 0.01 else None))
        for k in keys:
            m = dets[k].process(img, ts).motion
            if cls:
                _count(c[k], m, cls)
    return {"clip": spec["name"], "counts": c}


def walker_size(share):
    best = None
    for s in np.arange(0.3, 3.0, 0.01):
        ww, hh = max(3, int(round(14 * s))), max(8, int(round(36 * s)))
        a = int((edge8.walker_mask(ww, hh) > 0.5).sum())
        if best is None or abs(a - share * W * H) < abs(best[2] - share * W * H):
            best = (ww, hh, a)
    return best


def kr4_syn_job(job):
    cv2.setNumThreads(1)
    ww, hh, area = walker_size(job["share"])
    bg = texture_bg(0) if job["bg"] == "texture" else _bg(job["bg"])
    rng = np.random.default_rng(job["seed"])
    mask = edge8.walker_mask(ww, hh)
    keys, facs = edge8.keys_for(KR4_DETS)
    dets = {k: facs[k]() for k in keys}
    c = _counts_init(keys)
    dyn = isinstance(bg, tuple)
    t, v, cst = 0, 2.0, 0.25
    for p in range(4):
        dirn = 1 if p % 2 == 0 else -1
        sign = -1 if rng.random() < 0.5 else 1
        y = int(rng.uniform(0.3 * H, 0.85 * H - mask.shape[0]))
        x0 = -mask.shape[1] if dirn > 0 else W
        n = int((W + mask.shape[1]) / v) + 1
        for f in range(n + 200):
            if dyn:
                seq, fl = bg
                L = len(seq)
                j = t % (2 * L - 2)
                j = j if j < L else 2 * L - 2 - j
                img, gflag = seq[j].copy(), fl[j]
            else:
                img, gflag = bg + rng.normal(0, 2.0, bg.shape).astype(np.float32), False
            px = edge8.paste(img, mask, int(round(x0 + dirn * v * f)), y, sign * cst) if f < n else 0
            cls = "small" if px >= 0.5 * area else ("neg" if px == 0 and not gflag else None)
            u8 = np.clip(img, 0, 255).astype(np.uint8)
            for k in keys:
                m = dets[k].process(u8, t / 25.0).motion
                if cls and t >= 50:
                    _count(c[k], m, cls)
            t += 1
    return {"share": job["share"], "bg": job["bg"], "size": [ww, hh, area], "counts": c}


def recall_at(rows, det, group, fpr=0.01):
    pts = [(0.0, 0.0), (1.0, 1.0)]
    for v in edge8.GRIDS[det]:
        k = f"{det}={v}"
        fp = sum(r["counts"][k]["fp"] for r in rows)
        ng = sum(r["counts"][k]["neg"] for r in rows)
        tp = sum(r["counts"][k][group + "_tp"] for r in rows)
        n = sum(r["counts"][k][group] for r in rows)
        if n == 0 or ng == 0:
            return float("nan")
        pts.append((fp / ng, tp / n))
    pts.sort()
    xs, ys, b = [], [], 0.0
    for x, y in pts:
        b = max(b, y)
        xs.append(x)
        ys.append(b)
    return float(np.interp(fpr, xs, ys))


def kr4_stat(rows, group):
    fn = lambda rs: recall_at(rs, "reichardt", group) - recall_at(rs, "running_avg_local", group)  # noqa: E731
    point = fn(rows)
    rng = np.random.default_rng(0)
    bs = [fn([rows[i] for i in rng.integers(0, len(rows), len(rows))]) for _ in range(BOOT)]
    return (recall_at(rows, "reichardt", group), recall_at(rows, "running_avg_local", group), point,
            float(np.nanpercentile(bs, 2.5)), float(np.nanpercentile(bs, 97.5)))


def cmd_kr4(args):
    OUT.mkdir(parents=True, exist_ok=True)
    real = run_pool(kr4_real_job, heldout_specs(), args.workers)
    names = edge8.STATIC_BG + edge8.DYN_BG
    jobs = [{"share": s, "bg": b, "seed": 9500 + 10 * si + bi} for si, s in enumerate((0.002, 0.005, 0.01))
            for bi, b in enumerate(names)]
    syn = run_pool(kr4_syn_job, jobs, args.workers)
    (OUT / "kr4_raw.json").write_text(json.dumps({"real": real, "syn": syn}, default=float))
    print(kr4_report(), flush=True)


def kr4_report():
    p = OUT / "kr4_raw.json"
    if not p.is_file():
        return "KR4: not run"
    d = json.loads(p.read_text())
    lines = ["### KR4 small objects: frame recall at 1 % false-positive frames (threshold-free, grid envelope)", "",
             "| data | group | frames | reichardt | running_avg_local | Δ [95 %] |", "|---|---|---|---|---|---|"]
    res = {}
    k0 = f"reichardt={edge8.GRIDS['reichardt'][0]}"
    for name, rows, group in [("real", d["real"], "small"), ("real", d["real"], "large"), ("synthetic ALL", d["syn"], "small")] + \
            [(f"synthetic {s * 100:g} %", [r for r in d["syn"] if r["share"] == s], "small") for s in (0.002, 0.005, 0.01)]:
        a, b, P, L, U = kr4_stat(rows, group)
        n = sum(r["counts"][k0][group] for r in rows)
        res[(name, group)] = (P, L)
        lines.append(f"| {name} | {group} | {n} | {a:.3f} | {b:.3f} | {P:+.3f} [{L:+.3f}, {U:+.3f}] |")
    yes = all(res[k][0] >= 0.05 and res[k][1] > 0 for k in (("real", "small"), ("synthetic ALL", "small")))
    sizes = ", ".join(f"{r['share'] * 100:g} %→{r['size'][0]}x{r['size'][1]} px" for r in d["syn"][:: len(edge8.STATIC_BG + edge8.DYN_BG)])
    return "\n".join(lines + ["", f"Walker sizes (320x240): {sizes}",
                              f"Answer (Δ ≥ 0.05 and CI > 0 on real AND synthetic small): **{'YES' if yes else 'NO'}**"])


# ------------------------------------------------------------------ KR5 cost
def _frames640(n=600):
    d = edge8.DATA / "baseline" / "highway" / "input"
    fs = sorted(d.glob("in*.jpg"))[:n]
    return [cv2.resize(cv2.imread(str(f), 0), (640, 360), interpolation=cv2.INTER_AREA) for f in fs]


def _make(name, vote):
    d = DetectConfig()
    return {"running_avg": lambda: RunningAvgDetector(d.model_copy(update={"threshold": 45})),
            "running_avg_local": lambda: RunningAvgLocal(d.model_copy(update={"threshold": LOCAL})),
            "reichardt": lambda: ReichardtDetector(d, threshold=0.016),
            "fly_hybrid": lambda: FlyHybrid(d, vote_threshold=vote),
            "fly_hybrid+2 tripwires": lambda: FlyHybrid(d, vote_threshold=vote),
            "night_mode": lambda: NightMode(d, camera_gain=False)}[name]()


def camera_proc(args):
    """One simulated camera: 10 fps for `secs`; a frame is dropped if the previous one is still busy."""
    vote, secs = args
    cv2.setNumThreads(1)
    frames = _frames640(300)
    det = FlyHybrid(DetectConfig(), vote_threshold=vote)
    wires = [Tripwire("a", (0.5, 0.0), (0.5, 1.0)), Tripwire("b", (0.0, 0.5), (1.0, 0.5))]
    t0 = time.perf_counter()
    done = dropped = 0
    worst = 0.0
    k = 0
    while True:
        due = t0 + k * 0.1
        now = time.perf_counter()
        if due - t0 >= secs:
            break
        if now < due:
            time.sleep(due - now)
        elif now - due > 0.1:  # a whole frame interval late: this frame is dropped
            dropped += 1
            k += 1
            continue
        s = time.perf_counter()
        det.process(frames[k % len(frames)], k * 0.1)
        for w in wires:
            w.update(det.local.last_fg, det.fly.last_rh, det.fly.last_rv, k * 0.1)
        worst = max(worst, time.perf_counter() - s)
        done += 1
        k += 1
    return {"done": done, "dropped": dropped, "worst_ms": worst * 1000}


def cmd_kr5(args):
    OUT.mkdir(parents=True, exist_ok=True)
    cv2.setNumThreads(1)
    vote = vote_value()
    frames = _frames640()
    res = {}
    for name in ("running_avg", "running_avg_local", "reichardt", "fly_hybrid", "fly_hybrid+2 tripwires", "night_mode"):
        det = _make(name, vote)
        wires = [Tripwire("a", (0.5, 0.0), (0.5, 1.0)), Tripwire("b", (0.0, 0.5), (1.0, 0.5))] if "tripwire" in name else []
        ts = []
        for i, f in enumerate(frames):
            s = time.perf_counter()
            det.process(f, i / 10)
            for w in wires:
                w.update(det.local.last_fg, det.fly.last_rh, det.fly.last_rv, i / 10)
            ts.append(time.perf_counter() - s)
        ts = np.array(ts[20:]) * 1000
        res[name] = {"mean_ms": float(ts.mean()), "p95_ms": float(np.percentile(ts, 95)), "max_ms": float(ts.max())}
        print(name, res[name], flush=True)
    ctx = mp.get_context("spawn")
    with ctx.Pool(4) as p:
        cams = p.map(camera_proc, [(vote, args.secs)] * 4)
    res["4 cameras"] = {"secs": args.secs, "cams": cams}
    print(res["4 cameras"], flush=True)
    (OUT / "kr5.json").write_text(json.dumps(res, indent=1))
    print(kr5_report())


def kr5_report():
    p = OUT / "kr5.json"
    if not p.is_file():
        return "KR5: not run"
    d = json.loads(p.read_text())
    lines = ["### KR5 cost, 640x360 frame, one thread, i5-12500H", "", "| detector | mean ms | p95 ms | max ms |",
             "|---|---|---|---|"]
    for k, v in d.items():
        if k != "4 cameras":
            lines.append(f"| {k} | {v['mean_ms']:.2f} | {v['p95_ms']:.2f} | {v['max_ms']:.2f} |")
    cams = d["4 cameras"]["cams"]
    drop = sum(c["dropped"] for c in cams)
    done = sum(c["done"] for c in cams)
    worst = d.get("fly_hybrid+2 tripwires", d["fly_hybrid"])["mean_ms"]
    v = "PASS" if worst <= 2.0 and drop == 0 else "FAIL"
    lines += ["", f"4 cameras x 10 fps x {d['4 cameras']['secs']} s (fly_hybrid + 2 tripwires each): {done} frames, "
                  f"{drop} dropped, worst frame {max(c['worst_ms'] for c in cams):.1f} ms",
              f"Bar: ≤ 2 ms/frame and 0 dropped → **{v}**"]
    return "\n".join(lines)


# ------------------------------------------------------------------ report
def cmd_report(args):
    parts = [kr1_report(), kr2_report(), kr3_report(), kr4_report(), kr5_report()]
    text = "\n\n".join(parts)
    (OUT / "report.md").write_text(text, encoding="utf-8")
    print(text)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for c in ("tune", "kr1", "kr2calib", "kr2", "kr3", "kr4", "kr5", "report"):
        p = sub.add_parser(c)
        p.add_argument("--workers", type=int, default=7)
        p.add_argument("--secs", type=float, default=120.0)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"tune": cmd_tune, "kr1": cmd_kr1, "kr2calib": cmd_kr2calib, "kr2": cmd_kr2, "kr3": cmd_kr3, "kr4": cmd_kr4,
     "kr5": cmd_kr5, "report": cmd_report}[args.cmd](args)


if __name__ == "__main__":
    main()

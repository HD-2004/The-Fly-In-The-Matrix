"""Eight follow-up tests for a reichardt edge. Rule: FINDINGS.md "Eight follow-up tests".

    python tools/edge8.py tune                  # fixed thresholds of the new variants (6 tuning clips)
    python tools/edge8.py run [--workers 7]     # tests 1-7 -> bench/edge8/<task>.json
    python tools/edge8.py t8                    # test 8, direction at a tripwire
    python tools/edge8.py pets                  # test 5 part a: why PETS2006 favours reichardt
    python tools/edge8.py report                # tables -> bench/edge8/report.md
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import bench  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector.experimental import (ReichardtPlus, ReichardtSigned, RunningAvgLocal,  # noqa: E402
                                            RunningAvgNorm)
from tune import TUNING_CLIPS, make_factory  # noqa: E402

OUT = ROOT / "bench" / "edge8"
DATA = ROOT / "data" / "dataset"
W, H = 320, 240
CLIPS = ["baseline/highway", "baseline/office", "baseline/PETS2006", "shadow/bungalows", "shadow/peopleInShade",
         "shadow/backdoor", "nightVideos/winterStreet", "nightVideos/bridgeEntry",
         "dynamicBackground/fountain01", "dynamicBackground/fountain02"]
NIGHT = ["nightVideos/bridgeEntry", "nightVideos/busyBoulvard", "nightVideos/fluidHighway",
         "nightVideos/streetCornerAtNight", "nightVideos/tramStation", "nightVideos/winterStreet"]
CARS = ["baseline/highway", "nightVideos/fluidHighway", "nightVideos/busyBoulvard", "nightVideos/streetCornerAtNight"]
DYN = ["dynamicBackground/boats", "dynamicBackground/canoe", "dynamicBackground/fall",
       "dynamicBackground/fountain01", "dynamicBackground/fountain02", "dynamicBackground/overpass"]
STATIC_BG = ["baseline/pedestrians", "baseline/office", "baseline/PETS2006", "shadow/backdoor",
             "shadow/bungalows", "nightVideos/winterStreet"]
DYN_BG = ["dynamicBackground/fountain02", "dynamicBackground/fall", "dynamicBackground/boats"]

GRIDS = {
    "running_avg": [5, 8, 12, 20, 30, 45, 70],
    "running_avg_norm": [5, 8, 12, 20, 30, 45, 70],
    "running_avg_local": [5, 8, 12, 20, 30, 45, 70],
    "reichardt": [0.002, 0.004, 0.008, 0.016, 0.032, 0.064, 0.128],
    "reichardt_signed": [0.0005, 0.001, 0.002, 0.004, 0.008, 0.016, 0.032],
    "mog2": [8, 16, 32, 64, 128, 256, 512],
}
KNOWN = {"running_avg": 45, "reichardt": 0.016, "mog2": 64}
CLASSIC4 = ["running_avg", "running_avg_norm", "running_avg_local", "reichardt"]


def factory(det, v):
    d = DetectConfig()
    if det in ("running_avg", "reichardt", "mog2"):
        return make_factory(det, v)
    if det == "running_avg_norm":
        c = d.model_copy(update={"threshold": int(v)})
        return lambda: RunningAvgNorm(c)
    if det == "running_avg_local":
        c = d.model_copy(update={"threshold": int(v)})
        return lambda: RunningAvgLocal(c)
    if det == "reichardt_signed":
        return lambda: ReichardtSigned(d, threshold=float(v))
    raise KeyError(det)


def keys_for(dets):
    keys, facs = [], {}
    for det in dets:
        for v in GRIDS[det]:
            k = f"{det}={v}"
            keys.append(k)
            facs[k] = factory(det, v)
    return keys, facs


def fixed_values():
    p = OUT / "tuned.json"
    t = json.loads(p.read_text()) if p.is_file() else {}
    return {**KNOWN, **t}


def _spec(clip, scene, augment=None):
    return {"name": clip, "scene": scene, "cdnet": str(DATA / clip), "fps": 25, "augment": augment or None}


# ------------------------------------------------------------------ encoded clips (test 3)
def encoded_frames(clip, bitrate: str | None, max_h=288):
    frames = []
    for ts, img, gt, ev in bench._cdnet_frames(DATA / clip, 25.0, None):
        h, w = img.shape
        if h > max_h:
            nw = int(round(w * max_h / h)) // 2 * 2
            img = cv2.resize(img, (nw, max_h), interpolation=cv2.INTER_AREA)
        else:
            img = img[: h // 2 * 2, : w // 2 * 2]
        flag = None if gt is None else bool(float((gt == 255).mean()) >= 0.001)
        frames.append([ts, img, flag, ev])
    if not bitrate:
        return frames, None
    h, w = frames[0][1].shape
    ff = shutil.which("ffmpeg")
    with tempfile.TemporaryDirectory() as td:
        out = Path(td) / "e.mp4"
        p = subprocess.Popen([ff, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{w}x{h}",
                              "-r", "25", "-i", "pipe:0", "-c:v", "libx264", "-preset", "veryfast", "-b:v", bitrate,
                              "-maxrate", bitrate, "-bufsize", bitrate, "-x264-params",
                              "keyint=25:min-keyint=25:scenecut=0:bframes=0", "-pix_fmt", "yuv420p", str(out)],
                             stdin=subprocess.PIPE)
        for f in frames:
            p.stdin.write(f[1].tobytes())
        p.stdin.close()
        p.wait()
        cap = cv2.VideoCapture(str(out))
        dec = []
        while True:
            ok, im = cap.read()
            if not ok:
                break
            dec.append(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY))
        cap.release()
    n = min(len(dec), len(frames))
    frames = frames[:n]
    for i in range(n):
        frames[i][1] = dec[i]
    # keyframe pulse: mean |frame change| at keyframes vs other frames
    d = np.array([float(np.abs(dec[i].astype(np.int16) - dec[i - 1]).mean()) for i in range(1, n)])
    key = np.array([(i % 25) == 0 for i in range(1, n)])
    return frames, {"pulse_ratio": float(d[key].mean() / max(1e-6, d[~key].mean()))}


# ------------------------------------------------------------------ synthetic walkers (tests 5, 6)
def median_bg(clip):
    files = sorted((DATA / clip / "input").glob("in*.jpg"))
    pick = files[:: max(1, len(files) // 60)][:60]
    st = np.stack([cv2.resize(cv2.imread(str(f), 0), (W, H), interpolation=cv2.INTER_AREA) for f in pick])
    return np.median(st, 0).astype(np.float32)


def dyn_seq(clip, n=600):
    d = DATA / clip
    first = int((d / "temporalROI.txt").read_text().split()[0])
    imgs, flags = [], []
    for i in range(first, first + n):
        im = cv2.imread(str(d / "input" / f"in{i:06d}.jpg"), 0)
        g = cv2.imread(str(d / "groundtruth" / f"gt{i:06d}.png"), 0)
        if im is None:
            break
        imgs.append(cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32))
        flags.append(bool(float((g == 255).mean()) >= 0.001))
    return imgs, flags


def walker_mask(ww=14, hh=36):
    m = np.zeros((hh + 4, ww + 4), np.float32)
    cx = (ww + 4) // 2
    cv2.ellipse(m, (cx, 2 + 4 + (hh - 8) // 2), (max(1, ww // 2), max(1, (hh - 8) // 2)), 0, 0, 360, 1, -1)
    cv2.circle(m, (cx, 6), max(1, min(4, ww // 3)), 1, -1)
    return cv2.GaussianBlur(m, (0, 0), 0.8)


def paste(img, mask, x, y, gain):
    mh, mw = mask.shape
    x0, y0, x1, y1 = max(0, x), max(0, y), min(img.shape[1], x + mw), min(img.shape[0], y + mh)
    if x1 <= x0 or y1 <= y0:
        return 0
    m = mask[y0 - y:y1 - y, x0 - x:x1 - x]
    img[y0:y1, x0:x1] *= (1 + gain * m)
    return int((m > 0.5).sum())


def walker_stream(bg, c, v, passes, seed, ww=14, hh=36):
    """Walkers ENTER from the frame edge (no pop-in) and cross; 8 s of empty scene between passes."""
    rng = np.random.default_rng(seed)
    mask = walker_mask(ww, hh)
    dyn = isinstance(bg, tuple)
    frames, t = [], 0

    def bgframe(i):
        if dyn:
            seq, fl = bg
            n = len(seq)
            j = i % (2 * n - 2)
            j = j if j < n else 2 * n - 2 - j
            return seq[j].copy(), fl[j]
        return bg + rng.normal(0, 2.0, bg.shape).astype(np.float32), False

    for p in range(passes):
        dirn = 1 if p % 2 == 0 else -1
        sign = -1 if rng.random() < 0.5 else 1
        y = int(rng.uniform(0.3 * H, 0.85 * H - hh))
        x0 = -mask.shape[1] if dirn > 0 else W
        n = int((W + mask.shape[1]) / v) + 1
        for f in range(n + 200):
            img, gflag = bgframe(t)
            present = False
            if f < n:
                present = paste(img, mask, int(round(x0 + dirn * v * f)), y, sign * c) >= 77
            frames.append((t / 25.0, np.clip(img, 0, 255).astype(np.uint8), bool(present or gflag), True))
            t += 1
    return frames


def backgrounds():
    out = [(c, median_bg(c)) for c in STATIC_BG]
    out += [(c, dyn_seq(c)) for c in DYN_BG]
    return out


# ------------------------------------------------------------------ task list
def tasks():
    T = []
    t1 = [("clean", ""), ("dim30", "dim30"), ("dim15", "dim15"), ("dim08", "dim8"), ("haze40", "lowcon40"),
          ("haze20", "lowcon20"), ("ramp", "ramp"), ("flicker12", "flicker12"), ("lightswitch", "light_switch"),
          ("cloudshadow", "cloudshadow"), ("noise8_dim30", "dim30,noise8")]
    for name, aug in t1:
        T.append({"task": f"t1_{name}", "test": 1, "kind": "real", "clips": CLIPS, "augment": aug, "dets": CLASSIC4})
    T.append({"task": "t2_night_real", "test": 2, "kind": "real", "clips": NIGHT, "augment": "", "dets": CLASSIC4})
    T.append({"task": "t2_shot20_autogain", "test": 2, "kind": "real", "clips": CLIPS, "augment": "shot20", "dets": CLASSIC4})
    T.append({"task": "t2_shotdark40", "test": 2, "kind": "real", "clips": CLIPS, "augment": "shotdark40", "dets": CLASSIC4})
    for name, br in (("clean288", None), ("h264_1500k", "1500k"), ("h264_120k", "120k")):
        T.append({"task": f"t3_{name}", "test": 3, "kind": "encoded", "clips": CLIPS, "bitrate": br, "dets": CLASSIC4})
    for name in ("aehunt", "sunset", "sunsetag"):
        T.append({"task": f"t4_{name}", "test": 4, "kind": "real", "clips": CLIPS, "augment": name, "dets": CLASSIC4})
    dets56 = ["running_avg", "running_avg_local", "reichardt"]
    for c in (0.05, 0.10, 0.15, 0.20, 0.25):
        T.append({"task": f"t5_contrast{int(c * 100):02d}", "test": 5, "kind": "walker", "c": c, "v": 2.0,
                  "passes": 4, "dets": dets56})
    for v in (0.5, 1, 2, 4, 8, 16, 24, 40):
        T.append({"task": f"t6_speed{v:g}", "test": 6, "kind": "walker", "c": 0.25, "v": float(v),
                  "passes": 2 if v < 2 else 4, "dets": dets56})
    T.append({"task": "t6_real_cars", "test": 6, "kind": "real", "clips": CARS, "augment": "", "dets": dets56})
    T.append({"task": "t7_dynamic", "test": 7, "kind": "real", "clips": DYN, "augment": "",
              "dets": ["running_avg", "mog2", "reichardt", "reichardt_signed"]})
    return T


def run_task(task):
    cv2.setNumThreads(1)
    t0 = time.time()
    keys, facs = keys_for(task["dets"])
    detect, state = DetectConfig(), StateConfig()
    results, extra = [], {}
    if task["kind"] == "real":
        record = RecordConfig()
        for clip in task["clips"]:
            results.append(bench.run_clip(_spec(clip, task["task"], task.get("augment")), detect, record, state, keys,
                                          factories=facs))
    elif task["kind"] == "encoded":
        record = RecordConfig()
        for clip in task["clips"]:
            frames, info = encoded_frames(clip, task["bitrate"])
            if info:
                extra[clip] = info
            spec = {"name": clip, "scene": task["task"], "fps": 25}
            results.append(bench.run_clip(spec, detect, record, state, keys, factories=facs,
                                          frames=[tuple(f) for f in frames]))
            del frames
    else:  # walker
        record = RecordConfig(merge_window_seconds=5)
        for i, (name, bg) in enumerate(backgrounds()):
            frames = walker_stream(bg, task["c"], task["v"], task["passes"], 500 + i)
            spec = {"name": name, "scene": task["task"], "fps": 25}
            results.append(bench.run_clip(spec, detect, record, state, keys, factories=facs, frames=frames))
            del frames
    rows = {k: [bench.clip_counts(r, k) for r in results] for k in keys}
    (OUT / f"{task['task']}.json").write_text(json.dumps({
        "task": task["task"], "test": task["test"], "dets": task["dets"], "rows": rows, "extra": extra,
        "clips": [r.name for r in results], "elapsed_s": time.time() - t0}, default=float))
    return task["task"], time.time() - t0


def cmd_run(args):
    OUT.mkdir(parents=True, exist_ok=True)
    only = set(args.only.split(",")) if args.only else None
    todo = [t for t in tasks() if (not only or t["task"] in only) and (args.force or not (OUT / f"{t['task']}.json").is_file())]
    todo.sort(key=lambda t: {"t7_dynamic": 0}.get(t["task"], 1))  # longest first
    print(f"{len(todo)} tasks, {args.workers} workers", flush=True)
    with ProcessPoolExecutor(args.workers) as ex:
        for name, el in ex.map(run_task, todo):
            print(f"done {name} ({el:.0f} s)", flush=True)


# ------------------------------------------------------------------ tuning of new variants
def pick(rows_by_v):
    best = None
    for v, m in rows_by_v:
        k = (round(-1 if m["event_f1"] != m["event_f1"] else m["event_f1"], 3), -m["false_alarms_per_hour"],
             -1 if m["frame_f1"] != m["frame_f1"] else m["frame_f1"])
        if best is None or k > best[0]:
            best = (k, v)
    return best[1]


def cmd_tune(args):
    OUT.mkdir(parents=True, exist_ok=True)
    dets = ["running_avg_norm", "running_avg_local", "reichardt_signed"]
    keys, facs = keys_for(dets)
    res = []
    for clip in sorted(TUNING_CLIPS):
        res.append(bench.run_clip(_spec(clip, "tune"), DetectConfig(), RecordConfig(), StateConfig(), keys, factories=facs))
        print("tuned on", clip, flush=True)
    out = {}
    for det in dets:
        out[det] = pick([(v, bench.pooled([bench.clip_counts(r, f"{det}={v}") for r in res])) for v in GRIDS[det]])
    (OUT / "tuned.json").write_text(json.dumps(out, indent=1))
    print(out)


# ------------------------------------------------------------------ analysis
def _pool(rows):
    m = bench.pooled(rows)
    if sum(r["gt"] for r in rows) > 0:
        for k in ("event_f1", "frame_f1"):
            if m[k] != m[k]:
                m[k] = 0.0
    return m


def roc(res, det, idx):
    pts = [(0.0, 0.0), (1.0, 1.0)]
    for v in GRIDS[det]:
        rows = [res["rows"][f"{det}={v}"][i] for i in idx]
        tp = sum(r["ftp"] for r in rows)
        fp = sum(r["ffp"] for r in rows)
        fn = sum(r["ffn"] for r in rows)
        tn = sum(r["frames"] for r in rows) - tp - fp - fn
        pts.append((fp / max(1, fp + tn), tp / max(1, tp + fn)))
    pts.sort()
    xs, ys, best = [], [], 0.0
    for x, y in pts:  # monotone envelope
        best = max(best, y)
        xs.append(x)
        ys.append(best)
    auc = float(np.trapezoid(ys, xs)) if hasattr(np, "trapezoid") else float(np.trapz(ys, xs))
    r1 = float(np.interp(0.01, xs, ys))
    return auc, r1


def compare(res, a, b, fixed, boot=1000):
    """a = challenger, b = classic. Returns fixed and threshold-free differences with CIs."""
    n = len(res["clips"])
    ra = res["rows"][f"{a}={fixed[a]}"]
    rb = res["rows"][f"{b}={fixed[b]}"]
    full = list(range(n))

    def stat(idx):
        x, y = _pool([ra[i] for i in idx]), _pool([rb[i] for i in idx])
        aa, a1 = roc(res, a, idx)
        bb, b1 = roc(res, b, idx)
        return np.array([x["frame_f1"] - y["frame_f1"], x["event_f1"] - y["event_f1"],
                         x["false_alarms_per_hour"] - y["false_alarms_per_hour"], aa - bb, a1 - b1])

    point = stat(full)
    rng = np.random.default_rng(0)
    bs = np.array([stat(list(rng.integers(0, n, n))) for _ in range(boot)])
    lo, hi = np.nanpercentile(bs, 2.5, axis=0), np.nanpercentile(bs, 97.5, axis=0)
    wins = ties = 0
    for i in range(n):
        d = _pool([ra[i]])["frame_f1"] - _pool([rb[i]])["frame_f1"]
        if d != d or abs(d) < 0.005:
            ties += 1
        elif d > 0:
            wins += 1
    dec = n - ties
    win_a, win_b = (wins / dec if dec else 0), ((dec - wins) / dec if dec else 0)

    def edge(s):
        c1 = s * point[0] >= 0.03 and (lo[0] > 0 if s > 0 else hi[0] < 0)
        c2 = s * point[1] >= 0.03 and (lo[1] > 0 if s > 0 else hi[1] < 0)
        c3 = -s * point[2] >= 1.0 and (hi[2] < 0 if s > 0 else lo[2] > 0)
        return (c1 or c2 or c3) and (win_a if s > 0 else win_b) >= 2 / 3

    def tf(s):
        c1 = s * point[3] >= 0.02 and (lo[3] > 0 if s > 0 else hi[3] < 0)
        c2 = s * point[4] >= 0.05 and (lo[4] > 0 if s > 0 else hi[4] < 0)
        return c1 or c2

    fixed_v = "challenger" if edge(1) else ("classic" if edge(-1) else "tie")
    free_v = "challenger" if tf(1) else ("classic" if tf(-1) else "tie")
    fa, fb = _pool(ra), _pool(rb)
    aa, a1 = roc(res, a, full)
    bb, b1 = roc(res, b, full)
    return {"a": a, "b": b, "point": point.tolist(), "lo": lo.tolist(), "hi": hi.tolist(), "wins": wins, "ties": ties,
            "n": n, "fixed_verdict": fixed_v, "free_verdict": free_v,
            "a_fixed": [fa["frame_f1"], fa["event_f1"], fa["false_alarms_per_hour"]],
            "b_fixed": [fb["frame_f1"], fb["event_f1"], fb["false_alarms_per_hour"]],
            "a_free": [aa, a1], "b_free": [bb, b1]}


PAIRS = {1: [("reichardt", "running_avg"), ("reichardt", "running_avg_norm"), ("reichardt", "running_avg_local")],
         2: [("reichardt", "running_avg"), ("reichardt", "running_avg_norm"), ("reichardt", "running_avg_local")],
         3: [("reichardt", "running_avg"), ("reichardt", "running_avg_norm"), ("reichardt", "running_avg_local")],
         4: [("reichardt", "running_avg"), ("reichardt", "running_avg_norm"), ("reichardt", "running_avg_local")],
         5: [("reichardt", "running_avg"), ("reichardt", "running_avg_local")],
         6: [("reichardt", "running_avg"), ("reichardt", "running_avg_local")],
         7: [("reichardt_signed", "reichardt"), ("reichardt_signed", "running_avg"), ("reichardt_signed", "mog2"),
             ("reichardt", "mog2")]}


def cmd_report(args):
    fixed = fixed_values()
    lines = [f"Fixed thresholds: {fixed}", ""]
    out = {}
    for t in tasks():
        p = OUT / f"{t['task']}.json"
        if not p.is_file():
            continue
        res = json.loads(p.read_text())
        out[t["task"]] = [compare(res, a, b, fixed) for a, b in PAIRS[t["test"]]]
        if res.get("extra"):
            out[t["task"] + "_extra"] = res["extra"]
    hdr = ("| Task | Challenger vs classic | Fixed: frame F1 / event F1 / FA/h (challenger · classic) | Δ frame F1 [95 %] | "
           "Δ event F1 | Δ FA/h | Clips won | AUC (ch · cl) | Δ AUC [95 %] | Δ recall@1 %FP [95 %] | Fixed | Threshold-free |")
    lines += [hdr, "|" + "---|" * 12]
    f = lambda x, d=2: "n/a" if x != x else f"{x:.{d}f}"  # noqa: E731
    for task, comps in out.items():
        if task.endswith("_extra"):
            continue
        for c in comps:
            P, L, Hh = c["point"], c["lo"], c["hi"]
            lines.append(
                f"| {task} | {c['a']} vs {c['b']} | {f(c['a_fixed'][0])}/{f(c['a_fixed'][1])}/{f(c['a_fixed'][2], 1)} · "
                f"{f(c['b_fixed'][0])}/{f(c['b_fixed'][1])}/{f(c['b_fixed'][2], 1)} | {P[0]:+.2f} [{L[0]:+.2f}, {Hh[0]:+.2f}] | "
                f"{f(P[1])} | {P[2]:+.1f} | {c['wins']}/{c['n'] - c['ties']} | {c['a_free'][0]:.3f} · {c['b_free'][0]:.3f} | "
                f"{P[3]:+.3f} [{L[3]:+.3f}, {Hh[3]:+.3f}] | {P[4]:+.2f} [{L[4]:+.2f}, {Hh[4]:+.2f}] | "
                f"**{c['fixed_verdict']}** | **{c['free_verdict']}** |")
    for task, ex in out.items():
        if task.endswith("_extra"):
            lines.append(f"\n{task}: " + json.dumps(ex))
    text = "\n".join(lines)
    (OUT / "report.md").write_text(text, encoding="utf-8")
    (OUT / "summary.json").write_text(json.dumps(out, indent=1, default=float))
    print(text)


# ------------------------------------------------------------------ test 5a: PETS2006 diagnosis
def cmd_pets(args):
    out = {}
    for clip in ("baseline/PETS2006", "baseline/office", "baseline/highway", "shadow/backdoor"):
        d = DATA / clip
        first, last = (int(x) for x in (d / "temporalROI.txt").read_text().split())
        files = list(range(first, last + 1))
        bg = np.median(np.stack([cv2.imread(str(d / "input" / f"in{i:06d}.jpg"), 0) for i in files[::20]]), 0).astype(np.float32)
        con, size, speed, prev = [], [], [], None
        for i in files[::2]:
            g = cv2.imread(str(d / "groundtruth" / f"gt{i:06d}.png"), 0) == 255
            if g.sum() < 0.001 * g.size:
                prev = None
                continue
            im = cv2.imread(str(d / "input" / f"in{i:06d}.jpg"), 0).astype(np.float32)
            con.append(float(abs(im[g].mean() - bg[g].mean()) / max(8.0, bg[g].mean())))
            size.append(float(g.mean()))
            ys, xs = np.nonzero(g)
            c = np.array([xs.mean(), ys.mean()])
            if prev is not None:
                speed.append(float(np.linalg.norm(c - prev) / 2))
            prev = c
        out[clip] = {"median_weber_contrast": float(np.median(con)), "p25_contrast": float(np.percentile(con, 25)),
                     "median_fg_fraction": float(np.median(size)), "median_speed_px_per_frame": float(np.median(speed)),
                     "frame_width": int(bg.shape[1])}
        print(clip, out[clip], flush=True)
    (OUT / "t5_pets_diagnosis.json").write_text(json.dumps(out, indent=1))


# ------------------------------------------------------------------ test 8: direction at a tripwire
def cmd_t8(args):
    rng = np.random.default_rng(8)
    mask = walker_mask()
    lanes = [(55, 95), (150, 190)]
    x_line, half = 160, 40
    bgs = backgrounds()
    classic_thr = [2, 3, 5, 10, 20, 30, 45]  # oracle grid: low values so dim scenes get a fair classic
    res = {}
    for case in ("single", "opposite", "flicker", "dim"):
        cor_c = {t: 0 for t in classic_thr}
        cor_r, total = 0, 0
        for bi, (name, bg) in enumerate(bgs):
            dyn = isinstance(bg, tuple)
            base_static = bg if not dyn else None
            cfg = DetectConfig().model_copy(update={"analysis_height": H, "blur_kernel": 1})
            emd = ReichardtPlus(cfg, threshold=1e9, offset=1)
            avgs = None
            t = 0
            for trial in range(8):
                movers = []
                if case == "opposite":
                    d0 = 1 if rng.random() < 0.5 else -1
                    movers = [(0, d0, 0), (1, -d0, int(rng.integers(-10, 11)))]
                else:
                    movers = [(int(rng.integers(0, 2)), 1 if rng.random() < 0.5 else -1, 0)]
                n = 100
                acc_rh = {m[0]: 0.0 for m in movers}
                cents = {thr: {m[0]: [] for m in movers} for thr in classic_thr}
                for f in range(n + 30):
                    if dyn:
                        seq, _ = bg
                        j = t % (2 * len(seq) - 2)
                        j = j if j < len(seq) else 2 * len(seq) - 2 - j
                        img = seq[j].copy()
                    else:
                        img = base_static + rng.normal(0, 2.0, base_static.shape).astype(np.float32)
                    if case == "dim":
                        img = img * 0.15 + rng.normal(0, 1.5, img.shape).astype(np.float32)
                    for lane, dirn, off in movers:
                        ff = f - off
                        if 0 <= ff < n:
                            x = int(round(x_line - dirn * 130 + dirn * 2.6 * ff)) - mask.shape[1] // 2
                            y = lanes[lane][0] + 2
                            paste(img, mask, x, y, -0.3 if (bi + trial) % 2 else 0.3)
                    if case == "flicker":
                        img *= 1 + rng.uniform(-0.12, 0.12)
                    u8 = np.clip(img, 0, 255).astype(np.uint8)
                    emd.process(u8, t / 25)
                    if avgs is None:
                        avgs = u8.astype(np.float32)
                    diff = np.abs(u8.astype(np.float32) - avgs)
                    cv2.accumulateWeighted(u8.astype(np.float32), avgs, 0.01)
                    if f < n:
                        for lane, _, _ in movers:
                            y0, y1 = lanes[lane]
                            if emd.last_rh is not None:
                                acc_rh[lane] += float(emd.last_rh[y0:y1, x_line - half:x_line + half].sum())
                            for thr in classic_thr:
                                fg = diff[y0:y1, x_line - half:x_line + half] > thr
                                if fg.sum() > 20:
                                    xs = np.nonzero(fg)[1]
                                    cents[thr][lane].append((f, float(xs.mean())))
                    t += 1
                for lane, dirn, _ in movers:
                    total += 1
                    cor_r += int(np.sign(acc_rh[lane]) == dirn)
                    for thr in classic_thr:
                        c = cents[thr][lane]
                        if len(c) >= 3:
                            slope = np.polyfit([a for a, _ in c], [b for _, b in c], 1)[0]
                            cor_c[thr] += int(np.sign(slope) == dirn)
        best_thr = max(classic_thr, key=lambda k: cor_c[k])
        res[case] = {"trials": total, "reichardt_acc": cor_r / total,
                     "classic_acc_by_threshold": {str(k): v / total for k, v in cor_c.items()},
                     "classic_best_acc": cor_c[best_thr] / total, "classic_best_thr": best_thr}
        print(case, res[case], flush=True)
    (OUT / "t8_direction.json").write_text(json.dumps(res, indent=1))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--workers", type=int, default=7)
    r.add_argument("--only")
    r.add_argument("--force", action="store_true")
    for c in ("tune", "report", "pets", "t8"):
        sub.add_parser(c)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"run": cmd_run, "tune": cmd_tune, "report": cmd_report, "pets": cmd_pets, "t8": cmd_t8}[args.cmd](args)


if __name__ == "__main__":
    main()

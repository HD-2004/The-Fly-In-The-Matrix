"""Scenario sweep: where does reichardt beat running_avg?

    python tools/scenarios.py run [--workers 5] [--only name,name]   # writes bench/scenarios/<name>.json
    python tools/scenarios.py report                                  # table + FINDINGS text

Every scenario runs both detectors on identical frames: at the tuned thresholds
(`bench/tuned.json`) and over a 7-value grid per detector (best-case bound).
"Edge" rule: FINDINGS.md, "Where does reichardt beat running_avg?".
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

OUT = ROOT / "bench" / "scenarios"
DATA = ROOT / "data" / "dataset"
CLIPS = ["baseline/highway", "baseline/office", "baseline/PETS2006", "shadow/bungalows", "shadow/peopleInShade",
         "shadow/backdoor", "nightVideos/winterStreet", "nightVideos/bridgeEntry",
         "dynamicBackground/fountain01", "dynamicBackground/fountain02"]
GRID = {"running_avg": [6, 10, 15, 25, 35, 45, 60], "reichardt": [0.002, 0.004, 0.008, 0.016, 0.032, 0.064, 0.128]}
FIXED = {"running_avg": 45, "reichardt": 0.016}

# (name, group, kind, argument)
REAL = [
    ("clean", "control", "", {}),
    ("dim30", "light level", "dim30", {}),
    ("dim15", "light level", "dim15", {}),
    ("dim08", "light level", "dim8", {}),
    ("haze40", "contrast", "lowcon40", {}),
    ("haze20", "contrast", "lowcon20", {}),
    ("ramp", "light change", "ramp", {}),
    ("flicker12", "light change", "flicker12", {}),
    ("lightswitch", "light change", "light_switch", {}),
    ("cloudshadow", "light change", "cloudshadow", {}),
    ("noise20", "sensor", "noise20", {}),
    ("noise20_dim30", "sensor", "dim30,noise8", {}),
    ("jpeg10", "sensor", "jpeg10", {}),
    ("shake2", "camera", "shake2", {}),
    ("shake5", "camera", "shake5", {}),
    ("rain", "weather", "rain", {}),
    ("fps5", "frame rate", "", {"subsample": 5}),
    ("fps1", "frame rate", "", {"subsample": 25}),
]
# synthetic object passes: contrast = Weber contrast of the object (fraction of local brightness)
SYN = [
    ("syn_normal", "object", dict(c=0.40, v=3.0, w=12, h=30, D=300)),
    ("syn_lowcontrast", "object", dict(c=0.10, v=3.0, w=12, h=30, D=300)),
    ("syn_verylow", "object", dict(c=0.05, v=3.0, w=12, h=30, D=300)),
    ("syn_slow", "object", dict(c=0.40, v=0.3, w=12, h=30, D=60)),
    ("syn_fast", "object", dict(c=0.40, v=12.0, w=12, h=30, D=300)),
    ("syn_small", "object", dict(c=0.40, v=3.0, w=4, h=8, D=300)),
    ("syn_dim", "object", dict(c=0.20, v=3.0, w=12, h=30, D=300, dim=0.15)),
    ("syn_noisy", "object", dict(c=0.20, v=3.0, w=12, h=30, D=300, noise=14)),
    ("syn_stand", "object", dict(c=0.40, v=3.0, w=12, h=30, D=150, stand=20.0)),
    ("syn_flicker", "object", dict(c=0.20, v=3.0, w=12, h=30, D=300, flicker=12)),
]


def _spec(name):
    return {"name": name, "scene": name, "cdnet": str(DATA / name), "fps": 25}


def syn_frames(p: dict, seed: int):
    """Static empty street + sensor noise; 4 object passes of the given kind. Returns bench-style frames."""
    rng = np.random.default_rng(seed)
    bg = cv2.imread(str(DATA / "baseline" / "pedestrians" / "input" / "in000001.jpg"), cv2.IMREAD_GRAYSCALE)
    bg = bg.astype(np.float32)
    if p.get("dim"):
        bg *= p["dim"]
    h, w = bg.shape
    fps = 25.0
    frames = []
    t = 0
    for ev in range(4):
        dur = int(p["D"] / p["v"]) + int(p.get("stand", 0) * fps)
        y = int(rng.uniform(0.45, 0.8) * h)
        x0 = rng.uniform(10, 40)
        for f in range(dur + int(10 * fps)):  # pass, then 10 s of empty scene
            img = bg.copy()
            present = f < dur
            if present:
                moved = min(f, int(p["D"] / p["v"]))
                x = int(x0 + moved * p["v"])
                if x + p["w"] < w:
                    reg = img[y:y + p["h"], x:x + p["w"]]
                    reg *= (1 - p["c"])
                else:
                    present = False
            g = 1.0
            if p.get("flicker"):
                g += rng.uniform(-1, 1) * p["flicker"] / 100.0
            img *= g
            img += rng.normal(0, p.get("noise", 2.0), img.shape)
            frames.append((t / fps, np.clip(img, 0, 255).astype(np.uint8), bool(present), True))
            t += 1
    return frames


def _fac(det, v):
    from tune import make_factory

    return make_factory(det, v)


def run_one(task):
    kind, name, group, arg, seed_clips = task
    import bench
    from camwatch.config import DetectConfig, RecordConfig, StateConfig

    detect, state = DetectConfig(), StateConfig()
    keys, facs = [], {}
    for det, vals in GRID.items():
        for v in vals:
            k = f"{det}={v}"
            keys.append(k)
            facs[k] = _fac(det, v)
    if arg.get("subsample", 1) > 1:  # delay matched to the frame interval (ReichardtPlus fps_hint)
        from camwatch.detector.experimental import ReichardtPlus

        keys.append("reichardt_adapt=0.016")
        facs["reichardt_adapt=0.016"] = lambda: ReichardtPlus(detect, threshold=0.016, fps_hint=25.0 / arg["subsample"])
    results = []
    t0 = time.time()
    if kind == "real":
        record = RecordConfig()
        for clip in CLIPS:
            spec = _spec(clip)
            spec["augment"] = arg["augment"] or None
            spec["subsample"] = arg.get("subsample", 1)
            results.append(bench.run_clip(spec, detect, record, state, keys, factories=facs))
    else:
        record = RecordConfig(merge_window_seconds=5)  # passes are 10 s apart
        for seed in range(6):
            spec = {"name": f"{name}#{seed}", "scene": name, "fps": 25}
            results.append(bench.run_clip(spec, detect, record, state, keys, factories=facs,
                                          frames=syn_frames(arg, 1000 + seed)))
    rows = {}
    for k in keys:
        rows[k] = [bench.clip_counts(r, k) for r in results]
    meta = [{"clip": r.name, "frames": r.frames, "seconds": r.seconds, "gt_events": len(r.gt_events)} for r in results]
    (OUT / f"{name}.json").write_text(json.dumps({"name": name, "group": group, "rows": rows, "clips": meta,
                                                  "elapsed_s": time.time() - t0}, default=float))
    return name, time.time() - t0


def tasks(only):
    out = []
    for name, group, aug, extra in REAL:
        out.append(("real", name, group, {"augment": aug, **extra}, None))
    for name, group, p in SYN:
        out.append(("syn", name, group, p, None))
    return [t for t in out if not only or t[1] in only]


def cmd_run(args):
    OUT.mkdir(parents=True, exist_ok=True)
    only = set(args.only.split(",")) if args.only else None
    todo = [t for t in tasks(only) if args.force or not (OUT / f"{t[1]}.json").is_file()]
    print(f"{len(todo)} scenarios, {args.workers} workers", flush=True)
    with ProcessPoolExecutor(args.workers) as ex:
        for name, el in ex.map(run_one, todo):
            print(f"done {name} ({el:.0f} s)", flush=True)


def _pool(rows, bench):
    """bench.pooled, but a detector that never fires on a clip set with real events scores 0, not n/a."""
    m = bench.pooled(rows)
    if sum(r["gt"] for r in rows) > 0:
        for k in ("event_f1", "frame_f1", "event_precision", "frame_precision"):
            if m[k] != m[k]:
                m[k] = 0.0
    return m


def pooled_pair(rows_a, rows_b, idx, bench):
    a = _pool([rows_a[i] for i in idx], bench)
    b = _pool([rows_b[i] for i in idx], bench)
    return a, b


def analyse(res, bench, boot=1000, seed=0):
    ra = res["rows"][f"running_avg={FIXED['running_avg']}"]
    rb = res["rows"][f"reichardt={FIXED['reichardt']}"]
    n = len(ra)
    full = list(range(n))
    a, b = pooled_pair(ra, rb, full, bench)
    rng = np.random.default_rng(seed)
    d = {"frame_f1": [], "event_f1": [], "fa_h": []}
    for _ in range(boot):
        idx = list(rng.integers(0, n, n))
        x, y = pooled_pair(ra, rb, idx, bench)
        d["frame_f1"].append(y["frame_f1"] - x["frame_f1"])
        d["event_f1"].append(y["event_f1"] - x["event_f1"] if x["event_f1"] == x["event_f1"] and y["event_f1"] == y["event_f1"] else np.nan)
        d["fa_h"].append(y["false_alarms_per_hour"] - x["false_alarms_per_hour"])
    ci = {k: (float(np.nanpercentile(v, 2.5)), float(np.nanpercentile(v, 97.5))) for k, v in d.items()}
    # per-clip wins on frame F1
    wins = ties = 0
    for i in range(n):
        x, y = _pool([ra[i]], bench), _pool([rb[i]], bench)
        df = y["frame_f1"] - x["frame_f1"]
        if abs(df) < 0.005 or df != df:
            ties += 1
        elif df > 0:
            wins += 1
    # best-case (oracle) per detector
    def best(det):
        out = None
        for v in GRID[det]:
            m = _pool(res["rows"][f"{det}={v}"], bench)
            key = (round(-1 if m["event_f1"] != m["event_f1"] else m["event_f1"], 3), -m["false_alarms_per_hour"],
                   -1 if m["frame_f1"] != m["frame_f1"] else m["frame_f1"])
            if out is None or key > out[0]:
                out = (key, v, m)
        return out[1], out[2]
    va, ba = best("running_avg")
    vb, bb = best("reichardt")
    dfa, dfb = a["frame_f1"], b["frame_f1"]
    diff = {"frame_f1": b["frame_f1"] - a["frame_f1"], "event_f1": b["event_f1"] - a["event_f1"],
            "fa_h": b["false_alarms_per_hour"] - a["false_alarms_per_hour"]}
    # verdict (rule pre-registered in FINDINGS.md)
    def edge(sign):
        # sign +1: reichardt better
        c1 = sign * diff["frame_f1"] >= 0.03 and (ci["frame_f1"][0] > 0 if sign > 0 else ci["frame_f1"][1] < 0)
        c2 = sign * diff["event_f1"] >= 0.03 and (ci["event_f1"][0] > 0 if sign > 0 else ci["event_f1"][1] < 0)
        c3 = -sign * diff["fa_h"] >= 1.0 and (ci["fa_h"][1] < 0 if sign > 0 else ci["fa_h"][0] > 0)
        w = wins / max(1, n - ties) if sign > 0 else (n - ties - wins) / max(1, n - ties)
        return (c1 or c2 or c3) and w >= 2 / 3
    verdict = "reichardt edge" if edge(1) else ("classic edge" if edge(-1) else "no difference")
    oracle_diff = bb["frame_f1"] - ba["frame_f1"]
    return {"fixed": {"running_avg": a, "reichardt": b}, "ci": ci, "wins": wins, "ties": ties, "n": n,
            "verdict": verdict, "best": {"running_avg": (va, ba), "reichardt": (vb, bb)}, "oracle_frame_f1_diff": oracle_diff,
            "oracle_event_f1_diff": bb["event_f1"] - ba["event_f1"], "diff": diff}


def cmd_report(args):
    import bench

    order = [t[1] for t in tasks(None)]
    rows = []
    for name in order:
        p = OUT / f"{name}.json"
        if not p.is_file():
            continue
        res = json.loads(p.read_text())
        rows.append((name, res["group"], analyse(res, bench)))
    f = lambda x, d=2: "n/a" if x != x else f"{x:.{d}f}"  # noqa: E731
    print("| Scenario | Group | running_avg frame F1 / event F1 / FA/h | reichardt frame F1 / event F1 / FA/h | Δ frame F1 [95 % CI] | Δ event F1 | Δ FA/h | Clips won | Best-case Δ frame F1 | Verdict |")
    print("|---|---|---|---|---|---|---|---|---|---|")
    summary = {}
    for name, grp, r in rows:
        a, b = r["fixed"]["running_avg"], r["fixed"]["reichardt"]
        ci = r["ci"]
        print(f"| {name} | {grp} | {f(a['frame_f1'])} / {f(a['event_f1'])} / {f(a['false_alarms_per_hour'], 1)} | "
              f"{f(b['frame_f1'])} / {f(b['event_f1'])} / {f(b['false_alarms_per_hour'], 1)} | "
              f"{r['diff']['frame_f1']:+.2f} [{ci['frame_f1'][0]:+.2f}, {ci['frame_f1'][1]:+.2f}] | "
              f"{f(r['diff']['event_f1'])} | {r['diff']['fa_h']:+.1f} | {r['wins']}/{r['n'] - r['ties']} | "
              f"{r['oracle_frame_f1_diff']:+.2f} | **{r['verdict']}** |")
        summary[name] = {"verdict": r["verdict"], "diff": r["diff"], "ci": ci, "wins": r["wins"], "n": r["n"],
                         "ties": r["ties"], "oracle_frame_f1_diff": r["oracle_frame_f1_diff"],
                         "oracle_event_f1_diff": r["oracle_event_f1_diff"],
                         "best_values": {k: v[0] for k, v in r["best"].items()},
                         "fixed": {k: {kk: vv for kk, vv in v.items() if isinstance(vv, (int, float))}
                                   for k, v in r["fixed"].items()}}
    (ROOT / "bench" / "scenarios_summary.json").write_text(json.dumps(summary, indent=1, default=float))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--workers", type=int, default=5)
    r.add_argument("--only")
    r.add_argument("--force", action="store_true")
    sub.add_parser("report")
    args = ap.parse_args()
    {"run": cmd_run, "report": cmd_report}[args.cmd](args)


if __name__ == "__main__":
    main()

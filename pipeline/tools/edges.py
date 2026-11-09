"""Fly-brain edges and weak points: every test from FINDINGS.md "Fly-brain edges".
Runs in .venv-flyvis (needs torch for the synthetic flyvis tests).

  python tools/edges.py tune                    # equal-budget tuning of all new variants (tuning clips only)
  python tools/edges.py cdnet --set <name>      # static|moving|light|noise|stopped|weather|lowfps
  python tools/edges.py synth --exp <name>      # small|loom|dir|contrast|cost
  python tools/edges.py report                  # tables for FINDINGS.md

Results go to bench/edges/*.json.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]
os.environ.setdefault("FLYVIS_ROOT_DIR", str(ROOT / "data" / "flyvis"))

import bench  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import make_detector  # noqa: E402
from camwatch.detector.base import Detection  # noqa: E402
from camwatch.detector.experimental import ESTMD, LGMD, ReichardtPlus, StabilisedRunningAvg  # noqa: E402
from tune import is_tuning, make_factory  # noqa: E402

OUT = ROOT / "bench" / "edges"
FEAT = ROOT / "data" / "fly_features"
DETECT, RECORD, STATE = DetectConfig(), RecordConfig(), StateConfig()
TUNED = json.loads((ROOT / "bench" / "tuned.json").read_text())["best"]
CLASSIC = ["running_avg", "frame_diff", "mog2", "knn", "reichardt"]
EMD_GRID = [0.002, 0.004, 0.008, 0.016, 0.032, 0.064]
FLY_READOUTS = ["fly_t4t5", "fly_t4t5_ego", "fly_rec", "fly_other", "fly_flow", "fly_flow_ego", "fly_linear"]


def manifest(name="all_manifest.json"):
    specs = json.loads((ROOT / "bench" / name).read_text())
    for s in specs:
        if not Path(s["cdnet"]).is_absolute():
            s["cdnet"] = str((ROOT / "bench" / s["cdnet"]).resolve())
    return specs


# ---------------------------------------------------------------- fly readouts
def feat_path(spec, substeps=None):
    import fly_features as ff

    sub = substeps or ff.substeps_for(spec, None, 1.0)
    return ff.cache_key(spec, sub)


def slow_dev(x: np.ndarray, fps: float, tau=2.0) -> np.ndarray:
    """|x[t] - running mean| per element, x shape (T, ...)."""
    a = 1 - math.exp(-1 / (fps * tau))
    out = np.empty(x.shape, np.float32)
    m = x[0].astype(np.float32).copy()
    for t in range(len(x)):
        out[t] = np.abs(x[t] - m)
        m += a * (x[t] - m)
    return out


def fly_signals(spec, substeps=None) -> dict[str, np.ndarray]:
    """Per-frame scalar max of each readout (decision 'any column > thr' == 'max > thr')."""
    z = np.load(feat_path(spec, substeps))
    fps = float(spec.get("fps", 25))
    t45 = z["t4t5"].astype(np.float32)
    flow = z["flow"].astype(np.float32)
    fdev = np.linalg.norm(slow_dev(flow, fps), axis=1)  # (T, 721)
    f_ego = flow - np.median(flow, axis=2, keepdims=True)
    fedev = np.linalg.norm(slow_dev(f_ego, fps), axis=1)
    sig = {
        "fly_t4t5": t45.max(1),
        "fly_t4t5_ego": (t45 - np.median(t45, axis=1, keepdims=True)).max(1),
        "fly_rec": z["rec"].astype(np.float32).max(1),
        "fly_other": z["other"].astype(np.float32),
        "fly_flow": fdev.max(1),
        "fly_flow_ego": fedev.max(1),
    }
    feats = np.column_stack([np.log1p(np.maximum(v, 0)) for v in sig.values()]
                            + [np.log1p(np.percentile(t45, 95, axis=1)), z["types"].astype(np.float32)])
    return sig, feats, z["gated"], float(z["compute_s"]) / len(t45)


class Replay:
    def __init__(self, signal, gated, thr, minc=2):
        self.s, self.g, self.thr, self.minc, self.i, self.c = signal, gated, thr, minc, 0, 0

    def process(self, gray, ts):
        i = self.i
        self.i += 1
        if i == 0 or self.g[i]:
            self.c = 0
            return Detection(ts, False, 0.0, gated=True)
        hit = self.s[i] > self.thr
        self.c = self.c + 1 if hit else 0
        return Detection(ts, self.c >= self.minc, float(self.s[i]))


class Cascade:
    """W2: run the fly model only where running_avg sees change (plus 1 s warm-up,
    2 s hold); report motion only when both agree."""

    def __init__(self, signal, gated, thr, fps):
        self.ra = make_detector("running_avg", DETECT.model_copy(update={"threshold": TUNED["running_avg"]["value"]}))
        self.fly = Replay(signal, gated, thr)
        self.flags = []

    def process(self, gray, ts):
        d = self.ra.process(gray, ts)
        f = self.fly.process(gray, ts)
        self.flags.append(bool(d.boxes))
        return Detection(ts, d.motion and f.motion, d.score, gated=d.gated)

    def cost_fraction(self, fps):
        fl = np.array(self.flags, bool)
        need = np.zeros_like(fl)
        w, h = int(fps * 1), int(fps * 2)
        for i in np.flatnonzero(fl):
            need[max(0, i - w):i + h] = True
        return float(need.mean()) if len(need) else 0.0


# ---------------------------------------------------------------- variants
def variant_factory(name, value, spec):
    fps = float(spec.get("fps", 25))
    if name in CLASSIC:
        return make_factory(name, value)
    if name == "running_avg_stab":
        cfg = DETECT.model_copy(update={"threshold": int(value)})
        return lambda: StabilisedRunningAvg(cfg)
    if name == "reichardt_pooled":
        return lambda: ReichardtPlus(DETECT, threshold=value, norm="pooled")
    if name == "reichardt_ego":
        return lambda: ReichardtPlus(DETECT, threshold=value, ego=True)
    if name == "reichardt_inhibit":
        return lambda: ReichardtPlus(DETECT, threshold=value, inhibit=True)
    if name == "reichardt_lowfps":
        return lambda: ReichardtPlus(DETECT, threshold=value, fps_hint=fps)
    if name == "running_avg_slow":  # long-term background (dual-background idea, W7)
        cfg = DETECT.model_copy(update={"threshold": int(value), "alpha": 0.0005})
        return lambda: make_detector("running_avg", cfg)
    raise KeyError(name)


VARIANT_GRID = {
    "running_avg_stab": [15, 20, 25, 30, 35, 45],
    "reichardt_pooled": EMD_GRID, "reichardt_ego": EMD_GRID, "reichardt_inhibit": EMD_GRID,
}


def fly_grid(signals_tuning: list[tuple[np.ndarray, np.ndarray]]) -> list[float]:
    """Anchor = 99th percentile of the readout on frames without GT motion (tuning clips)."""
    q = np.concatenate([s[~m] for s, m in signals_tuning if (~m).any()])
    a = float(np.percentile(q, 99)) or 1e-3
    return [a * k for k in (1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1)]


def gt_flags(spec) -> np.ndarray:
    out = []
    for _, _, gt, ev in bench._cdnet_frames(Path(spec["cdnet"]), float(spec.get("fps", 25)), None):
        out.append(bool(ev and gt is not None and float((gt == 255).mean()) >= DETECT.min_area_pct / 100))
    return np.array(out)


def pick(rows):
    nz = lambda v: -1.0 if v != v else v  # noqa: E731
    return max(rows, key=lambda r: (round(nz(r[1]["event_f1"]), 3), -r[1]["false_alarms_per_hour"],
                                   nz(r[1]["frame_f1"])))[0]


def cmd_tune(args):
    from sklearn.linear_model import LogisticRegression

    specs = [s for s in manifest("cdnet_manifest.json") if is_tuning(s) and "augment" not in s]
    sigs = {s["name"]: fly_signals(s) for s in specs}
    gts = {s["name"]: gt_flags(s) for s in specs}
    # W4: a linear readout fitted on the tuning clips only (the circuit stays frozen)
    X = np.concatenate([sigs[n][1] for n in sigs])
    y = np.concatenate([gts[n] for n in sigs])
    mu, sd = X.mean(0), X.std(0) + 1e-6
    lr = LogisticRegression(class_weight="balanced", max_iter=2000).fit((X - mu) / sd, y)
    np.savez(OUT / "fly_linear.npz", coef=lr.coef_, intercept=lr.intercept_, mu=mu, sd=sd)
    grids = {k: fly_grid([(sigs[n][0][k], gts[n]) for n in sigs]) for k in FLY_READOUTS[:-1]}
    grids["fly_linear"] = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8]
    keys = [f"{v}={x}" for v, g in VARIANT_GRID.items() for x in g] + [f"{k}={x}" for k, g in grids.items() for x in g]
    results = []
    for s in specs:
        sig, feats, gated, _ = sigs[s["name"]]
        prob = linear_prob(feats)
        fac = {}
        for k in keys:
            name, val = k.split("=")
            val = float(val)
            if name in VARIANT_GRID:
                fac[k] = variant_factory(name, val, s)
            else:
                arr = prob if name == "fly_linear" else sig[name]
                fac[k] = (lambda a=arr, v=val: Replay(a, gated, v))
        t0 = time.time()
        results.append(bench.run_clip(s, DETECT, RECORD, STATE, keys, factories=fac))
        print(f"tune {s['name']} ({time.time() - t0:.0f} s)", flush=True)
    best = {}
    for name in list(VARIANT_GRID) + list(grids):
        g = VARIANT_GRID.get(name) or grids[name]
        rows = [(x, bench.pooled([bench.clip_counts(r, f"{name}={x}") for r in results])) for x in g]
        best[name] = {"value": pick(rows), "grid": g,
                      "rows": [{"value": x, "event_f1": m["event_f1"], "fa_h": m["false_alarms_per_hour"],
                                "frame_f1": m["frame_f1"]} for x, m in rows]}
        print(name, best[name]["value"])
    (OUT / "tuned_edges.json").write_text(json.dumps(best, indent=1, default=float))


_LIN = None


def linear_prob(feats):
    global _LIN
    if _LIN is None:
        _LIN = np.load(OUT / "fly_linear.npz")
    z = ((feats - _LIN["mu"]) / _LIN["sd"]) @ _LIN["coef"][0] + _LIN["intercept"][0]
    return 1 / (1 + np.exp(-z))


SETS = {
    "static": lambda s: not is_tuning(s) and s["scene"] in
    ("day", "snow", "night", "shadow", "thermal_ir", "wind_water", "light_switch_aug"),
    "moving": lambda s: s["scene"] in ("camera_jitter", "ptz"),
    "noise": lambda s: s["scene"] in ("noise12", "jpeg15") or (
        s["name"] in ("baseline/highway", "baseline/office", "shadow/backdoor", "shadow/cubicle",
                      "thermal/corridor", "nightVideos/tramStation") and "augment" not in s),
    "stopped": lambda s: s["scene"] == "stopped_objects",
    "weather": lambda s: s["scene"] == "turbulence" or (s["scene"] == "snow" and not is_tuning(s)),
    "lowfps": lambda s: s["scene"] == "low_fps",
}


def cmd_cdnet(args):
    best = json.loads((OUT / "tuned_edges.json").read_text())
    specs = [s for s in manifest() if SETS[args.set](s)]
    names = CLASSIC + ["running_avg_stab", "reichardt_pooled", "reichardt_ego", "reichardt_inhibit"] + FLY_READOUTS
    if args.set == "static":
        names += ["cascade"]
    if args.set == "stopped":
        names += ["running_avg_slow", "hybrid_slow_or_fly"]
    if args.set == "lowfps":
        names += ["reichardt_lowfps", "fly_t4t5_retimed"]
    results, extra = [], {}
    for s in specs:
        sig, feats, gated, ms = fly_signals(s)
        prob = linear_prob(feats)
        fac = {}
        for n in names:
            if n in CLASSIC:
                fac[n] = make_factory(n, TUNED[n]["value"])
            elif n in VARIANT_GRID:
                fac[n] = variant_factory(n, best[n]["value"], s)
            elif n == "reichardt_lowfps":
                fac[n] = variant_factory(n, TUNED["reichardt"]["value"], s)
            elif n == "running_avg_slow":
                fac[n] = variant_factory(n, TUNED["running_avg"]["value"], s)
            elif n == "fly_linear":
                fac[n] = (lambda a=prob: Replay(a, gated, best["fly_linear"]["value"]))
            elif n == "fly_t4t5_retimed":
                rs = fly_signals(s, substeps=4)
                fac[n] = (lambda a=rs[0]["fly_t4t5"], g=rs[2]: Replay(a, g, best["fly_t4t5"]["value"]))
            elif n == "cascade":
                holder = {}

                def mk(h=holder, a=sig["fly_t4t5"], g=gated):
                    h["c"] = Cascade(a, g, best["fly_t4t5"]["value"], float(s.get("fps", 25)))
                    return h["c"]
                fac[n] = mk
            elif n == "hybrid_slow_or_fly":
                fac[n] = (lambda a=sig["fly_t4t5"], g=gated: Hybrid(a, g, best["fly_t4t5"]["value"]))
            else:
                fac[n] = (lambda a=sig[n], v=best[n]["value"]: Replay(a, gated, v))
        t0 = time.time()
        r = bench.run_clip(s, DETECT, RECORD, STATE, names, factories=fac)
        r.cpu_s.update({n: ms * r.frames for n in names if n.startswith("fly")})
        if "cascade" in names:
            extra.setdefault("cascade_cost", []).append((s["name"], holder["c"].cost_fraction(float(s.get("fps", 25)))))
        results.append(r)
        print(f"{args.set} {s['name']} {s.get('augment') or ''} ({time.time() - t0:.0f} s)", flush=True)
    table, summary = bench.report(results, names, args.boot)
    print(table)
    (OUT / f"cdnet_{args.set}.json").write_text(json.dumps({
        "names": names, "summary": summary, "extra": extra,
        "clips": [{"name": r.name, "scene": r.scene, "frames": r.frames, "gt": r.gt_events, "pred": r.pred,
                   "frame": {n: [r.frame_tp[n], r.frame_fp[n], r.frame_fn[n]] for n in names}} for r in results],
    }, indent=1, default=float))
    (OUT / f"cdnet_{args.set}.md").write_text(table)


class Hybrid:
    """W7: fly motion OR a long-term background difference (keeps stopped objects)."""

    def __init__(self, signal, gated, thr):
        self.slow = variant_factory("running_avg_slow", TUNED["running_avg"]["value"], {})()
        self.fly = Replay(signal, gated, thr)

    def process(self, gray, ts):
        a = self.slow.process(gray, ts)
        b = self.fly.process(gray, ts)
        return Detection(ts, a.motion or b.motion, max(a.score, b.score), gated=a.gated and b.gated)


# ---------------------------------------------------------------- synthetic tests
SYN_BG = ["dynamicBackground/fall", "dynamicBackground/fountain02", "dynamicBackground/boats",
          "badWeather/snowFall", "badWeather/blizzard", "baseline/highway", "thermal/lakeSide",
          "nightVideos/fluidHighway"]
W, H = 320, 240


def load_bg(name, n=200):
    d = ROOT / "data" / "dataset" / name
    first = int((d / "temporalROI.txt").read_text().split()[0])
    imgs, gts = [], []
    for i in range(first, first + n):
        img = cv2.imread(str(d / "input" / f"in{i:06d}.jpg"), cv2.IMREAD_GRAYSCALE)
        gt = cv2.imread(str(d / "groundtruth" / f"gt{i:06d}.png"), cv2.IMREAD_GRAYSCALE)
        imgs.append(cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA))
        gts.append(cv2.resize(gt, (W, H), interpolation=cv2.INTER_NEAREST) == 255)
    return np.stack(imgs), np.stack(gts)


class FlyEye:
    """flyvis on whole frames or tiles, returning per-type deviation per hexal and
    hexal pixel centres in frame coordinates."""

    def __init__(self):
        import flyvis_bench as fb

        self.fb = fb
        self.m = fb.FlyvisModel()
        self.torch = self.m.torch
        c = self.m.eye.receptor_centers
        c = c.cpu().numpy() if hasattr(c, "cpu") else np.asarray(c)
        self.centers = c.astype(np.float32)  # in BoxEye's frame
        self.min_size = self.m.eye.min_frame_size
        self.min_size = [int(x) for x in (self.min_size.tolist() if hasattr(self.min_size, "tolist") else self.min_size)]

    def run(self, clips: np.ndarray, fps=25.0):
        """clips: (B, T, h, w) uint8. Returns dev (B, T, 8, 721) of T4/T5 vs slow mean."""
        torch, fb, m = self.torch, self.fb, self.m
        B, T = clips.shape[:2]
        hexes = torch.cat([m.render(list(clips[b])) for b in range(B)], 0)  # (B, T, 1, 721)
        from flyvis.network.network import simulation

        sub = max(1, round(1 / (fps * fb.DT)))
        acts = []
        with torch.no_grad():
            st = m.net.fade_in_state(fb.FADE_S, fb.DT, hexes[:, 0])
            ch = max(1, 80 // (B * sub))  # stored states per call scale with batch x substeps (8 GB GPU)
            for t0 in range(0, T, ch):
                xs = hexes[:, t0:t0 + ch].repeat_interleave(sub, 1)
                with simulation(m.net):
                    m.net.stimulus.zero(B, xs.shape[1])
                    m.net.stimulus.add_input(xs)
                    states = m.net.forward(m.net.stimulus(), fb.DT, st, as_states=True)
                acts.append(torch.stack([states[i].nodes.activity[:, m.idx]
                                         for i in range(sub - 1, len(states), sub)], 1).cpu())
                st = states[-1]
                del states
        act = torch.cat(acts, 1).reshape(B, T, 8, -1).numpy()
        a = 1 - math.exp(-1 / (fps * fb.ENERGY_TAU_S))
        dev = np.empty_like(act)
        mean = act[:, 0].copy()
        for t in range(T):
            dev[:, t] = act[:, t] - mean
            mean += a * (act[:, t] - mean)
        return dev

    def pixel_centres(self, w, h):
        """Hexal centres mapped from the eye's frame to a w x h input."""
        c = self.centers  # (y, x) relative to the lattice centre; frames are resized to min_size
        H0, W0 = self.min_size[-2], self.min_size[-1]
        return (c[:, 1] + W0 // 2) * w / W0, (c[:, 0] + H0 // 2) * h / H0


def classic_maps(frames):
    """Continuous change maps at full resolution for the classic methods."""
    T = len(frames)
    out = {k: np.zeros((T, H, W), np.float32) for k in ("frame_diff", "running_avg", "mog2", "reichardt", "estmd")}
    avg = cv2.GaussianBlur(frames[0], (3, 3), 0).astype(np.float32)
    mog = cv2.createBackgroundSubtractorMOG2(500, TUNED["mog2"]["value"], True)
    for _ in range(10):
        mog.apply(frames[0], learningRate=1.0 if _ == 0 else -1)
    cfg = DETECT.model_copy(update={"analysis_height": H, "blur_kernel": 1})
    emd = ReichardtPlus(cfg, threshold=1e9, offset=1)
    est = ESTMD()
    for t, f in enumerate(frames):
        b = cv2.GaussianBlur(f, (3, 3), 0).astype(np.float32)
        if t:
            out["frame_diff"][t] = np.abs(b - cv2.GaussianBlur(frames[t - 1], (3, 3), 0))
        out["running_avg"][t] = np.abs(b - avg)
        cv2.accumulateWeighted(b, avg, 0.01)
        out["mog2"][t] = (mog.apply(f) == 255).astype(np.float32)
        emd.process(f, t / 25)
        if emd.last_energy is not None:
            out["reichardt"][t] = emd.last_energy
        out["estmd"][t] = est.process(f, t / 25)
    return out


def cell_scores(maps, cell=16):
    T = maps.shape[0]
    return maps.reshape(T, H // cell, cell, W // cell, cell).max(axis=(2, 4))


def hex_cell_scores(dev, xs, ys, cell=16, ox=0, oy=0, grid=None):
    """dev: (T, 8, 721). Max |dev| per hexal -> max per cell."""
    T = dev.shape[0]
    e = np.abs(dev).max(1)
    g = grid if grid is not None else np.zeros((T, H // cell, W // cell), np.float32)
    cx = np.clip(((xs + ox) // cell).astype(int), 0, W // cell - 1)
    cy = np.clip(((ys + oy) // cell).astype(int), 0, H // cell - 1)
    for k in range(e.shape[1]):
        g[:, cy[k], cx[k]] = np.maximum(g[:, cy[k], cx[k]], e[:, k])
    return g


def det_rate(scores, pos_cells, neg_mask, fa=0.01):
    """scores (T, gy, gx); pos_cells list of (t, cy, cx); neg_mask (T, gy, gx) bool."""
    neg = scores[neg_mask]
    thr = np.quantile(neg, 1 - fa)
    pos = np.array([scores[t, y, x] for t, y, x in pos_cells])
    allv = np.concatenate([pos, neg])
    ranks = allv.argsort().argsort()
    auc = (ranks[:len(pos)].sum() - len(pos) * (len(pos) - 1) / 2) / (len(pos) * len(neg))
    return float((pos > thr).mean()), float(auc)


def exp_small(args):
    rng = np.random.default_rng(1)
    eye = FlyEye()
    xs_full, ys_full = eye.pixel_centres(W, H)
    tw, th = 80, 80
    xs_t, ys_t = eye.pixel_centres(tw, th)
    rows = {}
    for size in (3, 5):
        acc = {k: [] for k in ("frame_diff", "running_avg", "mog2", "reichardt", "estmd", "flyvis_full", "flyvis_tiled")}
        for bg in SYN_BG:
            fr, gt = load_bg(bg, 160)
            fr = fr.copy()
            ang = rng.uniform(0, 2 * np.pi)
            x0, y0 = rng.uniform(60, W - 60), rng.uniform(60, H - 60)
            pos = []
            for t in range(40, 160):
                x = x0 + 1.5 * (t - 40) * math.cos(ang)
                y = y0 + 1.5 * (t - 40) * math.sin(ang)
                x, y = (x % (W - 20)) + 10, (y % (H - 20)) + 10
                xi, yi = int(x), int(y)
                patch = fr[t, yi:yi + size, xi:xi + size].astype(np.int16)
                fr[t, yi:yi + size, xi:xi + size] = np.clip(patch - 50, 0, 255).astype(np.uint8)
                pos.append((t, (yi + size // 2) // 16, (xi + size // 2) // 16))
            maps = classic_maps(fr)
            sc = {k: cell_scores(v) for k, v in maps.items()}
            dev = eye.run(fr[None])[0]
            sc["flyvis_full"] = hex_cell_scores(dev, xs_full, ys_full)
            tiles = np.stack([fr[:, y:y + th, x:x + tw] for y in range(0, H, th) for x in range(0, W, tw)])
            devt = [eye.run(tile[None])[0] for tile in tiles]  # one by one: fade-in of 12 at once OOMs
            g = np.zeros_like(sc["flyvis_full"])
            k = 0
            for y in range(0, H, th):
                for x in range(0, W, tw):
                    hex_cell_scores(devt[k], xs_t, ys_t, ox=x, oy=y, grid=g)
                    k += 1
            sc["flyvis_tiled"] = g
            gtc = cell_scores(gt.astype(np.float32)) > 0
            neg = np.zeros_like(gtc)
            neg[60:] = ~gtc[60:]
            for t, cy, cx in pos:
                neg[t, max(0, cy - 1):cy + 2, max(0, cx - 1):cx + 2] = False
            pos = [p for p in pos if p[0] >= 60]
            for kk in acc:
                acc[kk].append(det_rate(sc[kk], pos, neg))
            print(f"small size={size} {bg}: " + " ".join(f"{kk}={acc[kk][-1][0]:.2f}" for kk in acc), flush=True)
        rows[size] = {k: {"det_at_1pct_fa": float(np.mean([a[0] for a in v])), "auc": float(np.mean([a[1] for a in v])),
                          "per_bg": v} for k, v in acc.items()}
    (OUT / "synth_small.json").write_text(json.dumps(rows, indent=1))


def blob(frame, cx, cy, r, delta=-60):
    m = np.zeros(frame.shape, np.uint8)
    cv2.circle(m, (int(cx), int(cy)), max(1, int(r)), 1, -1)
    f = frame.astype(np.int16)
    f[m > 0] += delta
    return np.clip(f, 0, 255).astype(np.uint8)


def calibrate_readout(eye, rng=None):
    """Linear direction readout W (2 x 8) for the T4/T5 population: ridge fit of the true
    direction from the 8 type responses (mean-removed) to the SAME moving blob as the test,
    on a clean textured background, 16 directions. Fitted once, then frozen."""
    rng = rng or np.random.default_rng(11)
    base = np.repeat(np.clip(128 + rng.normal(0, 12, (1, H, W)), 0, 255).astype(np.uint8), 70, 0)
    hx, hy = eye.pixel_centres(W, H)
    R, Y = [], []
    for k in range(16):
        a = k * np.pi / 8 + 0.1
        d = np.array([math.cos(a), math.sin(a)])
        c0 = np.array([W / 2, H / 2]) - d * 50
        for delta in (-60, 60):
            fr = np.stack([blob(base[t], *(c0 + d * 2 * max(0, t - 20)), 8, delta) if t >= 20 else base[t]
                           for t in range(70)])
            p2 = c0 + d * 100
            roi = ((hx >= min(c0[0], p2[0]) - 20) & (hx <= max(c0[0], p2[0]) + 20)
                   & (hy >= min(c0[1], p2[1]) - 20) & (hy <= max(c0[1], p2[1]) + 20))
            r = np.clip(eye.run(fr[None])[0][22:][..., roi], 0, None).mean(axis=(0, 2))
            R.append(r - r.mean())
            Y.append(d)
    R, Y = np.array(R), np.array(Y)
    Wm = np.linalg.solve(R.T @ R + 1e-3 * np.trace(R.T @ R) / 8 * np.eye(8), R.T @ Y).T  # (2, 8)
    return Wm


def calibrate_types(eye):
    """Preferred direction (image x right, y down) of each T4/T5 type: responses to
    a dark and a bright bar moving in 8 directions over grey."""
    vecs = np.zeros((8, 2))
    for k in range(8):
        a = k * np.pi / 4
        d = np.array([math.cos(a), math.sin(a)])
        clips = []
        for delta in (-80, 80):
            fr = []
            for t in range(40):
                img = np.full((H, W), 128, np.uint8)
                c = np.array([W / 2, H / 2]) + d * (t - 20) * 4
                p = np.array([-d[1], d[0]])
                pts = np.array([c + p * 200 + d * 10, c + p * 200 - d * 10, c - p * 200 - d * 10, c - p * 200 + d * 10], np.int32)
                cv2.fillPoly(img, [pts], int(128 + delta))
                fr.append(img)
            clips.append(np.stack(fr))
        dev = eye.run(np.stack(clips))  # (2, T, 8, 721)
        xs, ys = eye.pixel_centres(W, H)
        near = np.hypot(xs - W / 2, ys - H / 2) < 60  # where the bar passes mid-clip
        resp = np.clip(dev[:, 10:30][..., near], 0, None).mean(axis=(0, 1, 3))  # (8,)
        vecs += resp[:, None] * d[None, :]
    n = np.linalg.norm(vecs, axis=1, keepdims=True) + 1e-9
    return vecs / n


def exp_dir(args):
    rng = np.random.default_rng(2)
    eye = FlyEye()
    tv = calibrate_types(eye)
    wdir = calibrate_readout(eye)
    res = {f"{k}{s}": [] for k in ("classic_centroid", "reichardt_popvec", "flyvis_popvec", "flyvis_linear")
           for s in ("", "_clean")}
    cfg = DETECT.model_copy(update={"analysis_height": H, "blur_kernel": 1})
    hx, hy = eye.pixel_centres(W, H)
    yy, xx = np.mgrid[0:H, 0:W]
    for bg in SYN_BG + ["clean"]:
        if bg == "clean":  # control: textured but static background
            base = np.repeat(np.clip(128 + rng.normal(0, 12, (1, H, W)), 0, 255).astype(np.uint8), 70, 0)
        else:
            base, _ = load_bg(bg, 70)
        suffix = "_clean" if bg == "clean" else ""
        for k in range(8):
            a = k * np.pi / 4 + rng.uniform(-0.2, 0.2)
            d = np.array([math.cos(a), math.sin(a)])
            c0 = np.array([W / 2, H / 2]) - d * 50
            fr = np.stack([blob(base[t], *(c0 + d * 2 * max(0, t - 20)), 8) if t >= 20 else base[t] for t in range(70)])
            # the object's region (a tracker/tripwire would know it): path box +- 20 px
            p1, p2 = c0, c0 + d * 2 * 50
            x0, x1 = min(p1[0], p2[0]) - 20, max(p1[0], p2[0]) + 20
            y0, y1 = min(p1[1], p2[1]) - 20, max(p1[1], p2[1]) + 20
            roi = (xx >= x0) & (xx <= x1) & (yy >= y0) & (yy <= y1)
            hroi = (hx >= x0) & (hx <= x1) & (hy >= y0) & (hy <= y1)
            avg = fr[0].astype(np.float32)
            cents = []
            emd = ReichardtPlus(cfg, threshold=1e9, offset=1)
            sh = sv = 0.0
            for t in range(70):
                b = fr[t].astype(np.float32)
                fg = (np.abs(b - avg) > TUNED["running_avg"]["value"]) & roi
                cv2.accumulateWeighted(b, avg, 0.01)
                if t >= 22 and fg.sum() > 20:
                    ys_, xs_ = np.nonzero(fg)
                    cents.append((xs_.mean(), ys_.mean()))
                emd.process(fr[t], t / 25)
                if t >= 22 and emd.last_rh is not None:
                    e = np.where(roi, emd.last_energy, 0)
                    sel = e > np.percentile(e[roi], 90)
                    sh += float(emd.last_rh[sel].sum())
                    sv += float(emd.last_rv[sel].sum())
            est = {}
            est["classic_centroid"] = (np.array(cents[-1]) - np.array(cents[0])) if len(cents) > 1 else np.zeros(2)
            est["reichardt_popvec"] = np.array([sh, sv])
            dev = eye.run(fr[None])[0][22:][..., hroi]  # (T, 8, n_roi)
            w = np.clip(dev, 0, None).mean(axis=(0, 2))
            est["flyvis_popvec"] = (w[:, None] * tv).sum(0)
            est["flyvis_linear"] = wdir @ (w - w.mean())
            est = {kk + suffix: v for kk, v in est.items()}
            for kk, v in est.items():
                err = abs((math.degrees(math.atan2(v[1], v[0])) - math.degrees(a) + 180) % 360 - 180) if np.any(v) else 180.0
                res[kk].append(err)
        print(f"dir {bg}: " + " ".join(f"{kk}={np.mean(v[-8:]):.0f}deg" for kk, v in res.items() if v), flush=True)
    out = {k: {"mean_err_deg": float(np.mean(v)), "acc_22deg": float(np.mean(np.array(v) < 22.5)),
               "acc_45deg": float(np.mean(np.array(v) < 45)), "n": len(v)} for k, v in res.items()}
    out["type_directions"] = tv.tolist()
    (OUT / "synth_dir.json").write_text(json.dumps(out, indent=1))


def exp_loom(args):
    rng = np.random.default_rng(3)
    eye = FlyEye()
    tv = calibrate_types(eye)
    xs, ys = eye.pixel_centres(W, H)
    scores = {k: [] for k in ("classic_area_growth", "classic_area_growth_roi", "lgmd", "reichardt_lplc2", "flyvis_lplc2")}
    labels = []
    cfg = DETECT.model_copy(update={"analysis_height": H, "blur_kernel": 1})
    for bg in SYN_BG:
        base, _ = load_bg(bg, 70)
        for kind in ("approach", "translate", "recede", "translate", "approach", "translate", "recede", "translate"):
            cx, cy = rng.uniform(100, W - 100), rng.uniform(80, H - 80)
            Tn = 60
            if kind == "approach":
                rr = [min(70, 4 * 2.0 / max(0.08, 2.0 - t / 25)) for t in range(Tn)]
                pos = [(cx, cy)] * Tn
            elif kind == "recede":
                rr = [min(70, 4 * 2.0 / max(0.08, 2.0 - t / 25)) for t in range(Tn)][::-1]
                pos = [(cx, cy)] * Tn
            else:
                r0 = rng.uniform(8, 30)
                d = rng.choice([-1, 1])
                rr = [r0] * Tn
                pos = [(cx + d * 3 * (t - 30), cy) for t in range(Tn)]
            fr = np.stack([base[t] if t < 10 else blob(base[t], *pos[t - 10], rr[t - 10]) for t in range(70)])
            labels.append(kind == "approach")
            # classic: growth of the largest foreground blob
            avg = fr[0].astype(np.float32)
            areas = []
            areas_roi = []  # classic told where the object is: blob containing its centre
            lg = LGMD()
            lgv = []
            emd = ReichardtPlus(cfg, threshold=1e9, offset=1)
            outward = []
            yy, xx = np.mgrid[0:H, 0:W]
            for t in range(70):
                b = fr[t].astype(np.float32)
                fg = (np.abs(b - avg) > TUNED["running_avg"]["value"]).astype(np.uint8)
                cv2.accumulateWeighted(b, avg, 0.01)
                cs, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                areas.append(max([cv2.contourArea(c) for c in cs], default=0.0))
                if t >= 10:
                    px, py = pos[t - 10]
                    areas_roi.append(max([cv2.contourArea(c) for c in cs
                                          if cv2.pointPolygonTest(c, (float(px), float(py)), True) > -rr[t - 10] - 3],
                                         default=0.0))
                lgv.append(lg.process(fr[t], t / 25))
                emd.process(fr[t], t / 25)
                if emd.last_rh is not None and t > 10:
                    e = emd.last_energy
                    sel = e > np.percentile(e, 98)
                    if sel.sum() > 5:
                        mx, my = xx[sel].mean(), yy[sel].mean()
                        dx, dy = xx[sel] - mx, yy[sel] - my
                        n = np.hypot(dx, dy) + 1e-6
                        outward.append(float(((emd.last_rh[sel] * dx + emd.last_rv[sel] * dy) / n).sum()
                                             / (np.abs(emd.last_rh[sel]).sum() + np.abs(emd.last_rv[sel]).sum() + 1e-9)))
            a = np.array(areas)
            growth = [a[t] / a[t - 12] for t in range(12, 70) if a[t - 12] > 20]
            scores["classic_area_growth"].append(max(growth, default=0.0))
            ar = np.array(areas_roi)
            scores["classic_area_growth_roi"].append(max([ar[t] / ar[t - 12] for t in range(12, len(ar)) if ar[t - 12] > 20],
                                                         default=0.0))
            scores["lgmd"].append(float(max(lgv)))
            scores["reichardt_lplc2"].append(float(np.convolve(outward, np.ones(5) / 5, "valid").max()) if len(outward) > 5 else 0.0)
            dev = np.clip(eye.run(fr[None])[0][10:], 0, None)  # (T, 8, 721)
            e = dev.max(1)
            out = []
            for t in range(len(e)):
                w = e[t]
                if w.sum() <= 0:
                    out.append(0.0)
                    continue
                mx, my = (w * xs).sum() / w.sum(), (w * ys).sum() / w.sum()
                rx, ry = xs - mx, ys - my
                rn = np.hypot(rx, ry) + 1e-6
                proj = (tv[:, 0, None] * rx + tv[:, 1, None] * ry) / rn  # (8, 721)
                out.append(float((dev[t] * proj).sum() / (dev[t].sum() + 1e-9)))
            scores["flyvis_lplc2"].append(float(np.convolve(out, np.ones(5) / 5, "valid").max()))
        print(f"loom {bg} done", flush=True)
    y = np.array(labels)

    def auc(s):
        s = np.array(s)
        pos, neg = s[y], s[~y]
        return float(((pos[:, None] > neg[None, :]).mean() + 0.5 * (pos[:, None] == neg[None, :]).mean()))
    def auc_ci(s, boot=1000):
        s = np.array(s)
        r = np.random.default_rng(0)
        vals = []
        for _ in range(boot):
            i = r.integers(0, len(s), len(s))
            yy_, ss = y[i], s[i]
            if yy_.all() or (~yy_).all():
                continue
            pos, neg = ss[yy_], ss[~yy_]
            vals.append((pos[:, None] > neg[None, :]).mean() + 0.5 * (pos[:, None] == neg[None, :]).mean())
        return [float(np.percentile(vals, 2.5)), float(np.percentile(vals, 97.5))]
    out = {k: {"auc_approach_vs_other": auc(v), "ci95": auc_ci(v), "scores": v} for k, v in scores.items()}
    out["labels"] = labels
    (OUT / "synth_loom.json").write_text(json.dumps(out, indent=1, default=float))


def exp_contrast(args):
    """W3: smallest contrast each detector reports, at three light levels."""
    eye = FlyEye()
    best = json.loads((OUT / "tuned_edges.json").read_text())
    rng = np.random.default_rng(4)
    conts = [0.02, 0.04, 0.08, 0.16, 0.32, 0.64]
    res = {}
    dets = {
        "running_avg": lambda: make_detector("running_avg", DETECT.model_copy(update={"threshold": TUNED["running_avg"]["value"]})),
        "mog2": make_factory("mog2", TUNED["mog2"]["value"]),
        "reichardt": make_factory("reichardt", TUNED["reichardt"]["value"]),
        "reichardt_pooled": variant_factory("reichardt_pooled", best["reichardt_pooled"]["value"], {}),
    }
    for L in (30, 120, 200):
        tex = np.clip(L + rng.normal(0, max(1.0, L * 0.03), (H, W)), 0, 255)
        for c in conts:
            fr = []
            for t in range(60):
                img = tex + rng.normal(0, 1.5, (H, W))
                if t >= 20:
                    x = 40 + 3 * (t - 20)
                    img[100:140, x:x + 40] = L * (1 - c) + rng.normal(0, 1.5, (40, 40))
                fr.append(np.clip(img, 0, 255).astype(np.uint8))
            fr = np.stack(fr)
            for k, f in dets.items():
                d = f()
                hits = sum(d.process(fr[t], t / 25).motion for t in range(60))
                res.setdefault(k, {}).setdefault(L, {})[c] = hits >= 5
            dev = eye.run(fr[None])[0]
            e = np.abs(dev).max(axis=(1, 2))
            res.setdefault("flyvis", {}).setdefault(L, {})[c] = int((e[20:] > best["fly_t4t5"]["value"]).sum()) >= 5
    out = {k: {str(L): min([c for c, ok in v.items() if ok], default=None) for L, v in d.items()} for k, d in res.items()}
    (OUT / "synth_contrast.json").write_text(json.dumps({"min_detected_contrast": out, "raw": {
        k: {str(L): {str(c): bool(o) for c, o in v.items()} for L, v in d.items()} for k, d in res.items()}}, indent=1))
    print(json.dumps(out, indent=1))


def exp_cost(args):
    """E7: CPU time per frame at 240 rows (the only cost we can measure here)."""
    rng = np.random.default_rng(5)
    fr = rng.integers(0, 255, (100, H, W), dtype=np.uint8)
    out = {}
    cfg = DETECT.model_copy(update={"analysis_height": H, "blur_kernel": 1})
    for name, mk in [("running_avg_240", lambda: make_detector("running_avg", cfg)),
                     ("reichardt_240", lambda: ReichardtPlus(cfg, threshold=0.016)),
                     ("estmd_240", lambda: ESTMD()), ("lgmd_120", lambda: LGMD())]:
        d = mk()
        t0 = time.perf_counter()
        for t in range(100):
            d.process(fr[t], t / 25)
        out[name] = 1000 * (time.perf_counter() - t0) / 100
    (OUT / "synth_cost.json").write_text(json.dumps(out, indent=1))
    print(out)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("tune")
    c = sub.add_parser("cdnet")
    c.add_argument("--set", required=True, choices=list(SETS))
    c.add_argument("--boot", type=int, default=1000)
    s = sub.add_parser("synth")
    s.add_argument("--exp", required=True, choices=["small", "loom", "dir", "contrast", "cost"])
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if args.cmd == "tune":
        cmd_tune(args)
    elif args.cmd == "cdnet":
        cmd_cdnet(args)
    else:
        {"small": exp_small, "loom": exp_loom, "dir": exp_dir, "contrast": exp_contrast, "cost": exp_cost}[args.exp](args)


if __name__ == "__main__":
    raise SystemExit(main())

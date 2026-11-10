"""42 pain-point cases: fly detectors vs classic detectors. Protocol: FINDINGS.md "42 pain-point cases".

    python tools/fly42.py run [--workers 6] [--only 1,2,3]
    python tools/fly42.py report            # bench/fly42/report.md
"""

from __future__ import annotations

import argparse
import json
import math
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
import fly_r1 as R1  # noqa: E402
import fly_r2 as R2  # noqa: E402
import fly_r8 as R8  # noqa: E402
from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector.experimental import (LGMD, ReichardtPlus, RunningAvgLocal,  # noqa: E402
                                            StabilisedRunningAvg)
from camwatch.detector.fly import FlyCoherent, FlyHybrid  # noqa: E402
from tune import make_factory  # noqa: E402

OUT = ROOT / "bench" / "fly42"
WALK_GAIN = 0.3  # syn walker contrast; v2 rerun uses 0.6 (FINDINGS.md "Syn rerun (v2)")
W, H = edge8.W, edge8.H
REAL = ["baseline/pedestrians", "baseline/office", "baseline/PETS2006", "shadow/backdoor", "shadow/peopleInShade",
        "thermal/corridor"]
CLASSIC = ["running_avg", "running_avg_local", "mog2"]
FLY = ["reichardt", "fly_hybrid", "fly_coherent", "reichardt_ego"]
SHAKE = {15, 16, 17, 18, 41}
BOOT = 1000

NAMES = {0: "control: plain walkers (added after the run)", 1: "headlight sweep", 2: "tree-shadow dapple", 3: "sun glints", 4: "TV screen", 5: "lamp bands",
         6: "lightning", 7: "street light on/off", 8: "flashlight walker", 9: "day/night IR switch",
         10: "drifting window light", 11: "raindrops on lens", 12: "fog drifting", 13: "insects near lens",
         14: "spider web", 15: "small shake", 16: "strong shake", 17: "slow pan", 18: "handheld",
         19: "autofocus pulses", 20: "glare and dirt", 21: "ceiling fan", 22: "flapping flag", 23: "branch at tripwire",
         24: "busy road", 25: "moving clouds", 26: "walking toward", 27: "walking away", 28: "approach vs pass",
         29: "creeping", 30: "behind fence", 31: "crowd in lane", 32: "two people passing", 33: "pet",
         34: "bird", 35: "thrown ball", 36: "door opens", 37: "car at night", 38: "dropped frames",
         39: "changing fps", 40: "noise-reduction smear", 41: "rolling shutter", 42: "fisheye"}
KIND = {**{i: "real" for i in (2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 14, 19, 20, 22, 38, 39, 40, 41)},
        **{i: "syn" for i in (0, 1, 8, 13, 21, 24, 25, 26, 27, 29, 30, 33, 34, 35, 36, 37, 42)},
        **{i: "las" for i in (15, 16, 17, 18)}, 23: "wire", 31: "wire", 32: "wire", 28: "loom"}
LAS = {15: [f"{p}_SM_{i:02d}" for p in "IO" for i in range(4, 10)],
       16: [f"{p}_SM_{i:02d}" for p in "IO" for i in range(10, 13)],
       17: [f"{p}_SM_{i:02d}" for p in "IO" for i in range(1, 4)],
       18: [f"{p}_MC_0{i}" for p in "IO" for i in (1, 2)]}


def factories(case):
    d = DetectConfig()
    f = {"running_avg": make_factory("running_avg", 45), "running_avg_local": edge8.factory("running_avg_local", 45),
         "mog2": make_factory("mog2", 64), "reichardt": make_factory("reichardt", 0.016),
         "fly_hybrid": lambda: FlyHybrid(d, vote_threshold=0.002), "fly_coherent": lambda: FlyCoherent(d, coherence=0.3),
         "reichardt_ego": lambda: ReichardtPlus(d, threshold=0.016, ego=True)}
    if case in SHAKE:
        f["running_avg_stab"] = lambda: StabilisedRunningAvg(d.model_copy(update={"threshold": 45}))
    return f


def classic_names(case):
    return CLASSIC + (["running_avg_stab"] if case in SHAKE else [])


# ------------------------------------------------------------------ helpers
def smooth_noise(rng, h, w, sigma):
    n = cv2.GaussianBlur(rng.normal(0, 1, (h, w)).astype(np.float32), (0, 0), sigma)
    n -= n.min()
    return n / max(1e-6, n.max())


def soft_disk(h, w, cx, cy, r):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    return np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * r * r)))


_MASKS: dict = {}


def wmask(s=1.0):
    k = round(s, 2)
    if k not in _MASKS:
        _MASKS[k] = edge8.walker_mask(max(3, int(round(14 * s))), max(8, int(round(36 * s))))
    return _MASKS[k]


# ------------------------------------------------------------------ real cases: effects on CDnet clips
def make_effect(case, h, w, rng):
    st = {"prev": None, "mode": 0}
    if case == 2:
        pat = (smooth_noise(rng, h + 20, w + 20, w / 40) > 0.55).astype(np.float32)
        pat = cv2.GaussianBlur(pat, (0, 0), 2)
        region = np.zeros((h, w), np.float32)
        region[:, : w // 2] = 1

        def f(img, ts):
            dx, dy = int(10 + 3 * math.sin(2 * math.pi * ts / 1.7)), int(10 + 2 * math.sin(2 * math.pi * ts / 2.3))
            return img * (1 - 0.35 * pat[dy:dy + h, dx:dx + w] * region)
    elif case == 3:
        spots = [(int(rng.integers(0, w)), int(rng.integers(0, h))) for _ in range(12)]

        def f(img, ts):
            r = np.random.default_rng(int(ts * 1000) + 3)
            for x, y in spots:
                if r.random() < 0.08:
                    cv2.circle(img, (x, y), 3, 255.0, -1)
            return img
    elif case == 4:
        x0, x1, y0, y1 = int(0.6 * w), int(0.8 * w), int(0.15 * h), int(0.35 * h)

        def f(img, ts):
            r = np.random.default_rng(int(ts * 5))  # new picture every 0.2 s
            blk = r.normal(100, 60, (6, 8)).astype(np.float32)
            img[y0:y1, x0:x1] = np.clip(cv2.resize(blk, (x1 - x0, y1 - y0), interpolation=cv2.INTER_NEAREST), 0, 255)
            return img
    elif case == 5:
        yy = np.arange(h, dtype=np.float32)[:, None] / h

        def f(img, ts):
            return img * (1 + 0.12 * np.sin(2 * math.pi * (3 * yy - 2 * ts)))
    elif case == 6:
        def f(img, ts):
            dt = (ts - 5) % 15
            return img * (1 + 1.0 * math.exp(-dt / 0.15)) if ts >= 5 and dt < 0.6 else img
    elif case == 7:
        disk = soft_disk(h, w, 0.3 * w, 0.4 * h, 0.25 * min(h, w))

        def f(img, ts):
            return img * (1 + 0.7 * disk) if int(ts // 20) % 2 == 1 else img
    elif case == 9:
        def f(img, ts):
            if int(ts // 30) % 2 == 1:
                return 255 * (np.clip(img, 0, 255) / 255) ** 0.6 * 0.9
            return img
    elif case == 10:
        xx = np.arange(w, dtype=np.float32)[None, :]
        yy = np.arange(h, dtype=np.float32)[:, None]

        def f(img, ts):
            c = (0.4 * ts * 25) % (w + 200) - 100 + 0.5 * yy
            return img * (1 + 0.4 * np.exp(-((xx - c) / (0.08 * w)) ** 2))
    elif case == 11:
        drops = [[float(rng.integers(0, w)), float(rng.integers(0, h)), float(rng.integers(6, 15)),
                  float(rng.uniform(0.6, 1.5)) if i < 4 else 0.0] for i in range(14)]

        def f(img, ts):
            m = np.zeros((h, w), np.uint8)
            for d in drops:
                d[1] = (d[1] + d[3]) % h
                cv2.circle(m, (int(d[0]), int(d[1])), int(d[2]), 1, -1)
            b = cv2.GaussianBlur(img, (0, 0), 4) * 1.15
            return np.where(m > 0, b, img)
    elif case == 12:
        fog = smooth_noise(rng, h, w, w / 12)

        def f(img, ts):
            a = 0.55 * np.roll(fog, int(0.8 * ts * 25), axis=1)
            return img * (1 - a) + 200 * a
    elif case == 14:
        def f(img, ts):
            lay = np.zeros((h, w), np.float32)
            for i in range(6):
                ang = math.radians(10 + 14 * i + 4 * math.sin(2 * math.pi * 1.2 * ts + i))
                cv2.line(lay, (0, 0), (int(0.45 * w * math.cos(ang)), int(0.45 * w * math.sin(ang))), 1.0, 1)
            return img * (1 - 0.7 * lay) + 220 * 0.7 * lay
    elif case == 19:
        def f(img, ts):
            dt = ts % 10
            s = 3 * math.sin(math.pi * dt / 1.5) if dt < 1.5 else 0
            return cv2.GaussianBlur(img, (0, 0), s) if s > 0.3 else img
    elif case == 20:
        grad = np.linspace(40, 0, h, dtype=np.float32)[:, None]
        smudge = np.zeros((h, w), np.float32)
        for _ in range(3):
            smudge = np.maximum(smudge, soft_disk(h, w, rng.uniform(0, w), rng.uniform(0, h), 0.08 * w))

        def f(img, ts):
            out = img * 0.55 + 90 + grad
            return out * (1 - smudge) + cv2.GaussianBlur(out, (0, 0), 5) * smudge
    elif case == 22:
        x0, x1, y0, y1 = int(0.05 * w), int(0.25 * w), int(0.05 * h), int(0.3 * h)
        yy, xx = np.mgrid[0:y1 - y0, 0:x1 - x0].astype(np.float32)

        def f(img, ts):
            img[y0:y1, x0:x1] = 130 + 50 * np.sin(2 * math.pi * (xx / 12 - 1.5 * ts) + 0.8 * np.sin(2 * math.pi * (yy / 20 + ts)))
            return img
    elif case == 38:
        def f(img, ts):
            r = np.random.default_rng(int(ts * 1000) + 38)
            return None if (ts % 12) < 1.0 or r.random() < 0.2 else img
    elif case == 39:
        def f(img, ts):
            keep = (1, 3, 2)[int(ts // 20) % 3]
            return img if int(round(ts * 25)) % keep == 0 else None
    elif case == 40:
        def f(img, ts):
            r = np.random.default_rng(int(ts * 1000) + 40)
            img = img + r.normal(0, 3, img.shape).astype(np.float32)
            st["prev"] = img if st["prev"] is None else 0.7 * st["prev"] + 0.3 * img
            return st["prev"].copy()
    elif case == 41:
        yy = np.arange(h, dtype=np.float32)[:, None]
        mx = np.tile(np.arange(w, dtype=np.float32), (h, 1))
        my = np.tile(yy, (1, w))

        def f(img, ts):
            dx = 2.5 * np.sin(2 * math.pi * (7 * ts + yy / h))
            return cv2.remap(img, (mx + dx).astype(np.float32), my.astype(np.float32), cv2.INTER_LINEAR,
                             borderMode=cv2.BORDER_REPLICATE)
    else:
        raise KeyError(case)
    return f


def real_frames(case, clip, seed):
    rng = np.random.default_rng(seed)
    d = edge8.DATA / clip
    first = int((d / "temporalROI.txt").read_text().split()[0])
    eff = None
    for ts, img, gt, ev in bench._cdnet_frames(d, 25.0, None):
        if int(round(ts * 25)) + 1 > first + 1500:
            break
        if eff is None:
            eff = make_effect(case, img.shape[0], img.shape[1], rng)
        out = eff(img.astype(np.float32), ts)
        if out is None:
            continue
        yield ts, np.clip(out, 0, 255).astype(np.uint8), gt, ev


# ------------------------------------------------------------------ syn cases
def syn_frames(case, bg, seed, walk_gain=WALK_GAIN, gap=200):
    """Yields (ts, gray, gt, True). Timeline: 4 passes; a pass = target event then an 8 s gap."""
    rng = np.random.default_rng(seed)
    night = case in (1, 8, 13, 37)
    base = bg * 0.2 if night else bg.copy()
    if case == 42:
        k = -0.35
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        nx, ny = (xx - W / 2) / (W / 2), (yy - H / 2) / (H / 2)
        r2 = nx * nx + ny * ny
        fx = ((nx * (1 + k * r2)) * (W / 2) + W / 2).astype(np.float32)
        fy = ((ny * (1 + k * r2)) * (H / 2) + H / 2).astype(np.float32)
    if case == 25:
        cloud = smooth_noise(rng, int(0.35 * H), W * 3, 15)
    t = 0
    st: dict = {}

    def emit(img, gt):
        nonlocal t
        if case == 42:
            img = cv2.remap(img, fx, fy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        out = (t / 25.0, np.clip(img, 0, 255).astype(np.uint8), bool(gt), True)
        t += 1
        return out

    def frame():
        img = base + rng.normal(0, 2.0, base.shape).astype(np.float32)
        if case == 21:  # fan, always on
            ang = t * math.radians(21.6)
            for b in range(4):
                a = ang + b * math.pi / 2
                pts = np.array([[60, 50], [60 + 35 * math.cos(a - 0.2), 50 + 35 * math.sin(a - 0.2)],
                                [60 + 35 * math.cos(a + 0.2), 50 + 35 * math.sin(a + 0.2)]], np.int32)
                m = np.zeros((H, W), np.uint8)
                cv2.fillConvexPoly(m, pts, 1)
                img[m > 0] *= 0.5
        if case == 24:  # cars on the road band, always
            if "cars" not in st:
                st["cars"] = []
            if t % 75 == 0:
                dirn = 1 if rng.random() < 0.5 else -1
                st["cars"].append([-50.0 if dirn > 0 else float(W), dirn * rng.uniform(5, 8)])
            for c in st["cars"]:
                c[0] += c[1]
                x = int(c[0])
                img[20:42, max(0, x):max(0, min(W, x + 50))] *= 0.6
            st["cars"] = [c for c in st["cars"] if -60 < c[0] < W + 10]
        if case == 25:
            top = int(0.35 * H)
            off = int(0.6 * t) % (2 * W)
            img[:top] *= 1 + 0.25 * cloud[:, off:off + W]
        if case == 30:
            pass  # bars drawn after the walker
        return img

    def bars(img):
        for x in range(0, W, 12):
            img[int(0.3 * H):int(0.9 * H), x:x + 4] *= 0.4
        return img

    for p in range(4):
        dirn = 1 if p % 2 == 0 else -1
        # ---------------- target event
        if case in (34, 35, 36, 37):
            n = {34: 30, 35: 36, 36: 150, 37: 110}[case]
            y0 = int(rng.uniform(0.15 * H, 0.45 * H))
            for f in range(n):
                img = frame()
                gt = True
                if case == 34:
                    x = (f * 14) if dirn > 0 else W - f * 14
                    m = np.ones((4, 5), np.float32)
                    gt = edge8.paste(img, m, int(x), int(y0 + 6 * math.sin(f / 3)), -0.5) > 0
                elif case == 35:
                    x, y = (f * 9) if dirn > 0 else W - f * 9, 0.7 * H - 14 * f + 0.45 * f * f
                    m = cv2.circle(np.zeros((9, 9), np.float32), (4, 4), 4, 1.0, -1)
                    gt = edge8.paste(img, m, int(x), int(y), -0.4) > 0
                elif case == 36:
                    if f < 37:  # opens over 1.5 s, stays open 3 s, closes over 1.5 s
                        wd = 40 - 34 * f / 37
                    elif f < 112:
                        wd = 6
                    else:
                        wd = 6 + 34 * (f - 112) / 37
                    wd = max(6, min(40, wd))
                    img[60:200, 230:270] *= 0.4  # dark doorway
                    img[60:200, 230:230 + int(wd)] = np.clip(base[60:200, 230:230 + int(wd)] * 1.3 + 20, 0, 255)
                elif case == 37:
                    x = int(f * 4) if dirn > 0 else int(W - f * 4)
                    y = int(0.6 * H)
                    gt = edge8.paste(img, np.ones((26, 70), np.float32), x, y, 0.6) > 77
                    hx = x + 75 if dirn > 0 else x - 5
                    img += 140 * soft_disk(H, W, hx, y + 15, 25)
                yield emit(img, gt)
        elif case in (26, 27):
            n = 150
            cx = rng.uniform(0.3 * W, 0.7 * W)
            for f in range(n):
                img = frame()
                s = 0.5 + 1.5 * f / n if case == 26 else 2.0 - 1.5 * f / n
                y = (0.3 * H + 0.35 * H * f / n) if case == 26 else (0.65 * H - 0.35 * H * f / n)
                m = wmask(s)
                px = edge8.paste(img, m, int(cx + 0.2 * f - m.shape[1] / 2), int(y - m.shape[0] / 2), -walk_gain)
                yield emit(img, px >= 77)
        else:
            v = 0.1 if case == 29 else 2.0
            m = wmask(1.0)
            mh, mw = m.shape
            lo = 0.45 if case == 24 else 0.3
            y = int(rng.uniform(lo * H, 0.85 * H - mh))
            x0 = -mw if dirn > 0 else W
            n = int((W + mw) / v) + 1
            gain = {1: -0.5, 8: -0.5, 13: 0.8, 37: 0.6}.get(case, -walk_gain if rng.random() < 0.5 else walk_gain)
            if case == 29 and p >= 1:
                break  # one creeping pass per background (128 s)
            for f in range(n):
                img = frame()
                x = int(round(x0 + dirn * v * f))
                px = edge8.paste(img, m, x, y, gain)
                if case == 8:
                    img += 90 * soft_disk(H, W, x + mw / 2 + dirn * 40, y + mh, 12)
                if case == 30:
                    img = bars(img)
                yield emit(img, px >= 77)
        # ---------------- 8 s gap, with the case's nuisance
        for g in range(gap):  # 8 s by default; phase 1 uses 45 s
            img = frame()
            if case == 1 and g < 80:  # headlights sweep through the empty scene
                if g == 0:
                    st["hy"] = rng.uniform(0.3 * H, 0.8 * H)
                img += 120 * np.exp(-(((np.arange(W)[None, :] - (g * 6 - 100)) / 40.0) ** 2
                                      + ((np.arange(H)[:, None] - st["hy"]) / 25.0) ** 2))
            if case == 13:
                if g % 50 == 0:
                    st["bugs"] = [[rng.uniform(0, W), rng.uniform(0, H), rng.uniform(15, 30), int(rng.integers(12, 50))]
                                  for _ in range(int(rng.integers(1, 4)))]
                for b in st.get("bugs", []):
                    if b[3] > 0:
                        b[0] += rng.uniform(-15, 15)
                        b[1] += rng.uniform(-10, 10)
                        b[3] -= 1
                        img += 100 * soft_disk(H, W, b[0], b[1], b[2] / 2)
            if case == 33 and g < 75:
                if g == 0:
                    st["pet"] = [rng.uniform(0, W), 1 if rng.random() < 0.5 else -1]
                if g % 15 == 0 and rng.random() < 0.4:
                    st["pet"][1] *= -1
                st["pet"][0] = float(np.clip(st["pet"][0] + st["pet"][1] * rng.uniform(3, 5), 0, W - 18))
                pm = cv2.ellipse(np.zeros((10, 19), np.float32), (9, 5), (9, 4), 0, 0, 360, 1.0, -1)
                edge8.paste(img, pm, int(st["pet"][0]), int(0.85 * H), -0.35)
            if case == 30:
                img = bars(img)
            yield emit(img, False)


# ------------------------------------------------------------------ las cases
def las_frames(sid):
    for ts, im, gt in R8.seq_frames(sid):
        m, still = R8.objects(gt)
        fg = still | np.logical_or.reduce(list(m.values()))
        yield ts, im, bool(fg.mean() >= 0.001), True


# ------------------------------------------------------------------ detection jobs
def det_job(job):
    cv2.setNumThreads(1)
    case, unit = job["case"], job["unit"]
    facs = factories(case)
    names = list(facs)
    if KIND[case] == "real":
        frames = real_frames(case, unit, 4200 + case)
    elif KIND[case] == "las":
        frames = las_frames(unit)
    else:
        bg = edge8.median_bg(unit)
        frames = syn_frames(case, bg, 4200 + 10 * case + edge8.STATIC_BG.index(unit), job.get("gain", WALK_GAIN))
    rec = RecordConfig(merge_window_seconds=5) if KIND[case] == "syn" else RecordConfig()
    t0 = time.time()
    r = bench.run_clip({"name": unit, "scene": str(case), "fps": 25}, DetectConfig(), rec, StateConfig(), names,
                       factories=facs, frames=frames)
    return {"case": case, "unit": unit, "rows": {k: bench.clip_counts(r, k) for k in names}, "s": time.time() - t0}


# ------------------------------------------------------------------ wire jobs (23, 31, 32)
def wire_job(job):
    cv2.setNumThreads(1)
    case, unit, seed = job["case"], job["unit"], job["seed"]
    rng = np.random.default_rng(seed)
    bg = edge8.median_bg(unit)
    d = DetectConfig()
    sets = R2.r1_sets()
    emd = ReichardtPlus(d, threshold=0.002)
    pres = RunningAvgLocal(d.model_copy(update={"threshold": 30}))
    wires = {k: R1.make_wires(s, m) for k, (_, m, _, s) in sets.items()}
    out = {k: [] for k in sets}
    mask = edge8.walker_mask()
    mh, mw = mask.shape
    st = {"t": 0, "prev": None}
    gts = []

    def overlay(img):
        if case == 23:
            ang = math.radians(12 * math.sin(2 * math.pi * st["t"] / 50))
            x0, y0 = K.X_LINE - 10, K.LANES[0][0] - 25
            cv2.line(img, (x0, y0), (int(x0 + 70 * math.sin(ang + 0.4)), int(y0 + 70 * math.cos(ang + 0.4))),
                     float(np.median(img) * 0.5), 4)
        return img

    def step(img):
        ts = st["t"] / 25.0
        u8 = np.clip(overlay(img), 0, 255).astype(np.uint8)
        emd.process(u8, ts)
        pres.process(u8, ts)
        small = emd.preprocess(u8)
        fb = (None, None)
        if st["prev"] is not None:
            f = cv2.calcOpticalFlowFarneback(st["prev"], small, None, 0.5, 2, 9, 3, 5, 1.1, 0)
            fb = (f[..., 0], f[..., 1])
        st["prev"] = small
        flows = {"reichardt": (emd.last_rh, emd.last_rv), "farneback": fb, "none": (None, None)}
        for k, ws in wires.items():
            for w in ws:
                out[k].extend(w.update(pres.last_fg, *flows[sets[k][2]], ts))
        st["t"] += 1

    def fr():
        return bg + rng.normal(0, 2.0, bg.shape).astype(np.float32)

    for _ in range(75):
        step(fr())
    for _ in range(job["trials"]):
        lane = int(rng.integers(0, 2)) if case == 23 else int(rng.integers(0, 2))
        if case == 23:
            movers = [(lane, 1 if rng.random() < 0.5 else -1, 0, 0)]
        elif case == 31:
            dirs = [1, 1, -1] if rng.random() < 0.5 else [-1, -1, 1]
            rng.shuffle(dirs)
            movers = [(lane, dd, int(rng.integers(0, 40)), i * 3) for i, dd in enumerate(dirs)]
        else:
            d0 = 1 if rng.random() < 0.5 else -1
            movers = [(lane, d0, 0, 0), (lane, -d0, 0, 4)]
        v = 2.5
        n = int((W + mw) / v) + 1
        span = n + max(m[2] for m in movers)
        inz = {i: [] for i in range(len(movers))}
        for f in range(span + 60):
            img = fr()
            for i, (ln, dirn, off, dy) in enumerate(movers):
                ff = f - off
                if 0 <= ff < n:
                    x = int(round((-mw if dirn > 0 else W) + dirn * v * ff))
                    edge8.paste(img, mask, x, K.LANES[ln][0] + 2 + dy, 0.3 if i % 2 == 0 else -0.3)
                    if x < K.X_LINE + 15 and x + mw > K.X_LINE - 15:
                        inz[i].append(st["t"] / 25.0)
            step(img)
        for i, (ln, dirn, _, _) in enumerate(movers):
            if inz[i]:
                gts.append({"wire": f"lane{ln}", "dir": dirn, "t0": inz[i][0], "t1": inz[i][-1]})
    for k, ws in wires.items():
        for w in ws:
            out[k].extend(w.flush(st["t"] / 25.0))
    return {"case": case, "unit": f"{unit}#{seed}", "gts": gts, "out": {k: [c.__dict__ for c in v] for k, v in out.items()}}


# ------------------------------------------------------------------ loom job (28)
def loom_job(job):
    cv2.setNumThreads(1)
    rng = np.random.default_rng(job["seed"])
    bg = edge8.median_bg(job["unit"])
    res = []
    for kind in ("approach", "recede", "pass") * 4:
        lg = LGMD()
        ral = RunningAvgLocal(DetectConfig().model_copy(update={"threshold": 45}))
        mem, area = [], []
        cx = rng.uniform(0.3 * W, 0.7 * W)
        for f in range(150):
            img = bg + rng.normal(0, 2.0, bg.shape).astype(np.float32)
            if f >= 50:
                g = f - 50
                if kind == "pass":
                    s, x, y = 1.0, (g * 2.5) - 20, 0.5 * H
                else:
                    s = 0.5 + 1.5 * g / 100 if kind == "approach" else 2.0 - 1.5 * g / 100
                    x, y = cx, 0.45 * H
                m = wmask(s)
                edge8.paste(img, m, int(x - m.shape[1] / 2), int(y - m.shape[0] / 2), -0.3)
            u8 = np.clip(img, 0, 255).astype(np.uint8)
            mm = lg.process(u8, f / 25)
            ral.process(u8, f / 25)
            if f >= 50:
                mem.append(mm)
                area.append(float((ral.last_fg > 0).sum()) if ral.last_fg is not None else 0.0)
        fly = float(np.mean(mem[-25:]) - np.mean(mem[:25]))
        a = np.array(area)
        classic = float(np.polyfit(np.arange(len(a)), a, 1)[0] / max(1.0, a.mean()))
        res.append({"label": int(kind == "approach"), "kind": kind, "fly": fly, "classic": classic})
    return {"case": 28, "unit": job["unit"], "trials": res}


# ------------------------------------------------------------------ jobs and run
def jobs_for(case):
    k = KIND[case]
    if k == "real":
        return [{"case": case, "unit": c} for c in REAL]
    if k == "syn":
        return [{"case": case, "unit": c} for c in edge8.STATIC_BG]
    if k == "las":
        return [{"case": case, "unit": s} for s in LAS[case]]
    if k == "wire":
        return [{"case": case, "unit": b, "seed": 4300 + 100 * case + 10 * i + j, "trials": 5}
                for i, b in enumerate(edge8.STATIC_BG) for j in range(2)]
    return [{"case": 28, "unit": b, "seed": 4400 + i} for i, b in enumerate(edge8.STATIC_BG)]


def any_job(job):
    k = KIND[job["case"]]
    return wire_job(job) if k == "wire" else loom_job(job) if k == "loom" else det_job(job)


def set_v2(on: bool):
    global OUT
    if on:
        OUT = ROOT / "bench" / "fly42v2"


def cmd_run(args):
    OUT.mkdir(parents=True, exist_ok=True)
    cases = [int(x) for x in args.only.split(",")] if args.only else sorted(NAMES)
    todo = [c for c in cases if args.force or not (OUT / f"case{c:02d}.json").is_file()]
    jobs = [{**j, "gain": 0.6 if args.v2 else WALK_GAIN} for c in todo for j in jobs_for(c)]
    print(f"{len(todo)} cases, {len(jobs)} jobs", flush=True)
    res = K.run_pool(any_job, jobs, args.workers)
    for c in todo:
        (OUT / f"case{c:02d}.json").write_text(json.dumps([r for r in res if r["case"] == c], default=float))
    print(report())


# ------------------------------------------------------------------ verdicts
def pick(rows, names):
    def key(n):
        m = K.pool_rows([r["rows"][n] for r in rows])
        f1 = m["event_f1"] if m["event_f1"] == m["event_f1"] else -1
        return (round(f1, 3), -m["false_alarms_per_hour"], m["frame_f1"])
    return max(names, key=key)


def det_verdict(case, rows):
    fb, cb = pick(rows, FLY), pick(rows, classic_names(case))
    a, b = [r["rows"][fb] for r in rows], [r["rows"][cb] for r in rows]
    fn = lambda x, y: [x["event_f1"] - y["event_f1"], x["false_alarms_per_hour"] - y["false_alarms_per_hour"],  # noqa: E731
                       x["frame_f1"] - y["frame_f1"]]
    P, L, U = K.boot_rows(a, b, fn, boot=BOOT)
    fly_ok = [P[0] >= 0.03 and L[0] > 0, P[1] <= -1.0 and U[1] < 0, P[2] >= 0.03 and L[2] > 0]
    cls_ok = [P[0] <= -0.03 and U[0] < 0, P[1] >= 1.0 and L[1] > 0, P[2] <= -0.03 and U[2] < 0]
    if KIND[case] == "las":
        fly_ok, cls_ok = [fly_ok[2], fly_ok[0], fly_ok[1]], [cls_ok[2], cls_ok[0], cls_ok[1]]
    v = "mixed" if any(fly_ok) and any(cls_ok) else "fly" if any(fly_ok) else "classic" if any(cls_ok) else "tie"
    pa, pb = K.pool_rows(a), K.pool_rows(b)
    return {"case": case, "kind": KIND[case], "fly": fb, "classic": cb, "verdict": v,
            "fly_vals": [pa["event_f1"], pa["false_alarms_per_hour"], pa["frame_f1"]],
            "cls_vals": [pb["event_f1"], pb["false_alarms_per_hour"], pb["frame_f1"]],
            "delta": P.tolist(), "lo": L.tolist(), "hi": U.tolist(), "units": len(rows)}


def wire_verdict(case, rows):
    def acc(rs, m):
        recs = []
        for r in rs:
            recs += K.score_tripwire(r["gts"], r["out"][m])[0]
        return sum(x["correct"] for x in recs) / max(1, len(recs)), len(recs)

    cb = max(("farneback", "centroid"), key=lambda m: acc(rows, m)[0])
    pa, n = acc(rows, "reichardt")
    pb, _ = acc(rows, cb)
    rng = np.random.default_rng(0)
    bs = []
    for _ in range(BOOT):
        pk = [rows[i] for i in rng.integers(0, len(rows), len(rows))]
        bs.append(acc(pk, "reichardt")[0] - acc(pk, cb)[0])
    lo, hi = np.percentile(bs, [2.5, 97.5])
    d = pa - pb
    v = "fly" if d >= 0.03 and lo > 0 else "classic" if d <= -0.03 and hi < 0 else "tie"
    return {"case": case, "kind": "wire", "fly": "reichardt (coherent)", "classic": cb, "verdict": v,
            "fly_vals": [pa], "cls_vals": [pb], "delta": [d], "lo": [lo], "hi": [hi], "units": len(rows), "n": n}


def auc(lab, sc):
    lab, sc = np.asarray(lab), np.asarray(sc)
    pos, neg = sc[lab == 1], sc[lab == 0]
    if not len(pos) or not len(neg):
        return float("nan")
    return float(((pos[:, None] > neg[None, :]).sum() + 0.5 * (pos[:, None] == neg[None, :]).sum()) / (len(pos) * len(neg)))


def loom_verdict(rows):
    tr = [t for r in rows for t in r["trials"]]
    lab = [t["label"] for t in tr]
    fa, ca = auc(lab, [t["fly"] for t in tr]), auc(lab, [t["classic"] for t in tr])
    rng = np.random.default_rng(0)
    bs = []
    for _ in range(BOOT):
        pk = [tr[i] for i in rng.integers(0, len(tr), len(tr))]
        lb = [t["label"] for t in pk]
        bs.append(auc(lb, [t["fly"] for t in pk]) - auc(lb, [t["classic"] for t in pk]))
    lo, hi = np.nanpercentile(bs, [2.5, 97.5])
    d = fa - ca
    v = "fly" if d >= 0.05 and lo > 0 else "classic" if d <= -0.05 and hi < 0 else "tie"
    return {"case": 28, "kind": "loom", "fly": "LGMD", "classic": "area growth", "verdict": v, "fly_vals": [fa],
            "cls_vals": [ca], "delta": [d], "lo": [lo], "hi": [hi], "units": len(tr)}


def report():
    vs = []
    for c in sorted(NAMES):
        p = OUT / f"case{c:02d}.json"
        if not p.is_file():
            continue
        rows = json.loads(p.read_text())
        vs.append(wire_verdict(c, rows) if KIND[c] == "wire" else loom_verdict(rows) if KIND[c] == "loom"
                  else det_verdict(c, rows))
    lines = ["### 42 pain-point cases: best fly vs best classic, fixed settings", "",
             "| # | case | kind | fly best | classic best | fly: event F1 / FA/h / frame F1 | classic | Δ event F1 [95 %] | Δ FA/h [95 %] | Δ frame F1 [95 %] | verdict |",
             "|---|---|---|---|---|---|---|---|---|---|---|"]
    f2 = lambda x: "n/a" if x != x else f"{x:.2f}"  # noqa: E731
    for v in vs:
        if v["kind"] in ("wire", "loom"):
            m = "direction" if v["kind"] == "wire" else "AUC"
            lines.append(f"| {v['case']} | {NAMES[v['case']]} | {v['kind']} | {v['fly']} | {v['classic']} | {m} {v['fly_vals'][0]:.3f} | "
                         f"{v['cls_vals'][0]:.3f} | Δ {m} {v['delta'][0]:+.3f} [{v['lo'][0]:+.3f}, {v['hi'][0]:+.3f}] | | | **{v['verdict']}** |")
        else:
            F, C, P, L, U = v["fly_vals"], v["cls_vals"], v["delta"], v["lo"], v["hi"]
            lines.append(f"| {v['case']} | {NAMES[v['case']]} | {v['kind']} | {v['fly']} | {v['classic']} | "
                         f"{f2(F[0])} / {F[1]:.1f} / {f2(F[2])} | {f2(C[0])} / {C[1]:.1f} / {f2(C[2])} | "
                         f"{P[0]:+.3f} [{L[0]:+.3f}, {U[0]:+.3f}] | {P[1]:+.1f} [{L[1]:+.1f}, {U[1]:+.1f}] | "
                         f"{P[2]:+.3f} [{L[2]:+.3f}, {U[2]:+.3f}] | **{v['verdict']}** |")
    tally = {}
    for v in vs:
        tally[v["verdict"]] = tally.get(v["verdict"], 0) + 1
    lines += ["", "Tally: " + ", ".join(f"{k} {n}" for k, n in sorted(tally.items())) + f" (of {len(vs)} cases)"]
    text = "\n".join(lines)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "report.md").write_text(text, encoding="utf-8")
    (OUT / "verdicts.json").write_text(json.dumps(vs, indent=1, default=float))
    return text


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--workers", type=int, default=6)
    r.add_argument("--only")
    r.add_argument("--force", action="store_true")
    r.add_argument("--v2", action="store_true", help="syn rerun with walker contrast 0.6 -> bench/fly42v2")
    rp = sub.add_parser("report")
    rp.add_argument("--v2", action="store_true")
    args = ap.parse_args()
    set_v2(args.v2)
    if args.cmd == "run":
        cmd_run(args)
    else:
        print(report())


if __name__ == "__main__":
    main()

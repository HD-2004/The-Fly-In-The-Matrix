"""Plan phase 4: looming, fair retest. Protocol: FINDINGS.md "Plan phase 4".

    python tools/fly_p4.py calib [--workers 3]
    python tools/fly_p4.py test  [--workers 3]
    python tools/fly_p4.py real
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

import edge8  # noqa: E402
import fly42 as F  # noqa: E402
import fly_kr as K  # noqa: E402
import fly_r8 as R8  # noqa: E402
from camwatch.config import DetectConfig  # noqa: E402
from camwatch.detector.experimental import LGMD, RunningAvgLocal  # noqa: E402

OUT = ROOT / "bench" / "fly_p4"
W, H = edge8.W, edge8.H
WI = [0.3, 0.6, 0.9, 1.2]
GAIN = 0.6


def scores(frames_iter, wis):
    """frames_iter yields (index, uint8 frame, walker_on). Returns {w_i: fly score} and the classic score."""
    lgs = {w: LGMD(w_i=w) for w in wis}
    ral = RunningAvgLocal(DetectConfig().model_copy(update={"threshold": 45}))
    mem = {w: [] for w in wis}
    area = []
    for f, u8, on in frames_iter:
        out = {w: lg.process(u8, f / 25) for w, lg in lgs.items()}
        ral.process(u8, f / 25)
        if on:
            for w in wis:
                mem[w].append(out[w])
            area.append(float((ral.last_fg > 0).sum()) if ral.last_fg is not None else 0.0)
    fly = {w: float(np.mean(mem[w][-25:]) - np.mean(mem[w][:25])) for w in wis}
    a = np.array(area)
    classic = float(np.polyfit(np.arange(len(a)), a, 1)[0] / max(1.0, a.mean())) if len(a) > 2 else 0.0
    return fly, classic


def trial_frames(bg, kind, rng):
    cx = rng.uniform(0.3 * W, 0.7 * W)
    for f in range(150):
        img = bg + rng.normal(0, 2.0, bg.shape).astype(np.float32)
        on = f >= 50
        if on:
            g = f - 50
            if kind == "pass":
                s, x, y = 1.0, (g * 2.5) - 20, 0.5 * H
            else:
                s = 0.5 + 1.5 * g / 100 if kind == "approach" else 2.0 - 1.5 * g / 100
                x, y = cx, 0.45 * H
            m = F.wmask(s)
            edge8.paste(img, m, int(x - m.shape[1] / 2), int(y - m.shape[0] / 2), -GAIN)
        yield f, np.clip(img, 0, 255).astype(np.uint8), on


def job(j):
    cv2.setNumThreads(1)
    rng = np.random.default_rng(j["seed"])
    bg = edge8.median_bg(j["unit"])
    res = []
    for kind in ("approach", "recede", "pass") * 4:
        fly, classic = scores(trial_frames(bg, kind, rng), WI)
        res.append({"label": int(kind == "approach"), "kind": kind, "fly": fly, "classic": classic})
    return {"unit": j["unit"], "seed": j["seed"], "trials": res}


def auc(lab, sc):
    lab, sc = np.asarray(lab), np.asarray(sc)
    pos, neg = sc[lab == 1], sc[lab == 0]
    return float(((pos[:, None] > neg[None, :]).sum() + 0.5 * (pos[:, None] == neg[None, :]).sum()) / (len(pos) * len(neg)))


def run(seeds, w):
    jobs = [{"unit": edge8.STATIC_BG[i % 6], "seed": s} for i, s in enumerate(seeds)]
    res = K.run_pool(job, jobs, w)
    return json.loads(json.dumps(res, default=float))  # string keys, same as on disk


def fs(t, wi):
    return t["fly"][str(wi)]


def cmd_calib(w):
    res = run(range(7400, 7406), w)
    (OUT / "calib.json").write_text(json.dumps(res, default=float))
    tr = [t for r in res for t in r["trials"]]
    lab = [t["label"] for t in tr]
    a = {wi: auc(lab, [fs(t, wi) for t in tr]) for wi in WI}
    best = max(WI, key=lambda wi: (round(a[wi], 6), wi == 0.6))
    (OUT / "pick.json").write_text(json.dumps({"auc": a, "classic_auc": auc(lab, [t["classic"] for t in tr]), "w_i": best}, indent=1))
    print(json.loads((OUT / "pick.json").read_text()))


def cost(wi):
    cv2.setNumThreads(1)
    frames = K._frames640(300)
    lg = LGMD(w_i=wi)
    ts = []
    for i, f in enumerate(frames):
        s = time.perf_counter()
        lg.process(f, i / 10)
        ts.append(time.perf_counter() - s)
    return 1000 * float(np.mean(ts[20:]))


def cmd_test(w):
    wi = json.loads((OUT / "pick.json").read_text())["w_i"]
    res = run(range(7500, 7512), w)
    (OUT / "test.json").write_text(json.dumps(res, default=float))
    tr = [t for r in res for t in r["trials"]]
    fly = [fs(t, wi) for t in tr]
    cl = [t["classic"] for t in tr]
    lab = [t["label"] for t in tr]
    fa, ca = auc(lab, fly), auc(lab, cl)
    rng = np.random.default_rng(0)
    bs = []
    for _ in range(K.BOOT):
        idx = rng.integers(0, len(tr), len(tr))
        lb = [lab[i] for i in idx]
        if 0 < sum(lb) < len(lb):
            bs.append(auc(lb, [fly[i] for i in idx]) - auc(lb, [cl[i] for i in idx]))
    lo, hi = np.percentile(bs, [2.5, 97.5])
    ms = cost(wi)
    by_kind = {k: (float(np.mean([f for f, t in zip(fly, tr) if t["kind"] == k])),
                   float(np.mean([c for c, t in zip(cl, tr) if t["kind"] == k]))) for k in ("approach", "recede", "pass")}
    ok = {"a": fa - ca >= 0.05 and lo > 0, "b": fa >= 0.75, "c": ms <= 0.5}
    t = (f"### Phase 4 test, w_i = {wi}, {len(tr)} trials\n\nfly AUC {fa:.3f}, classic AUC {ca:.3f}, Δ {fa - ca:+.3f} "
         f"[{lo:+.3f}, {hi:+.3f}]; LGMD {ms:.2f} ms/frame\n\nMean score by kind (fly, classic): "
         + "; ".join(f"{k} {v[0]:+.4f}, {v[1]:+.4f}" for k, v in by_kind.items())
         + "\n\n" + ", ".join(f"({k}) {'ok' if v else 'no'}" for k, v in ok.items())
         + f" → **{'PASS' if all(ok.values()) else 'FAIL'}**")
    (OUT / "report.md").write_text(t, encoding="utf-8")
    print(t)


def cmd_real():
    cv2.setNumThreads(1)
    wi = json.loads((OUT / "pick.json").read_text())["w_i"]
    out = {}
    for sid in ("I_SI_02", "I_SI_01", "I_OC_01", "O_SU_02"):
        def it():
            for i, (ts, im, gt) in enumerate(R8.seq_frames(sid)):
                m, _ = R8.objects(gt)
                on = bool(np.logical_or.reduce(list(m.values())).mean() >= 0.001)
                yield i, im, on
        fly, classic = scores(it(), [wi])
        out[sid] = {"fly": fly[wi], "classic": classic}
        print(sid, out[sid])
    (OUT / "real.json").write_text(json.dumps(out, indent=1))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["calib", "test", "real"])
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"calib": lambda: cmd_calib(a.workers), "test": lambda: cmd_test(a.workers), "real": cmd_real}[a.cmd]()


if __name__ == "__main__":
    main()

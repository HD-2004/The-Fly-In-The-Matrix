"""Plan phase 6: distil the flyvis flow decoder into a CPU student. Protocol: FINDINGS.md "Plan phase 6".

    .venv\\Scripts\\python        tools\\fly_p6.py extract       # training set from the 6 tuning clips
    .venv-flyvis\\Scripts\\python tools\\fly_p6.py train         # MLP on the GPU -> bench/fly_p6/student.npz
    .venv\\Scripts\\python        tools\\fly_p6.py eval [--workers 3]
    .venv\\Scripts\\python        tools\\fly_p6.py report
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

OUT = ROOT / "bench" / "fly_p6"
G = 60  # feature grid
OFFS = (-2, 0, 2)
NF = 12


def eye():
    z = np.load(OUT / "eye.npz")
    c = z["centers"].astype(np.float32)
    s = z["size"].astype(np.float32)
    # (row, col) in the 391x391 eye frame = centre + 195; map to the G x G grid
    rows = (c[:, 0] + (s[0] - 1) / 2) / s[0] * G - 0.5
    cols = (c[:, 1] + (s[1] - 1) / 2) / s[1] * G - 0.5
    mx = np.stack([cols + dx for dy in OFFS for dx in OFFS], 1).astype(np.float32)  # (721, 9)
    my = np.stack([rows + dy for dy in OFFS for dx in OFFS], 1).astype(np.float32)
    return mx, my


class Features:
    """Causal per-frame feature extractor -> (721, 108)."""

    def __init__(self, fps=25.0):
        self.mx, self.my = eye()
        self.a_mean = 1 - math.exp(-1 / (fps * 1.0))
        self.a_del = 1 - math.exp(-1 / (fps * 0.1))
        self.mean = self.dl = None
        self.hist: list[np.ndarray] = []

    def __call__(self, gray: np.ndarray) -> np.ndarray:
        x = cv2.resize(gray, (G, G), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
        if self.mean is None:
            self.mean, self.dl = x.copy(), np.zeros_like(x)
        self.mean += self.a_mean * (x - self.mean)
        s = (x - self.mean) / np.maximum(self.mean, 8 / 255)
        self.dl += self.a_del * (s - self.dl)
        self.hist.append(s)
        self.hist = self.hist[-5:]
        lag = lambda k: self.hist[max(0, len(self.hist) - 1 - k)]  # noqa: E731
        d1, d2, d4 = s - lag(1), s - lag(2), s - lag(4)
        gx = cv2.Sobel(s, cv2.CV_32F, 1, 0, ksize=3) / 8
        gy = cv2.Sobel(s, cv2.CV_32F, 0, 1, ksize=3) / 8
        maps = [s, d1, d2, d4, gx, gy]
        d = self.dl
        for o in (1, 2):
            rh = np.zeros_like(s)
            rv = np.zeros_like(s)
            rh[:, :-o] = d[:, :-o] * s[:, o:] - s[:, :-o] * d[:, o:]
            rv[:-o, :] = d[:-o, :] * s[o:, :] - s[:-o, :] * d[o:, :]
            maps += [rh * 10, rv * 10]
        den = gx * gx + gy * gy + 1e-3
        maps += [-d1 * gx / den * 0.1, -d1 * gy / den * 0.1]
        stack = np.stack(maps, 2)  # (G, G, 12)
        samp = cv2.remap(stack, self.mx, self.my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)  # (721, 9, 12)
        return samp.reshape(721, -1)


def clip_frames(spec):
    import bench

    aug = spec.get("augment")
    for ts, img, gt, ev in bench._cdnet_frames(Path(spec["cdnet"]), float(spec.get("fps", 25)), aug):
        yield ts, bench._augment(img, ts, aug), gt, ev


def specs_all():
    from tune import is_tuning
    out = []
    for s in json.loads((ROOT / "bench" / "cdnet_manifest.json").read_text()):
        s = dict(s)
        s["cdnet"] = str((ROOT / "bench" / s["cdnet"]).resolve())
        s["tuning"] = is_tuning(s)
        out.append(s)
    return out


def teacher(spec):
    import edges
    z = np.load(edges.feat_path(spec))
    return z["flow"].astype(np.float32), z["gated"]


def cmd_extract():
    rng = np.random.default_rng(6000)
    X, Y = [], []
    for s in specs_all():
        if not s["tuning"] or s.get("augment"):
            continue
        flow, gated = teacher(s)
        f = Features()
        for i, (ts, img, _, _) in enumerate(clip_frames(s)):
            x = f(img)
            if i % 3 or i >= len(flow) or gated[i] or not np.any(flow[i]):
                continue
            cols = rng.choice(721, 240, replace=False)
            X.append(x[cols].astype(np.float16))
            Y.append(flow[i][:, cols].T.astype(np.float32))
        print(s["name"], len(X), flush=True)
    X, Y = np.concatenate(X), np.concatenate(Y)
    np.savez_compressed(OUT / "train.npz", X=X, Y=Y)
    print("train set", X.shape, Y.shape)


def cmd_train():
    import torch
    z = np.load(OUT / "train.npz")
    X, Y = z["X"].astype(np.float32), z["Y"]
    mu, sd = X.mean(0), X.std(0) + 1e-6
    ysd = float(Y.std()) + 1e-6
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    Xt = torch.tensor((X - mu) / sd, device=dev)
    Yt = torch.tensor(Y / ysd, device=dev)
    n = len(Xt)
    perm = torch.randperm(n, generator=torch.Generator().manual_seed(0))
    val, tr = perm[: n // 10].to(dev), perm[n // 10:].to(dev)
    torch.manual_seed(0)
    net = torch.nn.Sequential(torch.nn.Linear(X.shape[1], 32), torch.nn.ReLU(), torch.nn.Linear(32, 2)).to(dev)
    opt = torch.optim.Adam(net.parameters(), lr=2e-3)
    for ep in range(30):
        idx = tr[torch.randperm(len(tr), device=dev)]
        for b in range(0, len(idx), 4096):
            j = idx[b:b + 4096]
            loss = torch.mean((net(Xt[j]) - Yt[j]) ** 2)
            opt.zero_grad()
            loss.backward()
            opt.step()
        with torch.no_grad():
            vl = float(torch.mean((net(Xt[val]) - Yt[val]) ** 2))
        if ep % 5 == 4:
            print(f"epoch {ep + 1}: val MSE (target variance 1) {vl:.3f}", flush=True)
    W1, b1 = net[0].weight.detach().cpu().numpy(), net[0].bias.detach().cpu().numpy()
    W2, b2 = net[2].weight.detach().cpu().numpy(), net[2].bias.detach().cpu().numpy()
    np.savez(OUT / "student.npz", mu=mu, sd=sd, ysd=ysd, W1=W1, b1=b1, W2=W2, b2=b2, val_mse=vl)


class Student:
    def __init__(self):
        z = np.load(OUT / "student.npz")
        self.mu, self.sd, self.ysd = z["mu"], z["sd"], float(z["ysd"])
        self.W1, self.b1, self.W2, self.b2 = z["W1"].T.copy(), z["b1"], z["W2"].T.copy(), z["b2"]
        self.f = Features()

    def __call__(self, gray):
        x = (self.f(gray) - self.mu) / self.sd
        h = np.maximum(x @ self.W1 + self.b1, 0)
        return ((h @ self.W2 + self.b2) * self.ysd).T  # (2, 721)


def eval_job(spec):
    cv2.setNumThreads(1)
    import edges
    flow_t, gated = teacher(spec)
    st = Student()
    flow_s = np.zeros_like(flow_t)
    flags, evs, tss = [], [], []
    for i, (ts, img, gt, ev) in enumerate(clip_frames(spec)):
        if i >= len(flow_t):
            break
        flow_s[i] = st(img)
        tss.append(ts)
        flags.append(-1 if gt is None else int(float((gt == 255).mean()) >= 0.001))
        evs.append(int(bool(ev)))
    n = len(tss)
    fps = float(spec.get("fps", 25))
    sig_t = np.linalg.norm(edges.slow_dev(flow_t[:n], fps), axis=1).max(1)
    sig_s = np.linalg.norm(edges.slow_dev(flow_s[:n], fps), axis=1).max(1)
    ok = ~gated[:n]
    r = float(np.corrcoef(sig_t[ok], sig_s[ok])[0, 1]) if ok.sum() > 10 else float("nan")
    a, b = flow_t[:n][ok], flow_s[:n][ok]
    r2 = float(1 - ((a - b) ** 2).sum() / max(1e-9, ((a - a.mean()) ** 2).sum()))
    return {"name": spec["name"], "tuning": spec["tuning"], "r": r, "r2": r2, "sig_t": sig_t.tolist(), "sig_s": sig_s.tolist(),
            "gated": gated[:n].astype(int).tolist(), "flag": flags, "ev": evs, "ts": tss, "fps": fps}


def score(row, key, thr):
    import bench
    import edges
    sig = np.array(row[key])
    g = np.array(row["gated"], bool)
    frames = [(t, None, None if f < 0 else bool(f), bool(e)) for t, f, e in zip(row["ts"], row["flag"], row["ev"])]
    spec = {"name": row["name"], "scene": "p6", "fps": row["fps"]}
    from camwatch.config import DetectConfig, RecordConfig, StateConfig
    r = bench.run_clip(spec, DetectConfig(), RecordConfig(), StateConfig(), ["d"],
                       factories={"d": lambda: edges.Replay(sig, g, thr)}, frames=frames)
    return bench.clip_counts(r, "d")


def cost():
    cv2.setNumThreads(1)
    import fly_kr as K
    fr = K._frames640(300)
    st = Student()
    ts = []
    for f in fr:
        s = time.perf_counter()
        st(f)
        ts.append(time.perf_counter() - s)
    return 1000 * float(np.mean(ts[20:]))


def cmd_eval(w):
    import fly_kr as K
    res = K.run_pool(eval_job, specs_all(), w)
    (OUT / "eval.json").write_text(json.dumps(res))
    (OUT / "cost.json").write_text(json.dumps({"student_ms": cost()}))
    print(report())


def report():
    import edges
    import fly_kr as K
    res = json.loads((OUT / "eval.json").read_text())
    ms = json.loads((OUT / "cost.json").read_text())["student_ms"]
    held = [r for r in res if not r["tuning"]]
    tune = [r for r in res if r["tuning"] and "+" not in r["name"]]
    rs = [r["r"] for r in held if r["r"] == r["r"]]
    med_r = float(np.median(rs))
    L = ["### Phase 6: flyvis flow decoder distilled to CPU", "",
         f"Fidelity on {len(held)} held-out runs: median r {med_r:.3f} (min {min(rs):.3f}, max {max(rs):.3f}); "
         f"median per-column flow R² {np.median([r['r2'] for r in held]):.3f}. Student {ms:.2f} ms/frame."]
    gate = med_r >= 0.7
    if not gate:
        L.append(f"(a) fidelity gate {med_r:.3f} < 0.7 → **FAIL, phase 6 stops**")
    out = {}
    for key in ("sig_t", "sig_s"):
        grid = edges.fly_grid([(np.array(r[key]), np.array([f == 1 for f in r["flag"]])) for r in tune])
        rows = [(thr, K.pool_rows([score(r, key, thr) for r in tune])) for thr in grid]
        thr = edges.pick(rows)
        m = K.pool_rows([score(r, key, thr) for r in held])
        out[key] = (thr, m)
        L.append(f"{'teacher' if key == 'sig_t' else 'student'}: threshold {thr:.4g}; held-out event F1 {m['event_f1']:.3f}, "
                 f"FA/h {m['false_alarms_per_hour']:.1f}, frame F1 {m['frame_f1']:.3f}, o2o F1 {m['o2o_f1']:.3f}")
    t, s = out["sig_t"][1], out["sig_s"][1]
    b = s["event_f1"] >= t["event_f1"] - 0.03 and s["false_alarms_per_hour"] <= t["false_alarms_per_hour"] + 1.0
    c = s["event_f1"] >= 0.984 and s["false_alarms_per_hour"] <= 1.2
    d = ms <= 2.0
    if gate:
        L.append(f"(a) gate {med_r:.3f} ok; (b) vs teacher {'ok' if b else 'no'}; (c) vs running_avg_local "
                 f"(0.984, 1.2/h) {'ok' if c else 'no'}; (d) {ms:.2f} ms {'ok' if d else 'no'} → "
                 f"**{'PASS' if b and d else 'FAIL'}** (worth an option: {'yes' if b and c and d else 'no'})")
    txt = "\n\n".join(L)
    (OUT / "report.md").write_text(txt, encoding="utf-8")
    return txt


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["extract", "train", "eval", "report"])
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"extract": cmd_extract, "train": cmd_train, "eval": lambda: cmd_eval(a.workers), "report": lambda: print(report())}[a.cmd]()


if __name__ == "__main__":
    main()

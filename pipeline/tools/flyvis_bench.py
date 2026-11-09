"""Offline probe: the flyvis connectome model (Lappalainen et al., Nature 2024) as
an event detector, scored with the same code and clips as tools/bench.py.

Runs in its own venv (torch + flyvis are NOT camwatch dependencies):

    python -m venv .venv-flyvis
    .venv-flyvis\\Scripts\\python -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu126
    .venv-flyvis\\Scripts\\python -m pip install flyvis==1.2.0 opencv-python-headless pydantic pyyaml
    set FLYVIS_ROOT_DIR=D:\\...\\pipeline\\data\\flyvis
    .venv-flyvis\\Scripts\\flyvis download-pretrained --skip_large_files
    .venv-flyvis\\Scripts\\python tools\\flyvis_bench.py bench\\cdnet_manifest.json --out bench\\flyvis_results.json

Detector built from the model (no training, pretrained network flow/0000/000):
1. each gray frame -> BoxEye (721 hexagonal photoreceptors, 13x13 px boxes);
2. 25 fps frames held for 4 steps of dt = 10 ms; the network starts from
   `fade_in_state` on the first frame;
3. motion energy per column = max over the 8 T4/T5 types (a..d) of
   |activity - slow running mean (tau 2 s)|;
4. a column is "changed" above the threshold; motion when >= 1 column changed
   (one column = 0.14 % of the field, close to min_area_pct 0.1 %);
5. the same global gate as the other detectors (share of photoreceptors whose
   luminance moved > 30 grey levels from a 1 s running mean > 0.8): no motion,
   network re-faded on the new frame;
6. the same 2-frame debounce, state machine and metrics (bench.run_clip).
The threshold gets the same budget as the other detectors: 6 values, picked on
the tuning clips only (tools/tune.py).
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

T4T5 = ["T4a", "T4b", "T4c", "T4d", "T5a", "T5b", "T5c", "T5d"]
DT = 0.01
GATE_GREY = 30.0
GATE_FRACTION = 0.8
LUM_TAU_S = 1.0
ENERGY_TAU_S = 2.0
FADE_S = 1.0
CHUNK_FRAMES = 25


def _patch_datamate_for_windows() -> None:
    """datamate (flyvis's storage layer) unlinks an HDF5 file it still holds open
    when the dtype check fails; Windows refuses (WinError 32). Close it first."""
    import datamate.io as dio
    import h5py as h5

    def _write_h5(path, val):
        val = np.asarray(val)
        f = None
        try:
            f = h5.File(path, libver="latest", mode="w")
            if f["data"].dtype != val.dtype:
                raise ValueError()
            f["data"][...] = val
            f.swmr_mode = True
        except Exception:
            if f is not None:
                try:
                    f.close()
                except Exception:
                    pass
            path.parent.mkdir(parents=True, exist_ok=True)
            if path.is_dir():
                path.rmdir()
            elif path.exists():
                path.unlink()
            f = h5.File(path, libver="latest", mode="w")
            f["data"] = val
            f.swmr_mode = True
        f.close()

    dio._write_h5 = _write_h5
    import datamate.directory as ddir

    if hasattr(ddir, "_write_h5"):
        ddir._write_h5 = _write_h5


class FlyvisModel:
    def __init__(self, model: str = "flow/0000/000"):
        _patch_datamate_for_windows()
        import flyvis
        import torch
        from flyvis.datasets.rendering import BoxEye

        self.torch, self.flyvis = torch, flyvis
        self.device = flyvis.device
        self.net = flyvis.NetworkView(flyvis.results_dir / model).init_network()
        types = np.array([t.decode() if isinstance(t, bytes) else str(t) for t in self.net.connectome.nodes.type[:]])
        self.idx = torch.tensor(np.flatnonzero(np.isin(types, T4T5)), device=self.device)
        self.n_types = len(T4T5)
        self.eye = BoxEye()

    def render(self, grays: list[np.ndarray]):
        # BoxEye only resizes frames SMALLER than its 391x391 lattice; larger frames are
        # sampled in the central 391x391 crop only. Resize every frame so the eye sees the
        # whole field (bug found 2026-11-09; earlier runs on >391 px clips saw a crop).
        s = [int(v) for v in self.eye.min_frame_size.tolist()]
        g = [cv2.resize(x, (s[1], s[0]), interpolation=cv2.INTER_AREA) for x in grays]
        t = self.torch.tensor(np.stack(g)[None].astype(np.float32) / 255.0, device=self.device)
        return self.eye(t)  # (1, n, 1, 721)

    def fade_in(self, frame_hex):
        with self.torch.no_grad():
            return self.net.fade_in_state(FADE_S, DT, frame_hex)

    def step(self, movie_hex, state, substeps: int):
        """Simulate frames (1, n, 1, 721), each held `substeps` x dt. Returns
        (T4/T5 activity at the last substep of each frame, (n, 8, 721)), new state."""
        from flyvis.network.network import simulation

        torch = self.torch
        x = movie_hex.repeat_interleave(substeps, dim=1)
        with torch.no_grad(), simulation(self.net):
            self.net.stimulus.zero(1, x.shape[1])
            self.net.stimulus.add_input(x)
            states = self.net.forward(self.net.stimulus(), DT, state, as_states=True)
        acts = torch.stack([states[i].nodes.activity[0, self.idx] for i in range(substeps - 1, len(states), substeps)])
        n = acts.shape[0]
        # node order is grouped by type in the connectome; reshape to (frames, 8, 721)
        return acts.reshape(n, self.n_types, -1), states[-1]


def simulate_clip(model: FlyvisModel, frames: list, fps: float) -> dict:
    """Per frame: energy (n, 721) float16, gated (n,) bool. Plus timing."""
    torch = model.torch
    substeps = max(1, round(1.0 / (fps * DT)))
    n = len(frames)
    energy = np.zeros((n, 721), np.float16)
    gated = np.zeros(n, bool)
    a_lum = 1.0 - math.exp(-1.0 / (fps * LUM_TAU_S))
    a_en = 1.0 - math.exp(-1.0 / (fps * ENERGY_TAU_S))
    t_compute = 0.0
    state = None
    lum_mean = None
    act_mean = None
    i = 0
    while i < n:
        chunk = [f[1] for f in frames[i:i + CHUNK_FRAMES]]
        t0 = time.perf_counter()
        hexes = model.render(chunk)  # (1, m, 1, 721)
        if state is None:
            state = model.fade_in(hexes[:, 0])  # (1, 1, 721)
            lum_mean = hexes[0, 0, 0].clone()
        # global gate is decided frame by frame; split the chunk at a gate
        lum = hexes[0, :, 0]  # (m, 721)
        m = lum.shape[0]
        j = 0
        while j < m:
            # run until (and including) the first gated frame
            k = j
            gate_at = None
            lm = lum_mean
            while k < m:
                frac = float(((lum[k] - lm).abs() * 255.0 > GATE_GREY).float().mean())
                if frac > GATE_FRACTION:
                    gate_at = k
                    break
                lm = lm + a_lum * (lum[k] - lm)
                k += 1
            end = gate_at if gate_at is not None else m
            if end > j:
                acts, state = model.step(hexes[:, j:end], state, substeps)
                for r in range(end - j):
                    a = acts[r]
                    if act_mean is None:
                        act_mean = a.clone()
                    e = (a - act_mean).abs().amax(dim=0)
                    act_mean = act_mean + a_en * (a - act_mean)
                    energy[i + j + r] = e.float().cpu().numpy().astype(np.float16)
                lum_mean = lm
            if gate_at is not None:
                gated[i + gate_at] = True
                state = model.fade_in(hexes[:, gate_at])
                lum_mean = lum[gate_at].clone()
                act_mean = None
                end = gate_at + 1
            j = end
        if model.device.type == "cuda":
            torch.cuda.synchronize()
        t_compute += time.perf_counter() - t0
        i += CHUNK_FRAMES
    return {"energy": energy, "gated": gated, "compute_s": t_compute, "frames": n}


class ReplayDetector:
    """Plays back precomputed flyvis decisions through bench.run_clip."""

    def __init__(self, energy: np.ndarray, gated: np.ndarray, threshold: float, min_consecutive: int = 2):
        self.energy, self.gated, self.thr, self.minc = energy, gated, threshold, min_consecutive
        self.i = 0
        self.consec = 0

    def process(self, gray, ts):
        from camwatch.detector.base import Detection

        i = self.i
        self.i += 1
        if i == 0 or self.gated[i]:
            self.consec = 0
            return Detection(ts, False, 0.0, gated=True)
        changed = self.energy[i].astype(np.float32) > self.thr
        score = float(changed.mean())
        self.consec = self.consec + 1 if changed.any() else 0
        return Detection(ts, self.consec >= self.minc, score)


def main() -> int:
    import bench
    from camwatch.config import DetectConfig, RecordConfig, StateConfig
    from tune import is_tuning

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("manifest")
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", default=str(ROOT / "data" / "flyvis_cache"))
    ap.add_argument("--boot", type=int, default=1000)
    ap.add_argument("--limit-frames", type=int, default=0, help="only the first N frames per clip (timing runs)")
    args = ap.parse_args()
    base = Path(args.manifest).resolve().parent
    specs = json.loads(Path(args.manifest).read_text())
    for s in specs:
        if not Path(s["cdnet"]).is_absolute():
            s["cdnet"] = str(base / s["cdnet"])
    cache = Path(args.cache)
    cache.mkdir(parents=True, exist_ok=True)
    model = FlyvisModel()
    print(f"flyvis device: {model.device}", file=sys.stderr)
    sims = {}
    total_s = total_f = 0

    def clip_frames(s):  # one clip in memory at a time (all 35 clips do not fit in RAM)
        frames = bench.load_frames(s)
        return frames[:args.limit_frames] if args.limit_frames else frames

    for s in specs:
        cached = sorted(cache.glob(s["name"].replace("/", "__") + "_*.npz"))
        if cached and not args.limit_frames:
            z = np.load(cached[0])
            sim = {"energy": z["energy"], "gated": z["gated"], "compute_s": float(z["compute_s"]),
                   "frames": len(z["gated"])}
        else:
            frames = clip_frames(s)
            # bench.run_clip applies the light-switch augmentation itself; the simulation must see it too
            sim_frames = [(ts, bench._augment(img, ts, s.get("augment")), None, ev) for ts, img, _, ev in frames]
            del frames
            t0 = time.time()
            sim = simulate_clip(model, sim_frames, float(s.get("fps", 25)))
            del sim_frames
            key = cache / (s["name"].replace("/", "__") + f"_{sim['frames']}.npz")
            np.savez_compressed(key, energy=sim["energy"], gated=sim["gated"], compute_s=sim["compute_s"])
            print(f"{s['name']:34s} {sim['frames']:5d} fr {1000 * sim['compute_s'] / sim['frames']:6.1f} ms/frame "
                  f"gated={int(sim['gated'].sum())} ({time.time() - t0:.0f} s)", file=sys.stderr, flush=True)
        sims[s["name"]] = sim
        total_s += sim["compute_s"]
        total_f += sim["frames"]
    ms_per_frame = 1000 * total_s / total_f

    detect, record, state = DetectConfig(), RecordConfig(), StateConfig()

    def run(specs_subset, thr):
        out = []
        for s in specs_subset:
            sim = sims[s["name"]]
            r = bench.run_clip(s, detect, record, state, ["flyvis"],
                               factories={"flyvis": lambda sim=sim: ReplayDetector(sim["energy"], sim["gated"], thr)},
                               frames=None)  # streamed from disk: big clips do not fit in RAM
            r.cpu_s["flyvis"] = sim["compute_s"] * r.frames / max(1, sim["frames"])
            out.append(r)
        return out

    tuning = [s for s in specs if is_tuning(s) and "augment" not in s]
    held = [s for s in specs if not is_tuning(s)]
    # grid anchored on the tuning clips' quiet frames (99th percentile of energy where GT has no motion)
    quiet = []
    for s in tuning:
        e = sims[s["name"]]["energy"].astype(np.float32).max(axis=1)
        fl = [bool(gt is not None and ev and float((gt == 255).mean()) >= detect.min_area_pct / 100)
              for _, _, gt, ev in bench._cdnet_frames(Path(s["cdnet"]), float(s.get("fps", 25)), None)]
        quiet.append(e[~np.array(fl)])
    anchor = float(np.percentile(np.concatenate(quiet), 99)) or 1e-3
    # First try was anchor x (0.5 .. 16): only the lowest value detected anything (F1 0.92 at 0.5x,
    # 0.56 at 1x, none above), so the 6 values now sit at and below the anchor.
    grid = [anchor * k for k in (1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1)]
    rows = []
    for thr in grid:
        m = bench.pooled([bench.clip_counts(r, "flyvis") for r in run(tuning, thr)])
        rows.append((thr, m))
        print(f"tune thr={thr:.5f} event_f1={m['event_f1']:.3f} fa/h={m['false_alarms_per_hour']:.1f} "
              f"frame_f1={m['frame_f1']:.3f}", file=sys.stderr)
    nz = lambda v: -1.0 if v != v else v  # noqa: E731  (nan = no predictions = worst)
    best_thr, _ = max(rows, key=lambda tm: (round(nz(tm[1]["event_f1"]), 3), -tm[1]["false_alarms_per_hour"],
                                            nz(tm[1]["frame_f1"])))
    results = run(held, best_thr)
    table, summary = bench.report(results, ["flyvis"], args.boot)
    print(table)
    Path(args.out).write_text(json.dumps({
        "model": "flow/0000/000", "device": str(model.device), "ms_per_frame_all_clips": ms_per_frame,
        "grid": grid, "tuning": [{"thr": t, **m} for t, m in rows], "best_threshold": best_thr,
        "summary": summary,
        "clips": [{"name": r.name, "scene": r.scene, "gt_events": r.gt_events, "pred": r.pred} for r in results],
    }, indent=1, default=float))
    print(f"\nflyvis compute {ms_per_frame:.1f} ms/frame on {model.device} ({total_f} frames)")
    return 0


if __name__ == "__main__":
    os.environ.setdefault("FLYVIS_ROOT_DIR", str(ROOT / "data" / "flyvis"))
    raise SystemExit(main())

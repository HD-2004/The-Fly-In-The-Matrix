"""flyvis feature cache for the fly-edge study. Runs in .venv-flyvis.

For every frame it stores several readouts of ONE simulation, so readouts can be
compared on identical network activity:

  t4t5      (721) max over T4a-d/T5a-d of |activity - slow mean|     (baseline readout)
  rec       (721) |receptor luminance - slow mean|                   (receptors-only control,
                                                                      arXiv 2609.24565)
  other     ()    max over all NON-T4/T5 cells of |activity - mean|  (T4/T5-silenced readout)
  flow      (2,721) pretrained flyvis optic-flow decoder output      (task readout, Nature 2024)
  types     (8)   mean rectified deviation per T4/T5 type            (direction population code)
  gated     ()    luminance global gate fired on this frame

    .venv-flyvis\\Scripts\\python tools\\fly_features.py MANIFEST.json [--substeps N] [--cap-hold-s 1.0]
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

import flyvis_bench as fb  # noqa: E402

CACHE = ROOT / "data" / "fly_features"


class Features(fb.FlyvisModel):
    def __init__(self):
        super().__init__()
        import flyvis

        nv = flyvis.NetworkView(flyvis.results_dir / "flow/0000/000")
        nv.init_network(network=self.net)
        self.decoder = nv.init_decoder()["flow"].eval()
        torch = self.torch
        n = self.net.connectome.nodes.type[:].shape[0]
        mask = torch.ones(n, dtype=torch.bool, device=self.device)
        mask[self.idx] = False
        self.other_idx = torch.nonzero(mask).squeeze(1)

    def step_all(self, movie_hex, state, substeps):
        from flyvis.network.network import simulation

        torch = self.torch
        per = max(1, 200 // substeps)  # keep <= ~200 stored states per call (8 GB GPU)
        acts = []
        for f0 in range(0, movie_hex.shape[1], per):
            x = movie_hex[:, f0:f0 + per].repeat_interleave(substeps, dim=1)
            with torch.no_grad(), simulation(self.net):
                self.net.stimulus.zero(1, x.shape[1])
                self.net.stimulus.add_input(x)
                states = self.net.forward(self.net.stimulus(), fb.DT, state, as_states=True)
            acts.append(torch.stack([states[i].nodes.activity[0] for i in range(substeps - 1, len(states), substeps)]))
            state = states[-1]
            del states
        return torch.cat(acts), state  # (n, cells)


def simulate(model: Features, frames, fps: float, substeps: int) -> dict:
    torch = model.torch
    n = len(frames)
    out = {k: np.zeros(s, np.float16) for k, s in
           [("t4t5", (n, 721)), ("rec", (n, 721)), ("flow", (n, 2, 721)), ("types", (n, 8))]}
    out["other"] = np.zeros(n, np.float32)
    out["gated"] = np.zeros(n, bool)
    a_lum = 1 - math.exp(-1 / (fps * fb.LUM_TAU_S))
    a_en = 1 - math.exp(-1 / (fps * fb.ENERGY_TAU_S))
    a_rec = 1 - math.exp(-1 / (fps * 1.0))
    state = lum_mean = act_mean = rec_mean = None
    t_compute = 0.0
    for i in range(0, n, fb.CHUNK_FRAMES):
        t0 = time.perf_counter()
        hexes = model.render([f[1] for f in frames[i:i + fb.CHUNK_FRAMES]])
        lum = hexes[0, :, 0]
        if state is None:
            state = model.fade_in(hexes[:, 0])
            lum_mean = lum[0].clone()
            rec_mean = lum[0].clone()
        j, m = 0, lum.shape[0]
        while j < m:
            k, gate_at, lm = j, None, lum_mean
            while k < m:
                if float(((lum[k] - lm).abs() * 255 > fb.GATE_GREY).float().mean()) > fb.GATE_FRACTION:
                    gate_at = k
                    break
                lm = lm + a_lum * (lum[k] - lm)
                k += 1
            end = gate_at if gate_at is not None else m
            if end > j:
                act, state = model.step_all(hexes[:, j:end], state, substeps)
                with torch.no_grad():
                    flow = model.decoder(act[None])[0]  # (r, 2, 721)
                t45 = act[:, model.idx].reshape(act.shape[0], 8, -1)
                oth = act[:, model.other_idx]
                for r in range(end - j):
                    if act_mean is None:
                        act_mean = (t45[r].clone(), oth[r].clone())
                    d45 = t45[r] - act_mean[0]
                    out["t4t5"][i + j + r] = d45.abs().amax(0).cpu().numpy()
                    out["types"][i + j + r] = d45.clamp(min=0).mean(1).cpu().numpy()
                    out["other"][i + j + r] = float((oth[r] - act_mean[1]).abs().max())
                    act_mean = (act_mean[0] + a_en * (t45[r] - act_mean[0]),
                                act_mean[1] + a_en * (oth[r] - act_mean[1]))
                    out["rec"][i + j + r] = (lum[j + r] - rec_mean).abs().cpu().numpy()
                    rec_mean = rec_mean + a_rec * (lum[j + r] - rec_mean)
                    out["flow"][i + j + r] = flow[r].cpu().numpy()
                lum_mean = lm
            if gate_at is not None:
                out["gated"][i + gate_at] = True
                state = model.fade_in(hexes[:, gate_at])
                lum_mean = lum[gate_at].clone()
                rec_mean = lum[gate_at].clone()
                act_mean = None
                end = gate_at + 1
            j = end
        if model.device.type == "cuda":
            torch.cuda.synchronize()
        t_compute += time.perf_counter() - t0
    out["compute_s"] = np.float64(t_compute)
    return out


def cache_key(spec: dict, substeps: int) -> Path:
    return CACHE / (spec["name"].replace("/", "__").replace("+", "_") + (f"__{spec['augment']}" if spec.get("augment") else "")
                    + f"__s{substeps}.npz")


def substeps_for(spec: dict, override: int | None, cap_hold_s: float) -> int:
    if override:
        return override
    fps = float(spec.get("fps", 25))
    return max(1, round(min(1 / fps, cap_hold_s) / fb.DT))


def main() -> int:
    import bench

    ap = argparse.ArgumentParser()
    ap.add_argument("manifest")
    ap.add_argument("--substeps", type=int, default=0)
    ap.add_argument("--cap-hold-s", type=float, default=1.0)
    args = ap.parse_args()
    base = Path(args.manifest).resolve().parent
    specs = json.loads(Path(args.manifest).read_text())
    CACHE.mkdir(parents=True, exist_ok=True)
    model = None
    for s in specs:
        if not Path(s["cdnet"]).is_absolute():
            s["cdnet"] = str((base / s["cdnet"]).resolve())
        sub = substeps_for(s, args.substeps or None, args.cap_hold_s)
        key = cache_key(s, sub)
        if key.is_file():
            continue
        model = model or Features()
        size = [int(v) for v in model.eye.min_frame_size.tolist()]
        # stream the clip and keep only eye-sized frames (a 7000-frame 720x480 clip with GT
        # does not fit in RAM otherwise)
        frames = [(ts, cv2.resize(bench._augment(img, ts, s.get("augment")), (size[1], size[0]),
                                  interpolation=cv2.INTER_AREA), None, ev)
                  for ts, img, _, ev in bench._cdnet_frames(Path(s["cdnet"]), float(s.get("fps", 25)), None)]
        t0 = time.time()
        out = simulate(model, frames, float(s.get("fps", 25)), sub)
        np.savez_compressed(key, **out)
        print(f"{s['name']:36s} {s.get('augment') or '':16s} {len(frames):5d} fr sub={sub:3d} "
              f"{1000 * float(out['compute_s']) / len(frames):6.1f} ms/fr ({time.time() - t0:.0f} s)", flush=True)
        del frames, out
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

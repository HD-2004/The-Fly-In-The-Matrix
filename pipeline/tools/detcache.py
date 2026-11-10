"""Detector-output cache (PLAN.md 0.3): run each detector once per clip, save what the state machine
needs, and rescore later with any RecordConfig / StateConfig without rerunning the detector.

    data = record(frames, factories)            # frames: iterable of (ts, img, gt_flag_or_mask, evaluated)
    save(path, data); data = load(path)
    counts = rescore(data, name, spec, record_cfg, state_cfg)   # == bench.clip_counts of a full run

Only motion, score and gated are kept per frame (boxes are not used by the state machine or the scores).
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

import bench
from camwatch.config import DetectConfig, RecordConfig, StateConfig
from camwatch.detector.base import Detection

CACHE = Path(__file__).resolve().parents[1] / "bench" / "cache"


def record(frames, factories: dict, min_gt_pct: float = 0.1) -> dict:
    dets = {n: f() for n, f in factories.items()}
    ts_l, flag_l, ev_l = [], [], []
    out = {n: {"motion": [], "score": [], "gated": []} for n in dets}
    for ts, img, gt, ev in frames:
        if gt is None or isinstance(gt, (bool, np.bool_)):
            flag = gt
        else:
            flag = bool(float((gt == 255).mean()) >= min_gt_pct / 100.0)
        ts_l.append(float(ts))
        flag_l.append(-1 if flag is None else int(flag))
        ev_l.append(int(bool(ev)))
        for n, d in dets.items():
            r = d.process(img, ts)
            o = out[n]
            o["motion"].append(int(r.motion))
            o["score"].append(float(r.score))
            o["gated"].append(int(r.gated))
    return {"ts": ts_l, "flag": flag_l, "ev": ev_l, "dets": out}


def save(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    arrays = {"ts": np.array(data["ts"]), "flag": np.array(data["flag"], np.int8), "ev": np.array(data["ev"], np.int8)}
    for n, o in data["dets"].items():
        for k, v in o.items():
            arrays[f"{n}::{k}"] = np.array(v, np.float32 if k == "score" else np.int8)
    np.savez_compressed(path, **arrays)
    path.with_suffix(".json").write_text(json.dumps({"names": list(data["dets"])}))


def load(path: Path) -> dict:
    z = np.load(path if str(path).endswith(".npz") else path.with_suffix(".npz"))
    names = json.loads(Path(str(path).replace(".npz", "") + ".json").read_text())["names"]
    return {"ts": z["ts"].tolist(), "flag": z["flag"].tolist(), "ev": z["ev"].tolist(),
            "dets": {n: {k: z[f"{n}::{k}"].tolist() for k in ("motion", "score", "gated")} for n in names}}


class _Replay:
    def __init__(self, o):
        self.o, self.i = o, 0

    def process(self, img, ts):
        i = self.i
        self.i += 1
        return Detection(ts, bool(self.o["motion"][i]), float(self.o["score"][i]), [], bool(self.o["gated"][i]))


def rescore(data: dict, name: str, spec: dict, record_cfg: RecordConfig | None = None,
            state_cfg: StateConfig | None = None) -> dict:
    frames = [(t, None, None if f < 0 else bool(f), bool(e)) for t, f, e in zip(data["ts"], data["flag"], data["ev"])]
    o = data["dets"][name]
    r = bench.run_clip(spec, DetectConfig(), record_cfg or RecordConfig(), state_cfg or StateConfig(), [name],
                       factories={name: lambda: _Replay(o)}, frames=frames)
    return bench.clip_counts(r, name)

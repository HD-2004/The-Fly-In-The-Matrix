"""Detector comparison on labeled clips.

    python tools/bench.py manifest.json [--out results.json] [--boot 1000]

Manifest: a JSON list of clips. Each clip is one of
  {"name", "scene", "cdnet": "<CDnet video folder>", "fps": 25}
      frames from input/in*.jpg, ground truth from groundtruth/gt*.png
      (255 = motion), evaluated inside temporalROI.txt;
  {"name", "scene", "video": "<file>", "events": [[start_s, end_s], ...]}
      a recorded clip with hand-labeled event intervals.
Optional per clip: "augment": "light_switch" multiplies brightness by 0.4 in
alternating 20 s blocks (real footage, synthetic lighting change, GT unchanged).

All four detectors see the same decoded frame in one pass. Metrics per detector:
* event precision / recall / F1: predicted events (state machine output) vs
  ground-truth events; a pair matches when the intervals overlap within 1 s;
* false alarms per camera-hour: unmatched predicted events / evaluated hours;
* latency: first motion frame minus ground-truth event start, matched events;
* frame precision / recall / F1 of the debounced motion flag;
* CPU per stream: detector process time per frame x fps, % of one core.
95 % confidence intervals: bootstrap over clips (resample clips with replacement).
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from camwatch.config import DetectConfig, RecordConfig, StateConfig  # noqa: E402
from camwatch.detector import DETECTORS, make_detector  # noqa: E402
from camwatch.state import CameraStateMachine  # noqa: E402

MATCH_TOL_S = 1.0
GT_MERGE_GAP_S = 1.0
GT_MIN_EVENT_S = 0.3


@dataclass
class ClipResult:
    name: str
    scene: str
    seconds: float
    gt_events: list[tuple[float, float]]
    pred: dict[str, list[tuple[float, float]]] = field(default_factory=dict)
    first_motion: dict[str, list[float]] = field(default_factory=dict)  # motion frame times
    frame_tp: dict[str, int] = field(default_factory=dict)
    frame_fp: dict[str, int] = field(default_factory=dict)
    frame_fn: dict[str, int] = field(default_factory=dict)
    cpu_s: dict[str, float] = field(default_factory=dict)
    frames: int = 0
    fps: float = 25.0


def intervals(ts: list[float], flags: list[bool], gap: float, min_len: float) -> list[tuple[float, float]]:
    out: list[list[float]] = []
    for t, f in zip(ts, flags):
        if not f:
            continue
        if out and t - out[-1][1] <= gap:
            out[-1][1] = t
        else:
            out.append([t, t])
    return [(a, b) for a, b in out if b - a >= min_len]


def overlaps(a: tuple[float, float], b: tuple[float, float], tol: float = MATCH_TOL_S) -> bool:
    return a[0] - tol <= b[1] and b[0] - tol <= a[1]


def _cdnet_frames(folder: Path, fps: float, augment: str | None):
    roi = (folder / "temporalROI.txt").read_text().split()
    first, last = int(roi[0]), int(roi[1])
    for i in range(1, last + 1):
        img = cv2.imread(str(folder / "input" / f"in{i:06d}.jpg"), cv2.IMREAD_GRAYSCALE)
        if img is None:
            break
        gt = None
        if i >= first:
            g = cv2.imread(str(folder / "groundtruth" / f"gt{i:06d}.png"), cv2.IMREAD_GRAYSCALE)
            gt = g
        yield (i - 1) / fps, img, gt, i >= first


def _video_frames(path: Path, events: list[list[float]]):
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    i = 0
    while True:
        ok, img = cap.read()
        if not ok:
            break
        ts = i / fps
        flag = any(a <= ts <= b for a, b in events)
        yield ts, cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), flag, True
        i += 1
    cap.release()


def _augment(img: np.ndarray, ts: float, kind: str | None) -> np.ndarray:
    """`kind` may list several, e.g. "noise12,jpeg15". Noise is seeded by the frame time."""
    for k in (kind or "").split(","):
        if k == "light_switch" and int(ts // 20) % 2 == 1:
            img = cv2.convertScaleAbs(img, alpha=0.4)
        elif k.startswith("noise"):
            rng = np.random.default_rng(int(ts * 1000))
            img = np.clip(img.astype(np.float32) + rng.normal(0, float(k[5:]), img.shape), 0, 255).astype(np.uint8)
        elif k.startswith("jpeg"):
            ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, int(k[4:])])
            img = cv2.imdecode(buf, cv2.IMREAD_GRAYSCALE)
        elif k.startswith("dim"):  # darker scene: brightness x pct/100, 8-bit quantisation kept
            img = cv2.convertScaleAbs(img, alpha=float(k[3:]) / 100.0)
        elif k.startswith("lowcon"):  # haze / fog: contrast x pct/100 around mid-grey
            img = np.clip(128 + (img.astype(np.float32) - 128) * float(k[6:]) / 100.0, 0, 255).astype(np.uint8)
        elif k == "ramp":  # slow sun / cloud drift: +-35 % brightness over a 40 s cycle
            img = np.clip(img.astype(np.float32) * (1 + 0.35 * np.sin(2 * np.pi * ts / 40.0)), 0, 255).astype(np.uint8)
        elif k.startswith("flicker"):  # mains-light flicker: random +-pct % gain per frame
            g = 1 + np.random.default_rng(int(ts * 1000) + 7).uniform(-1, 1) * float(k[7:]) / 100.0
            img = np.clip(img.astype(np.float32) * g, 0, 255).astype(np.uint8)
        elif k.startswith("shake"):  # camera shake: random whole-pixel shift up to +-N px per frame
            n = int(k[5:])
            dx, dy = np.random.default_rng(int(ts * 1000) + 11).integers(-n, n + 1, 2)
            m = np.float32([[1, 0, dx], [0, 1, dy]])
            img = cv2.warpAffine(img, m, (img.shape[1], img.shape[0]), borderMode=cv2.BORDER_REPLICATE)
        elif k == "cloudshadow":  # soft dark patch (35 %) drifting across the whole scene
            h, w = img.shape
            cx = (ts * 18.0) % (w + 240) - 120
            xx = np.arange(w, dtype=np.float32)[None, :]
            yy = np.arange(h, dtype=np.float32)[:, None]
            blob = np.exp(-(((xx - cx) / (0.28 * w)) ** 2 + ((yy - 0.5 * h) / (0.6 * h)) ** 2))
            img = np.clip(img.astype(np.float32) * (1 - 0.35 * blob), 0, 255).astype(np.uint8)
        elif k.startswith("shotdark"):  # photon-limited and dark: N photons at white, shown at 15 % brightness
            n = float(k[8:])
            rng = np.random.default_rng(int(ts * 1000) + 17)
            ph = rng.poisson(img.astype(np.float32) / 255.0 * n)
            img = np.clip(ph * (0.15 * 255.0 / n) + rng.normal(0, 1.0, img.shape), 0, 255).astype(np.uint8)
        elif k.startswith("shot"):  # photon-limited with auto-gain: brightness kept, shot + read noise
            n = float(k[4:])
            rng = np.random.default_rng(int(ts * 1000) + 19)
            ph = rng.poisson(img.astype(np.float32) / 255.0 * n)
            img = np.clip(ph * (255.0 / n) + rng.normal(0, 1.5, img.shape), 0, 255).astype(np.uint8)
        elif k == "aehunt":  # auto-exposure jumps every 7 s, then hunts (damped 1.2 s oscillation)
            step = 7.0
            j = int(ts // step)
            g = lambda i: float(np.random.default_rng(1000 + i).uniform(0.55, 1.5)) if i >= 0 else 1.0  # noqa: E731
            dt = ts - j * step
            gain = g(j) + (g(j - 1) - g(j)) * np.exp(-dt / 0.8) * np.cos(2 * np.pi * dt / 1.2)
            img = np.clip(img.astype(np.float32) * gain, 0, 255).astype(np.uint8)
        elif k in ("sunset", "sunsetag"):  # light falls to 4 % over 60 s; photons 200 -> 8 at white
            f = max(0.04, 1 - 0.96 * min(1.0, ts / 60.0))
            rng = np.random.default_rng(int(ts * 1000) + 23)
            ph = rng.poisson(img.astype(np.float32) / 255.0 * 200.0 * f)
            scale = 255.0 / 200.0 if k == "sunset" else 255.0 / (200.0 * f)  # sunsetag: camera gain keeps brightness
            img = np.clip(ph * scale + rng.normal(0, 1.0, img.shape), 0, 255).astype(np.uint8)
        elif k == "rain":  # 120 short bright streaks per frame, new positions every frame
            rng = np.random.default_rng(int(ts * 1000) + 13)
            h, w = img.shape
            img = img.copy()
            for _ in range(120):
                x, y = int(rng.integers(0, w)), int(rng.integers(0, h))
                cv2.line(img, (x, y), (x - 2, y + 9), 200, 1)
    return img


def flag_frames(spec: dict, min_gt_pct: float = 0.1):
    """Streaming frames with the ground truth reduced to one flag per frame (PLAN.md 0.1).
    Same rule as run_clip: a frame is positive if >= min_gt_pct % of its pixels are 255."""
    fps = float(spec.get("fps", 25.0))
    for ts, img, gt, ev in _cdnet_frames(Path(spec["cdnet"]), fps, spec.get("augment")):
        yield ts, img, (None if gt is None else bool(float((gt == 255).mean()) >= min_gt_pct / 100.0)), ev


def load_frames(spec: dict) -> list:
    """Decode a clip once: list of (ts, gray, gt, evaluated). Used by tune tools."""
    fps = float(spec.get("fps", 25.0))
    if "cdnet" in spec:
        return list(_cdnet_frames(Path(spec["cdnet"]), fps, spec.get("augment")))
    return list(_video_frames(Path(spec["video"]), spec.get("events", [])))


def run_clip(spec: dict, detect: DetectConfig, record: RecordConfig, state: StateConfig,
             names: list[str], factories: dict | None = None, frames: list | None = None) -> ClipResult:
    """`factories` maps a name to a zero-argument detector factory (for parameter
    sweeps); `frames` is a preloaded `load_frames()` list."""
    base_fps = float(spec.get("fps", 25.0))
    sub = int(spec.get("subsample", 1))  # keep every sub-th frame: a slower camera, same footage
    fps = base_fps / sub
    augment = spec.get("augment")
    dets = {n: (factories[n]() if factories and n in factories else make_detector(n, detect)) for n in names}
    sms = {n: CameraStateMachine(record, state) for n in names}
    res = ClipResult(spec["name"], spec["scene"], 0.0, [], fps=fps)
    for n in names:
        res.pred[n], res.first_motion[n] = [], []
        res.frame_tp[n] = res.frame_fp[n] = res.frame_fn[n] = 0
        res.cpu_s[n] = 0.0
    ts_list, gt_flags = [], []
    if frames is not None:
        it = iter(frames)
    elif "cdnet" in spec:
        it = _cdnet_frames(Path(spec["cdnet"]), base_fps, augment)
    else:
        it = _video_frames(Path(spec["video"]), spec.get("events", []))
    min_gt_pct = detect.min_area_pct / 100.0
    last_ts = 0.0
    for k, (ts, img, gt, evaluated) in enumerate(it):
        if sub > 1 and k % sub:
            continue
        img = _augment(img, ts, augment)
        if gt is None:
            gt_flag = None
        elif isinstance(gt, (bool, np.bool_)):
            gt_flag = bool(gt)
        else:
            gt_flag = float((gt == 255).mean()) >= min_gt_pct
        if evaluated:
            ts_list.append(ts)
            gt_flags.append(bool(gt_flag))
            res.frames += 1
        for n in names:
            t0 = time.perf_counter()
            d = dets[n].process(img, ts)
            res.cpu_s[n] += time.perf_counter() - t0
            for u in sms[n].update(ts, d.motion, d.score):
                if u.kind == "close":
                    res.pred[n].append((u.event.start_ts, u.event.last_ts))
            if evaluated:
                if d.motion:
                    res.first_motion[n].append(ts)
                if d.motion and gt_flag:
                    res.frame_tp[n] += 1
                elif d.motion:
                    res.frame_fp[n] += 1
                elif gt_flag:
                    res.frame_fn[n] += 1
        last_ts = ts
    for n in names:
        for u in sms[n].flush(last_ts):
            if u.kind == "close":
                res.pred[n].append((u.event.start_ts, u.event.last_ts))
        # keep only predictions overlapping the evaluated window
        if ts_list:
            res.pred[n] = [p for p in res.pred[n] if p[1] >= ts_list[0]]
    res.seconds = (ts_list[-1] - ts_list[0] + 1 / fps) if ts_list else 0.0
    # Below ~4 fps one frame spans more than the 1 s gap and longer than 0.3 s: scale both
    # with the frame interval (no effect at 25 fps).
    gap = max(GT_MERGE_GAP_S, 1.5 / fps)
    min_len = GT_MIN_EVENT_S if fps >= 4 else 0.0
    res.gt_events = intervals(ts_list, gt_flags, gap, min_len)
    return res


def clip_counts(r: ClipResult, n: str) -> dict[str, float]:
    gt, pred = r.gt_events, r.pred[n]
    tol = max(MATCH_TOL_S, 1.5 / r.fps)  # one frame interval at low frame rates
    matched_pred = sum(any(overlaps(p, g, tol) for g in gt) for p in pred)
    matched_gt = sum(any(overlaps(p, g, tol) for p in pred) for g in gt)
    lat = []
    motion = np.array(r.first_motion[n])
    for g in gt:
        if any(overlaps(p, g, tol) for p in pred) and motion.size:
            hits = motion[(motion >= g[0] - tol) & (motion <= g[1])]
            if hits.size:
                lat.append(float(hits[0] - g[0]))
    # Timing detail (FINDINGS.md "Timing score"): for each ground-truth event, the best overlapping
    # prediction's temporal IoU and its onset error. Reported only; no verdict uses it.
    ious, onsets = [], []
    for g in gt:
        best = None
        for p in pred:
            if overlaps(p, g, tol):
                inter = min(p[1], g[1]) - max(p[0], g[0])
                union = max(p[1], g[1]) - min(p[0], g[0])
                iou = max(0.0, inter) / max(union, 1e-9)
                if best is None or iou > best[0]:
                    best = (iou, abs(p[0] - g[0]))
        if best is not None:
            ious.append(best[0])
            onsets.append(best[1])
    # One-to-one matching (FINDINGS.md "One-to-one matching and merge-window test"): each event used once,
    # pairs taken greedily by IoU. Reported next to the old many-to-one counts, which are unchanged.
    cand = []
    for gi, g in enumerate(gt):
        for pi, p in enumerate(pred):
            if overlaps(p, g, tol):
                inter = min(p[1], g[1]) - max(p[0], g[0])
                union = max(p[1], g[1]) - min(p[0], g[0])
                cand.append((max(0.0, inter) / max(union, 1e-9), gi, pi))
    used_g, used_p, o2o = set(), set(), 0
    for _, gi, pi in sorted(cand, reverse=True):
        if gi not in used_g and pi not in used_p:
            used_g.add(gi)
            used_p.add(pi)
            o2o += 1
    merged = sum(1 for p in pred if sum(overlaps(p, g, tol) for g in gt) >= 2)
    return {"pred": len(pred), "gt": len(gt), "tp_pred": matched_pred, "tp_gt": matched_gt,
            "fa": len(pred) - matched_pred, "hours": r.seconds / 3600.0, "lat_sum": sum(lat),
            "lat_n": len(lat), "ftp": r.frame_tp[n], "ffp": r.frame_fp[n], "ffn": r.frame_fn[n],
            "cpu_s": r.cpu_s[n], "frames": r.frames, "fps": r.fps,
            "iou_sum": sum(ious), "iou_n": len(ious), "onset_sum": sum(onsets),
            "o2o_tp": o2o, "merged_pred": merged}


def pooled(rows: list[dict[str, float]]) -> dict[str, float]:
    s = {k: sum(r[k] for r in rows) for k in rows[0] if k != "fps"}
    p = s["tp_pred"] / s["pred"] if s["pred"] else float("nan")
    rc = s["tp_gt"] / s["gt"] if s["gt"] else float("nan")
    fp = s["ftp"] / (s["ftp"] + s["ffp"]) if s["ftp"] + s["ffp"] else float("nan")
    fr = s["ftp"] / (s["ftp"] + s["ffn"]) if s["ftp"] + s["ffn"] else float("nan")
    fps = float(np.mean([r["fps"] for r in rows]))
    o_tp = s.get("o2o_tp")
    o_p = o_tp / s["pred"] if o_tp is not None and s["pred"] else float("nan")
    o_r = o_tp / s["gt"] if o_tp is not None and s["gt"] else float("nan")
    o_f1 = 2 * o_p * o_r / (o_p + o_r) if o_p == o_p and o_r == o_r and o_p + o_r > 0 else float("nan")
    return {
        "o2o_precision": o_p, "o2o_recall": o_r, "o2o_f1": o_f1,
        "merged_pred": s.get("merged_pred", float("nan")),
        "event_precision": p, "event_recall": rc,
        "event_f1": 2 * p * rc / (p + rc) if p + rc else 0.0,
        "false_alarms_per_hour": s["fa"] / s["hours"] if s["hours"] else float("nan"),
        "latency_s": s["lat_sum"] / s["lat_n"] if s["lat_n"] else float("nan"),
        "frame_precision": fp, "frame_recall": fr,
        "frame_f1": 2 * fp * fr / (fp + fr) if fp + fr else 0.0,
        "cpu_pct_one_core": 100.0 * s["cpu_s"] / s["frames"] * fps if s["frames"] else float("nan"),
        "ms_per_frame": 1000.0 * s["cpu_s"] / s["frames"] if s["frames"] else float("nan"),
        "mean_iou": s["iou_sum"] / s["iou_n"] if s.get("iou_n") else float("nan"),
        "onset_error_s": s["onset_sum"] / s["iou_n"] if s.get("iou_n") else float("nan"),
        "pred_events": s["pred"], "gt_events": s["gt"], "hours": s["hours"],
    }


def bootstrap(rows: list[dict[str, float]], boot: int, seed: int = 0) -> dict[str, tuple[float, float]]:
    rng = np.random.default_rng(seed)
    samples: dict[str, list[float]] = {}
    for _ in range(boot):
        pick = [rows[i] for i in rng.integers(0, len(rows), len(rows))]
        for k, v in pooled(pick).items():
            samples.setdefault(k, []).append(v)
    return {k: (float(np.nanpercentile(v, 2.5)), float(np.nanpercentile(v, 97.5))) for k, v in samples.items()}


def fmt(v: float, ci: tuple[float, float] | None = None, digits: int = 2) -> str:
    if v != v:  # nan
        return "n/a"
    s = f"{v:.{digits}f}"
    if ci is not None and ci[0] == ci[0]:
        s += f" [{ci[0]:.{digits}f}, {ci[1]:.{digits}f}]"
    return s


def report(results: list[ClipResult], names: list[str], boot: int) -> tuple[str, dict]:
    summary: dict = {}
    lines = ["| Detector | Event P | Event R | Event F1 | False alarms / cam-hour | Latency s | Frame F1 | CPU % of 1 core | ms/frame "
             "| o2o F1 | mean IoU | onset s |",
             "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for n in names:
        rows = [clip_counts(r, n) for r in results]
        m, ci = pooled(rows), bootstrap(rows, boot)
        summary[n] = {"metrics": m, "ci95": ci}
        lines.append(f"| {n} | {fmt(m['event_precision'], ci['event_precision'])} | {fmt(m['event_recall'], ci['event_recall'])}"
                     f" | {fmt(m['event_f1'], ci['event_f1'])} | {fmt(m['false_alarms_per_hour'], ci['false_alarms_per_hour'], 1)}"
                     f" | {fmt(m['latency_s'], ci['latency_s'])} | {fmt(m['frame_f1'], ci['frame_f1'])}"
                     f" | {fmt(m['cpu_pct_one_core'], ci['cpu_pct_one_core'], 1)} | {fmt(m['ms_per_frame'])}"
                     f" | {fmt(m['o2o_f1'], ci['o2o_f1'])} | {fmt(m['mean_iou'], ci['mean_iou'])} | {fmt(m['onset_error_s'])} |")
    scenes = sorted({r.scene for r in results})
    lines += ["", "Per scene (event F1 / false alarms per cam-hour / frame F1):", "",
              "| Scene | clips | minutes | " + " | ".join(names) + " |", "|---|---|---|" + "---|" * len(names)]
    for sc in scenes:
        rs = [r for r in results if r.scene == sc]
        cells = []
        for n in names:
            m = pooled([clip_counts(r, n) for r in rs])
            cells.append(f"{fmt(m['event_f1'])} / {fmt(m['false_alarms_per_hour'], digits=0)} / {fmt(m['frame_f1'])}")
            summary.setdefault("scenes", {}).setdefault(sc, {})[n] = m
        lines.append(f"| {sc} | {len(rs)} | {sum(r.seconds for r in rs) / 60:.1f} | " + " | ".join(cells) + " |")
    return "\n".join(lines), summary


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("manifest")
    ap.add_argument("--out", help="write JSON results here")
    ap.add_argument("--boot", type=int, default=1000)
    ap.add_argument("--detectors", default=",".join(DETECTORS))
    ap.add_argument("--tuned", help="tuned.json from tools/tune.py: use the tuned values and skip tuning clips")
    args = ap.parse_args(argv)
    names = args.detectors.split(",")
    specs = json.loads(Path(args.manifest).read_text())
    factories = None
    if args.tuned:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from tune import is_tuning, make_factory

        best = json.loads(Path(args.tuned).read_text())["best"]
        specs = [s for s in specs if not is_tuning(s)]
        factories = {n: make_factory(n, best[n]["value"]) for n in names if n in best}
    base = Path(args.manifest).resolve().parent
    detect, record, state = DetectConfig(), RecordConfig(), StateConfig()
    results = []
    for spec in specs:
        for key in ("cdnet", "video"):
            if key in spec and not Path(spec[key]).is_absolute():
                spec[key] = str(base / spec[key])
        t0 = time.time()
        r = run_clip(spec, detect, record, state, names, factories=factories)
        results.append(r)
        print(f"{r.name:32s} {r.scene:10s} {r.frames:6d} fr  gt={len(r.gt_events):3d}  "
              + "  ".join(f"{n}={len(r.pred[n])}" for n in names) + f"  ({time.time() - t0:.0f} s)",
              file=sys.stderr, flush=True)
    table, summary = report(results, names, args.boot)
    print(table)
    if args.out:
        Path(args.out).write_text(json.dumps({
            "settings": {"detect": detect.model_dump(), "merge_window_s": record.merge_window_seconds,
                         "match_tol_s": MATCH_TOL_S, "gt_merge_gap_s": GT_MERGE_GAP_S,
                         "gt_min_event_s": GT_MIN_EVENT_S, "bootstrap": args.boot},
            "summary": summary,
            "clips": [{"name": r.name, "scene": r.scene, "seconds": r.seconds, "frames": r.frames,
                       "gt_events": r.gt_events, "pred": r.pred} for r in results],
        }, indent=1, default=float))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

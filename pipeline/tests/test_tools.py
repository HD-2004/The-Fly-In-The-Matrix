"""Research-tool guards (PLAN.md 0.6, 0.7): fly detector outputs still match the recorded reference,
the seed registry refuses reuse, and the detector cache rescoring equals a full run."""

import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "tools")]

REF = ROOT / "bench" / "fly_equiv" / "before.json"
CLIP = ROOT / "data" / "dataset" / "baseline" / "pedestrians"
N = 120  # frames; the reference holds 600, detectors are causal so a prefix must match


@pytest.mark.skipif(not (REF.is_file() and CLIP.is_dir()), reason="needs bench/fly_equiv/before.json and CDnet")
def test_fly_outputs_match_reference():
    import cv2

    import bench
    from camwatch.config import DetectConfig
    from camwatch.detector import make_detector

    cv2.setNumThreads(1)
    ref = json.loads(REF.read_text())
    frames = []
    for i, f in enumerate(bench._cdnet_frames(CLIP, 25.0, None)):
        if i >= N:
            break
        frames.append(f)
    for ck, upd in (("100", {}), ("200s", {"analysis_height": 200, "min_area_pct": 0.02})):
        for n in ("reichardt", "fly_hybrid", "fly_coherent", "night_mode"):
            kw = {"camera_gain": False} if n == "night_mode" else {}
            d = make_detector(n, DetectConfig().model_copy(update=upd), **kw)
            want = ref[f"baseline/pedestrians|{ck}|{n}"][:N]
            got = []
            for ts, img, _, _ in frames:
                r = d.process(img, ts)
                got.append([int(r.motion), round(float(r.score), 6), [list(b) for b in r.boxes]])
            assert [g[0] for g in got] == [w[0] for w in want], (ck, n, "motion")
            assert [g[2] for g in got] == [w[2] for w in want], (ck, n, "boxes")
            assert max(abs(g[1] - w[1]) for g, w in zip(got, want)) <= 1e-4, (ck, n, "score")


def test_seed_registry_refuses_overlap(tmp_path, monkeypatch):
    import seeds

    monkeypatch.setattr(seeds, "REG", tmp_path / "used.json")
    seeds.claim(70000, 70010, "a")
    with pytest.raises(ValueError):
        seeds.claim(70005, 70020, "b")
    with pytest.raises(ValueError):
        seeds.claim(5700, 5701, "historic N5 range")
    seeds.claim(70010, 70020, "adjacent is fine")


@pytest.mark.skipif(not CLIP.is_dir(), reason="needs CDnet")
def test_detcache_rescore_equals_full_run(tmp_path):
    import bench
    import detcache
    from camwatch.config import DetectConfig, RecordConfig, StateConfig
    from tune import make_factory

    spec = {"name": "baseline/pedestrians", "scene": "t", "cdnet": str(CLIP), "fps": 25}
    frames = []
    for i, f in enumerate(bench.flag_frames(spec)):
        if i >= 400:
            break
        frames.append(f)
    fac = {"running_avg": make_factory("running_avg", 45)}
    full = bench.clip_counts(bench.run_clip(spec, DetectConfig(), RecordConfig(), StateConfig(), ["running_avg"],
                                            factories=fac, frames=frames), "running_avg")
    data = detcache.record(frames, fac)
    detcache.save(tmp_path / "c.npz", data)
    again = detcache.rescore(detcache.load(tmp_path / "c.npz"), "running_avg", spec)
    for k in ("pred", "gt", "tp_pred", "tp_gt", "fa", "ftp", "ffp", "ffn", "o2o_tp", "merged_pred"):
        assert again[k] == full[k], k

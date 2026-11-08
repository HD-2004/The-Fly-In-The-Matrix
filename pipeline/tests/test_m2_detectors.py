"""M2: every detector on the synthetic acceptance clips, mask, gate."""

import numpy as np
import pytest

from camwatch.config import DetectConfig, RecordConfig, StateConfig
from camwatch.detector import DETECTORS, make_detector
from camwatch.source import FileSource
from camwatch.worker import replay_events

EXPECTED = {"static": 0, "moving_block": 1, "brightness_jump": 0, "light_toggle": 0}


@pytest.mark.parametrize("name", sorted(DETECTORS))
@pytest.mark.parametrize("kind", sorted(EXPECTED))
def test_synthetic_event_counts(clips, name, kind):
    ev = replay_events(FileSource(clips[kind]).frames(), make_detector(name), RecordConfig(), StateConfig())
    assert len(ev) == EXPECTED[kind], [(e.start_ts, e.end_ts) for e in ev]
    if kind == "moving_block":
        assert 5.0 <= ev[0].start_ts <= 5.5
        assert 7.5 <= ev[0].end_ts <= 8.5


@pytest.mark.parametrize("name", sorted(DETECTORS))
def test_mask_hides_motion(clips, name):
    # the block moves through rows 70-110 of 180; mask a band covering it
    mask = [[(0.0, 0.3), (1.0, 0.3), (1.0, 0.7), (0.0, 0.7)]]
    det = make_detector(name, DetectConfig(), mask)
    ev = replay_events(FileSource(clips["moving_block"]).frames(), det, RecordConfig(), StateConfig())
    assert ev == []


@pytest.mark.parametrize("name", sorted(DETECTORS))
def test_global_gate_reports_gated(name):
    import synth

    det = make_detector(name)
    fr = list(synth.frames("brightness_jump", seconds=6))
    for i, f in enumerate(fr[:50]):
        assert not det.process(f, i / 10).motion
    d = det.process(fr[50], 5.0)  # first bright frame
    assert d.gated and not d.motion and d.score > 0.8, d


def test_event_table_roundtrip(tmp_path):
    from camwatch.events import EventReader, EventStore

    db = tmp_path / "events.db"
    s = EventStore(db)
    s.create("abc123", "front", 100.0, "running_avg", 0.1)
    s.create("child1", "front", 400.0, "running_avg", 0.1, parent_id="abc123")
    s.close_event("abc123", 112.5, 0.3)
    r = EventReader(db)
    ev = r.get("abc123")
    assert ev.status == "closed" and ev.duration_s == 12.5 and ev.score == 0.3
    assert r.get("child1").parent_id == "abc123"
    nonce = ev.link_nonce
    s.revoke_links("abc123")
    assert r.get("abc123").link_nonce != nonce
    assert [e.id for e in r.list(camera="front")] == ["child1", "abc123"]
    assert s._conn.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
    with pytest.raises(ValueError):
        s.update("abc123", **{"id": "x"})


def test_bench_on_synthetic_clips(clips, tmp_path):
    import json
    import subprocess
    import sys
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    manifest = [
        {"name": "static", "scene": "synthetic", "video": str(clips["static"]), "events": []},
        {"name": "block", "scene": "synthetic", "video": str(clips["moving_block"]), "events": [[5.0, 8.0]]},
        {"name": "jump", "scene": "synthetic", "video": str(clips["brightness_jump"]), "events": []},
    ]
    m = tmp_path / "m.json"
    m.write_text(json.dumps(manifest))
    out = tmp_path / "r.json"
    subprocess.run([sys.executable, str(root / "tools" / "bench.py"), str(m), "--out", str(out), "--boot", "50"],
                   check=True, capture_output=True, text=True)
    summary = json.loads(out.read_text())["summary"]
    for name in ["running_avg", "frame_diff", "mog2", "knn"]:
        s = summary[name]["metrics"]
        assert s["event_precision"] == 1.0 and s["event_recall"] == 1.0, (name, s)
        assert s["false_alarms_per_hour"] == 0.0
        assert 0.0 <= s["latency_s"] <= 0.5
        assert "event_f1" in summary[name]["ci95"]

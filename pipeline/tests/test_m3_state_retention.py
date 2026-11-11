"""M3 unit tests: state machine, segment selection, janitor, disk guard."""

import time
from datetime import datetime
from pathlib import Path

import pytest

from camwatch.config import RecordConfig, StateConfig
from camwatch.events import EventStore, Janitor, Layout, UnsafePath, safe_path
from camwatch.promote import select_segments
from camwatch.recorder import SEGMENT_PATTERN, list_segments
from camwatch.state import CameraStateMachine

REC = RecordConfig()
ST = StateConfig()


def _sm():
    n = iter(range(1, 999))
    return CameraStateMachine(REC, ST, id_factory=lambda: f"e{next(n)}")


def _drive(sm, spans, until, fps=5):
    ups = []
    t = 0.0
    while t <= until:
        motion = any(a <= t < b for a, b in spans)
        ups += sm.update(t, motion, 0.5 if motion else 0.0)
        t = round(t + 1 / fps, 6)
    return ups


def test_retrigger_inside_merge_window_extends_event():
    ups = _drive(_sm(), [(10, 12), (30, 31)], 100)  # gap 18 s < 30 s
    closes = [u for u in ups if u.kind == "close"]
    assert len(closes) == 1
    ev = closes[0].event
    assert ev.start_ts == pytest.approx(10) and ev.last_ts == pytest.approx(30.8)
    assert ev.clip_window(REC) == (pytest.approx(5), pytest.approx(40.8))


def test_gap_beyond_merge_window_splits_events():
    ups = _drive(_sm(), [(10, 12), (50, 51)], 120)
    assert len([u for u in ups if u.kind == "close"]) == 2


def test_long_event_chains_at_max_clip():
    ups = _drive(_sm(), [(0, 700)], 760)
    closes = [u.event for u in ups if u.kind == "close"]
    assert len(closes) == 3
    assert closes[0].parent_key is None
    assert closes[1].parent_key == closes[0].key and closes[2].parent_key == closes[1].key
    assert all(e.last_ts - e.start_ts <= REC.max_clip_seconds for e in closes)


def test_up_fast_down_slow():
    sm = _sm()
    ups = _drive(sm, [(10, 11)], 11 + ST.idle_after_minutes * 60 + 5)
    states = [(u.ts, u.state) for u in ups if u.kind == "state"]
    assert states[0] == (pytest.approx(10), "ACTIVE")
    assert states[1][1] == "IDLE" and states[1][0] >= 10.8 + ST.idle_after_minutes * 60


def test_min_dwell_blocks_early_idle():
    st = StateConfig(idle_after_minutes=0, min_dwell_seconds=60)
    sm = CameraStateMachine(RecordConfig(merge_window_seconds=0), st)
    ups = []
    for i in range(0, 1000):
        t = i / 10
        ups += sm.update(t, 10 <= t < 10.5)
    idle = [u.ts for u in ups if u.kind == "state" and u.state == "IDLE"]
    assert idle and idle[0] >= 70.0


# -- segments --------------------------------------------------------------

def _seg(folder: Path, ts: float, size: int = 1000) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    p = folder / datetime.fromtimestamp(ts).strftime(SEGMENT_PATTERN)
    p.write_bytes(b"\0" * size)
    return p


def test_select_segments_covers_window(tmp_path):
    t0 = 1_800_000_000
    for k in range(10):
        _seg(tmp_path, t0 + 10 * k)
    segs = list_segments(tmp_path)
    assert [s.complete for s in segs][-2:] == [True, False]
    chosen = select_segments(segs, t0 + 25, t0 + 50, 10)
    assert [s.start - t0 for s in chosen] == [20, 30, 40, 50]


def test_safe_path_blocks_traversal(tmp_path):
    assert safe_path(tmp_path, "events/a/clip.mp4").is_relative_to(tmp_path.resolve())
    for bad in ["../x", "events/../../x", "C:/Windows/win.ini" if Path("C:/").exists() else "/etc/passwd"]:
        with pytest.raises(UnsafePath):
            safe_path(tmp_path, bad)


class FakeDisk:
    def __init__(self, free):
        self.free = free

    def __call__(self, _):
        return self.free


def _janitor(tmp_path, now, free=10**12, **rec):
    lay = Layout(tmp_path)
    store = EventStore(lay.db())
    disk = FakeDisk(free)
    j = Janitor(store, lay, ["cam"], RecordConfig(**rec), clock=lambda: now, disk_free=disk)
    return j, store, lay, disk


def test_ring_stays_bounded_and_respects_protection(tmp_path):
    now = 1_800_000_000.0
    j, store, lay, _ = _janitor(tmp_path, now)
    for k in range(30):  # 300 s of 10 s segments, newest at now-10
        _seg(lay.ring("cam"), now - 300 + 10 * k)
    j.trim_rings()
    left = list_segments(lay.ring("cam"))
    assert len(left) <= REC.main_ring_seconds // REC.segment_seconds + 2
    assert left[0].start >= now - REC.main_ring_seconds - REC.segment_seconds
    # an open event that started 100 s ago keeps its pre-roll
    for k in range(30):
        _seg(lay.ring("cam"), now - 300 + 10 * k)
    j.protect("cam", now - 100 - REC.pre_roll_seconds)
    j.trim_rings()
    assert list_segments(lay.ring("cam"))[0].start <= now - 105


def test_retention_expires_old_idle_and_events(tmp_path):
    now = 1_800_000_000.0
    j, store, lay, _ = _janitor(tmp_path, now)
    old = now - 8 * 86400
    _seg(lay.idle("cam"), old)
    _seg(lay.idle("cam"), now - 60)
    _seg(lay.idle("cam"), now - 50)
    d = lay.event_dir("cam", now - 31 * 86400, "old1")
    d.mkdir(parents=True)
    (d / "clip.mp4").write_bytes(b"x")
    store.create("old1", "cam", now - 31 * 86400, "running_avg")
    store.close_event("old1", now - 31 * 86400 + 5, 0.2)
    store.update("old1", clip_path=(d / "clip.mp4").relative_to(tmp_path).as_posix(), clip_status="ready")
    store.create("new1", "cam", now - 86400, "running_avg")
    store.close_event("new1", now - 86400 + 5, 0.2)
    j.expire()
    assert store.get("old1") is None and not d.exists()
    assert store.get("new1") is not None
    assert len(list_segments(lay.idle("cam"))) == 2


def test_disk_guard_deletes_oldest_first(tmp_path):
    now = 1_800_000_000.0
    j, store, lay, disk = _janitor(tmp_path, now, free=0, min_free_gb=0, emergency_free_minutes=60)
    paths = [_seg(lay.idle("cam"), now - 3600 * h, size=100) for h in (5, 3, 1)]
    _seg(lay.idle("cam"), now - 5)  # current, incomplete
    d = lay.event_dir("cam", now - 4 * 3600, "ev4")
    d.mkdir(parents=True)
    (d / "clip.mp4").write_bytes(b"x")
    store.create("ev4", "cam", now - 4 * 3600, "running_avg")
    store.close_event("ev4", now - 4 * 3600 + 5, 0.2)
    store.update("ev4", clip_path=(d / "clip.mp4").relative_to(tmp_path).as_posix(), clip_status="ready")

    calls = {"n": 0}

    def free(_):  # frees up after three deletions
        calls["n"] += 1
        return 0 if len(j.deleted) < 3 else 10**15

    j.disk_free = free
    j.guard()
    order = j.deleted
    assert order[0].endswith(paths[0].name)  # 5 h old idle segment
    assert "ev4" in order[1]  # 4 h old event
    assert order[2].endswith(paths[1].name)  # 3 h old idle
    assert paths[2].exists()


def test_required_free_uses_write_rate(tmp_path):
    now = time.time()
    j, store, lay, _ = _janitor(tmp_path, now, min_free_gb=0, emergency_free_minutes=60)
    for k in range(12):  # 120 s of 1 MB segments => ~8.3 kB/s... scaled
        _seg(lay.ring("cam"), now - 115 + 10 * k, size=1_000_000)
    rate = j.write_rate()
    assert rate == pytest.approx(12_000_000 / 120, rel=0.01)
    assert j.required_free() == pytest.approx(rate * 3600, rel=0.01)


def test_open_events_are_recovered_after_restart(tmp_path):
    from camwatch.config import AppConfig
    from camwatch.service import EventService

    cfg = AppConfig.model_validate({
        "cameras": [{"name": "cam", "main_url": "rtsp://a/m", "sub_url": "rtsp://a/s"}],
        "web": {"admin_password_hash": "x", "link_signing_key": "k" * 40},
        "storage": {"root": str(tmp_path)}})
    lay = Layout(tmp_path)
    store = EventStore(lay.db())
    store.create("orphan", "cam", 1_800_000_000.0, "running_avg", 0.2)
    store.close()
    svc = EventService(cfg, clock=lambda: 1_800_000_100.0)
    ev = svc.store.get("orphan")
    assert ev.status == "closed"
    assert [p.event_id for p in svc.pending] == ["orphan"]
    assert svc.janitor._protect["cam"] == 1_800_000_000.0 - cfg.record.pre_roll_seconds


def test_heartbeat_stores_detection_cost(tmp_path):
    from camwatch.config import AppConfig
    from camwatch.service import EventService

    cfg = AppConfig.model_validate({
        "cameras": [{"name": "cam", "main_url": "rtsp://a/m", "sub_url": "rtsp://a/s"}],
        "web": {"admin_password_hash": "x", "link_signing_key": "k" * 40},
        "storage": {"root": str(tmp_path)}})
    svc = EventService(cfg, clock=lambda: 1_800_000_100.0)
    svc.handle({"kind": "heartbeat", "camera": "cam", "ts": 5.0, "ms_per_frame": 1.234})
    svc.handle({"kind": "heartbeat", "camera": "cam", "ts": 10.0})  # older workers send no cost: keep the last value
    from camwatch.events import EventReader
    h = EventReader(Layout(tmp_path).db()).health()
    assert h["camera.cam.ms_per_frame"][0] == "1.23"

"""fly_hybrid, night_mode and the Reichardt tripwire (goal "make Reichardt useful")."""

import numpy as np

from camwatch.config import DetectConfig
from camwatch.detector import make_detector
from camwatch.detector.fly import FlyHybrid, NightMode
from camwatch.tripwire import Tripwire


def _block_frames(direction, n=80, bg=120, fg=200, w=320, h=240):
    rng = np.random.default_rng(1)
    base = np.clip(bg + rng.normal(0, 20, (h, w)), 0, 255).astype(np.uint8)
    for f in range(n):
        img = base.copy()
        x = 20 + 3 * f if direction > 0 else w - 40 - 3 * f
        img[100:140, x:x + 20] = fg
        yield f / 25.0, img


def _run_wire(direction, method):
    det = FlyHybrid(DetectConfig(), vote_threshold=0.004)
    wire = Tripwire("door", (0.5, 0.0), (0.5, 1.0), allowed="positive", method=method, min_px=3, half_width=3)
    out, moved = [], False
    for ts, img in _block_frames(direction):
        d = det.process(img, ts)
        moved |= d.motion
        out += wire.update(det.local.last_fg, det.fly.last_rh, det.fly.last_rv, ts)
    out += wire.flush(ts)
    return out, moved


def test_registry_builds_new_detectors():
    assert make_detector("fly_hybrid", DetectConfig()).name == "fly_hybrid"
    assert make_detector("night_mode", DetectConfig(), camera_gain=False).name == "night_mode"


def test_tripwire_direction_left_to_right_alerts():
    for method in ("reichardt", "centroid"):
        out, moved = _run_wire(+1, method)
        assert moved
        assert out and all(c.sign == 1 for c in out) and any(c.alert for c in out), method


def test_tripwire_wrong_way_is_quiet():
    for method in ("reichardt", "centroid"):
        out, _ = _run_wire(-1, method)
        assert out and all(c.sign == -1 for c in out) and not any(c.alert for c in out), method


def test_night_mode_switches_only_without_gain():
    for gain, expect in ((False, True), (True, False)):
        nm = NightMode(DetectConfig(), camera_gain=gain, tau_s=0.5)
        dark = np.full((240, 320), 20, np.uint8)
        for i in range(50):
            nm.process(dark, i / 25.0)
        assert nm.is_night is expect


# ---------------------------------------------------------------- tripwire product path
import sqlite3  # noqa: E402

import pytest  # noqa: E402

from camwatch.config import AppConfig  # noqa: E402
from camwatch.events import EventStore, Layout  # noqa: E402
from camwatch.service import EventService  # noqa: E402

WIRE = {"name": "door", "p1": [0.5, 0.0], "p2": [0.5, 1.0], "allowed": "positive"}


def _cfg(tmp_path, **cam):
    c = {"name": "cam", "main_url": "rtsp://a/m", "sub_url": "rtsp://a/s", **cam}
    return AppConfig.model_validate({"cameras": [c], "web": {"admin_password_hash": "x", "link_signing_key": "k" * 40},
                                     "storage": {"root": str(tmp_path)}})


def test_tripwires_off_by_default_and_need_fly_hybrid(tmp_path):
    cam = _cfg(tmp_path).cameras[0]
    assert cam.tripwires == [] and cam.tripwire_gate is False and cam.detector == "running_avg_local"
    with pytest.raises(ValueError, match="fly_hybrid"):
        _cfg(tmp_path, tripwires=[WIRE])
    with pytest.raises(ValueError, match="needs at least one"):
        _cfg(tmp_path, detector="fly_hybrid", tripwire_gate=True)
    with pytest.raises(ValueError):
        _cfg(tmp_path, detector="fly_hybrid", tripwires=[{**WIRE, "p2": [0.5, 1.5]}])
    assert _cfg(tmp_path, detector="fly_hybrid", tripwires=[WIRE]).cameras[0].tripwires[0].allowed == "positive"


def test_arrow_matches_line_direction():
    assert Tripwire("a", (0.5, 0.0), (0.5, 1.0)).arrow(1) == "→"
    assert Tripwire("a", (0.5, 0.0), (0.5, 1.0)).arrow(-1) == "←"
    assert Tripwire("a", (0.0, 0.5), (1.0, 0.5)).arrow(1) == "↑"
    assert Tripwire("a", (0.0, 0.5), (1.0, 0.5)).arrow(0) == "?"


def test_old_database_gets_direction_column(tmp_path):
    db = tmp_path / "events.db"
    con = sqlite3.connect(db)
    con.execute("CREATE TABLE events (id TEXT PRIMARY KEY, camera TEXT NOT NULL, start_ts REAL NOT NULL, end_ts REAL,"
                " duration_s REAL, clip_start_ts REAL, clip_end_ts REAL, snapshot_path TEXT, clip_path TEXT, codec TEXT,"
                " detector TEXT NOT NULL, score REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open',"
                " clip_status TEXT NOT NULL DEFAULT 'pending', notified_at REAL, link_nonce TEXT NOT NULL,"
                " parent_id TEXT, created_at REAL NOT NULL)")
    con.execute("INSERT INTO events (id, camera, start_ts, detector, link_nonce, created_at) VALUES ('old','cam',1,'x','n',1)")
    con.commit()
    con.close()
    s = EventStore(db)
    assert s.get("old").direction is None
    s.add_direction("old", "door →")
    s.add_direction("old", "door →")
    s.add_direction("old", "door ←")
    assert s.get("old").direction == "door →, door ←"


class _Notes:
    def __init__(self):
        self.sent = []

    def event_opened(self, event_id, camera, ts, snapshot, direction=None):
        self.sent.append((event_id, direction))

    def health_alert(self, key, text):
        pass


def _cross(sign, alert, ts=105.0):
    return {"kind": "crossing", "camera": "cam", "wire": "door", "start_ts": ts - 1, "ts": ts, "sign": sign,
            "arrow": "→" if sign > 0 else "←", "alert": alert}


def test_gate_sends_alert_only_after_allowed_crossing(tmp_path):
    cfg = _cfg(tmp_path, detector="fly_hybrid", tripwires=[WIRE], tripwire_gate=True)
    notes = _Notes()
    svc = EventService(cfg, notifier=notes, clock=lambda: 1000.0)
    svc.handle({"kind": "open", "camera": "cam", "event_id": "e1", "ts": 100.0})
    svc.handle(_cross(-1, False))
    assert notes.sent == []  # wrong way: no alert
    svc.handle({"kind": "close", "camera": "cam", "event_id": "e1", "start_ts": 100.0, "last_ts": 106.0})
    svc.handle(_cross(1, True, ts=107.0))  # ends just after the event closed: still attached
    assert notes.sent == [("e1", "door →")]
    assert svc.store.get("e1").direction == "door ←, door →"


def test_without_gate_alert_is_immediate_and_direction_is_stored(tmp_path):
    cfg = _cfg(tmp_path, detector="fly_hybrid", tripwires=[WIRE])
    notes = _Notes()
    svc = EventService(cfg, notifier=notes, clock=lambda: 1000.0)
    svc.handle({"kind": "open", "camera": "cam", "event_id": "e1", "ts": 100.0})
    assert notes.sent == [("e1", None)]
    svc.handle(_cross(1, True))
    svc.handle(_cross(1, True, ts=500.0))  # long after: not attached
    assert notes.sent == [("e1", None)] and svc.store.get("e1").direction == "door →"


def test_runner_reports_crossing_from_fly_hybrid():
    from camwatch.tripwire import TripwireRunner

    cfg = _cfg(".", detector="fly_hybrid", tripwires=[WIRE])
    det = FlyHybrid(cfg.detect)
    runner = TripwireRunner.from_config(cfg.cameras[0], cfg.detect)
    out = []
    for ts, img in _block_frames(+1):
        det.process(img, ts)
        out += runner.update(img, ts, det)
    out += runner.flush(ts)
    assert out and all(c.sign == 1 and c.alert for _, c in out)
    assert out[0][0].arrow(out[0][1].sign) == "→"


def test_fly_coherent_small_fly_picture_and_hold():
    from camwatch.detector.fly import FlyCoherent, _boxes_touch

    cfg = DetectConfig().model_copy(update={"analysis_height": 200, "min_area_pct": 0.02})
    det = FlyCoherent(cfg, fly_height=100, hold_s=1.0)
    moved = False
    for ts, img in _block_frames(+1):
        d = det.process(img, ts)
        moved |= d.motion
    assert det.fly._size[1] == 100 and det.local._size[1] == 200
    assert moved
    assert _boxes_touch((0, 0, 10, 10), (5, 5, 10, 10)) and not _boxes_touch((0, 0, 4, 4), (5, 5, 2, 2))


def test_fly_coherent_box_blur_option():
    from camwatch.detector.fly import FlyCoherent, _BoxLocalAvg

    cfg = DetectConfig().model_copy(update={"analysis_height": 200, "min_area_pct": 0.02})
    det = FlyCoherent(cfg, local_blur="box")
    assert isinstance(det.local, _BoxLocalAvg)
    moved = any(det.process(img, ts).motion for ts, img in _block_frames(+1))
    assert moved
    import pytest as _pt
    with _pt.raises(ValueError):
        FlyCoherent(cfg, local_blur="nope")


def test_fly_coherent_gate_lets_events_close():
    from camwatch.detector.fly import FlyCoherent

    cfg = DetectConfig().model_copy(update={"analysis_height": 200, "min_area_pct": 0.02})
    det = FlyCoherent(cfg, gate_s=1.0)
    moving = [det.process(img, ts).motion for ts, img in _block_frames(+1)]
    assert any(moving)  # a one-way walker opens the gate
    # flicker only (no coherent motion): the gate shuts within ~1 s and nothing counts
    rng = np.random.default_rng(3)
    base = np.clip(120 + rng.normal(0, 20, (240, 320)), 0, 255).astype(np.uint8)
    t0 = 80 / 25.0
    late = []
    for i in range(75):
        img = base.copy()
        img[60:120, 60:120] = 200 if i % 2 else 40  # blinking patch, no direction
        late.append(det.process(img, t0 + i / 25.0).motion)
    assert not any(late[40:])


def _mean_rh(**kw):
    from camwatch.detector.experimental import ReichardtPlus

    det = ReichardtPlus(DetectConfig(), threshold=0.002, **kw)
    acc = []
    for ts, img in _block_frames(+1):
        det.process(img, ts)
        if det.last_rh is not None:
            acc.append(float(det.last_rh.sum()))
    return acc, det


def test_reichardt_variants_keep_direction_and_mixed1_equals_classic():
    base, d0 = _mean_rh()
    same, d1 = _mean_rh(mixed_w=1.0)
    assert np.allclose(base, same, rtol=1e-4, atol=1e-6)  # 4-quadrant split with weight 1 is the classic detector
    assert sum(base) > 0  # left -> right motion gives positive horizontal output
    for kw in ({"mixed_w": 0.0}, {"arm3_k": 4.0}, {"offsets": (1, 2, 4)}, {"tau_from_dt": True}, {"adapt_s": 2.0}):
        acc, _ = _mean_rh(**kw)
        assert sum(acc) > 0, kw


def test_fly_stmd_sees_a_small_fast_target():
    cfg = DetectConfig().model_copy(update={"analysis_height": 200, "min_area_pct": 0.02})
    stmd = make_detector("fly_stmd", cfg)
    ral = make_detector("running_avg_local", cfg.model_copy(update={"threshold": 45}))
    rng = np.random.default_rng(4)
    base = np.clip(120 + rng.normal(0, 8, (240, 320)), 0, 255).astype(np.uint8)
    hits_s = hits_r = 0
    for f in range(60):
        img = base.copy()
        x = 10 + 4 * f
        img[100:103, x:x + 3] = 60  # a 3x3 dark dot, like a far bird
        hits_s += stmd.process(img, f / 25.0).motion
        hits_r += ral.process(img, f / 25.0).motion
    assert hits_s > hits_r and hits_s >= 20


def test_config_check_warnings():
    from camwatch.config_check import warnings as cw

    plain = cw(_cfg(".", detector="running_avg_local"))
    assert not any("night_mode" in w or "fly_hybrid" in w for w in plain)
    w = cw(_cfg(".", detector="night_mode"))  # camera_gain defaults to true
    assert any("never switches" in x for x in w)
    w = cw(_cfg(".", detector="fly_hybrid"))
    assert any("without tripwires" in x for x in w)
    both = {**WIRE, "allowed": "both"}
    w = cw(_cfg(".", detector="fly_hybrid", tripwires=[both], tripwire_gate=True))
    assert any("only delays alerts" in x for x in w)
    w = cw(_cfg(".", detector="reichardt"))
    assert any("plain reichardt" in x for x in w)


def test_night_mode_fly_coherent_option_switches_detector():
    nm = NightMode(DetectConfig(), camera_gain=False, tau_s=0.5, night_detector="fly_coherent")
    dark = np.full((240, 320), 20, np.uint8)
    for i in range(50):
        nm.process(dark, i / 25.0)
    assert nm.is_night and nm.day is nm.fc.local
    with pytest.raises(ValueError):
        NightMode(DetectConfig(), night_detector="nope")

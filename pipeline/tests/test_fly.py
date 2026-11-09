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

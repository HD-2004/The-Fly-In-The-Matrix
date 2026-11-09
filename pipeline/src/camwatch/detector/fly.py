"""Detectors that use the Reichardt correlator where it adds value (goal "Make Reichardt
useful", FINDINGS.md). Both are opt-in; running_avg stays the default.

* FlyHybrid ("fly_hybrid"): running_avg_local (change / local brightness) decides that
  something moved; the Reichardt correlator casts a second vote (its changed pixels must
  overlap the running_avg_local foreground at least once within `vote_window_s`) and
  reports the motion direction.
* NightMode ("night_mode"): running_avg_local by day; when the camera has no automatic
  gain and the scene gets dark (mean grey < `night_on`), switches to Reichardt, whose
  divisive front end keeps one threshold valid at every light level. Switches back above
  `night_off`. Both run every frame so the switch needs no warm-up.
"""

from __future__ import annotations

import math

import numpy as np

from ..config import DetectConfig
from .base import Detection
from .experimental import ReichardtPlus, RunningAvgLocal

LOCAL_THRESHOLD = 45      # tools/edge8.py tune (bench/edge8/tuned.json)
VOTE_THRESHOLD = 0.002    # tools/fly_kr.py tune (all values tied; KR1 failed, FINDINGS.md)


class FlyHybrid:
    name = "fly_hybrid"

    def __init__(self, cfg: DetectConfig | None = None, mask_polygons=None, local_threshold: float = LOCAL_THRESHOLD,
                 vote_threshold: float = VOTE_THRESHOLD, vote_window_s: float = 0.5, **_):
        cfg = cfg or DetectConfig()
        self.local = RunningAvgLocal(cfg.model_copy(update={"threshold": int(local_threshold)}), mask_polygons)
        self.fly = ReichardtPlus(cfg, mask_polygons, threshold=vote_threshold)  # same correlator, full-size rh/rv kept
        self.window = vote_window_s
        self.last_vote = -math.inf
        self.dir_acc = np.zeros(2)

    def process(self, gray, ts) -> Detection:
        a = self.local.process(gray, ts)
        b = self.fly.process(gray, ts)
        e, fg = self.fly.last_energy, self.local.last_fg
        if a.boxes and e is not None and fg is not None and e.shape == fg.shape and bool(((e > self.fly.thr) & (fg > 0)).any()):
            self.last_vote = ts  # Reichardt changed pixels inside the (dilated) presence foreground
        voted = ts - self.last_vote <= self.window
        direction = None
        if a.boxes and b.boxes:
            self.dir_acc = 0.8 * self.dir_acc + np.array(self.fly.last_direction)
            direction = (float(self.dir_acc[0]), float(self.dir_acc[1]))
        return Detection(ts, a.motion and voted, a.score, a.boxes, a.gated, direction)


class NightMode:
    name = "night_mode"

    def __init__(self, cfg: DetectConfig | None = None, mask_polygons=None, camera_gain: bool = False,
                 night_on: float = 50.0, night_off: float = 60.0, local_threshold: float = LOCAL_THRESHOLD,
                 reichardt_threshold: float = 0.016, tau_s: float = 5.0, **_):
        cfg = cfg or DetectConfig()
        self.day = RunningAvgLocal(cfg.model_copy(update={"threshold": int(local_threshold)}), mask_polygons)
        self.night = ReichardtPlus(cfg, mask_polygons, threshold=reichardt_threshold)
        self.gain = camera_gain
        self.on, self.off, self.tau = night_on, night_off, tau_s
        self.level = None
        self.is_night = False
        self.prev_ts = None
        self.switches = 0

    def process(self, gray, ts) -> Detection:
        m = float(gray.mean())
        if self.level is None:
            self.level = m
        else:
            dt = max(1e-3, ts - self.prev_ts)
            self.level += (1 - math.exp(-dt / self.tau)) * (m - self.level)
        self.prev_ts = ts
        if not self.gain:
            if not self.is_night and self.level < self.on:
                self.is_night, self.switches = True, self.switches + 1
            elif self.is_night and self.level > self.off:
                self.is_night, self.switches = False, self.switches + 1
        a = self.day.process(gray, ts)
        b = self.night.process(gray, ts)
        d = b if self.is_night else a
        return Detection(ts, d.motion, d.score, d.boxes, d.gated, tuple(self.night.last_direction) if b.boxes else None)

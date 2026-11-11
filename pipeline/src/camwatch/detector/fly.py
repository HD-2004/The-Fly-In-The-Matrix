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

import cv2
import numpy as np

from ..config import DetectConfig
from .base import Detection
from .experimental import ReichardtPlus, RunningAvgLocal
from .mog2 import Mog2Detector

MOG2_VAR = 64  # tools/tune.py (bench/tuned.json)

LOCAL_THRESHOLD = 45      # tools/edge8.py tune (bench/edge8/tuned.json)
VOTE_THRESHOLD = 0.002    # tools/fly_kr.py tune (all values tied; KR1 failed, FINDINGS.md)


class FlyHybrid:
    name = "fly_hybrid"

    def __init__(self, cfg: DetectConfig | None = None, mask_polygons=None, local_threshold: float = LOCAL_THRESHOLD,
                 vote_threshold: float = VOTE_THRESHOLD, vote_window_s: float = 0.5, **_):
        cfg = cfg or DetectConfig()
        self.local = RunningAvgLocal(cfg.model_copy(update={"threshold": int(local_threshold)}), mask_polygons)
        self.fly = ReichardtPlus(cfg, mask_polygons, threshold=vote_threshold)  # same correlator, full-size rh/rv kept
        self.fly.share_preprocess_from = self.local  # same config and mask: shrink and blur once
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
                 reichardt_threshold: float = 0.016, tau_s: float = 5.0, night_detector: str = "reichardt", **_):
        cfg = cfg or DetectConfig()
        if night_detector not in ("reichardt", "fly_coherent"):
            raise ValueError("night_detector must be 'reichardt' or 'fly_coherent'")
        self.night_detector = night_detector
        if night_detector == "fly_coherent":  # plan phase 7: presence by day, coherence-filtered at night
            self.fc = FlyCoherent(cfg, mask_polygons, local_threshold=local_threshold)
            self.day = self.fc.local
            self.night = self.fc.fly
        else:
            self.day = RunningAvgLocal(cfg.model_copy(update={"threshold": int(local_threshold)}), mask_polygons)
            self.night = ReichardtPlus(cfg, mask_polygons, threshold=reichardt_threshold)
            self.night.share_preprocess_from = self.day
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
        if self.night_detector == "fly_coherent":
            f = self.fc.process(gray, ts)
            d = f if self.is_night else self.fc.last_presence
            return Detection(ts, d.motion, d.score, d.boxes, d.gated, f.direction)
        a = self.day.process(gray, ts)
        b = self.night.process(gray, ts)
        d = b if self.is_night else a
        return Detection(ts, d.motion, d.score, d.boxes, d.gated, tuple(self.night.last_direction) if b.boxes else None)


class FlyCoherent:
    """running_avg_local boxes kept only if their Reichardt motion is coherent (one
    direction dominates over ~tau_s). Water, leaves and shimmer move every way and score
    low. FINDINGS.md round R1 (Enzweiler & Wildes coherent motion energy; Tian &
    Hampapur salient motion)."""

    name = "fly_coherent"

    def __init__(self, cfg: DetectConfig | None = None, mask_polygons=None, local_threshold: float = LOCAL_THRESHOLD,
                 coherence: float = 0.3, tau_s: float = 0.5, energy_floor: float = 0.002, presence: str = "local",
                 mog2_var: float = MOG2_VAR, fly_height: int | None = None, hold_s: float = 0.0,
                 local_blur: str = "gauss", gate_s: float | None = None, fly_kw: dict | None = None, **_):
        cfg = cfg or DetectConfig()
        self.cfg = cfg
        if presence == "mog2":  # N6: MOG2 handles repeating backgrounds (fans, roads), coherence handles lights
            self.local = Mog2Detector(cfg, mask_polygons)
            self.local._make = lambda: cv2.createBackgroundSubtractorMOG2(history=500, varThreshold=float(mog2_var),
                                                                          detectShadows=True)
        elif presence == "local":
            if local_blur not in ("gauss", "box"):
                raise ValueError("local_blur must be 'gauss' or 'box'")
            cls = _BoxLocalAvg if local_blur == "box" else RunningAvgLocal
            self.local = cls(cfg.model_copy(update={"threshold": int(local_threshold)}), mask_polygons)
        else:
            raise ValueError("presence must be 'local' or 'mog2'")
        if fly_height and fly_height < cfg.analysis_height:  # N7: Reichardt on a smaller picture, boxes scaled to it
            self.fly = ReichardtPlus(cfg.model_copy(update={"analysis_height": int(fly_height)}), mask_polygons,
                                     threshold=energy_floor, **(fly_kw or {}))
        else:
            self.fly = ReichardtPlus(cfg, mask_polygons, threshold=energy_floor, **(fly_kw or {}))
            self.fly.share_preprocess_from = self.local
        self.hold_s = hold_s  # N7: keep a box that overlaps a coherent box from the last hold_s seconds
        # Phase 1: when set, all presence boxes count as motion while a coherent box was seen within gate_s
        # seconds; with no coherent motion for gate_s, nothing counts (insects, flicker), so events can close.
        self.gate_s = gate_s
        self._last_coherent = -math.inf
        self._recent: list[tuple[float, tuple]] = []
        self.c, self.tau = coherence, tau_s
        self.sh = self.sv = self.mag = None
        self.prev_ts = None
        self._consecutive = 0
        self.last_coherence: list[float] = []

    def _box_c(self, box) -> tuple[float, float, float]:
        x, y, w, h = box
        pw, ph = self.local._size or (self.sh.shape[1], self.sh.shape[0])
        if (pw, ph) != (self.sh.shape[1], self.sh.shape[0]):  # presence and Reichardt pictures differ in size
            kx, ky = self.sh.shape[1] / pw, self.sh.shape[0] / ph
            x0, y0 = int(x * kx), int(y * ky)
            x, y, w, h = x0, y0, max(1, math.ceil((box[0] + w) * kx) - x0), max(1, math.ceil((box[1] + h) * ky) - y0)
        sx = float(self.sh[y:y + h, x:x + w].sum())
        sy = float(self.sv[y:y + h, x:x + w].sum())
        m = float(self.mag[y:y + h, x:x + w].sum())
        return (math.hypot(sx, sy) / m if m > 1e-12 else 0.0), sx, sy

    def process(self, gray, ts) -> Detection:
        a = self.local.process(gray, ts)
        self.last_presence = a  # the unfiltered presence result (night_mode with night_detector="fly_coherent")
        self.fly.process(gray, ts)
        rh, rv = self.fly.last_rh, self.fly.last_rv
        if rh is None:
            return Detection(ts, False, a.score, [], True)
        if self.sh is None or self.sh.shape != rh.shape:
            self.sh, self.sv, self.mag = np.zeros_like(rh), np.zeros_like(rh), np.zeros_like(rh)
            al = 1.0
        else:
            al = 1 - math.exp(-max(1e-3, ts - self.prev_ts) / self.tau)
        self.prev_ts = ts
        cv2.accumulateWeighted(rh, self.sh, al)  # sh += al * (rh - sh), in place
        cv2.accumulateWeighted(rv, self.sv, al)
        cv2.accumulateWeighted(cv2.magnitude(rh, rv), self.mag, al)
        keep, best, self.last_coherence = [], None, []
        if self.hold_s > 0:
            self._recent = [(t, rb) for t, rb in self._recent if ts - t <= self.hold_s]
        coherent_now = []
        for b in a.boxes:
            c, sx, sy = self._box_c(b)
            self.last_coherence.append(c)
            if c >= self.c:
                keep.append(b)
                coherent_now.append(b)
                if best is None or b[2] * b[3] > best[0]:
                    best = (b[2] * b[3], sx, sy)
            elif self.hold_s > 0 and any(_boxes_touch(b, rb) for _, rb in self._recent):
                keep.append(b)  # held: same thing that was coherent a moment ago (held boxes do not refresh)
        if self.hold_s > 0:
            self._recent += [(ts, b) for b in coherent_now]
        if a.gated:
            self._consecutive = 0
            return Detection(ts, False, a.score, [], True)
        if self.gate_s is not None:
            if coherent_now:
                self._last_coherent = ts
            keep = list(a.boxes) if ts - self._last_coherent <= self.gate_s else []
        self._consecutive = self._consecutive + 1 if keep else 0
        motion = self._consecutive >= self.cfg.min_consecutive_frames
        return Detection(ts, motion, a.score, keep, False, (best[1], best[2]) if best else None)


def _boxes_touch(a, b) -> bool:
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


class _BoxLocalAvg(RunningAvgLocal):
    """RunningAvgLocal with a 21x21 box blur in place of the sigma-6 Gaussian (same spread,
    sigma about 6.1). Cheaper; changes outputs slightly. Tested in FINDINGS.md "Rougher blur"."""

    def _foreground(self, small):
        self._last = small
        delta = cv2.absdiff(small, cv2.convertScaleAbs(self.avg)).astype(np.float32)
        local = cv2.blur(self.avg, (21, 21))
        rel = delta * (128.0 / np.maximum(local, 8.0))
        return (rel > self.cfg.threshold).astype(np.uint8) * 255


class FlyStmd:
    """Plan phase 3: running_avg_local presence OR fly small-target (ESTMD) hits.

    ESTMD (Wiederman et al. 2008, `experimental.ESTMD`) answers to small dark or bright targets
    that move, and its surround inhibition suppresses large blobs. It runs on the frame resized to
    the analysis size, without the 5x5 pre-blur, so 1-3 px targets survive. Off by default."""

    name = "fly_stmd"

    def __init__(self, cfg: DetectConfig | None = None, mask_polygons=None, local_threshold: float = LOCAL_THRESHOLD,
                 stmd_threshold: float = 3e-6, fps: float = 25.0, **_):  # 3e-6: plan phase 3 calibration
        from .experimental import ESTMD

        cfg = cfg or DetectConfig()
        self.cfg = cfg
        self.local = RunningAvgLocal(cfg.model_copy(update={"threshold": int(local_threshold)}), mask_polygons)
        self.estmd = ESTMD(fps=fps)
        self.t = float(stmd_threshold)
        self._consecutive = 0
        self.last_hits = 0

    def process(self, gray, ts) -> Detection:
        a = self.local.process(gray, ts)
        size = self.local._size
        if size is None:
            return a
        small = getattr(self.local, "_resized", None)  # same resize the presence half just did (speed fix)
        if small is None or (small.shape[1], small.shape[0]) != size:
            small = gray if (gray.shape[1], gray.shape[0]) == size else cv2.resize(gray, size, interpolation=cv2.INTER_AREA)
        hit = self.estmd.process(small, ts) > self.t
        if self.local._mask is not None:
            hit &= ~self.local._mask
        self.last_hits = int(hit.sum())
        boxes = list(a.boxes)
        if self.last_hits:
            ys, xs = np.nonzero(hit)
            boxes.append((int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)))
        if a.gated:
            self._consecutive = 0
            return Detection(ts, False, a.score, [], True)
        self._consecutive = self._consecutive + 1 if boxes else 0
        return Detection(ts, self._consecutive >= self.cfg.min_consecutive_frames, a.score, boxes, False)


def wide_field_shift(prev: np.ndarray, cur: np.ndarray, scale: int = 4, radius: int = 2) -> tuple[float, float]:
    """Global image shift (dx, dy) from a bank of wide-field correlators (fly HS/VS tangential-cell
    analogue): high-pass both frames, sum prev x shifted cur over the whole field for every offset
    within +-radius at 1/scale size, take the best, refine to sub-pixel with a parabola. Returns the
    shift in input pixels such that cur(x) ~ prev(x - shift)."""
    h, w = prev.shape
    sw, sh = max(8, w // scale), max(8, h // scale)
    a = cv2.resize(prev, (sw, sh), interpolation=cv2.INTER_AREA).astype(np.float32)
    b = cv2.resize(cur, (sw, sh), interpolation=cv2.INTER_AREA).astype(np.float32)
    a -= cv2.blur(a, (5, 5))
    b -= cv2.blur(b, (5, 5))
    r = radius
    core_a = a[r:sh - r, r:sw - r]
    best, bx, by = -np.inf, 0, 0
    c = np.zeros((2 * r + 1, 2 * r + 1), np.float32)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            v = float((core_a * b[r + dy:sh - r + dy, r + dx:sw - r + dx]).sum())
            c[dy + r, dx + r] = v
            if v > best:
                best, bx, by = v, dx, dy

    def sub(m, p, n):
        d = m - 2 * p + n
        return 0.0 if abs(d) < 1e-9 else float(np.clip(0.5 * (m - n) / d, -0.5, 0.5))

    fx = sub(c[by + r, bx + r - 1], c[by + r, bx + r], c[by + r, bx + r + 1]) if -r < bx < r else 0.0
    fy = sub(c[by + r - 1, bx + r], c[by + r, bx + r], c[by + r + 1, bx + r]) if -r < by < r else 0.0
    sx, sy = w / sw, h / sh
    return (bx + fx) * sx, (by + fy) * sy


class StabLocal(RunningAvgLocal):
    """Plan phase 5: running_avg_local whose background is shifted by the estimated camera motion.
    method="fly": wide-field correlator bank (`wide_field_shift`); method="phase": cv2.phaseCorrelate
    (the classic stabiliser, same as running_avg_stab but on running_avg_local)."""

    def __init__(self, cfg, mask_polygons=None, method: str = "fly", **_):
        super().__init__(cfg, mask_polygons)
        self.method = method
        self.prev = None
        self.last_shift = (0.0, 0.0)

    def reset(self, small):
        super().reset(small)
        self.prev = small.astype(np.float32)

    def _foreground(self, small):
        cur = small.astype(np.float32)
        if self.method == "fly":
            dx, dy = wide_field_shift(self.prev, cur)
            ok = abs(dx) > 0.2 or abs(dy) > 0.2
        else:
            (dx, dy), resp = cv2.phaseCorrelate(self.prev, cur)
            ok = resp > 0.05 and (abs(dx) > 0.2 or abs(dy) > 0.2)
        self.prev = cur
        self.last_shift = (dx, dy)
        if ok:
            m = np.float32([[1, 0, dx], [0, 1, dy]])
            self.avg = cv2.warpAffine(self.avg, m, (self.avg.shape[1], self.avg.shape[0]), borderMode=cv2.BORDER_REPLICATE)
        return super()._foreground(small)

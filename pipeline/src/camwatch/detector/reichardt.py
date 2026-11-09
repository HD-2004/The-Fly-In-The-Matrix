"""Hassenstein-Reichardt elementary motion detector (HR-EMD), the classic fly
motion model behind T4/T5 direction selectivity. Experimental; off by default.

Per pixel, per axis (horizontal and vertical):

    a, b   = two neighbouring photoreceptors (offset `EMD_OFFSET` px)
    a', b' = the same signals delayed by a first-order low-pass (tau = `EMD_TAU_S`)
    R      = a' * b - a * b'          (positive = motion a -> b)

Front end, as in the fly lamina: each input is high-passed (input minus a slow
running mean, tau = `ADAPT_TAU_S`) and divided by the local mean brightness, so
a global brightness step decays instead of being read as motion, and the
response does not scale with absolute light level. Motion energy is
|R_h| + |R_v|; pixels above `EMD_THRESHOLD` count as changed. The shared base
class then applies the mask, dilation, contour area, global gate and debounce,
exactly as for the other detectors.

Model definition: https://pmc.ncbi.nlm.nih.gov/articles/PMC3231623 .
The constants were chosen on a tuning split of CDnet (see tools/bench.py and
FINDINGS.md, "Fly-brain comparison"), not on the clips used for the report.
"""

from __future__ import annotations

import math

import numpy as np

from .base import Detector

EMD_TAU_S = 0.10      # delay filter time constant
ADAPT_TAU_S = 1.0     # photoreceptor adaptation (high-pass) time constant
EMD_OFFSET = 2        # neighbour distance in analysis pixels (100-row frame)
EMD_THRESHOLD = 0.016  # motion energy threshold; value picked by tools/tune.py (bench/tuned.json)
EPS = 8.0 / 255.0     # floor of the local-mean divisor, avoids blowing up in the dark


class ReichardtDetector(Detector):
    name = "reichardt"

    def __init__(self, cfg, mask_polygons=None, tau_s: float = EMD_TAU_S, adapt_tau_s: float = ADAPT_TAU_S,
                 offset: int = EMD_OFFSET, threshold: float = EMD_THRESHOLD):
        super().__init__(cfg, mask_polygons)
        self.tau_s, self.adapt_tau_s, self.offset, self.thr = tau_s, adapt_tau_s, offset, threshold
        self.last_energy: np.ndarray | None = None
        self.last_direction: tuple[float, float] = (0.0, 0.0)  # mean (R_h, R_v) over changed pixels

    def reset(self, small: np.ndarray) -> None:
        x = small.astype(np.float32) / 255.0
        self.mean = x.copy()   # slow adaptation state = local mean brightness
        self.delayed = np.zeros_like(x)
        self._ts = None

    def _alpha(self, dt: float, tau: float) -> float:
        return 1.0 - math.exp(-dt / tau) if dt > 0 else 0.0

    def _gate(self, frac: float, n_boxes: int, small: np.ndarray) -> bool:
        # Same global gate as running_avg: share of pixels whose brightness moved more
        # than `threshold` grey levels from the adapted mean. EMD energy itself is local,
        # so a light switch never reaches the base gate's changed-area fraction.
        if self._lum_frac > self.cfg.global_change_gate:
            self.reset(small)
            return True
        return False

    def process(self, gray, ts):  # keep the frame time for the filters
        self._now = ts
        self._lum_frac = 0.0
        d = super().process(gray, ts)
        if d.gated and self._lum_frac:
            d.score = self._lum_frac
        return d

    def _foreground(self, small: np.ndarray) -> np.ndarray:
        x = small.astype(np.float32) / 255.0
        self._lum_frac = float((np.abs(x - self.mean) * 255.0 > self.cfg.threshold).mean())
        dt = 0.04 if self._ts is None else max(1e-3, self._now - self._ts)
        self._ts = self._now
        # lamina-like front end: high-pass + divisive normalisation by local mean
        self.mean += self._alpha(dt, self.adapt_tau_s) * (x - self.mean)
        sig = (x - self.mean) / np.maximum(self.mean, EPS)
        # delay line
        prev_delayed = self.delayed
        self.delayed = prev_delayed + self._alpha(dt, self.tau_s) * (sig - prev_delayed)
        d, s, o = self.delayed, sig, self.offset
        rh = d[:, :-o] * s[:, o:] - s[:, :-o] * d[:, o:]
        rv = d[:-o, :] * s[o:, :] - s[:-o, :] * d[o:, :]
        energy = np.zeros_like(x)
        energy[:, :-o] += np.abs(rh)
        energy[:-o, :] += np.abs(rv)
        self.last_energy = energy
        fg = energy > self.thr
        if fg.any():
            hmask, vmask = fg[:, :-o], fg[:-o, :]
            self.last_direction = (float(rh[hmask].mean()) if hmask.any() else 0.0,
                                   float(rv[vmask].mean()) if vmask.any() else 0.0)
        return fg.astype(np.uint8) * 255

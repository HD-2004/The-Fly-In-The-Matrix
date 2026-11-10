"""Experimental detectors for the fly-edge study (FINDINGS.md, "Fly-brain edges").
None of these is a v1 default. Each cites the model it follows.

* ReichardtPlus  - Reichardt EMD with optional
    norm="pooled":  lamina-style divisive normalisation by a spatially pooled
                    luminance (Ketkar et al., Nat Commun 2024, s41467-024-52724-5);
    ego=True:       figure-ground split, subtract the wide-field (tile-mean) EMD
                    response, as fly figure-detection cells subtract the
                    tangential-cell (HS/VS) wide-field signal (Egelhaaf; PMC3031557);
    inhibit=True:   size-selective lateral inhibition (Wang et al., DSTMD,
                    arXiv 1801.06687), suppresses snow/rain speckle energy fields;
    tau scaled to the frame interval when fps is low.
* StabilisedRunningAvg - classic baseline for a moving camera: running average
    after global-shift compensation by phase correlation (cv2.phaseCorrelate).
* ESTMD - small target motion detector (Wiederman, O'Carroll & Carroll 2008,
    PMID 18665213): photoreceptor low-pass, LMC band-pass with surround,
    ON/OFF rectification, OFF delayed and multiplied with ON (dark target
    leading edge then trailing edge), surround inhibition for size selectivity.
* LGMD - locust looming detector (Yue & Rind 2006; Fu et al. arXiv 1801.06452):
    P = |frame change|, I = delayed spatial spread of P, S = P - w*I, membrane
    = sum(S grouped) normalised; approach = sustained rise.
"""

from __future__ import annotations

import math

import cv2
import numpy as np

from .base import Detector
from .reichardt import ReichardtDetector
from .running_avg import RunningAvgDetector


class ReichardtPlus(ReichardtDetector):
    name = "reichardt_plus"

    def __init__(self, cfg, mask_polygons=None, threshold=0.016, norm="local", ego=False, inhibit=False,
                 tile=16, fps_hint=25.0, mixed_w=None, arm3_k=0.0, offsets=None, tau_from_dt=False,
                 adapt_s=0.0, **kw):
        super().__init__(cfg, mask_polygons, threshold=threshold, **kw)
        self.norm, self.ego, self.inhibit, self.tile = norm, ego, inhibit, tile
        # Phase 2 variants (PLAN.md 2.2-2.7). All off by default; the default path is unchanged.
        #   mixed_w: ON/OFF split (T4/T5 style); weight of the mixed ON x OFF quadrants (1 = classic, 0 = 2-quadrant)
        #   arm3_k:  three-arm detector, null-side delayed arm divides (Barlow-Levick) with strength k
        #   offsets: pool several pixel distances, e.g. (1, 2, 4)
        #   tau_from_dt: delay tau follows the measured frame interval; adapt_s: motion adaptation time constant
        self.mixed_w, self.arm3_k, self.offsets = mixed_w, float(arm3_k), tuple(offsets) if offsets else None
        self.tau_from_dt, self.adapt_s = bool(tau_from_dt), float(adapt_s)
        self.variant = self.mixed_w is not None or self.arm3_k > 0 or self.offsets is not None
        self._dts: list[float] = []
        self._adapt = None
        if fps_hint < 5:  # low frame rate: delay must be about one frame interval
            self.tau_s = 0.5 / fps_hint
            self.adapt_tau_s = max(self.adapt_tau_s, 10.0 / fps_hint)
        self.last_rh = self.last_rv = None

    @staticmethod
    def _hr_axis(d, s, o, axis, mixed_w, arm3_k):
        """Signed motion along one axis at offset o; result has the input's shape (zeros at the edge)."""
        if axis == 1:
            d_, s_ = d, s
        else:
            d_, s_ = d.T, s.T
        out = np.zeros_like(d_)
        if arm3_k > 0:  # three-arm: left delayed x centre, divided by the right (null-side) delayed arm
            dl, sc, dr = d_[:, :-2 * o], s_[:, o:-o], d_[:, 2 * o:]
            right = dl * sc / (1.0 + arm3_k * np.abs(dr))
            left = dr * sc / (1.0 + arm3_k * np.abs(dl))
            out[:, o:-o] = right - left
        elif mixed_w is not None:  # ON/OFF split: same-polarity quadrants weight 1, mixed quadrants weight mixed_w
            dp, dn, sp, sn = np.maximum(d_, 0), np.maximum(-d_, 0), np.maximum(s_, 0), np.maximum(-s_, 0)

            def q(a_d, b_s, a_s, b_d):
                return a_d[:, :-o] * b_s[:, o:] - a_s[:, :-o] * b_d[:, o:]
            out[:, :-o] = (q(dp, sp, sp, dp) + q(dn, sn, sn, dn)
                           - mixed_w * (q(dp, sn, sp, dn) + q(dn, sp, sn, dp)))
        else:
            out[:, :-o] = d_[:, :-o] * s_[:, o:] - s_[:, :-o] * d_[:, o:]
        return out if axis == 1 else out.T

    def _variant_hr(self, d, s):
        offs = self.offsets or (self.offset,)
        rh = sum(self._hr_axis(d, s, o, 1, self.mixed_w, self.arm3_k) for o in offs) / len(offs)
        rv = sum(self._hr_axis(d, s, o, 0, self.mixed_w, self.arm3_k) for o in offs) / len(offs)
        return rh.astype(np.float32), rv.astype(np.float32)

    def _tile_mean(self, a: np.ndarray) -> np.ndarray:
        k = self.tile
        return cv2.blur(a, (k, k), borderType=cv2.BORDER_REFLECT)

    def _foreground(self, small):
        x = small.astype(np.float32) / 255.0
        self._lum_frac = float((np.abs(x - self.mean) * 255.0 > self.cfg.threshold).mean())
        dt = 0.04 if self._ts is None else max(1e-3, self._now - self._ts)
        self._ts = self._now
        self.mean += self._alpha(dt, self.adapt_tau_s) * (x - self.mean)
        if self.norm == "pooled":
            pooled = cv2.GaussianBlur(self.mean, (0, 0), 6)
            sig = (x - self.mean) / np.maximum(pooled, 8 / 255)
        else:
            sig = (x - self.mean) / np.maximum(self.mean, 8 / 255)
        prev = self.delayed
        tau = self.tau_s
        if self.tau_from_dt:  # phase 2: delay follows the measured frame interval (median of the last 25)
            self._dts.append(dt)
            self._dts = self._dts[-25:]
            tau = max(self.tau_s, 1.2 * float(np.median(self._dts)))
        self.delayed = prev + self._alpha(dt, tau) * (sig - prev)
        d, s, o = self.delayed, sig, self.offset
        if self.variant:
            rh, rv = self._variant_hr(d, s)
        else:
            rh = np.zeros_like(x)
            rv = np.zeros_like(x)
            rh[:, :-o] = d[:, :-o] * s[:, o:] - s[:, :-o] * d[:, o:]
            rv[:-o, :] = d[:-o, :] * s[o:, :] - s[:-o, :] * d[o:, :]
        if self.adapt_s > 0:  # phase 2: motion adaptation, gain falls under steady local motion
            e = np.abs(rh) + np.abs(rv)
            if self._adapt is None:
                self._adapt = np.zeros_like(e)
            self._adapt += self._alpha(dt, self.adapt_s) * (e - self._adapt)
            g = 1.0 / (1.0 + self._adapt / 0.01)
            rh, rv = rh * g, rv * g
        if self.ego:  # remove the wide-field component (camera motion)
            rh = rh - np.median(rh) - 0.8 * (self._tile_mean(rh) - np.median(rh))
            rv = rv - np.median(rv) - 0.8 * (self._tile_mean(rv) - np.median(rv))
        energy = np.abs(rh) + np.abs(rv)
        if self.inhibit:  # size selectivity: subtract the energy of the wider surround
            energy = np.maximum(0, energy - 1.5 * cv2.GaussianBlur(energy, (0, 0), 4))
        self.last_energy, self.last_rh, self.last_rv = energy, rh, rv
        fg = energy > self.thr
        if fg.any():
            self.last_direction = (float(rh[fg].mean()), float(rv[fg].mean()))
        return fg.astype(np.uint8) * 255


class StabilisedRunningAvg(RunningAvgDetector):
    name = "running_avg_stab"

    def reset(self, small):
        super().reset(small)
        self.prev = small.astype(np.float32)

    def _foreground(self, small):
        cur = small.astype(np.float32)
        (dx, dy), resp = cv2.phaseCorrelate(self.prev, cur)
        self.prev = cur
        if resp > 0.05 and (abs(dx) > 0.2 or abs(dy) > 0.2):
            m = np.float32([[1, 0, dx], [0, 1, dy]])
            self.avg = cv2.warpAffine(self.avg, m, (self.avg.shape[1], self.avg.shape[0]),
                                      borderMode=cv2.BORDER_REPLICATE)
        return super()._foreground(small)


class ESTMD:
    """Per-pixel small-target map at full or half resolution. `process(gray, ts)`
    returns a float map; peaks = candidate small dark targets."""

    def __init__(self, fps=25.0, scale=1.0, lmc_tau=0.03, delay_tau=0.025, surround_sigma=3.0):
        self.fps, self.scale = fps, scale
        a = lambda tau: 1 - math.exp(-1 / (fps * tau))  # noqa: E731
        self.a_pr, self.a_lmc, self.a_del = a(0.008), a(lmc_tau), a(delay_tau)
        self.sigma = surround_sigma
        self.state = None

    def process(self, gray: np.ndarray, ts: float) -> np.ndarray:
        x = gray.astype(np.float32) / 255.0
        if self.scale != 1.0:
            x = cv2.resize(x, None, fx=self.scale, fy=self.scale, interpolation=cv2.INTER_AREA)
        x = cv2.GaussianBlur(x, (0, 0), 0.8)  # optics
        if self.state is None:
            self.state = {"pr": x.copy(), "lmc_lp": x.copy(), "off_d": np.zeros_like(x), "on_d": np.zeros_like(x)}
        s = self.state
        s["pr"] += self.a_pr * (x - s["pr"])
        s["lmc_lp"] += self.a_lmc * (s["pr"] - s["lmc_lp"])
        lmc = s["pr"] - s["lmc_lp"]  # temporal band-pass
        lmc = lmc - cv2.GaussianBlur(lmc, (0, 0), 2.0)  # centre-surround
        on, off = np.maximum(lmc, 0), np.maximum(-lmc, 0)
        s["off_d"] += self.a_del * (off - s["off_d"])
        s["on_d"] += self.a_del * (on - s["on_d"])
        # dark target: OFF (leading edge) delayed x ON (trailing edge); bright target: the reverse
        r = on * s["off_d"] + off * s["on_d"]
        # size selectivity: inhibit by wider surround
        r = np.maximum(0, r - 2.0 * cv2.GaussianBlur(r, (0, 0), self.sigma))
        return r


class LGMD:
    """Returns a scalar membrane potential per frame (0..1)."""

    def __init__(self, fps=25.0, w_i=0.6, height=120):
        self.w_i, self.height = w_i, height
        self.prev = None
        self.p_hist = []
        self.k = np.ones((5, 5), np.float32) / 25

    def process(self, gray: np.ndarray, ts: float) -> float:
        g = cv2.resize(gray, (round(gray.shape[1] * self.height / gray.shape[0]), self.height),
                       interpolation=cv2.INTER_AREA).astype(np.float32)
        if self.prev is None:
            self.prev = g
            return 0.0
        p = np.abs(g - self.prev)
        self.prev = g
        i = cv2.filter2D(self.p_hist[-1], -1, self.k) if self.p_hist else np.zeros_like(p)
        self.p_hist = [p]
        s = np.maximum(0, p - self.w_i * i)
        g_layer = cv2.filter2D(s, -1, self.k)
        g_layer[g_layer < 4] = 0
        k = float(g_layer.sum()) / g_layer.size
        return 1 / (1 + math.exp(-(k - 2.0)))


class RunningAvgNorm(RunningAvgDetector):
    """Classic control: running_avg with the threshold scaled by scene mean brightness
    (Weber-style, threshold applies at mean grey 128)."""

    name = "running_avg_norm"
    REF = 128.0

    def _foreground(self, small):
        self._last = small
        thr = max(1.0, self.cfg.threshold * max(8.0, float(self.avg.mean())) / self.REF)
        delta = cv2.absdiff(small, cv2.convertScaleAbs(self.avg))
        return cv2.threshold(delta, thr, 255, cv2.THRESH_BINARY)[1]


class RunningAvgLocal(RunningAvgDetector):
    """Classic control: change divided by LOCAL mean background brightness, the same
    divisive normalisation reichardt's lamina-style front end applies."""

    name = "running_avg_local"

    def _foreground(self, small):
        self._last = small
        delta = cv2.absdiff(small, cv2.convertScaleAbs(self.avg)).astype(np.float32)
        local = cv2.GaussianBlur(self.avg, (0, 0), 6)
        rel = delta * (128.0 / np.maximum(local, 8.0))
        return (rel > self.cfg.threshold).astype(np.uint8) * 255


class ReichardtSigned(ReichardtPlus):
    """Reichardt with the SIGNED outputs integrated over `integrate_s` before taking the
    magnitude: back-and-forth motion (leaves, ripples) cancels, steady motion adds up."""

    name = "reichardt_signed"

    def __init__(self, cfg, mask_polygons=None, threshold=0.004, integrate_s=0.5, **kw):
        super().__init__(cfg, mask_polygons, threshold=threshold, **kw)
        self.integrate_s = integrate_s
        self.ih = self.iv = None

    def reset(self, small):
        super().reset(small)
        self.ih = self.iv = None

    def _foreground(self, small):
        dt = 0.04 if self._ts is None else max(1e-3, self._now - self._ts)
        super()._foreground(small)
        rh, rv = self.last_rh, self.last_rv
        if self.ih is None:
            self.ih, self.iv = rh.copy(), rv.copy()
        else:
            a = self._alpha(dt, self.integrate_s)
            self.ih += a * (rh - self.ih)
            self.iv += a * (rv - self.iv)
        energy = np.abs(self.ih) + np.abs(self.iv)
        self.last_energy = energy
        return (energy > self.thr).astype(np.uint8) * 255

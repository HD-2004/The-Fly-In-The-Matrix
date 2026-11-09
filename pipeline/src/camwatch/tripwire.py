"""Tripwire lines with an allowed crossing direction, using Reichardt direction (no tracker).

A tripwire is a line segment in normalised frame coordinates. Its positive direction is
the line direction turned 90 degrees on screen: for a line drawn top -> bottom,
positive = left -> right; for a line drawn left -> right, positive = bottom -> top.

Each frame `update()` gets the analysis-size foreground mask of the presence detector
(running_avg_local) and the Reichardt horizontal/vertical outputs. A crossing is a run of
frames with enough foreground inside the zone around the line (`min_px`, 2 frames to
start, `gap_s` of absence to end). The crossing's direction is the sign of the Reichardt
flow along the normal, summed over foreground pixels in the zone; `method="centroid"`
instead fits the foreground centroid's position along the normal over time (the classic
baseline used in FINDINGS.md KR2).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np


@dataclass
class Crossing:
    wire: str
    start_ts: float
    end_ts: float
    sign: int  # +1 positive direction, -1 negative, 0 unknown
    flow: float
    alert: bool
    features: list | None = None  # R4: duration, frames, coherence, mean flow, |slope|, |move|, mean px, agree


@dataclass
class Tripwire:
    name: str
    p1: tuple[float, float]
    p2: tuple[float, float]
    allowed: str = "positive"  # positive | negative | both
    half_width: float = 5.0  # analysis pixels
    min_px: int = 6
    gap_s: float = 0.4
    method: str = "reichardt"  # reichardt | centroid | coherent (FINDINGS.md R1)
    min_coherence: float = 0.0  # coherent: |sum f| / sum |f| below this -> no direction, no alert
    bg_strength: float = 0.0  # R2: weight = 1 / (1 + s * B / median B), B = slow per-pixel background motion
    bg_tau_s: float = 20.0
    _bg: np.ndarray | None = field(default=None, repr=False)
    _bg_ts: float = 0.0
    _npx: int = 0
    classifier: object | None = None  # R4: callable(features) -> p(real); alert needs p >= 0.5
    _zone: np.ndarray | None = field(default=None, repr=False)
    _proj: np.ndarray | None = field(default=None, repr=False)
    _n: tuple[float, float] = (1.0, 0.0)
    _active: bool = False
    _run: int = 0
    _start: float = 0.0
    _last_seen: float = 0.0
    _flow: float = 0.0
    _wflow: float = 0.0
    _mag: float = 0.0
    _cent: list = field(default_factory=list)

    def _build(self, shape):
        h, w = shape
        x1, y1 = self.p1[0] * (w - 1), self.p1[1] * (h - 1)
        x2, y2 = self.p2[0] * (w - 1), self.p2[1] * (h - 1)
        dx, dy = x2 - x1, y2 - y1
        ln = max(1e-6, (dx * dx + dy * dy) ** 0.5)
        ux, uy = dx / ln, dy / ln
        self._n = (uy, -ux)  # line direction turned 90 deg on screen: top->bottom line gives +x
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        rx, ry = xx - x1, yy - y1
        t = rx * ux + ry * uy
        dist = np.abs(rx * self._n[0] + ry * self._n[1])
        self._zone = (dist <= self.half_width) & (t >= -1) & (t <= ln + 1)
        self._proj = rx * self._n[0] + ry * self._n[1]

    def _sign_ok(self, sign: int) -> bool:
        return self.allowed == "both" or (self.allowed == "positive" and sign > 0) or (self.allowed == "negative" and sign < 0)

    def update(self, fg: np.ndarray | None, rh: np.ndarray | None, rv: np.ndarray | None, ts: float) -> list[Crossing]:
        if fg is None:
            return []
        if self._zone is None or self._zone.shape != fg.shape:
            self._build(fg.shape)
        sel = (fg > 0) & self._zone
        present = int(sel.sum()) >= self.min_px
        out = []
        has_flow = rh is not None and rv is not None and rh.shape == fg.shape
        w = None
        if self.bg_strength > 0:  # R2 background-motion map, learnt while no crossing is active
            if self._bg is None or self._bg.shape != fg.shape:
                self._bg = np.zeros(fg.shape, np.float32)
                self._bg_ts = ts
            if not self._active:
                if self.method == "centroid":
                    obs = (fg > 0).astype(np.float32)
                elif has_flow:
                    obs = np.abs(rh * self._n[0] + rv * self._n[1]).astype(np.float32)
                else:
                    obs = None
                if obs is not None:
                    a = 1 - math.exp(-max(1e-3, ts - self._bg_ts) / self.bg_tau_s)
                    self._bg[self._zone] += a * (obs[self._zone] - self._bg[self._zone])
            self._bg_ts = ts
            b0 = max(float(np.median(self._bg[self._zone])), 1e-6)
            w = 1.0 / (1.0 + self.bg_strength * self._bg / b0)
        if present:
            self._run += 1
            self._last_seen = ts
            if not self._active and self._run >= 2:
                self._active, self._start, self._flow, self._cent = True, ts, 0.0, []
                self._wflow = self._mag = 0.0
                self._npx = 0
            if self._active:
                ws = w[sel] if w is not None else None
                if has_flow:
                    v = rh[sel] * self._n[0] + rv[sel] * self._n[1]
                    if ws is not None:
                        v = v * ws
                    f, m = float(v.sum()), float(np.abs(v).sum())
                    self._flow += f
                    self._mag += m
                    if m > 0:
                        self._wflow += f * abs(f) / m  # coherent frames weigh more
                p = self._proj[sel]
                self._npx += int(sel.sum())
                self._cent.append((ts, float((p * ws).sum() / max(1e-9, ws.sum())) if ws is not None else float(p.mean())))
        else:
            self._run = 0
            if self._active and ts - self._last_seen >= self.gap_s:
                out.append(self._close())
        return out

    def _close(self) -> Crossing:
        self._active = False
        n = len(self._cent)
        if n >= 3:
            t = np.array([c[0] for c in self._cent])
            p = np.array([c[1] for c in self._cent])
            slope = float(np.polyfit(t - t[0], p, 1)[0])
            move = float(p[-1] - p[0])
        else:
            slope = move = 0.0
        coh = abs(self._flow) / self._mag if self._mag > 0 else 0.0
        if self.method == "centroid":
            val = slope
        elif self.method in ("coherent", "fused"):
            val = self._wflow if coh >= self.min_coherence else 0.0
            if self.method == "fused" and np.sign(slope) != np.sign(val):  # R3: flow must agree with the centroid path
                val = 0.0
        else:
            val = self._flow
        sign = int(np.sign(val))
        feats = [self._last_seen - self._start, float(n), coh, self._mag / max(1, n), abs(slope), abs(move),
                 self._npx / max(1, n), float(np.sign(slope) == np.sign(self._wflow) and slope != 0)]
        alert = self._sign_ok(sign) and sign != 0
        if alert and self.classifier is not None:
            alert = float(self.classifier(feats)) >= 0.5
        return Crossing(self.name, self._start, self._last_seen, sign, val, alert, feats)

    def flush(self, ts: float) -> list[Crossing]:
        return [self._close()] if self._active else []

    def arrow(self, sign: int) -> str:
        """Screen arrow for a crossing with this sign ("?" if unknown)."""
        if sign == 0:
            return "?"
        dx, dy = self.p2[0] - self.p1[0], self.p2[1] - self.p1[1]
        vx, vy = sign * dy, -sign * dx  # same normal as _build, in normalised coordinates
        k = int(round(math.atan2(-vy, vx) / (math.pi / 4))) % 8  # 0 = right, counter-clockwise on screen
        return "→↗↑↖←↙↓↘"[k]


class TripwireRunner:
    """Live use: the camera's tripwires plus their own presence detector.

    Presence is running_avg_local at `presence` (20, calibrated for KR2); the camera's
    alerting detector keeps its own threshold. Direction comes from the Reichardt part
    of fly_hybrid (`detector.fly.last_rh/last_rv`).
    """

    def __init__(self, wires: list[Tripwire], detect_cfg, presence: int = 30):
        from .detector.experimental import RunningAvgLocal

        self.wires = wires
        self.presence = RunningAvgLocal(detect_cfg.model_copy(update={"threshold": int(presence)}))

    @classmethod
    def from_config(cls, cam, detect_cfg) -> "TripwireRunner | None":
        if not cam.tripwires:
            return None
        # R1 setting (FINDINGS.md R1-R5): coherent Reichardt flow, presence 30
        wires = [Tripwire(t.name, tuple(t.p1), tuple(t.p2), allowed=t.allowed, half_width=3, min_px=3, gap_s=0.3,
                          method="coherent", min_coherence=0.1) for t in cam.tripwires]
        return cls(wires, detect_cfg, cam.tripwire_presence)

    def update(self, gray: np.ndarray, ts: float, detector) -> list[tuple[Tripwire, Crossing]]:
        self.presence.process(gray, ts)
        fly = getattr(detector, "fly", None)
        rh = getattr(fly, "last_rh", None)
        rv = getattr(fly, "last_rv", None)
        return [(w, c) for w in self.wires for c in w.update(self.presence.last_fg, rh, rv, ts)]

    def flush(self, ts: float) -> list[tuple[Tripwire, Crossing]]:
        return [(w, c) for w in self.wires for c in w.flush(ts)]

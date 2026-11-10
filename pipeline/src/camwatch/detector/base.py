"""Common detector interface.

Each detector turns a gray frame into a binary foreground mask. The base class
does the shared work so the four methods are compared on equal terms:

1. downscale to `analysis_height`, Gaussian blur;
2. foreground mask from the subclass (`_foreground`);
3. static mask, one dilation, contours above `min_area_pct` of the frame;
4. global change gate: if more than `global_change_gate` of the frame changed,
   the background is re-seeded and no motion is reported (lights, IR switch);
5. `min_consecutive_frames` debounce.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field

import cv2
import numpy as np

from ..config import DetectConfig


@dataclass
class Detection:
    ts: float
    motion: bool  # debounced decision
    score: float  # changed fraction of the unmasked frame, 0..1
    boxes: list[tuple[int, int, int, int]] = field(default_factory=list)  # in analysis pixels
    gated: bool = False  # suppressed by the global change gate / calibration
    direction: tuple[float, float] | None = None  # (dx, dy) motion direction, if the detector knows it


def rasterize_mask(polygons: list[list[tuple[float, float]]], shape: tuple[int, int]) -> np.ndarray | None:
    """Return a bool array, True where pixels are masked out (ignored)."""
    if not polygons:
        return None
    h, w = shape
    m = np.zeros((h, w), np.uint8)
    for poly in polygons:
        pts = np.array([[round(x * (w - 1)), round(y * (h - 1))] for x, y in poly], np.int32)
        cv2.fillPoly(m, [pts], 255)
    return m > 0


class Detector(ABC):
    name = "base"

    def __init__(self, cfg: DetectConfig, mask_polygons: list | None = None):
        self.cfg = cfg
        self.mask_polygons = mask_polygons or []
        self._mask: np.ndarray | None = None
        self._size: tuple[int, int] | None = None  # (w, h)
        self._consecutive = 0
        self._initialized = False
        self.last_fg: np.ndarray | None = None
        # Two-part detectors (fly_hybrid, fly_coherent, night_mode) run two detectors with the same
        # config and mask on the same frame; the second reuses the first one's preprocessed frame.
        self.share_preprocess_from: "Detector | None" = None
        self._pre_in: np.ndarray | None = None
        self._pre_out: np.ndarray | None = None

    # -- subclass API -------------------------------------------------------
    @abstractmethod
    def _foreground(self, small: np.ndarray) -> np.ndarray:
        """Return uint8 mask (255 = changed) for the preprocessed frame."""

    @abstractmethod
    def reset(self, small: np.ndarray) -> None:
        """Re-seed the background from `small`."""

    def _gate(self, frac: float, n_boxes: int, small: np.ndarray) -> bool:
        """Return True if this frame must be suppressed. Default: hard gate."""
        if frac > self.cfg.global_change_gate:
            self.reset(small)
            return True
        return False

    # -- shared pipeline ----------------------------------------------------
    def preprocess(self, gray: np.ndarray) -> np.ndarray:
        src = self.share_preprocess_from
        if src is not None and src._pre_in is gray and src._pre_out is not None:
            self._size, self._mask = src._size, src._mask
            return src._pre_out
        out = self._preprocess(gray)
        self._pre_in, self._pre_out = gray, out
        return out

    def _preprocess(self, gray: np.ndarray) -> np.ndarray:
        if self._size is None:
            h = self.cfg.analysis_height if gray.shape[0] > self.cfg.analysis_height else gray.shape[0]
            w = max(2, round(gray.shape[1] * h / gray.shape[0]))
            self._size = (w, h)
            self._mask = rasterize_mask(self.mask_polygons, (h, w))
        if (gray.shape[1], gray.shape[0]) != self._size:
            gray = cv2.resize(gray, self._size, interpolation=cv2.INTER_AREA)
        self._resized = gray  # before blur and mask; fly_stmd reuses it instead of resizing again
        k = self.cfg.blur_kernel
        if k > 1:
            gray = cv2.GaussianBlur(gray, (k, k), 0)
        if self._mask is not None:
            gray = gray.copy()
            gray[self._mask] = 0
        return gray

    def process(self, gray: np.ndarray, ts: float) -> Detection:
        small = self.preprocess(gray)
        if not self._initialized:
            self.reset(small)
            self._initialized = True
            return Detection(ts, False, 0.0, gated=True)
        fg = self._foreground(small)
        if self._mask is not None:
            fg[self._mask] = 0
        fg = cv2.dilate(fg, None, iterations=1)
        self.last_fg = fg  # analysis-size foreground, used by tripwires
        area_total = fg.size - (int(self._mask.sum()) if self._mask is not None else 0)
        min_area = max(1.0, area_total * self.cfg.min_area_pct / 100.0)
        contours, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        boxes = []
        changed = 0.0
        for c in contours:
            a = cv2.contourArea(c)
            changed += a
            if a >= min_area:
                boxes.append(cv2.boundingRect(c))
        frac = min(1.0, changed / max(1, area_total))
        if self._gate(frac, len(boxes), small):
            self._consecutive = 0
            return Detection(ts, False, frac, gated=True)
        if boxes:
            self._consecutive += 1
        else:
            self._consecutive = 0
        motion = self._consecutive >= self.cfg.min_consecutive_frames
        return Detection(ts, motion, frac, boxes)

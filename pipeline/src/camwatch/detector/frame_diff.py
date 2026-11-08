"""Plain absolute difference between consecutive gray frames."""

from __future__ import annotations

import cv2
import numpy as np

from .base import Detector


class FrameDiffDetector(Detector):
    name = "frame_diff"

    def reset(self, small: np.ndarray) -> None:
        self.prev = small

    def _foreground(self, small: np.ndarray) -> np.ndarray:
        delta = cv2.absdiff(small, self.prev)
        self.prev = small
        return cv2.threshold(delta, self.cfg.threshold, 255, cv2.THRESH_BINARY)[1]

"""OpenCV MOG2 and KNN background subtractors with OpenCV default parameters.

Shadow pixels are marked 127 (detectShadows=True); only 255 counts as change.
https://docs.opencv.org/4.x/de/de1/group__video__motion.html
"""

from __future__ import annotations

import cv2
import numpy as np

from .base import Detector


class _SubtractorDetector(Detector):
    def _make(self):  # pragma: no cover - abstract
        raise NotImplementedError

    # A fresh KNN model marks every pixel as foreground until it holds enough
    # samples, which would re-trigger the global gate forever. Feed the seed
    # frame a few times so both subtractors start from a usable background.
    WARMUP_FRAMES = 10

    def reset(self, small: np.ndarray) -> None:
        self.sub = self._make()
        for _ in range(self.WARMUP_FRAMES):
            self.sub.apply(small, learningRate=1.0 if _ == 0 else -1)

    def _foreground(self, small: np.ndarray) -> np.ndarray:
        fg = self.sub.apply(small)
        return np.where(fg == 255, 255, 0).astype(np.uint8)


class Mog2Detector(_SubtractorDetector):
    name = "mog2"

    def _make(self):
        return cv2.createBackgroundSubtractorMOG2(history=500, varThreshold=16, detectShadows=True)


class KnnDetector(_SubtractorDetector):
    name = "knn"

    def _make(self):
        return cv2.createBackgroundSubtractorKNN(history=500, dist2Threshold=400.0, detectShadows=True)

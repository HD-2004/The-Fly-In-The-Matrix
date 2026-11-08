"""Running-average background, modelled on Frigate's ImprovedMotionDetector.

Behaviour checked against
https://raw.githubusercontent.com/blakeblackshear/frigate/master/frigate/motion/improved_motion.py
(read 2026-11-09):

* absdiff against a float running average, threshold, one dilation, contours;
* calibration: entered when the contour area exceeds `lightning_threshold`
  (our `global_change_gate`); left when changed area < 5 % and <= 4 boxes;
* while calibrating the average learns at 0.2, otherwise at `frame_alpha`;
* while motion is present, the frame is averaged in only after 10 consecutive
  motion frames, so short motion does not pollute the background.

Differences: we seed the average from the first frame instead of zeros, skip
Frigate's contrast stretch, and report no motion while calibrating.
"""

from __future__ import annotations

import cv2
import numpy as np

from .base import Detector

CALIBRATION_ALPHA = 0.2
CALIBRATED_MAX_FRACTION = 0.05
CALIBRATED_MAX_BOXES = 4
PERSIST_FRAMES = 10


class RunningAvgDetector(Detector):
    name = "running_avg"

    def reset(self, small: np.ndarray) -> None:
        self.avg = small.astype(np.float32)
        self.calibrating = False
        self.motion_frames = 0

    def _foreground(self, small: np.ndarray) -> np.ndarray:
        self._last = small
        delta = cv2.absdiff(small, cv2.convertScaleAbs(self.avg))
        return cv2.threshold(delta, self.cfg.threshold, 255, cv2.THRESH_BINARY)[1]

    def _gate(self, frac: float, n_boxes: int, small: np.ndarray) -> bool:
        if frac < CALIBRATED_MAX_FRACTION and n_boxes <= CALIBRATED_MAX_BOXES:
            self.calibrating = False
        if self.calibrating or frac > self.cfg.global_change_gate:
            self.calibrating = True
        rate = CALIBRATION_ALPHA if self.calibrating else self.cfg.alpha
        if n_boxes:
            self.motion_frames += 1
            if self.motion_frames >= PERSIST_FRAMES:
                cv2.accumulateWeighted(small, self.avg, rate)
        else:
            cv2.accumulateWeighted(small, self.avg, rate)
            self.motion_frames = 0
        return self.calibrating

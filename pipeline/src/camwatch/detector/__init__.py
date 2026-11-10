from __future__ import annotations

from ..config import DetectConfig
from .base import Detection, Detector
from .frame_diff import FrameDiffDetector
from .mog2 import KnnDetector, Mog2Detector
from .experimental import RunningAvgLocal
from .fly import FlyCoherent, FlyHybrid, FlyStmd, NightMode
from .reichardt import ReichardtDetector
from .running_avg import RunningAvgDetector

DETECTORS: dict[str, type] = {
    "running_avg": RunningAvgDetector,
    "frame_diff": FrameDiffDetector,
    "mog2": Mog2Detector,
    "knn": KnnDetector,
    "reichardt": ReichardtDetector,  # experimental fly-motion model, not the default
    "running_avg_local": RunningAvgLocal,  # change / local brightness (classic control)
    "fly_hybrid": FlyHybrid,  # running_avg_local + Reichardt vote and direction
    "night_mode": NightMode,  # running_avg_local by day, Reichardt when dark and no camera gain
    "fly_coherent": FlyCoherent,  # running_avg_local boxes kept only if Reichardt motion is one-way (N2: night lights)
    "fly_stmd": FlyStmd,  # running_avg_local OR fly small-target (ESTMD) hits (plan phase 3: birds, thrown objects)
}


def make_detector(name: str, cfg: DetectConfig | None = None, mask: list | None = None, **kw):
    try:
        cls = DETECTORS[name]
    except KeyError:
        raise ValueError(f"unknown detector {name!r}; choose from {sorted(DETECTORS)}") from None
    return cls(cfg or DetectConfig(), mask, **kw) if kw else cls(cfg or DetectConfig(), mask)


__all__ = ["DETECTORS", "Detection", "Detector", "make_detector"]

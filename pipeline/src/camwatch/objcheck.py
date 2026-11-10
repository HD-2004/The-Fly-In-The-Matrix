"""Object check: is there a person (or vehicle) at a tripwire? NanoDet-Plus-m-1.5x 416 via cv2.dnn.

Model: `data/models/nanodet_2022nov.onnx` from the OpenCV model zoo
(https://github.com/opencv/opencv_zoo/tree/main/models/object_detection_nanodet), Apache License 2.0.
SHA-256 4b82da9944b88577175ee23a459dce2e26e6e4be573def65b1055dc2d9720186.
Pre/post-processing follows the zoo's `nanodet.py` (Apache 2.0). COCO classes: 0 person,
1 bicycle, 2 car, 3 motorcycle, 5 bus, 7 truck.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

import cv2
import numpy as np

MODEL_SHA256 = "4b82da9944b88577175ee23a459dce2e26e6e4be573def65b1055dc2d9720186"
PERSON = (0,)
VEHICLE = (1, 2, 3, 5, 7)


class NanoDet:
    def __init__(self, model_path: str | Path, score_floor: float = 0.05, iou: float = 0.6, check_hash: bool = True):
        p = Path(model_path)
        if check_hash and hashlib.sha256(p.read_bytes()).hexdigest() != MODEL_SHA256:
            raise ValueError(f"unexpected model file {p}")
        self.net = cv2.dnn.readNet(str(p))
        self.size, self.strides, self.reg_max = 416, (8, 16, 32, 64), 7
        self.floor, self.iou = score_floor, iou
        self.project = np.arange(self.reg_max + 1, dtype=np.float32)
        self.mean = np.array([103.53, 116.28, 123.675], np.float32).reshape(1, 1, 3)
        self.std = np.array([57.375, 57.12, 58.395], np.float32).reshape(1, 1, 3)
        self.anchors = []
        for s in self.strides:
            n = self.size // s
            xv, yv = np.meshgrid(np.arange(n) * s, np.arange(n) * s)
            self.anchors.append(np.column_stack((xv.ravel() + 0.5 * (s - 1), yv.ravel() + 0.5 * (s - 1))))

    def detect(self, img: np.ndarray) -> np.ndarray:
        """Boxes in `img` pixels: rows (x1, y1, x2, y2, score, class)."""
        if img.ndim == 2:
            img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
        h, w = img.shape[:2]
        k = self.size / max(h, w)  # letterbox: keep aspect, pad bottom/right
        nh, nw = max(1, round(h * k)), max(1, round(w * k))
        pad = np.zeros((self.size, self.size, 3), np.uint8)
        pad[:nh, :nw] = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LINEAR)
        blob = cv2.dnn.blobFromImage((pad.astype(np.float32) - self.mean) / self.std)
        self.net.setInput(blob)
        outs = self.net.forward(self.net.getUnconnectedOutLayersNames())
        boxes, scores = [], []
        outs = [o.reshape(-1, o.shape[-1]) for o in outs]
        # pair class (80 wide) and box (4 x 8 wide) outputs by level size; output order differs between builds
        cls_l = sorted((o for o in outs if o.shape[1] == 80), key=len, reverse=True)
        reg_l = sorted((o for o in outs if o.shape[1] == 4 * (self.reg_max + 1)), key=len, reverse=True)
        anc_l = {len(a): (s, a) for s, a in zip(self.strides, self.anchors)}
        for cls, reg in zip(cls_l, reg_l):
            stride, anc = anc_l[len(cls)]
            e = np.exp(reg.reshape(-1, self.reg_max + 1))
            d = ((e / e.sum(1, keepdims=True)) @ self.project).reshape(-1, 4) * stride
            boxes.append(np.column_stack([anc[:, 0] - d[:, 0], anc[:, 1] - d[:, 1], anc[:, 0] + d[:, 2], anc[:, 1] + d[:, 3]]))
            scores.append(cls)
        b = np.clip(np.concatenate(boxes), 0, self.size)
        s = np.concatenate(scores)
        cid, conf = s.argmax(1), s.max(1)
        keep = conf >= self.floor
        if not keep.any():
            return np.zeros((0, 6), np.float32)
        b, cid, conf = b[keep], cid[keep], conf[keep]
        wh = b.copy()
        wh[:, 2:] -= wh[:, :2]
        idx = np.array(cv2.dnn.NMSBoxes(wh.tolist(), conf.tolist(), self.floor, self.iou)).ravel()
        if idx.size == 0:
            return np.zeros((0, 6), np.float32)
        return np.column_stack([b[idx] / k, conf[idx], cid[idx]]).astype(np.float32)

    def best_on_line(self, img: np.ndarray, p1, p2, classes=PERSON) -> float:
        """Highest score of a box of `classes` that the line segment (normalised p1-p2) passes through."""
        h, w = img.shape[:2]
        best = 0.0
        a = np.array([p1[0] * (w - 1), p1[1] * (h - 1)])
        c = np.array([p2[0] * (w - 1), p2[1] * (h - 1)])
        for x1, y1, x2, y2, sc, cl in self.detect(img):
            if int(cl) in classes and _seg_hits_box(a, c, x1, y1, x2, y2):
                best = max(best, float(sc))
        return best


def _seg_hits_box(a, b, x1, y1, x2, y2, n=32) -> bool:
    t = np.linspace(0.0, 1.0, n)[:, None]
    pts = a + t * (b - a)
    return bool(((pts[:, 0] >= x1) & (pts[:, 0] <= x2) & (pts[:, 1] >= y1) & (pts[:, 1] <= y2)).any())

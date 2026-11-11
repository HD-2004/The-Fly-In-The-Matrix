"""Per-camera detection loop, shared by the live worker and the replay tools."""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Iterable, Iterator

import cv2

from .config import AppConfig, CameraConfig, RecordConfig, StateConfig
from .detector import Detection, Detector, make_detector
from .events import Layout
from .source import Frame, FrameSource, RtspSource
from .state import CameraStateMachine, OpenEvent, Update
from .tripwire import TripwireRunner

SNAPSHOT_HEIGHT = 360  # sub stream decoded at <= 360 rows; the detector downsizes further


@dataclass
class EventRecord:
    key: str
    start_ts: float
    end_ts: float  # last motion
    peak_score: float
    peak_ts: float
    parent_key: str | None

    @classmethod
    def from_open(cls, ev: OpenEvent) -> "EventRecord":
        return cls(ev.key, ev.start_ts, ev.last_ts, ev.peak_score, ev.peak_ts, ev.parent_key)


def detection_loop(frames: Iterable[Frame], detector: Detector, sm: CameraStateMachine,
                   on_frame: Callable[[Frame, Detection], None] | None = None) -> Iterator[Update]:
    """Run detector + state machine over frames, yielding state/event updates."""
    last_ts = None
    for fr in frames:
        det = detector.process(fr.gray, fr.ts)
        if on_frame is not None:
            on_frame(fr, det)
        yield from sm.update(fr.ts, det.motion, det.score)
        last_ts = fr.ts
    if last_ts is not None:
        yield from sm.flush(last_ts)


HEARTBEAT_S = 5.0


class CameraWorker:
    """Live worker for one camera: decode the sub stream to gray, detect, drive
    the state machine, and emit messages for the event service.

    `emit` receives plain dicts (picklable, so they can cross a process queue).
    """

    def __init__(self, cam: CameraConfig, cfg: AppConfig, emit: Callable[[dict], None],
                 source_factory: Callable[[], FrameSource] | None = None):
        self.cam = cam
        self.cfg = cfg
        self.emit = emit
        self.layout = Layout(Path(cfg.storage.root))
        self.source_factory = source_factory or (
            lambda: RtspSource(cam.sub_url.get_secret_value(), height=SNAPSHOT_HEIGHT))
        self.source: FrameSource | None = None

    def _snapshot(self, ev: OpenEvent, gray) -> str | None:
        folder = self.layout.event_dir(self.cam.name, ev.start_ts, ev.key)
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / "snapshot.jpg"
        if cv2.imwrite(str(path), gray, [cv2.IMWRITE_JPEG_QUALITY, 85]):
            return str(path)
        return None

    def run(self, stop: threading.Event) -> None:
        kw = {"camera_gain": self.cam.camera_gain} if self.cam.detector == "night_mode" else {}
        detector = make_detector(self.cam.detector, self.cfg.detect, self.cam.mask, **kw)
        sm = CameraStateMachine(self.cfg.record, self.cfg.state)
        wires = TripwireRunner.from_config(self.cam, self.cfg.detect)
        self.source = self.source_factory()
        last_hb = 0.0
        name = self.cam.name
        cost_s, cost_n = 0.0, 0  # detection time since the last heartbeat (Health page, plan task 9.3)
        try:
            for fr in self.source.frames():
                if stop.is_set():
                    break
                t0 = time.perf_counter()
                det = detector.process(fr.gray, fr.ts)
                cost_s += time.perf_counter() - t0
                cost_n += 1
                for u in sm.update(fr.ts, det.motion, det.score):
                    self._emit_update(u, fr.gray)
                if wires is not None:
                    for w, c in wires.update(fr.gray, fr.ts, detector):
                        self._emit_crossing(w, c)
                if fr.ts - last_hb >= HEARTBEAT_S:
                    last_hb = fr.ts
                    ms = 1000.0 * cost_s / cost_n if cost_n else None
                    cost_s, cost_n = 0.0, 0
                    self.emit({"kind": "heartbeat", "camera": name, "ts": fr.ts, "ms_per_frame": ms})
        finally:
            if self.source is not None:
                self.source.close()
            if wires is not None:
                for w, c in wires.flush(time.time()):
                    self._emit_crossing(w, c)
            for u in sm.flush(time.time()):
                self._emit_update(u, None)

    def _emit_crossing(self, w, c) -> None:
        self.emit({"kind": "crossing", "camera": self.cam.name, "wire": c.wire, "start_ts": c.start_ts,
                   "ts": c.end_ts, "sign": c.sign, "arrow": w.arrow(c.sign), "alert": c.alert})

    def _emit_update(self, u: Update, gray) -> None:
        name = self.cam.name
        if u.kind == "state":
            self.emit({"kind": "state", "camera": name, "ts": u.ts, "state": u.state})
        elif u.kind == "open" and u.event is not None:
            snap = self._snapshot(u.event, gray) if gray is not None else None
            self.emit({"kind": "open", "camera": name, "event_id": u.event.key, "ts": u.event.start_ts,
                       "score": u.event.peak_score, "parent_id": u.event.parent_key, "snapshot": snap})
        elif u.kind == "close" and u.event is not None:
            e = u.event
            self.emit({"kind": "close", "camera": name, "event_id": e.key, "start_ts": e.start_ts,
                       "last_ts": e.last_ts, "peak_ts": e.peak_ts, "score": e.peak_score})


def replay_events(frames: Iterable[Frame], detector: Detector, record: RecordConfig,
                  state: StateConfig) -> list[EventRecord]:
    counter = iter(range(1, 1 << 30))
    sm = CameraStateMachine(record, state, id_factory=lambda: f"ev{next(counter)}")
    return [EventRecord.from_open(u.event) for u in detection_loop(frames, detector, sm)
            if u.kind == "close" and u.event is not None]

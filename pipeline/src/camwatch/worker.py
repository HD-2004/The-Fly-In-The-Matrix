"""Per-camera detection loop, shared by the live worker and the replay tools."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Iterable, Iterator

from .config import RecordConfig, StateConfig
from .detector import Detection, Detector
from .source import Frame
from .state import CameraStateMachine, OpenEvent, Update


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


def replay_events(frames: Iterable[Frame], detector: Detector, record: RecordConfig,
                  state: StateConfig) -> list[EventRecord]:
    counter = iter(range(1, 1 << 30))
    sm = CameraStateMachine(record, state, id_factory=lambda: f"ev{next(counter)}")
    return [EventRecord.from_open(u.event) for u in detection_loop(frames, detector, sm)
            if u.kind == "close" and u.event is not None]

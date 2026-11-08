"""Per-camera state machine. Pure logic: time comes from frame timestamps.

Camera state ("up fast, down slow"):
* IDLE -> ACTIVE on the first motion frame.
* ACTIVE -> IDLE after `idle_after_minutes` without motion, never before
  `min_dwell_seconds` in ACTIVE, and only when no event is open.
  In ACTIVE the main ring is not trimmed; in IDLE it keeps `main_ring_seconds`.

Events:
* open on motion; motion within `merge_window_seconds` of the last motion
  extends the same event; otherwise the event closes.
* an event longer than `max_clip_seconds` is closed and a linked child event
  (parent_key set) continues it.
* clip window = [start - pre_roll, last_motion + post_roll].
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass, field
from typing import Callable, Literal

from .config import RecordConfig, StateConfig

CamState = Literal["IDLE", "ACTIVE"]


def new_event_id() -> str:
    """Random, URL-safe, non-sequential id (72 bits)."""
    return secrets.token_urlsafe(9)


@dataclass
class OpenEvent:
    key: str
    start_ts: float
    last_ts: float
    peak_score: float = 0.0
    peak_ts: float = 0.0
    parent_key: str | None = None
    closed: bool = False

    def clip_window(self, rec: RecordConfig) -> tuple[float, float]:
        return self.start_ts - rec.pre_roll_seconds, self.last_ts + rec.post_roll_seconds


@dataclass
class Update:
    kind: Literal["open", "close", "state"]
    ts: float
    event: OpenEvent | None = None
    state: CamState | None = None


@dataclass
class CameraStateMachine:
    record: RecordConfig
    state_cfg: StateConfig
    id_factory: Callable[[], str] = new_event_id
    state: CamState = "IDLE"
    state_since: float | None = None
    last_motion: float | None = None
    current: OpenEvent | None = None
    _updates: list[Update] = field(default_factory=list)

    def _set_state(self, s: CamState, ts: float) -> None:
        if s != self.state:
            self.state = s
            self.state_since = ts
            self._updates.append(Update("state", ts, state=s))

    def _open(self, ts: float, score: float, parent: str | None = None) -> None:
        self.current = OpenEvent(self.id_factory(), ts, ts, score, ts, parent)
        self._updates.append(Update("open", ts, self.current))

    def _close(self, ts: float) -> None:
        ev, self.current = self.current, None
        if ev is not None:
            ev.closed = True
            self._updates.append(Update("close", ts, ev))

    def update(self, ts: float, motion: bool, score: float = 0.0) -> list[Update]:
        self._updates = []
        if self.state_since is None:
            self.state_since = ts
        ev = self.current
        if ev is not None and ts - ev.last_ts > self.record.merge_window_seconds:
            self._close(ts)
            ev = None
        if motion:
            self.last_motion = ts
            self._set_state("ACTIVE", ts)
            if ev is None:
                self._open(ts, score)
            else:
                ev.last_ts = ts
                if score > ev.peak_score:
                    ev.peak_score, ev.peak_ts = score, ts
                if ts - ev.start_ts >= self.record.max_clip_seconds:
                    self._close(ts)
                    self._open(ts, score, parent=ev.key)
        elif (
            self.state == "ACTIVE"
            and self.current is None
            and self.last_motion is not None
            and ts - self.last_motion >= self.state_cfg.idle_after_minutes * 60
            and ts - (self.state_since or ts) >= self.state_cfg.min_dwell_seconds
        ):
            self._set_state("IDLE", ts)
        return self._updates

    def flush(self, ts: float) -> list[Update]:
        self._updates = []
        self._close(ts)
        return self._updates

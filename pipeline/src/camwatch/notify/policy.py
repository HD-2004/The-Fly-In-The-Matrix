"""Notification policy: dedup, per-camera cooldown, hourly cap, quiet hours.

`decide()` returns one of
* "send"   - push now;
* "digest" - inside quiet hours: hold and send one summary when they end;
* "drop"   - duplicate, in cooldown, or over the hourly cap (counted as suppressed,
             and reported in the next message that does go out).
"""

from __future__ import annotations

import threading
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Callable


def parse_quiet(spec: str | None) -> tuple[int, int] | None:
    """'23:00-06:00' -> (1380, 360) minutes after midnight."""
    if not spec:
        return None
    a, b = spec.split("-")
    to_min = lambda s: int(s[:2]) * 60 + int(s[3:5])  # noqa: E731
    return to_min(a), to_min(b)


def in_quiet(ts: float, quiet: tuple[int, int] | None) -> bool:
    if not quiet:
        return False
    d = datetime.fromtimestamp(ts)
    m = d.hour * 60 + d.minute
    start, end = quiet
    return start <= m < end if start < end else (m >= start or m < end)


def quiet_end(ts: float, quiet: tuple[int, int]) -> float:
    """Next time (after ts) when quiet hours end."""
    d = datetime.fromtimestamp(ts)
    end = d.replace(hour=quiet[1] // 60, minute=quiet[1] % 60, second=0, microsecond=0)
    if end.timestamp() <= ts:
        end += timedelta(days=1)
    return end.timestamp()


@dataclass
class Policy:
    cooldown_s: float = 60
    max_per_hour: int = 20
    quiet_hours: str | None = "23:00-06:00"
    dedup_s: float = 300
    clock: Callable[[], float] = time.time
    _sent: deque = field(default_factory=deque)  # send timestamps, last hour
    _last_by_camera: dict = field(default_factory=dict)
    _seen: dict = field(default_factory=dict)  # dedup key -> ts
    suppressed: dict = field(default_factory=dict)  # camera -> count since its last send
    digest: list = field(default_factory=list)  # (ts, camera, event_id)
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def __post_init__(self):
        self._quiet = parse_quiet(self.quiet_hours)

    def decide(self, camera: str, key: str) -> str:
        now = self.clock()
        with self._lock:
            for k, t in list(self._seen.items()):
                if now - t > self.dedup_s:
                    del self._seen[k]
            if key in self._seen:
                return "drop"
            self._seen[key] = now
            if in_quiet(now, self._quiet):
                self.digest.append((now, camera, key))
                return "digest"
            last = self._last_by_camera.get(camera)
            while self._sent and self._sent[0] < now - 3600:
                self._sent.popleft()
            if (last is not None and now - last < self.cooldown_s) or len(self._sent) >= self.max_per_hour:
                self.suppressed[camera] = self.suppressed.get(camera, 0) + 1
                return "drop"
            self._sent.append(now)
            self._last_by_camera[camera] = now
            return "send"

    def take_suppressed(self, camera: str) -> int:
        with self._lock:
            return self.suppressed.pop(camera, 0)

    def take_digest(self) -> list:
        """Return held items once quiet hours are over."""
        with self._lock:
            if not self.digest or in_quiet(self.clock(), self._quiet):
                return []
            items, self.digest = self.digest, []
            return items

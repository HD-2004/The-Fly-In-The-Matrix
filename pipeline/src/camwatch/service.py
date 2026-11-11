"""Event service: the single owner of the SQLite writer.

Receives messages from camera workers (event open/close, state, heartbeat),
writes the event table, schedules clip promotion once the post-roll footage is
on disk, runs the janitor, and hands events to the notifier.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Protocol

from .config import AppConfig
from .events import EventStore, Janitor, Layout
from .promote import PromoteError, promote, select_segments
from .recorder import list_segments

log = logging.getLogger(__name__)

PROMOTE_GIVE_UP_S = 120.0  # promote with what exists if the closing segment never appears


class Notifier(Protocol):
    def event_opened(self, event_id: str, camera: str, ts: float, snapshot: Path | None,
                     direction: str | None = None) -> None: ...
    def health_alert(self, key: str, text: str) -> None: ...


@dataclass
class Pending:
    event_id: str
    camera: str
    clip_start: float
    clip_end: float
    snapshot_ts: float
    closed_at: float


class EventService:
    def __init__(self, cfg: AppConfig, store: EventStore | None = None, notifier: Notifier | None = None,
                 clock: Callable[[], float] = time.time, disk_free=None):
        self.cfg = cfg
        self.layout = Layout(Path(cfg.storage.root))
        self.layout.root.mkdir(parents=True, exist_ok=True)
        self.store = store or EventStore(self.layout.db())
        self.notifier = notifier
        self.clock = clock
        kw = {"disk_free": disk_free} if disk_free else {}
        self.janitor = Janitor(self.store, self.layout, [c.name for c in cfg.cameras], cfg.record, clock, **kw)
        self.pending: list[Pending] = []
        self.open_events: dict[str, tuple[str, float]] = {}  # camera -> (event id, clip start)
        self._last_janitor = 0.0
        self.camera_detector = {c.name: c.detector for c in cfg.cameras}
        self.gated = {c.name for c in cfg.cameras if c.tripwire_gate}
        self.held: dict[str, tuple[str, float, str | None]] = {}  # gated camera -> event waiting for a crossing
        self.last_closed: dict[str, tuple[str, float]] = {}  # camera -> (event id, last motion)
        self.recover_open_events()

    def recover_open_events(self) -> int:
        """Events still 'open' after a crash or restart: close them at their
        start (the last motion time is lost) and promote whatever footage covers
        [start - pre_roll, start + post_roll]."""
        r = self.cfg.record
        orphans = [e for e in self.store.older_than(self.clock() + 1) if e.status == "open"]
        for e in orphans:
            self.store.close_event(e.id, e.start_ts, e.score)
            self.pending.append(Pending(e.id, e.camera, e.start_ts - r.pre_roll_seconds,
                                        e.start_ts + r.post_roll_seconds, e.start_ts, self.clock()))
            log.warning("recovered open event %s on %s after restart", e.id, e.camera)
        for cam in {e.camera for e in orphans}:
            self._protect(cam)
        return len(orphans)

    # -- messages from workers ---------------------------------------------
    def handle(self, msg: dict) -> None:
        kind = msg["kind"]
        cam = msg["camera"]
        if kind == "open":
            ev_id = msg["event_id"]
            self.store.create(ev_id, cam, msg["ts"], self.camera_detector.get(cam, "?"), msg.get("score", 0.0),
                              msg.get("parent_id"))
            snap = msg.get("snapshot")
            if snap:
                self.store.update(ev_id, snapshot_path=self._rel(Path(snap)))
            clip_start = msg["ts"] - self.cfg.record.pre_roll_seconds
            self.open_events[cam] = (ev_id, clip_start)
            self._protect(cam)
            log.info("event %s opened on %s", ev_id, cam)
            if cam in self.gated:
                self.held[cam] = (ev_id, msg["ts"], snap)  # alert waits for an allowed-direction crossing
            else:
                self._notify(ev_id, cam, msg["ts"], snap)
        elif kind == "crossing":
            self._crossing(cam, msg)
        elif kind == "close":
            ev_id = msg["event_id"]
            self.store.close_event(ev_id, msg["last_ts"], msg.get("score", 0.0))
            r = self.cfg.record
            start = msg["start_ts"] - r.pre_roll_seconds
            end = msg["last_ts"] + r.post_roll_seconds
            self.pending.append(Pending(ev_id, cam, start, end, msg.get("peak_ts", msg["start_ts"]), self.clock()))
            if self.open_events.get(cam, ("",))[0] == ev_id:
                del self.open_events[cam]
            self.last_closed[cam] = (ev_id, msg["last_ts"])
            self._protect(cam)
        elif kind == "state":
            self.store.set_health(f"camera.{cam}.state", msg["state"])
        elif kind == "heartbeat":
            self.store.set_health(f"camera.{cam}.last_frame", f"{msg['ts']:.3f}")
            if msg.get("ms_per_frame") is not None:
                self.store.set_health(f"camera.{cam}.ms_per_frame", f"{float(msg['ms_per_frame']):.2f}")

    def _notify(self, ev_id: str, cam: str, ts: float, snap: str | None, direction: str | None = None) -> None:
        if not self.notifier:
            return
        kw = {"direction": direction} if direction else {}
        try:
            self.notifier.event_opened(ev_id, cam, ts, Path(snap) if snap else None, **kw)
        except Exception:  # never let notification break recording
            log.exception("notifier failed")

    CROSSING_SLACK_S = 2.0  # a crossing ends up to gap_s after motion; attach it to the event just closed

    def _crossing(self, cam: str, msg: dict) -> None:
        ev_id = self.open_events.get(cam, (None,))[0]
        if ev_id is None and cam in self.last_closed:
            cid, last = self.last_closed[cam]
            if msg["start_ts"] <= last + self.CROSSING_SLACK_S:
                ev_id = cid
        if ev_id is None:
            log.info("crossing on %s/%s outside any event", cam, msg["wire"])
            return
        label = f"{msg['wire']} {msg['arrow']}"
        self.store.add_direction(ev_id, label)
        held = self.held.get(cam)
        if msg.get("alert") and held and held[0] == ev_id:
            del self.held[cam]
            self._notify(ev_id, cam, held[1], held[2], label)

    def _rel(self, p: Path) -> str:
        return p.resolve().relative_to(self.layout.root.resolve()).as_posix()

    def _protect(self, cam: str) -> None:
        needed = [p.clip_start for p in self.pending if p.camera == cam]
        if cam in self.open_events:
            needed.append(self.open_events[cam][1])
        self.janitor.protect(cam, min(needed) if needed else None)

    # -- periodic work ------------------------------------------------------
    def tick(self) -> None:
        now = self.clock()
        for p in list(self.pending):
            segs = list_segments(self.layout.ring(p.camera))
            covered = any(s.start > p.clip_end for s in segs)  # closing segment finished
            if not covered and now - p.closed_at < PROMOTE_GIVE_UP_S and now < p.clip_end + PROMOTE_GIVE_UP_S:
                continue
            self.pending.remove(p)
            self._promote(p, segs)
            self._protect(p.camera)
        if now - self._last_janitor >= 30:
            self._last_janitor = now
            res = self.janitor.run_once()
            if res["guard"] and self.notifier:
                self.notifier.health_alert("disk_low", f"Disk low: deleted {res['guard']} oldest recordings")

    def _promote(self, p: Pending, segs) -> None:
        r = self.cfg.record
        chosen = select_segments(segs, p.clip_start, p.clip_end, r.segment_seconds)
        ev = self.store.get(p.event_id)
        if ev is None:
            return
        out_dir = self.layout.event_dir(p.camera, ev.start_ts, p.event_id)
        try:
            info = promote(chosen, out_dir, p.clip_start, p.clip_end, p.snapshot_ts, r.transcode)
        except (PromoteError, OSError) as exc:
            log.error("promotion of %s failed: %s", p.event_id, exc)
            self.store.update(p.event_id, clip_status="failed")
            return
        fields = {"clip_path": self._rel(info.clip), "codec": info.codec_out, "clip_status": "ready",
                  "clip_start_ts": info.start_ts, "clip_end_ts": info.start_ts + info.duration_s}
        if info.snapshot:
            fields["snapshot_path"] = self._rel(info.snapshot)
        self.store.update(p.event_id, **fields)
        log.info("event %s clip ready (%.1f s, %s%s)", p.event_id, info.duration_s, info.codec_out,
                 ", transcoded" if info.transcoded else "")

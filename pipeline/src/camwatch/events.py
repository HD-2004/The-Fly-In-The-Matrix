"""Event table in SQLite (WAL). One process owns the writer (`EventStore`);
the dashboard opens read-only connections (`EventReader`).

Paths are stored relative to the storage root; the browser never sees them.
"""

from __future__ import annotations

import logging
import secrets
import shutil
import sqlite3
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Iterator

from .recorder import list_segments

log = logging.getLogger(__name__)

SCHEMA = """
CREATE TABLE IF NOT EXISTS events (
    id            TEXT PRIMARY KEY,          -- random, non-sequential
    camera        TEXT NOT NULL,
    start_ts      REAL NOT NULL,             -- unix seconds, first motion
    end_ts        REAL,                      -- last motion
    duration_s    REAL,
    clip_start_ts REAL,                      -- start of the promoted footage
    clip_end_ts   REAL,
    snapshot_path TEXT,                      -- relative to storage root
    clip_path     TEXT,
    codec         TEXT,
    detector      TEXT NOT NULL,
    score         REAL NOT NULL DEFAULT 0,
    status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
    clip_status   TEXT NOT NULL DEFAULT 'pending' CHECK (clip_status IN ('pending','ready','failed','expired')),
    notified_at   REAL,
    link_nonce    TEXT NOT NULL,
    parent_id     TEXT REFERENCES events(id),
    created_at    REAL NOT NULL,
    direction     TEXT                       -- tripwire crossings, e.g. "door →, gate ←"
);
CREATE INDEX IF NOT EXISTS events_camera_start ON events(camera, start_ts DESC);
CREATE INDEX IF NOT EXISTS events_start ON events(start_ts DESC);
CREATE TABLE IF NOT EXISTS health (
    key        TEXT PRIMARY KEY,
    value      TEXT,
    updated_at REAL NOT NULL
);
"""

EVENT_COLUMNS = ["id", "camera", "start_ts", "end_ts", "duration_s", "clip_start_ts", "clip_end_ts",
                 "snapshot_path", "clip_path", "codec", "detector", "score", "status", "clip_status",
                 "notified_at", "link_nonce", "parent_id", "created_at", "direction"]


@dataclass
class Event:
    id: str
    camera: str
    start_ts: float
    end_ts: float | None
    duration_s: float | None
    clip_start_ts: float | None
    clip_end_ts: float | None
    snapshot_path: str | None
    clip_path: str | None
    codec: str | None
    detector: str
    score: float
    status: str
    clip_status: str
    notified_at: float | None
    link_nonce: str
    parent_id: str | None
    created_at: float
    direction: str | None = None

    @classmethod
    def from_row(cls, row: sqlite3.Row) -> "Event":
        keys = row.keys()
        return cls(**{k: row[k] for k in EVENT_COLUMNS if k in keys})


def new_nonce() -> str:
    return secrets.token_urlsafe(8)


def _connect(path: Path, readonly: bool = False) -> sqlite3.Connection:
    if readonly:
        conn = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True, check_same_thread=False, timeout=5)
    else:
        conn = sqlite3.connect(str(path), check_same_thread=False, timeout=5, isolation_level=None)
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("PRAGMA foreign_keys=ON")
    conn.row_factory = sqlite3.Row
    return conn


class EventStore:
    """The single writer. Thread-safe within its process."""

    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = _connect(self.path)
        self._conn.executescript(SCHEMA)
        cols = {r["name"] for r in self._conn.execute("PRAGMA table_info(events)")}
        if "direction" not in cols:  # databases made before tripwires: additive, existing rows keep NULL
            self._conn.execute("ALTER TABLE events ADD COLUMN direction TEXT")
        self._lock = threading.Lock()

    def close(self) -> None:
        self._conn.close()

    def _exec(self, sql: str, args: tuple = ()) -> sqlite3.Cursor:
        with self._lock:
            return self._conn.execute(sql, args)

    def create(self, id: str, camera: str, start_ts: float, detector: str, score: float = 0.0,
               parent_id: str | None = None) -> None:
        self._exec("INSERT INTO events (id, camera, start_ts, detector, score, link_nonce, parent_id, created_at)"
                   " VALUES (?,?,?,?,?,?,?,?)",
                   (id, camera, start_ts, detector, score, new_nonce(), parent_id, time.time()))

    def close_event(self, id: str, end_ts: float, score: float) -> None:
        self._exec("UPDATE events SET status='closed', end_ts=?, duration_s=?-start_ts, score=MAX(score, ?)"
                   " WHERE id=?", (end_ts, end_ts, score, id))

    def update(self, event_id: str, /, **fields: Any) -> None:
        bad = (set(fields) - set(EVENT_COLUMNS)) | ({"id"} & set(fields))
        if bad or not fields:
            raise ValueError(f"bad fields {sorted(bad)}")
        cols = ", ".join(f"{k}=?" for k in fields)  # names checked against the whitelist above
        self._exec(f"UPDATE events SET {cols} WHERE id=?", (*fields.values(), event_id))

    def add_direction(self, id: str, label: str) -> None:
        """Append one crossing label ("door →"); repeats of the same label are kept once."""
        with self._lock:
            row = self._conn.execute("SELECT direction FROM events WHERE id=?", (id,)).fetchone()
            if row is None:
                return
            parts = [p for p in (row["direction"] or "").split(", ") if p]
            if label not in parts:
                parts.append(label)
                self._conn.execute("UPDATE events SET direction=? WHERE id=?", (", ".join(parts), id))

    def revoke_links(self, id: str) -> None:
        self.update(id, link_nonce=new_nonce())

    def get(self, id: str) -> Event | None:
        row = self._exec("SELECT * FROM events WHERE id=?", (id,)).fetchone()
        return Event.from_row(row) if row else None

    def older_than(self, ts: float) -> list[Event]:
        rows = self._exec("SELECT * FROM events WHERE start_ts < ? ORDER BY start_ts", (ts,)).fetchall()
        return [Event.from_row(r) for r in rows]

    def oldest_with_clip(self, limit: int = 20) -> list[Event]:
        rows = self._exec("SELECT * FROM events WHERE clip_status='ready' ORDER BY start_ts LIMIT ?",
                          (limit,)).fetchall()
        return [Event.from_row(r) for r in rows]

    def delete(self, id: str) -> None:
        with self._lock:
            self._conn.execute("UPDATE events SET parent_id=NULL WHERE parent_id=?", (id,))
            self._conn.execute("DELETE FROM events WHERE id=?", (id,))

    def set_health(self, key: str, value: str) -> None:
        self._exec("INSERT INTO health(key, value, updated_at) VALUES (?,?,?)"
                   " ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
                   (key, value, time.time()))


class EventReader:
    """Read-only access for the dashboard."""

    def __init__(self, path: str | Path):
        self.path = Path(path)
        self._local = threading.local()

    def _conn(self) -> sqlite3.Connection:
        c = getattr(self._local, "conn", None)
        if c is None:
            c = self._local.conn = _connect(self.path, readonly=True)
        return c

    def get(self, id: str) -> Event | None:
        row = self._conn().execute("SELECT * FROM events WHERE id=?", (id,)).fetchone()
        return Event.from_row(row) if row else None

    def list(self, camera: str | None = None, since: float | None = None, until: float | None = None,
             limit: int = 100, offset: int = 0) -> list[Event]:
        where, args = [], []
        if camera:
            where.append("camera=?")
            args.append(camera)
        if since is not None:
            where.append("start_ts>=?")
            args.append(since)
        if until is not None:
            where.append("start_ts<?")
            args.append(until)
        sql = "SELECT * FROM events" + (" WHERE " + " AND ".join(where) if where else "")
        sql += " ORDER BY start_ts DESC LIMIT ? OFFSET ?"
        return [Event.from_row(r) for r in self._conn().execute(sql, (*args, limit, offset))]

    def neighbors(self, ev: Event) -> tuple[str | None, str | None]:
        """(newer id, older id) on the same camera, for prev/next navigation."""
        c = self._conn()
        newer = c.execute("SELECT id FROM events WHERE camera=? AND start_ts>? ORDER BY start_ts LIMIT 1",
                          (ev.camera, ev.start_ts)).fetchone()
        older = c.execute("SELECT id FROM events WHERE camera=? AND start_ts<? ORDER BY start_ts DESC LIMIT 1",
                          (ev.camera, ev.start_ts)).fetchone()
        return (newer["id"] if newer else None, older["id"] if older else None)

    def health(self) -> dict[str, tuple[str, float]]:
        return {r["key"]: (r["value"], r["updated_at"]) for r in self._conn().execute("SELECT * FROM health")}

    def iter_all(self) -> Iterator[Event]:
        for r in self._conn().execute("SELECT * FROM events ORDER BY start_ts"):
            yield Event.from_row(r)


# --------------------------------------------------------------------------
# Retention janitor and disk guard
# --------------------------------------------------------------------------



class UnsafePath(RuntimeError):
    pass


def safe_path(root: Path, rel: str | Path) -> Path:
    """Resolve `rel` under `root`; refuse anything that escapes it."""
    root = root.resolve()
    p = (root / rel).resolve()
    if p != root and not p.is_relative_to(root):
        raise UnsafePath(str(rel))
    return p


@dataclass
class Layout:
    root: Path

    def ring(self, camera: str) -> Path:
        return self.root / "ring" / camera

    def idle(self, camera: str) -> Path:
        return self.root / "idle" / camera

    def events_dir(self) -> Path:
        return self.root / "events"

    def event_dir(self, camera: str, start_ts: float, event_id: str) -> Path:
        stamp = time.strftime("%Y%m%d-%H%M%S", time.localtime(start_ts))
        return self.events_dir() / camera / f"{stamp}-{event_id}"

    def db(self) -> Path:
        return self.root / "events.db"


class Janitor:
    """Keeps storage bounded.

    * ring: main-stream segments older than `main_ring_seconds` are deleted,
      except those still needed by an open event or a pending promotion
      (`protect(camera, ts)` marks the oldest timestamp still needed);
    * retention: idle-tier segments older than `idle_retention_days`, events
      older than `event_retention_days`;
    * disk guard: while free space is below max(`min_free_gb`, `emergency_free_minutes`
      of recording at the measured write rate), delete the oldest idle-tier
      segment or event clip, oldest first.
    Every deletion is checked to be inside the storage root.
    """

    def __init__(self, store: EventStore, layout: Layout, cameras: list[str], record,
                 clock: Callable[[], float] = time.time,
                 disk_free: Callable[[Path], int] = lambda p: shutil.disk_usage(p).free):
        self.store = store
        self.layout = layout
        self.cameras = cameras
        self.rec = record
        self.clock = clock
        self.disk_free = disk_free
        self._protect: dict[str, float] = {}
        self.deleted: list[str] = []  # relative paths, for tests and /health

    def protect(self, camera: str, since_ts: float | None) -> None:
        if since_ts is None:
            self._protect.pop(camera, None)
        else:
            self._protect[camera] = since_ts

    def _rm(self, path: Path) -> int:
        p = safe_path(self.layout.root, path.resolve().relative_to(self.layout.root.resolve()))
        size = 0
        if p.is_dir():
            size = sum(f.stat().st_size for f in p.rglob("*") if f.is_file())
            shutil.rmtree(p)
        elif p.exists():
            size = p.stat().st_size
            p.unlink()
        self.deleted.append(p.relative_to(self.layout.root.resolve()).as_posix())
        return size

    def trim_rings(self) -> int:
        n = 0
        now = self.clock()
        for cam in self.cameras:
            keep_from = now - self.rec.main_ring_seconds
            if cam in self._protect:
                keep_from = min(keep_from, self._protect[cam] - self.rec.segment_seconds)
            segs = list_segments(self.layout.ring(cam))
            for i, s in enumerate(segs):
                end = segs[i + 1].start if i + 1 < len(segs) else None
                if s.complete and end is not None and end < keep_from:
                    self._rm(s.path)
                    n += 1
        return n

    def expire(self) -> int:
        n = 0
        now = self.clock()
        idle_cut = now - self.rec.idle_retention_days * 86400
        for cam in self.cameras:
            for s in list_segments(self.layout.idle(cam)):
                if s.complete and s.start < idle_cut:
                    self._rm(s.path)
                    n += 1
        for ev in self.store.older_than(now - self.rec.event_retention_days * 86400):
            if ev.status == "closed":
                self._delete_event(ev)
                n += 1
        return n

    def _delete_event(self, ev: Event) -> None:
        if ev.clip_path:
            folder = safe_path(self.layout.root, ev.clip_path).parent
            if folder.is_dir() and folder != self.layout.events_dir().resolve():
                self._rm(folder)
        self.store.delete(ev.id)

    def write_rate(self, window_s: float = 120.0) -> float:
        """Bytes per second written by all recorders over the last window."""
        now = self.clock()
        total = 0
        for cam in self.cameras:
            for d in (self.layout.ring(cam), self.layout.idle(cam)):
                for s in list_segments(d):
                    if s.start >= now - window_s:
                        try:
                            total += s.path.stat().st_size
                        except FileNotFoundError:
                            pass
        return total / window_s

    def required_free(self) -> float:
        return max(self.rec.min_free_gb * 1e9, self.rec.emergency_free_minutes * 60 * self.write_rate())

    def guard(self) -> int:
        need = self.required_free()
        n = 0
        while self.disk_free(self.layout.root) < need:
            victim = self._oldest()
            if victim is None:
                log.error("disk low and nothing left to delete")
                break
            ts, kind, obj = victim
            log.warning("disk guard: free space below %.1f GB, deleting oldest %s from %s", need / 1e9, kind,
                        time.strftime("%Y-%m-%d %H:%M", time.localtime(ts)))
            if kind == "idle":
                self._rm(obj.path)
            else:
                self._delete_event(obj)
            n += 1
        return n

    def _oldest(self):
        cands = []
        for cam in self.cameras:
            segs = [s for s in list_segments(self.layout.idle(cam)) if s.complete]
            if segs:
                cands.append((segs[0].start, "idle", segs[0]))
        evs = [e for e in self.store.older_than(self.clock() + 1) if e.status == "closed"]
        if evs:
            cands.append((evs[0].start_ts, "event", evs[0]))
        return min(cands, key=lambda c: c[0]) if cands else None

    def run_once(self) -> dict[str, int]:
        return {"ring": self.trim_rings(), "expired": self.expire(), "guard": self.guard()}

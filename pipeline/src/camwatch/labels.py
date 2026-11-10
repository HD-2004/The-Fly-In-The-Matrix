"""Owner labels for events ("real" or "false"), kept in their own SQLite file.

The event service is the only writer of events.db; the dashboard only reads it. Labels
are written by the dashboard, so they live in a separate file (`labels.db` next to
events.db) owned by the dashboard process. `tools/labels_export.py` joins both files into
a clip list for re-running the benchmarks on the owner's own footage (KR6).
"""

from __future__ import annotations

import sqlite3
import threading
import time
from pathlib import Path

LABELS = ("real", "false")
SCHEMA = """
CREATE TABLE IF NOT EXISTS labels (
    event_id   TEXT PRIMARY KEY,
    label      TEXT NOT NULL CHECK (label IN ('real','false')),
    updated_at REAL NOT NULL
);
"""


class LabelStore:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(str(self.path), check_same_thread=False, timeout=5, isolation_level=None)
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.executescript(SCHEMA)
        self._lock = threading.Lock()

    def set(self, event_id: str, label: str | None) -> None:
        with self._lock:
            if label is None:
                self._conn.execute("DELETE FROM labels WHERE event_id=?", (event_id,))
            elif label in LABELS:
                self._conn.execute("INSERT INTO labels(event_id, label, updated_at) VALUES (?,?,?) ON CONFLICT(event_id)"
                                   " DO UPDATE SET label=excluded.label, updated_at=excluded.updated_at",
                                   (event_id, label, time.time()))
            else:
                raise ValueError(f"label must be one of {LABELS}")

    def get(self, event_id: str) -> str | None:
        with self._lock:
            row = self._conn.execute("SELECT label FROM labels WHERE event_id=?", (event_id,)).fetchone()
        return row[0] if row else None

    def many(self, ids: list[str]) -> dict[str, str]:
        if not ids:
            return {}
        with self._lock:
            q = ",".join("?" * len(ids))
            return dict(self._conn.execute(f"SELECT event_id, label FROM labels WHERE event_id IN ({q})", ids))

    def all(self) -> dict[str, str]:
        with self._lock:
            return dict(self._conn.execute("SELECT event_id, label FROM labels"))

    def close(self) -> None:
        self._conn.close()

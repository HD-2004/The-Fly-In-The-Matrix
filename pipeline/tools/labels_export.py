"""Export the owner's labelled events (dashboard "Real" / "False alarm") for KR6.

    .venv\\Scripts\\python tools\\labels_export.py -c config.yaml [--out bench/own/labelled.json]

Writes one entry per labelled event that still has a clip: camera, detector, times, label
and the clip path (relative to the storage root). With >= 10 entries, KR1-KR3 can be
re-run on the owner's footage: "false" events give real false alarms per hour, "real"
events give real event recall for any detector replayed over the clip.
Prints a count per camera and label. Nothing leaves the machine.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from camwatch.config import load_config  # noqa: E402
from camwatch.events import EventReader, Layout  # noqa: E402
from camwatch.labels import LabelStore  # noqa: E402


def export(storage_root: Path) -> list[dict]:
    lay = Layout(storage_root)
    if not (storage_root / "labels.db").is_file():
        return []
    labels = LabelStore(storage_root / "labels.db").all()
    reader = EventReader(lay.db())
    out = []
    for eid, label in sorted(labels.items()):
        ev = reader.get(eid)
        if ev is None or ev.clip_status != "ready" or not ev.clip_path:
            continue
        out.append({"event_id": ev.id, "camera": ev.camera, "detector": ev.detector, "label": label,
                    "start_ts": ev.start_ts, "end_ts": ev.end_ts, "clip_start_ts": ev.clip_start_ts,
                    "clip_end_ts": ev.clip_end_ts, "clip": ev.clip_path, "direction": ev.direction})
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("-c", "--config", required=True)
    ap.add_argument("--out", default=str(ROOT / "bench" / "own" / "labelled.json"))
    a = ap.parse_args()
    cfg = load_config(Path(a.config))
    rows = export(Path(cfg.storage.root))
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps({"storage_root": str(cfg.storage.root), "events": rows}, indent=1))
    counts: dict[tuple[str, str], int] = {}
    for r in rows:
        counts[(r["camera"], r["label"])] = counts.get((r["camera"], r["label"]), 0) + 1
    for (cam, lab), n in sorted(counts.items()):
        print(f"{cam:20s} {lab:6s} {n}")
    print(f"{len(rows)} labelled events with clips -> {a.out}" + ("" if len(rows) >= 10 else " (KR6 needs >= 10)"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

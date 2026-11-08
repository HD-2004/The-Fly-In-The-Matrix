"""Replay a recorded clip through the same detector + state machine code.

    python tools/replay.py clip.mp4 [--detector running_avg] [--config config.yaml]

Prints the events as JSON. Timestamps come from the frames, not the clock.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from camwatch.config import DetectConfig, RecordConfig, StateConfig, load_config  # noqa: E402
from camwatch.detector import DETECTORS, make_detector  # noqa: E402
from camwatch.redact import install_logging  # noqa: E402
from camwatch.source import FileSource, ImageSequenceSource  # noqa: E402
from camwatch.worker import replay_events  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("clip", help="video file or image folder")
    ap.add_argument("--detector", choices=sorted(DETECTORS), default="running_avg")
    ap.add_argument("--config", help="config.yaml for detect/record/state sections")
    ap.add_argument("--fps", type=float, default=25.0, help="fps for image folders")
    args = ap.parse_args(argv)
    install_logging()
    if args.config:
        cfg = load_config(args.config)
        detect, record, state = cfg.detect, cfg.record, cfg.state
    else:
        detect, record, state = DetectConfig(), RecordConfig(), StateConfig()
    p = Path(args.clip)
    src = ImageSequenceSource(p, args.fps) if p.is_dir() else FileSource(p)
    events = replay_events(src.frames(), make_detector(args.detector, detect), record, state)
    json.dump([{"start": round(e.start_ts, 3), "end": round(e.end_ts, 3),
                "peak_score": round(e.peak_score, 4), "parent": e.parent_key} for e in events],
              sys.stdout, indent=2)
    print()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

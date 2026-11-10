"""Seed and data registry (PLAN.md 0.7). Every test claims its seed range here before it runs, so no
test reuses data another test has seen.

    python tools/seeds.py list
    python tools/seeds.py check 7000 7100          # exit 1 if [7000, 7100) overlaps a used range
    python tools/seeds.py claim 7000 7100 "phase 1 calibration"
In code: seeds.claim(7000, 7100, "phase 1 calibration")  # raises if it overlaps
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

REG = Path(__file__).resolve().parents[1] / "bench" / "used_seeds.json"

# Ranges used before the registry existed (from FINDINGS.md and the tools). Half-open [start, end).
HISTORIC = [
    (8, 9, "edge8 t8 direction rng"), (100, 140, "KR2 calibration (texture)"), (200, 240, "R1 calib texture"),
    (300, 340, "R1 calib backgrounds"), (500, 520, "edge8 walkers"), (4200, 4300, "fly42 real/syn/las"),
    (4300, 4400, "fly42 wire cases 23, 31, 32 (seed = 4300 + 100*case + ...)"), (4400, 4410, "fly42 loom"),
    (5200, 5260, "N1"), (5300, 5320, "N2 syn"), (5400, 5420, "N3 bird+ball"), (5450, 5460, "N3 control"),
    (5600, 5620, "N5 S1"), (5650, 5660, "N5 S3 / merge-window control"), (5700, 5720, "N5 S2 / merge-window I, H"),
    (5800, 5830, "N6 busy"), (5900, 5920, "N6 night"), (5950, 5960, "N6 control"), (6000, 6030, "N7 busy"),
    (6100, 6120, "N7 night"), (6150, 6160, "N7 control"), (9000, 9400, "KR2 test (9000 + 100*case + bg)"),
    (9100, 9500, "R1-T / R4 train (overlaps KR2 numbering; tools differ)"), (9300, 9700, "R2 test / R4 train"),
    (9500, 9900, "R3 / KR4 syn"), (9700, 10100, "R4 test"), (9900, 10300, "R5 test"),
]
DATA_SEEN = ["CDnet 2014: all 53 clips (tests and tuning)", "LASIESTA: all 48 sequences (R8, fly42 cases 15-18)"]


def _load() -> list[list]:
    if REG.is_file():
        return json.loads(REG.read_text())["ranges"]
    return [list(r) for r in HISTORIC]


def _save(ranges) -> None:
    REG.parent.mkdir(parents=True, exist_ok=True)
    REG.write_text(json.dumps({"ranges": ranges, "data_seen": DATA_SEEN}, indent=1))


def overlaps(start: int, end: int) -> list[list]:
    return [r for r in _load() if start < r[1] and r[0] < end]


def claim(start: int, end: int, why: str) -> None:
    hit = overlaps(start, end)
    if hit:
        raise ValueError(f"seeds [{start}, {end}) already used: {hit}")
    ranges = _load()
    ranges.append([start, end, why])
    _save(sorted(ranges))


def main() -> int:
    cmd = sys.argv[1] if len(sys.argv) > 1 else "list"
    if cmd == "list":
        if not REG.is_file():
            _save([list(r) for r in HISTORIC])
        for r in _load():
            print(f"{r[0]:>6}-{r[1]:<6} {r[2]}")
        return 0
    s, e = int(sys.argv[2]), int(sys.argv[3])
    if cmd == "check":
        hit = overlaps(s, e)
        print("free" if not hit else f"used: {hit}")
        return 1 if hit else 0
    claim(s, e, " ".join(sys.argv[4:]) or "unnamed")
    print(f"claimed [{s}, {e})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Warnings for config combinations that are valid but unwise (plan task 9.6).

Each warning cites the FINDINGS.md result behind it. Nothing here blocks startup:
`camwatch run` logs the warnings, `camwatch check -c config.yaml` prints them.
"""

from __future__ import annotations

from .config import AppConfig

TESTED_AT_200 = {"fly_stmd", "fly_coherent"}
SLOW = {"fly_stmd": 1.82, "fly_coherent": 1.97, "fly_hybrid": 1.84, "night_mode": 1.82, "mog2": 1.56}  # ms at 200 rows


def warnings(cfg: AppConfig) -> list[str]:
    out: list[str] = []
    d = cfg.detect
    for c in cfg.cameras:
        n = c.name
        if c.detector == "night_mode" and c.camera_gain:
            out.append(f"{n}: night_mode never switches while camera_gain is true (KR3; set camera_gain: false for a "
                       "camera without automatic gain).")
        if c.detector == "fly_hybrid" and not c.tripwires:
            out.append(f"{n}: fly_hybrid without tripwires costs extra CPU and gives the same events as "
                       "running_avg_local (KR1).")
        if c.tripwire_gate and all(t.allowed == "both" for t in c.tripwires):
            out.append(f"{n}: tripwire_gate with every line allowed 'both' only delays alerts; it filters nothing.")
        if c.detector in TESTED_AT_200 and d.analysis_height < 200:
            out.append(f"{n}: {c.detector} was tested at analysis_height 200 (FINDINGS N5, phase 3); "
                       f"{d.analysis_height} is untested.")
        if c.detector == "fly_stmd" and d.min_area_pct > 0.02:
            out.append(f"{n}: fly_stmd finds small targets only if min_area_pct is small; it was tested at 0.02 "
                       f"(now {d.min_area_pct}).")
        if c.detector == "reichardt":
            out.append(f"{n}: plain reichardt never beat the classic detectors on any held-out test; "
                       "running_avg_local is the default (FINDINGS).")
    total = sum(SLOW.get(c.detector, 1.0) for c in cfg.cameras) if d.analysis_height >= 200 else 0
    if total > 6.0:
        out.append(f"estimated detection cost {total:.1f} ms per frame set across {len(cfg.cameras)} cameras; "
                   "check the Health page under load (budget about 2 ms per camera).")
    if cfg.record.merge_window_seconds >= 30 and any(c.detector in ("running_avg_local", "fly_coherent") for c in cfg.cameras):
        out.append("merge_window_seconds 30: with steady nuisance motion (insects, rain on the lens) later people "
                   "fall inside one open event and get no new alert (FINDINGS merge-window test).")
    return out

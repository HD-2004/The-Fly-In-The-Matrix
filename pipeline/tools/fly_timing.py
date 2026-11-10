"""Timing score (report only): mean temporal IoU and onset error of matched events, N5 sets S1 and S2.

    python tools/fly_timing.py   # -> bench/fly_timing/report.md
Protocol: FINDINGS.md "Changes requested 2026-11-11", item 3. No verdicts.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import bench  # noqa: E402
import fly_kr as K  # noqa: E402
import fly_n5 as N5  # noqa: E402

OUT = ROOT / "bench" / "fly_timing"
SETS = ["S1 bird+ball", "S2 synthetic night"]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [j for j in N5.jobs() if j["set"] in SETS]
    res = K.run_pool(N5.job, jobs, 6)
    (OUT / "raw.json").write_text(json.dumps(res, default=float))
    lines = ["### Timing score, 200 rows (report only)", ""]
    names = [n for n in N5.NAMES if n != "fly_coherent@100"]
    for s in SETS:
        rows = [r for r in res if r["set"] == s]
        lines += [f"**{s}** ({len(rows)} units)", "",
                  "| detector | event F1 | event recall | mean IoU [95 %] | onset error s [95 %] |", "|---|---|---|---|---|"]
        for n in names:
            rs = [r["rows"][n] for r in rows]
            m = K.pool_rows(rs)
            ci = bench.bootstrap(rs, K.BOOT)
            lines.append(f"| {n} | {m['event_f1']:.3f} | {m['event_recall']:.3f} | "
                         f"{bench.fmt(m['mean_iou'], ci['mean_iou'], 3)} | {bench.fmt(m['onset_error_s'], ci['onset_error_s'], 3)} |")
        lines.append("")
    t = "\n".join(lines)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    print(t)


if __name__ == "__main__":
    main()

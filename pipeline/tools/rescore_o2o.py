"""PLAN.md 0.5: rerun N2, N3, N5 jobs (same seeds) to add one-to-one scores. Report only.

    python tools/rescore_o2o.py run [--workers 3]
    python tools/rescore_o2o.py report
Gate: every old field must equal the original run, row by row; otherwise the rescore is void.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tools")]

import edge8  # noqa: E402
import fly_kr as K  # noqa: E402
import fly_n5 as N5  # noqa: E402
import fly_next as NX  # noqa: E402

OUT = ROOT / "bench" / "rescore_o2o"
OLD = ["pred", "gt", "tp_pred", "tp_gt", "fa", "ftp", "ffp", "ffn", "frames"]


def n2_jobs():
    dets = ["running_avg", "running_avg_local", "mog2", "fly_coherent"]
    return NX.syn_jobs("n2", [1, 13], 5300, dets) + [
        {"test": "n2", "kind": "real", "unit": c, "spec": edge8._spec(c, "night"), "dets": dets} for c in edge8.NIGHT]


def n3_jobs():
    return (NX.syn_jobs("n3", [34, 35], 5400, NX.N3_DETS) + NX.syn_jobs("n3", [0], 5450, NX.N3_DETS) +
            [{"test": "n3", "kind": "real", "unit": s["name"], "spec": s, "dets": NX.N3_DETS} for s in K.heldout_specs()])


TESTS = {"n2": (n2_jobs, NX.job, ROOT / "bench" / "fly_next" / "n2.json"),
         "n3": (n3_jobs, NX.job, ROOT / "bench" / "fly_next" / "n3.json"),
         "n5": (N5.jobs, N5.job, ROOT / "bench" / "fly_n5" / "raw.json")}


def group(r, test):
    if test == "n5":
        return r["set"]
    if r.get("case") is None:
        return "real"
    return f"case {r['case']}"


def report():
    lines = ["### Rescore with one-to-one matching (report only)", ""]
    for t, (_, _, orig_p) in TESTS.items():
        p = OUT / f"{t}.json"
        if not p.is_file():
            lines.append(f"{t}: not run")
            continue
        new, old = json.loads(p.read_text()), json.loads(orig_p.read_text())
        bad = sum(1 for a, b in zip(new, old) for k in a["rows"] for f in OLD if a["rows"][k][f] != b["rows"][k][f])
        same = len(new) == len(old) and bad == 0
        lines += [f"**{t.upper()}**: gate (old fields identical, {len(new)} rows) → **{'ok' if same else f'VOID, {bad} diffs'}**", ""]
        if not same:
            continue
        lines += ["| set | detector | event F1 | o2o F1 [95 %] | merged pred | mean IoU |", "|---|---|---|---|---|---|"]
        for g in dict.fromkeys(group(r, t) for r in new):
            rows = [r for r in new if group(r, t) == g]
            for k in rows[0]["rows"]:
                col = [r["rows"][k] for r in rows]
                m = K.pool_rows(col)
                ci = __import__("bench").bootstrap(col, K.BOOT)
                lines.append(f"| {g} | {k} | {m['event_f1']:.3f} | {m['o2o_f1']:.3f} [{ci['o2o_f1'][0]:.3f}, {ci['o2o_f1'][1]:.3f}] | "
                             f"{m['merged_pred']:.0f} | {m['mean_iou']:.3f} |")
        lines.append("")
    t = "\n".join(lines)
    (OUT / "report.md").write_text(t, encoding="utf-8")
    return t


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["run", "report"])
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if a.cmd == "run":
        for t, (jobs, fn, _) in TESTS.items():
            print(t, flush=True)
            (OUT / f"{t}.json").write_text(json.dumps(K.run_pool(fn, jobs(), a.workers), default=float))
    print(report())


if __name__ == "__main__":
    main()

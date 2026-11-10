"""Long test run ("soak"): the local demo for many hours, sampled every minute.

    .venv\\Scripts\\python tools\\soak.py --hours 24            # runs the demo, writes bench/soak/
    .venv\\Scripts\\python tools\\soak.py --report              # summary of the last run

Runs tools/demo.py with two cameras on the same fake stream (running_avg and fly_hybrid),
so both detectors, recording, promotion, retention and the fake Zalo inbox are all
exercised. Every minute it records, for the whole process tree: memory (working set),
handle count and process count; storage size on disk; events in the database; messages
in the fake inbox; and whether the dashboard answers. Nothing leaves the machine.

Pass rule (written before the first run): no long-lived process dies or is replaced
(short ffmpeg jobs for clip saving come and go and are ignored), memory of the largest
process grows < 50 MB from hour 1 to the end, handles grow < 20 %, events keep coming
(each full hour has >= 1), and the dashboard answers every sample. Storage growth is
reported, not judged: the demo keeps every clip (30-day retention). The run stops early
if free disk falls below MIN_FREE_GB.
"""

from __future__ import annotations

import argparse
import csv
import json
import shutil
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "bench" / "soak"
DEMO = ROOT / "storage" / "demo"
MIN_FREE_GB = 25  # stop early rather than fill the disk
PS = ("Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,WorkingSetSize,HandleCount | "
      "ConvertTo-Json -Compress")


def tree(root_pid: int) -> list[dict]:
    raw = subprocess.run(["powershell", "-NoProfile", "-Command", PS], capture_output=True, text=True, timeout=60).stdout
    procs = json.loads(raw or "[]")
    kids: dict[int, list[dict]] = {}
    for p in procs:
        kids.setdefault(p["ParentProcessId"], []).append(p)
    out, todo = [], [root_pid]
    while todo:
        pid = todo.pop()
        for c in kids.get(pid, []):
            if c["ProcessId"] != root_pid:
                out.append(c)
                todo.append(c["ProcessId"])
    return out


def du(path: Path) -> int:
    return sum(f.stat().st_size for f in path.rglob("*") if f.is_file()) if path.exists() else 0


def events() -> int:
    db = DEMO / "data" / "events.db"
    if not db.exists():
        return 0
    try:
        con = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True, timeout=5)
        n = con.execute("SELECT COUNT(*) FROM events").fetchone()[0]
        con.close()
        return int(n)
    except sqlite3.Error:
        return -1


def run(hours: float) -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    (DEMO / "ready").unlink(missing_ok=True)
    log = (OUT / "demo.log").open("w", encoding="utf-8")
    demo = subprocess.Popen([sys.executable, str(ROOT / "tools" / "demo.py"), "--detector", "running_avg",
                             "--compare", "fly_hybrid"], cwd=ROOT, stdout=log, stderr=subprocess.STDOUT)
    for _ in range(120):
        if (DEMO / "ready").exists():
            break
        time.sleep(1)
    t0 = time.time()
    (OUT / "meta.json").write_text(json.dumps({"start": t0, "hours": hours, "demo_pid": demo.pid}))
    f = (OUT / "samples.csv").open("w", newline="", encoding="utf-8")
    w = csv.writer(f)
    w.writerow(["t_min", "procs", "pids", "ws_mb_total", "ws_mb_max", "handles", "storage_mb", "events", "inbox",
                "dash_ok"])
    try:
        while time.time() - t0 < hours * 3600 and demo.poll() is None:
            if shutil.disk_usage(ROOT).free < MIN_FREE_GB * 1e9:  # the demo keeps every clip (30-day retention)
                (OUT / "stopped_low_disk.txt").write_text(f"stopped at {time.time() - t0:.0f} s")
                break
            ps = tree(demo.pid)
            try:
                inbox = len(httpx.get("http://127.0.0.1:8091/api/messages", timeout=5).json())
            except Exception:
                inbox = -1
            try:
                dash = httpx.get("http://127.0.0.1:8080/login", timeout=5).status_code == 200
            except Exception:
                dash = False
            w.writerow([round((time.time() - t0) / 60, 2), len(ps), ";".join(str(p["ProcessId"]) for p in ps),
                        round(sum(p["WorkingSetSize"] for p in ps) / 2**20, 1),
                        round(max((p["WorkingSetSize"] for p in ps), default=0) / 2**20, 1),
                        sum(p["HandleCount"] for p in ps), round(du(DEMO / "data") / 2**20, 1), events(), inbox, int(dash)])
            f.flush()
            time.sleep(60)
    finally:
        f.close()
        demo.terminate()
        try:
            demo.wait(30)
        except subprocess.TimeoutExpired:
            demo.kill()
        log.close()
    print(report())
    return 0


def report() -> str:
    p = OUT / "samples.csv"
    if not p.is_file():
        return "soak: not run"
    rows = list(csv.DictReader(p.open(encoding="utf-8")))
    if len(rows) < 3:
        return f"soak: only {len(rows)} samples"
    num = lambda r, k: float(r[k])  # noqa: E731
    after1 = [r for r in rows if num(r, "t_min") >= 60] or rows
    first, last = after1[0], rows[-1]
    seen: dict[str, int] = {}
    for r in rows[1:]:  # first sample is taken while workers are still starting
        for pid in r["pids"].split(";"):
            seen[pid] = seen.get(pid, 0) + 1
    long_lived = {p for p, n in seen.items() if n >= 10}
    gone = long_lived - set(last["pids"].split(";"))
    hours = num(last, "t_min") / 60
    by_hour: dict[int, list[int]] = {}
    for r in rows:
        by_hour.setdefault(int(num(r, "t_min") // 60), []).append(int(r["events"]))
    ev_per_hour = [max(v) - min(v) for k, v in sorted(by_hour.items())][:-1] or [0]
    mem_growth = num(last, "ws_mb_max") - num(first, "ws_mb_max")
    total_growth = num(last, "ws_mb_total") - num(first, "ws_mb_total")
    h0, h1 = num(first, "handles"), num(last, "handles")
    dash_fail = sum(1 for r in rows if r["dash_ok"] != "1")
    checks = {
        "no long-lived process died": not gone,
        "largest process memory growth < 50 MB": mem_growth < 50,
        "handles growth < 20 %": h1 < 1.2 * max(1, h0),
        "events every hour": min(ev_per_hour) >= 1,
        "dashboard always answered": dash_fail == 0,
    }
    lines = [f"### Soak run: {hours:.1f} h, {len(rows)} samples", "",
             "| measure | from hour 1 | end |", "|---|---|---|",
             f"| processes | {first['procs']} | {last['procs']} |",
             f"| memory, all (MB) | {first['ws_mb_total']} | {last['ws_mb_total']} |",
             f"| memory, largest (MB) | {first['ws_mb_max']} | {last['ws_mb_max']} |",
             f"| handles | {first['handles']} | {last['handles']} |",
             f"| storage (MB) | {first['storage_mb']} | {last['storage_mb']} |",
             f"| events | {first['events']} | {last['events']} |",
             f"| fake Zalo messages | {first['inbox']} | {last['inbox']} |", "",
             f"Long-lived processes: {len(long_lived)}, gone by the end: {len(gone)}. Events per full hour: min {min(ev_per_hour)}, "
             f"max {max(ev_per_hour)}. Memory growth: largest {mem_growth:+.1f} MB, all {total_growth:+.1f} MB. "
             f"Dashboard failures: {dash_fail}.", ""]
    lines += [f"- {k}: **{'pass' if v else 'FAIL'}**" for k, v in checks.items()]
    text = "\n".join(lines)
    (OUT / "report.md").write_text(text, encoding="utf-8")
    return text


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--hours", type=float, default=24.0)
    ap.add_argument("--report", action="store_true")
    a = ap.parse_args()
    if a.report:
        print(report())
        return 0
    return run(a.hours)


if __name__ == "__main__":
    raise SystemExit(main())

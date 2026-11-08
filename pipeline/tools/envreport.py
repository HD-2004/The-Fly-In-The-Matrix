"""Print the environment report (OS, CPU, GPU, Python, ffmpeg, libraries, disk) as markdown."""

from __future__ import annotations

import importlib.metadata as md
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path


def _run(cmd: list[str]) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=20).stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return ""


def cpu_name() -> str:
    if sys.platform == "win32":
        out = _run(["powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_Processor).Name"])
        if out:
            return out
    return platform.processor() or "unknown"


def gpus() -> str:
    if sys.platform == "win32":
        out = _run(["powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).Name -join '; '"])
        if out:
            return out
    out = _run(["nvidia-smi", "--query-gpu=name,driver_version", "--format=csv,noheader"])
    return out or "none found"


def main() -> int:
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.cwd()
    du = shutil.disk_usage(root)
    rows = [
        ("OS", f"{platform.system()} {platform.release()} ({platform.version()})"),
        ("CPU", f"{cpu_name()} ({os.cpu_count()} logical cores)"),
        ("GPU", gpus()),
        ("Python", sys.version.split()[0]),
        ("ffmpeg", (_run(["ffmpeg", "-version"]).splitlines() or ["not found"])[0]),
        ("ffprobe", (_run(["ffprobe", "-version"]).splitlines() or ["not found"])[0]),
        ("Disk free", f"{du.free / 1e9:.1f} GB of {du.total / 1e9:.1f} GB at {root}"),
    ]
    for pkg in ["numpy", "opencv-python-headless", "pydantic", "fastapi", "starlette", "uvicorn",
                "jinja2", "python-multipart", "argon2-cffi", "httpx", "pyyaml", "pytest"]:
        try:
            rows.append((pkg, md.version(pkg)))
        except md.PackageNotFoundError:
            rows.append((pkg, "not installed"))
    print("| Item | Value |\n|---|---|")
    for k, v in rows:
        print(f"| {k} | {v} |")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

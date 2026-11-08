import os
import shutil
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

# winget installs ffmpeg into the user PATH; make it visible to old shells too.
if not shutil.which("ffmpeg") and sys.platform == "win32":
    links = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Links"
    if links.is_dir():
        os.environ["PATH"] = str(links) + os.pathsep + os.environ["PATH"]

from camwatch import redact  # noqa: E402


@pytest.fixture(autouse=True)
def _clean_secrets():
    redact.clear_secrets()
    yield
    redact.clear_secrets()


@pytest.fixture(scope="session")
def clips(tmp_path_factory):
    import synth

    d = tmp_path_factory.mktemp("clips")
    return {k: synth.write_clip(d / f"{k}.mp4", k)
            for k in ["static", "moving_block", "brightness_jump", "light_toggle"]}

"""M1: config, FrameSource, replay with golden events, redaction."""

import json
import logging
import subprocess
import sys
from pathlib import Path

import pytest

from camwatch import redact
from camwatch.config import ConfigError, DetectConfig, RecordConfig, StateConfig, load_config
from camwatch.detector import make_detector
from camwatch.source import FileSource, RtspSource, SourceError
from camwatch.worker import replay_events

ROOT = Path(__file__).resolve().parents[1]
GOLDEN = Path(__file__).parent / "golden"

CONFIG = """
cameras:
  - name: front
    main_url: rtsp://${CAM_USER}:${CAM_PASS}@192.168.1.10/main
    sub_url: rtsp://${CAM_USER}:${CAM_PASS}@192.168.1.10/sub
web:
  admin_password_hash: ${ADMIN_PASSWORD_HASH}
  link_signing_key: ${LINK_SIGNING_KEY}
storage:
  root: ./storage
"""

ENV = {"CAM_USER": "admin", "CAM_PASS": "hunter2-Secret", "ADMIN_PASSWORD_HASH": "$argon2id$x",
       "LINK_SIGNING_KEY": "k" * 32}


def test_config_env_substitution_and_defaults(tmp_path):
    p = tmp_path / "c.yaml"
    p.write_text(CONFIG)
    cfg = load_config(p, env=ENV)
    cam = cfg.cameras[0]
    assert cam.main_url.get_secret_value() == "rtsp://admin:hunter2-Secret@192.168.1.10/main"
    assert "hunter2" not in repr(cfg)
    r = cfg.record
    assert (r.segment_seconds, r.main_ring_seconds, r.pre_roll_seconds, r.post_roll_seconds) == (10, 30, 5, 10)
    assert (r.merge_window_seconds, r.max_clip_seconds) == (30, 300)
    assert (r.event_retention_days, r.idle_retention_days, r.emergency_free_minutes) == (30, 7, 60)
    assert cam.detector == "running_avg_local"  # product default, changed 2026-11-11 (FINDINGS.md)
    assert cfg.web.bind == "127.0.0.1:8080"


def test_config_missing_env_names_variable_only(tmp_path):
    p = tmp_path / "c.yaml"
    p.write_text(CONFIG)
    env = dict(ENV)
    del env["CAM_PASS"]
    with pytest.raises(ConfigError, match="CAM_PASS"):
        load_config(p, env=env)


def test_config_errors_are_redacted(tmp_path):
    p = tmp_path / "c.yaml"
    p.write_text(CONFIG.replace("name: front", "name: Front Door"))  # invalid name
    with pytest.raises(ConfigError) as ei:
        load_config(p, env=ENV)
    assert "hunter2" not in str(ei.value)


def test_example_config_validates():
    load_config(ROOT / "config.example.yaml", env={**ENV, "ZALO_BOT_TOKEN": "1:x", "ZALO_CHAT_ID": "c1"})


def test_redact_patterns():
    redact.register_secret("tok_ABCDEF123")
    s = ("rtsp://admin:pw@10.0.0.2:554/main https://bot-api.zaloplatforms.com/bot123:abc/sendMessage "
         "/events/x?t=abc.def&y=1 and tok_ABCDEF123")
    out = redact.redact(s)
    assert "admin:pw" not in out and "rtsp://***@10.0.0.2" in out
    assert "123:abc" not in out and "/bot***/" in out
    assert "t=abc.def" not in out and "t=***" in out
    assert "tok_ABCDEF123" not in out


def test_file_source_timestamps_come_from_frames(clips):
    frames = list(FileSource(clips["static"]).frames())
    assert len(frames) == 200
    assert frames[0].ts == pytest.approx(0.0, abs=1e-6)
    assert frames[-1].ts == pytest.approx(19.9, abs=0.01)
    assert frames[0].gray.ndim == 2


def _events(clip, name="running_avg"):
    ev = replay_events(FileSource(clip).frames(), make_detector(name, DetectConfig()), RecordConfig(), StateConfig())
    return [{"start": round(e.start_ts, 1), "end": round(e.end_ts, 1)} for e in ev]


def test_replay_matches_golden_events(clips):
    golden = json.loads((GOLDEN / "synthetic.json").read_text())
    for kind, expected in golden.items():
        got = _events(clips[kind])
        assert len(got) == len(expected), (kind, got)
        for g, e in zip(got, expected):
            assert abs(g["start"] - e["start"]) <= 0.21 and abs(g["end"] - e["end"]) <= 0.21, (kind, got)


def test_replay_tool_cli(clips):
    out = subprocess.run([sys.executable, str(ROOT / "tools" / "replay.py"), str(clips["moving_block"])],
                         capture_output=True, text=True, check=True).stdout
    assert len(json.loads(out)) == 1


def test_rtsp_source_never_logs_credentials(caplog):
    redact.install_logging()
    url = "rtsp://admin:VerySecretPw@127.0.0.1:1/stream"
    redact.register_secret("VerySecretPw")
    caplog.set_level(logging.DEBUG)
    src = RtspSource(url, stall_timeout_s=3)
    with pytest.raises(SourceError) as ei:
        next(src.frames())
    logging.getLogger("t").error("failed opening %s", url)
    text = caplog.text + str(ei.value)
    assert "failed opening rtsp://***@127.0.0.1:1/stream" in caplog.text
    assert "VerySecretPw" not in text
    assert "admin:" not in text

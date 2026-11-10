"""Configuration: YAML validated by pydantic, with ${ENV} substitution.

Secrets never live in the YAML. Values like `${CAM_PASS}` are filled in from the
process environment (optionally loaded from an untracked `.env`). Every
substituted value is registered with the redactor, and secret fields are
`SecretStr` so they do not appear in reprs or validation errors.
"""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Literal, Mapping

import yaml
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator

from . import redact

_ENV_REF = re.compile(r"\$\{([A-Za-z_][A-Za-z0-9_]*)\}")

DetectorName = Literal["running_avg", "frame_diff", "mog2", "knn", "reichardt", "running_avg_local", "fly_hybrid",
                       "night_mode", "fly_coherent", "fly_stmd"]


class ConfigError(ValueError):
    pass


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class TripwireConfig(_Model):
    """A line in normalised coordinates. Positive direction: the line direction turned
    90 degrees on screen (a line drawn top -> bottom: positive = left -> right).
    Tested only in scenes without moving water or trees in the line zone (FINDINGS.md KR2)."""

    name: str = Field(pattern=r"^[a-z0-9_-]{1,32}$")
    p1: tuple[float, float]
    p2: tuple[float, float]
    allowed: Literal["positive", "negative", "both"] = "both"

    @field_validator("p1", "p2")
    @classmethod
    def _inside(cls, v: tuple[float, float]) -> tuple[float, float]:
        if not all(0.0 <= c <= 1.0 for c in v):
            raise ValueError("tripwire points must be in [0, 1]")
        return v

    @model_validator(mode="after")
    def _not_a_point(self) -> "TripwireConfig":
        if self.p1 == self.p2:
            raise ValueError("tripwire p1 and p2 must differ")
        return self


class CameraConfig(_Model):
    name: str = Field(pattern=r"^[a-z0-9_-]{1,32}$")
    main_url: SecretStr
    sub_url: SecretStr
    detector: DetectorName = "running_avg_local"  # product default changed 2026-11-11 by user request (FINDINGS.md)
    # polygons in normalized coordinates [[x, y], ...]; masked areas are ignored
    mask: list[list[tuple[float, float]]] = []
    fps: float | None = None  # sub-stream fps if known; used only for reporting
    camera_gain: bool = True  # camera has automatic gain; night_mode only switches when False
    # Direction lines (off by default). Need detector fly_hybrid, which supplies the Reichardt direction.
    tripwires: list[TripwireConfig] = Field(default_factory=list, max_length=4)
    tripwire_presence: int = Field(30, ge=1, le=255)  # running_avg_local threshold in the line zone (R1 calibration)
    tripwire_gate: bool = False  # True: send the Zalo alert only after an allowed-direction crossing

    @model_validator(mode="after")
    def _tripwires_need_fly(self) -> "CameraConfig":
        if self.tripwires and self.detector != "fly_hybrid":
            raise ValueError("tripwires need detector: fly_hybrid")
        if self.tripwire_gate and not self.tripwires:
            raise ValueError("tripwire_gate needs at least one tripwire")
        if len({t.name for t in self.tripwires}) != len(self.tripwires):
            raise ValueError("tripwire names must be unique per camera")
        return self


class DetectConfig(_Model):
    # All values are suggestions from the research; tune with tools/bench.py.
    analysis_height: int = Field(100, ge=48, le=720)
    blur_kernel: int = Field(5, ge=1, le=31)
    threshold: int = Field(30, ge=1, le=255)
    min_area_pct: float = Field(0.1, gt=0, le=100)
    alpha: float = Field(0.01, gt=0, le=1)
    global_change_gate: float = Field(0.8, gt=0, le=1)
    min_consecutive_frames: int = Field(2, ge=1, le=50)

    @field_validator("blur_kernel")
    @classmethod
    def _odd(cls, v: int) -> int:
        if v % 2 == 0:
            raise ValueError("blur_kernel must be odd")
        return v


class RecordConfig(_Model):
    segment_seconds: int = Field(10, ge=2, le=60)
    main_ring_seconds: int = Field(30, ge=10)
    pre_roll_seconds: int = Field(5, ge=0, le=60)
    post_roll_seconds: int = Field(10, ge=0, le=120)
    merge_window_seconds: int = Field(30, ge=0)
    max_clip_seconds: int = Field(300, ge=30)
    event_retention_days: float = Field(30, gt=0)
    idle_retention_days: float = Field(7, gt=0)
    min_free_gb: float = Field(20, ge=0)
    emergency_free_minutes: float = Field(60, ge=0)
    transcode: Literal["auto", "libx264", "h264_nvenc"] = "auto"

    @model_validator(mode="after")
    def _ring_covers_pre_roll(self) -> "RecordConfig":
        if self.main_ring_seconds < self.pre_roll_seconds + self.segment_seconds:
            raise ValueError("main_ring_seconds must be >= pre_roll_seconds + segment_seconds")
        return self


class StateConfig(_Model):
    idle_after_minutes: float = Field(10, ge=0)
    min_dwell_seconds: float = Field(60, ge=0)


class Go2rtcConfig(_Model):
    binary: str = "go2rtc"
    api_port: int = 1984


class LiveConfig(_Model):
    go2rtc: Go2rtcConfig = Go2rtcConfig()
    default_stream: Literal["sub", "main"] = "sub"
    max_viewers_per_camera: int = Field(2, ge=1, le=16)


class WebConfig(_Model):
    bind: str = "127.0.0.1:8080"
    public_base_url: str = "http://127.0.0.1:8080"
    admin_password_hash: SecretStr
    link_signing_key: SecretStr
    session_hours: float = 12
    link_ttl_hours: float = 24

    @field_validator("bind")
    @classmethod
    def _bind_has_host(cls, v: str) -> str:
        host, _, port = v.rpartition(":")
        if not host or not port.isdigit():
            raise ValueError("bind must be host:port with an explicit host")
        return v

    @property
    def host(self) -> str:
        return self.bind.rpartition(":")[0]

    @property
    def port(self) -> int:
        return int(self.bind.rpartition(":")[2])


class ZaloConfig(_Model):
    bot_token: SecretStr | None = None
    chat_id: SecretStr | None = None
    api_base: str = "https://bot-api.zaloplatforms.com"


class NotifyConfig(_Model):
    zalo: ZaloConfig = ZaloConfig()
    cooldown_seconds: float = 60
    max_per_hour: int = 20
    quiet_hours: str | None = "23:00-06:00"
    dedup_seconds: float = 300

    @field_validator("quiet_hours")
    @classmethod
    def _quiet(cls, v: str | None) -> str | None:
        if v and not re.fullmatch(r"\d{2}:\d{2}-\d{2}:\d{2}", v):
            raise ValueError("quiet_hours must look like HH:MM-HH:MM")
        return v


class StorageConfig(_Model):
    root: Path


class AppConfig(_Model):
    cameras: list[CameraConfig] = Field(min_length=1, max_length=4)
    # Product default: 200 analysis rows + min area 0.02 % (FINDINGS.md N3, N5). The DetectConfig class
    # default stays at 100 rows, so the research tools keep the settings their results were run with.
    detect: DetectConfig = DetectConfig(analysis_height=200, min_area_pct=0.02, threshold=45)

    @model_validator(mode="before")
    @classmethod
    def _detect_product_defaults(cls, data):
        # A detect section that leaves these two out gets the same product defaults as no section.
        if isinstance(data, dict) and isinstance(data.get("detect"), dict):
            d = {"analysis_height": 200, "min_area_pct": 0.02, "threshold": 45, **data["detect"]}
            data = {**data, "detect": d}
        return data
    record: RecordConfig = RecordConfig()
    state: StateConfig = StateConfig()
    live: LiveConfig = LiveConfig()
    web: WebConfig
    notify: NotifyConfig = NotifyConfig()
    storage: StorageConfig

    @model_validator(mode="after")
    def _unique_names(self) -> "AppConfig":
        names = [c.name for c in self.cameras]
        if len(names) != len(set(names)):
            raise ValueError("camera names must be unique")
        return self


def load_dotenv(path: Path, env: dict[str, str]) -> None:
    """Minimal KEY=VALUE loader. Existing environment values win."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        env.setdefault(key, value)


def _substitute(node, env: Mapping[str, str], used: set[str]):
    if isinstance(node, str):
        def repl(m: re.Match) -> str:
            name = m.group(1)
            if name not in env:
                raise ConfigError(f"environment variable {name} is not set")
            used.add(name)
            return env[name]
        return _ENV_REF.sub(repl, node)
    if isinstance(node, list):
        return [_substitute(x, env, used) for x in node]
    if isinstance(node, dict):
        return {k: _substitute(v, env, used) for k, v in node.items()}
    return node


def load_config(path: str | Path, env: Mapping[str, str] | None = None, dotenv: str | Path | None = None) -> AppConfig:
    path = Path(path)
    if env is None:
        merged = dict(os.environ)
        load_dotenv(Path(dotenv) if dotenv else path.parent / ".env", merged)
        env = merged
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    used: set[str] = set()
    data = _substitute(raw, env, used)
    for name in used:
        redact.register_secret(env[name])
    try:
        cfg = AppConfig.model_validate(data)
    except Exception as exc:  # pydantic errors may echo input values
        raise ConfigError(redact.redact(str(exc))) from None
    for cam in cfg.cameras:
        redact.register_secret(cam.main_url.get_secret_value())
        redact.register_secret(cam.sub_url.get_secret_value())
    return cfg

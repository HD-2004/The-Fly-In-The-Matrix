"""Strip credentials from URLs, tokens and log records.

ffmpeg echoes input URLs on stderr, the Zalo API puts the bot token in the URL
path, and signed links carry a token in the query string. Every log line passes
through `redact()` before it is written.
"""

from __future__ import annotations

import logging
import re
import threading

_lock = threading.Lock()
_secrets: set[str] = set()

# scheme://user:pass@host  ->  scheme://***@host
_USERINFO = re.compile(r"(?P<scheme>[a-zA-Z][a-zA-Z0-9+.-]*://)[^/\s@]+@")
# Zalo / Telegram style: /bot<token>/method
_BOT_PATH = re.compile(r"(?<![/:])/bot[^/\s]+/")
# token-like query parameters
_QUERY = re.compile(r"(?i)([?&](?:t|token|key|sig|password|pass|pwd)=)[^&\s\"']+")
_MASK = "***"


def register_secret(value: str | None) -> None:
    """Remember a literal secret value so it is masked wherever it appears."""
    if value and len(value) >= 4:
        with _lock:
            _secrets.add(value)


def clear_secrets() -> None:
    with _lock:
        _secrets.clear()


def redact(text: str) -> str:
    if not text:
        return text
    out = _USERINFO.sub(lambda m: m.group("scheme") + _MASK + "@", text)
    out = _BOT_PATH.sub("/bot" + _MASK + "/", out)
    out = _QUERY.sub(lambda m: m.group(1) + _MASK, out)
    with _lock:
        secrets = sorted(_secrets, key=len, reverse=True)
    for s in secrets:
        out = out.replace(s, _MASK)
    return out


class RedactingFilter(logging.Filter):
    """Render the record once, redact it, and freeze the result."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            msg = record.getMessage()
        except Exception:  # pragma: no cover - malformed record
            msg = str(record.msg)
        record.msg = redact(msg)
        record.args = None
        if record.exc_info and not record.exc_text:
            record.exc_text = logging.Formatter().formatException(record.exc_info)
        if record.exc_text:
            record.exc_text = redact(record.exc_text)
        return True


def install_logging(level: int = logging.INFO) -> None:
    """Configure root logging with redaction on every handler."""
    root = logging.getLogger()
    if not root.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
        root.addHandler(handler)
    for h in root.handlers:
        if not any(isinstance(f, RedactingFilter) for f in h.filters):
            h.addFilter(RedactingFilter())
    root.setLevel(level)

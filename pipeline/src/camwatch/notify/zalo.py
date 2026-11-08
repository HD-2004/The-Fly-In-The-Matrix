"""Zalo Bot Platform client (official HTTP API only).

Docs: https://bot.zapps.me/docs/ (sendMessage, sendPhoto, getUpdates, error codes).
* `POST {base}/bot{TOKEN}/sendMessage`  chat_id, text (1-2000 chars)
* `POST {base}/bot{TOKEN}/sendPhoto`    chat_id, photo (image URL), caption
* responses: {"ok": true, "result": ...}; errors carry error_code/description.
  429 = "Quota exceeded"; limits are not published, so we back off exponentially.
The token sits in the URL path; every log line goes through the redactor.
"""

from __future__ import annotations

import logging
import random
import time
from dataclasses import dataclass
from typing import Callable

import httpx

from ..redact import redact, register_secret

log = logging.getLogger(__name__)

MAX_TEXT = 2000


class ZaloError(RuntimeError):
    def __init__(self, code: int | None, description: str):
        super().__init__(f"zalo error {code}: {description}")
        self.code = code


@dataclass
class Backoff:
    base_s: float = 1.0
    max_s: float = 60.0
    tries: int = 6
    jitter: float = 0.3
    sleep: Callable[[float], None] = time.sleep
    rng: random.Random = random.Random()

    def delay(self, attempt: int) -> float:
        d = min(self.max_s, self.base_s * 2 ** attempt)
        return d * (1 + self.rng.uniform(-self.jitter, self.jitter))


class ZaloClient:
    def __init__(self, token: str, api_base: str = "https://bot-api.zaloplatforms.com",
                 transport: httpx.BaseTransport | None = None, backoff: Backoff | None = None,
                 timeout: float = 15.0):
        register_secret(token)
        self._url = f"{api_base.rstrip('/')}/bot{token}"
        self.http = httpx.Client(transport=transport, timeout=timeout)
        self.backoff = backoff or Backoff()
        self.calls = 0
        self.retries_429 = 0

    def _call(self, method: str, payload: dict) -> dict:
        last: Exception | None = None
        for attempt in range(self.backoff.tries):
            self.calls += 1
            try:
                r = self.http.post(f"{self._url}/{method}", json=payload)
            except httpx.HTTPError as exc:  # network: retry
                last = ZaloError(None, redact(str(exc)))
                self.backoff.sleep(self.backoff.delay(attempt))
                continue
            try:
                body = r.json()
            except ValueError:
                body = {"ok": False, "error_code": r.status_code, "description": r.text[:200]}
            code = body.get("error_code") or (r.status_code if r.status_code >= 400 else None)
            if body.get("ok") and r.status_code < 400:
                return body.get("result") or {}
            desc = redact(str(body.get("description", "")))
            if code == 429 or r.status_code == 429:
                self.retries_429 += 1
                retry_after = r.headers.get("retry-after")
                delay = float(retry_after) if retry_after and retry_after.isdigit() else self.backoff.delay(attempt)
                log.warning("zalo %s: 429 quota exceeded, retry in %.1f s", method, delay)
                self.backoff.sleep(delay)
                last = ZaloError(429, desc)
                continue
            if code in (408,) or (code or 0) >= 500:
                last = ZaloError(code, desc)
                self.backoff.sleep(self.backoff.delay(attempt))
                continue
            raise ZaloError(code, desc)  # 400/401/403/404: not retryable
        raise last or ZaloError(None, "giving up")

    def send_message(self, chat_id: str, text: str) -> dict:
        return self._call("sendMessage", {"chat_id": chat_id, "text": text[:MAX_TEXT]})

    def send_photo(self, chat_id: str, photo_url: str, caption: str = "") -> dict:
        payload = {"chat_id": chat_id, "photo": photo_url}
        if caption:
            payload["caption"] = caption[:MAX_TEXT]
        return self._call("sendPhoto", payload)

    def get_me(self) -> dict:
        return self._call("getMe", {})

    def get_updates(self) -> list[dict]:
        """The docs sample shows `result` as one object; handle a list too."""
        res = self._call("getUpdates", {})
        if isinstance(res, list):
            return res
        return [res] if res else []

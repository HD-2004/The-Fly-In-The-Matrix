"""Password login, session cookies, CSRF tokens, signed event links, rate limits.

Only the standard library and argon2-cffi. Tokens are `b64url(json).b64url(hmac)`,
HMAC-SHA256 with a per-purpose prefix so a session token cannot be replayed as a
link token or the reverse.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import threading
import time
from collections import deque

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

_ph = PasswordHasher()


def hash_password(password: str) -> str:
    if len(password) < 12:
        raise ValueError("use at least 12 characters")
    return _ph.hash(password)


def verify_password(stored_hash: str, password: str) -> bool:
    try:
        return _ph.verify(stored_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


class Signer:
    def __init__(self, key: str):
        if len(key) < 32:
            raise ValueError("link_signing_key must be at least 32 characters")
        self.key = key.encode()

    def _mac(self, purpose: str, payload: bytes) -> str:
        return _b64(hmac.new(self.key, purpose.encode() + b"\x00" + payload, hashlib.sha256).digest())

    def sign(self, purpose: str, data: dict) -> str:
        payload = json.dumps(data, separators=(",", ":"), sort_keys=True).encode()
        return _b64(payload) + "." + self._mac(purpose, payload)

    def verify(self, purpose: str, token: str, now: float | None = None) -> dict | None:
        try:
            p64, mac = token.split(".", 1)
            payload = _unb64(p64)
        except (ValueError, TypeError):
            return None
        if not hmac.compare_digest(mac, self._mac(purpose, payload)):
            return None
        try:
            data = json.loads(payload)
        except ValueError:
            return None
        if not isinstance(data, dict) or float(data.get("x", 0)) < (now if now is not None else time.time()):
            return None
        return data

    # event links: {e: id, n: nonce, x: expiry}
    def event_token(self, event_id: str, nonce: str, ttl_s: float, now: float | None = None) -> str:
        return self.sign("link", {"e": event_id, "n": nonce, "x": int((now or time.time()) + ttl_s)})

    def check_event_token(self, token: str, event_id: str, nonce: str, now: float | None = None) -> bool:
        d = self.verify("link", token, now)
        return bool(d) and d.get("e") == event_id and hmac.compare_digest(str(d.get("n", "")), nonce)

    # sessions: {u, x, c: csrf}
    def session_token(self, ttl_s: float) -> tuple[str, str]:
        csrf = secrets.token_urlsafe(16)
        return self.sign("session", {"u": "admin", "x": int(time.time() + ttl_s), "c": csrf}), csrf


class RateLimiter:
    """Sliding-window limits per key, e.g. [(5, 60), (20, 3600)]."""

    def __init__(self, limits: list[tuple[int, float]], clock=time.monotonic):
        self.limits = limits
        self.clock = clock
        self.hits: dict[str, deque] = {}
        self.lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = self.clock()
        horizon = max(w for _, w in self.limits)
        with self.lock:
            q = self.hits.setdefault(key, deque())
            while q and q[0] < now - horizon:
                q.popleft()
            for n, w in self.limits:
                if sum(1 for t in q if t >= now - w) >= n:
                    return False
            q.append(now)
            return True

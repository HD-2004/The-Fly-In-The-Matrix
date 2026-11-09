"""Notifier: policy + Zalo client + a sender thread, so a slow or rate-limited
Zalo API never blocks the event service."""

from __future__ import annotations

import logging
import queue
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Callable

from ..config import AppConfig
from ..web.auth import Signer
from .policy import Policy
from .zalo import ZaloClient, ZaloError

log = logging.getLogger(__name__)


class ZaloNotifier:
    def __init__(self, cfg: AppConfig, client: ZaloClient, chat_id: str,
                 nonce_for: Callable[[str], str | None], on_sent: Callable[[str, float], None] | None = None,
                 policy: Policy | None = None, clock: Callable[[], float] = time.time):
        n = cfg.notify
        self.cfg = cfg
        self.client = client
        self.chat_id = chat_id
        self.nonce_for = nonce_for
        self.on_sent = on_sent
        self.clock = clock
        self.policy = policy or Policy(n.cooldown_seconds, n.max_per_hour, n.quiet_hours, n.dedup_seconds, clock)
        self.signer = Signer(cfg.web.link_signing_key.get_secret_value())
        self.base = cfg.web.public_base_url.rstrip("/")
        self.q: queue.Queue = queue.Queue(maxsize=200)
        self.alerts_active: set[str] = set()
        self.sent: list[tuple[str, str]] = []  # (kind, id) for tests and /health
        self.failures = 0
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    # -- links ------------------------------------------------------------
    def link(self, event_id: str, suffix: str = "") -> str | None:
        nonce = self.nonce_for(event_id)
        if nonce is None:
            return None
        tok = self.signer.event_token(event_id, nonce, self.cfg.web.link_ttl_hours * 3600)
        return f"{self.base}/events/{event_id}{suffix}?t={tok}"

    # -- Notifier protocol (called by the event service) -------------------
    def event_opened(self, event_id: str, camera: str, ts: float, snapshot: Path | None,
                     direction: str | None = None) -> None:
        verdict = self.policy.decide(camera, event_id)
        log.info("notify %s on %s: %s", event_id, camera, verdict)
        if verdict == "send":
            # count what was suppressed before THIS send, not when the sender thread gets to it
            self._enqueue(("event", event_id, camera, ts, snapshot is not None, self.policy.take_suppressed(camera),
                           direction))

    def health_alert(self, key: str, text: str) -> None:
        if key in self.alerts_active:
            return  # fires once until cleared
        self.alerts_active.add(key)
        self._enqueue(("alert", key, text))

    def health_clear(self, key: str, text: str | None = None) -> None:
        if key in self.alerts_active:
            self.alerts_active.discard(key)
            if text:
                self._enqueue(("alert", key + ".ok", text))

    def _enqueue(self, item) -> None:
        try:
            self.q.put_nowait(item)
        except queue.Full:
            log.error("notification queue full; dropping %s", item[0])

    # -- sender -------------------------------------------------------------
    def start(self) -> None:
        self._thread = threading.Thread(target=self._run, daemon=True, name="notifier")
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        self.q.put(None)
        if self._thread:
            self._thread.join(10)

    def _run(self) -> None:
        while not self._stop.is_set():
            try:
                item = self.q.get(timeout=30)
            except queue.Empty:
                item = ("tick",)
            if item is None:
                break
            self.process(item)

    def process(self, item) -> None:
        """Send one queued item (public so tests can drive it synchronously)."""
        try:
            if item[0] == "event":
                self._send_event(*item[1:])
            elif item[0] == "alert":
                self.client.send_message(self.chat_id, item[2])
                self.sent.append(("alert", item[1]))
            self._send_digest()
        except ZaloError as exc:
            self.failures += 1
            log.error("zalo send failed: %s", exc)

    def _send_event(self, event_id: str, camera: str, ts: float, has_snapshot: bool, extra: int,
                    direction: str | None = None) -> None:
        link = self.link(event_id)
        if link is None:
            return
        when = datetime.fromtimestamp(ts).strftime("%H:%M:%S %d/%m")
        text = (f"Motion on {camera} at {when}" + (f", crossing {direction}" if direction else "")
                + (f" (+{extra} more suppressed)" if extra else "") + f"\n{link}")
        if has_snapshot:
            photo = self.link(event_id, "/snapshot.jpg")
            self.client.send_photo(self.chat_id, photo, caption=text)
        else:
            self.client.send_message(self.chat_id, text)
        self.sent.append(("event", event_id))
        if self.on_sent:
            self.on_sent(event_id, self.clock())

    def _send_digest(self) -> None:
        items = self.policy.take_digest()
        if not items:
            return
        by_cam: dict[str, int] = {}
        for _, cam, _ in items:
            by_cam[cam] = by_cam.get(cam, 0) + 1
        lines = [f"{len(items)} events during quiet hours: " + ", ".join(f"{c} {n}" for c, n in by_cam.items())]
        for _, cam, ev in items[-5:]:
            link = self.link(ev)
            if link:
                lines.append(f"{cam}: {link}")
        self.client.send_message(self.chat_id, "\n".join(lines))
        self.sent.append(("digest", str(len(items))))

"""M5: Zalo notifier against a mock Zalo Bot API: dedup, cooldown, cap, 429 backoff, quiet hours."""

import json
import logging
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from camwatch.config import AppConfig
from camwatch.notify import ZaloNotifier
from camwatch.notify.policy import Policy, in_quiet, quiet_end
from camwatch.notify.zalo import Backoff, ZaloClient, ZaloError
from camwatch.web.auth import Signer

TOKEN = "1234567890:MockBotTokenNotReal"
KEY = "z" * 40


class MockZalo:
    """Local HTTP server that speaks the Zalo Bot API shape."""

    def __init__(self):
        self.calls: list[tuple[str, dict]] = []
        self.fail_429 = 0  # next N calls answer 429
        self.status_429_http = True
        mock = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                path = urlparse(self.path).path
                assert path.startswith(f"/bot{TOKEN}/"), path
                method = path.rsplit("/", 1)[1]
                body = json.loads(self.rfile.read(int(self.headers["content-length"])) or b"{}")
                mock.calls.append((method, body))
                if mock.fail_429 > 0:
                    mock.fail_429 -= 1
                    out = {"ok": False, "error_code": 429, "description": "Quota exceeded"}
                    code = 429 if mock.status_429_http else 200
                elif method in ("sendMessage", "sendPhoto"):
                    if not body.get("chat_id"):
                        out, code = {"ok": False, "error_code": 400, "description": "chat_id required"}, 400
                    else:
                        out, code = {"ok": True, "result": {"message_id": f"m{len(mock.calls)}", "date": 1}}, 200
                elif method == "getUpdates":
                    out, code = {"ok": True, "result": {"event_name": "message.text.received",
                                                        "message": {"chat": {"id": "chat-42"}, "text": "hi"}}}, 200
                else:
                    out, code = {"ok": True, "result": {}}, 200
                data = json.dumps(out).encode()
                self.send_response(code)
                self.send_header("content-type", "application/json")
                self.send_header("content-length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.base = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()


@pytest.fixture
def zalo():
    m = MockZalo()
    yield m
    m.close()


class Clock:
    def __init__(self, t):
        self.t = t

    def __call__(self):
        return self.t


def day(h, m=0):
    return datetime(2026, 11, 9, h, m).timestamp()


def make(zalo, clock, sleeps, **notify):
    cfg = AppConfig.model_validate({
        "cameras": [{"name": "front", "main_url": "rtsp://a/m", "sub_url": "rtsp://a/s"},
                    {"name": "back", "main_url": "rtsp://b/m", "sub_url": "rtsp://b/s"}],
        "web": {"admin_password_hash": "x", "link_signing_key": KEY, "public_base_url": "https://cam.example.test"},
        "storage": {"root": "./storage"},
        "notify": notify,
    })
    client = ZaloClient(TOKEN, api_base=zalo.base, backoff=Backoff(sleep=sleeps.append))
    nonces = {}
    sent_marks = []
    n = ZaloNotifier(cfg, client, "chat-42", lambda e: nonces.setdefault(e, "nonce-" + e),
                     on_sent=lambda e, t: sent_marks.append(e), clock=clock)
    return n, sent_marks


def drain(n):
    while not n.q.empty():
        n.process(n.q.get_nowait())


def test_event_message_has_photo_and_signed_link(zalo):
    clock = Clock(day(12))
    n, marks = make(zalo, clock, [])
    n.event_opened("evA", "front", clock(), snapshot=object())
    drain(n)
    method, body = zalo.calls[-1]
    assert method == "sendPhoto" and body["chat_id"] == "chat-42"
    link = body["caption"].split("\n")[-1]
    assert link.startswith("https://cam.example.test/events/evA?t=")
    tok = parse_qs(urlparse(link).query)["t"][0]
    assert Signer(KEY).check_event_token(tok, "evA", "nonce-evA")
    assert body["photo"].startswith("https://cam.example.test/events/evA/snapshot.jpg?t=")
    assert marks == ["evA"]


def test_dedup_and_cooldown(zalo):
    clock = Clock(day(12))
    n, _ = make(zalo, clock, [], cooldown_seconds=60)
    n.event_opened("evA", "front", clock(), None)
    n.event_opened("evA", "front", clock(), None)  # duplicate
    clock.t += 10
    n.event_opened("evB", "front", clock(), None)  # cooldown on front
    n.event_opened("evC", "back", clock(), None)   # other camera is fine
    clock.t += 61
    n.event_opened("evD", "front", clock(), None)
    drain(n)
    texts = [b["text"] for m, b in zalo.calls]
    assert len(texts) == 3
    assert "evA" in texts[0] and "evC" in texts[1] and "evD" in texts[2]
    assert "(+1 more suppressed)" in texts[2]


def test_hourly_cap(zalo):
    clock = Clock(day(12))
    n, _ = make(zalo, clock, [], cooldown_seconds=0, max_per_hour=3)
    for i in range(6):
        n.event_opened(f"ev{i}", "front", clock(), None)
        clock.t += 60
    drain(n)
    assert len(zalo.calls) == 3
    clock.t = day(13, 1)  # first send slides out of the hour window
    n.event_opened("late", "front", clock(), None)
    drain(n)
    assert len(zalo.calls) == 4 and "+3 more suppressed" in zalo.calls[-1][1]["text"]


@pytest.mark.parametrize("http_status", [True, False])
def test_429_backoff_then_success(zalo, http_status):
    zalo.fail_429 = 3
    zalo.status_429_http = http_status  # HTTP 429, or HTTP 200 with error_code 429
    sleeps = []
    clock = Clock(day(12))
    n, marks = make(zalo, clock, sleeps)
    n.event_opened("evA", "front", clock(), None)
    drain(n)
    assert [m for m, _ in zalo.calls] == ["sendMessage"] * 4
    assert len(sleeps) == 3 and sleeps[0] < sleeps[1] < sleeps[2]  # exponential (+-30 % jitter)
    assert 0.7 <= sleeps[0] <= 1.3 and 2.8 <= sleeps[2] <= 5.2
    assert marks == ["evA"]


def test_429_gives_up_after_max_tries(zalo):
    zalo.fail_429 = 100
    sleeps = []
    client = ZaloClient(TOKEN, api_base=zalo.base, backoff=Backoff(tries=4, sleep=sleeps.append))
    with pytest.raises(ZaloError) as ei:
        client.send_message("chat-42", "x")
    assert ei.value.code == 429 and len(zalo.calls) == 4 and max(sleeps) <= 60 * 1.3


def test_non_retryable_error_is_not_retried(zalo):
    client = ZaloClient(TOKEN, api_base=zalo.base, backoff=Backoff(sleep=lambda s: None))
    with pytest.raises(ZaloError) as ei:
        client.send_message("", "x")
    assert ei.value.code == 400 and len(zalo.calls) == 1


def test_quiet_hours_digest(zalo):
    clock = Clock(day(23, 30))
    n, _ = make(zalo, clock, [], quiet_hours="23:00-06:00", cooldown_seconds=0)
    for i, cam in enumerate(["front", "front", "back"]):
        n.event_opened(f"night{i}", cam, clock(), None)
        clock.t += 600
    drain(n)
    assert zalo.calls == []
    clock.t = day(6, 0) + 86400
    n.process(("tick",))
    assert len(zalo.calls) == 1
    text = zalo.calls[0][1]["text"]
    assert text.startswith("3 events during quiet hours: front 2, back 1")
    assert text.count("/events/night") == 3


def test_quiet_window_math():
    q = (23 * 60, 6 * 60)
    assert in_quiet(day(23, 1), q) and in_quiet(day(2), q) and not in_quiet(day(6), q) and not in_quiet(day(12), q)
    assert quiet_end(day(23, 30), q) == day(6) + 86400
    assert not in_quiet(day(12), None)


def test_health_alert_fires_once_until_cleared(zalo):
    clock = Clock(day(12))
    n, _ = make(zalo, clock, [])
    for _ in range(3):
        n.health_alert("camera.front.offline", "Camera front is offline")
    n.health_clear("camera.front.offline", "Camera front is back")
    n.health_alert("camera.front.offline", "Camera front is offline")
    drain(n)
    assert [b["text"] for _, b in zalo.calls] == ["Camera front is offline", "Camera front is back",
                                                  "Camera front is offline"]


def test_get_updates_shape_object_or_list(zalo):
    client = ZaloClient(TOKEN, api_base=zalo.base)
    ups = client.get_updates()
    assert ups[0]["message"]["chat"]["id"] == "chat-42"


def test_token_never_logged(zalo, caplog):
    from camwatch.redact import install_logging

    install_logging()
    caplog.set_level(logging.DEBUG)
    zalo.fail_429 = 1
    client = ZaloClient(TOKEN, api_base=zalo.base, backoff=Backoff(sleep=lambda s: None))
    client.send_message("chat-42", "x")
    logging.getLogger("x").info("calling %s/bot%s/sendMessage", zalo.base, TOKEN)
    assert "MockBotTokenNotReal" not in caplog.text and "/bot***/" in caplog.text


def test_policy_unit_cooldown_resets_per_camera():
    c = Clock(day(12))
    p = Policy(cooldown_s=30, max_per_hour=100, quiet_hours=None, clock=c)
    assert p.decide("a", "1") == "send"
    assert p.decide("a", "2") == "drop"
    assert p.decide("b", "3") == "send"
    c.t += 31
    assert p.decide("a", "4") == "send"


def test_event_message_names_the_crossing(zalo):
    clock = Clock(day(12))
    n, _ = make(zalo, clock, [])
    n.event_opened("evA", "front", clock(), None, direction="door →")
    drain(n)
    method, body = zalo.calls[-1]
    assert method == "sendMessage" and body["text"].startswith("Motion on front at ")
    assert ", crossing door →" in body["text"].split("\n")[0]

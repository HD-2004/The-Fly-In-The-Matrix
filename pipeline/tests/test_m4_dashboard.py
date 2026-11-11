"""M4: login, list, /events/{id} with Range, signed links, traversal, health, live proxy."""

import os
import re
import time
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from camwatch.config import AppConfig
from camwatch.events import EventStore, Layout
from camwatch.web.app import create_app
from camwatch.web.auth import RateLimiter, Signer, hash_password

PASSWORD = "correct horse battery"
KEY = "s" * 40


@pytest.fixture(scope="module")
def pw_hash():
    return hash_password(PASSWORD)


@pytest.fixture
def env(tmp_path, pw_hash):
    root = tmp_path / "storage"
    cfg = AppConfig.model_validate({
        "cameras": [{"name": "front", "main_url": "rtsp://a/m", "sub_url": "rtsp://a/s"}],
        "web": {"admin_password_hash": pw_hash, "link_signing_key": KEY},
        "storage": {"root": str(root)},
        "live": {"max_viewers_per_camera": 1},
    })
    lay = Layout(root)
    root.mkdir(parents=True)
    store = EventStore(lay.db())
    d = lay.event_dir("front", time.time(), "evA")
    d.mkdir(parents=True)
    clip = d / "clip.mp4"
    clip.write_bytes(bytes(range(256)) * 400)  # 102400 bytes
    (d / "snapshot.jpg").write_bytes(b"\xff\xd8jpeg")
    store.create("evA", "front", time.time() - 60, "running_avg", 0.2)
    store.close_event("evA", time.time() - 50, 0.3)
    store.update("evA", clip_path=clip.relative_to(root).as_posix(),
                 snapshot_path=(d / "snapshot.jpg").relative_to(root).as_posix(), clip_status="ready", codec="h264")
    store.create("evB", "front", time.time() - 30, "running_avg", 0.1)
    (tmp_path / "secret.txt").write_text("top secret")
    store.create("evEvil", "front", time.time() - 10, "running_avg", 0.1)
    store.update("evEvil", clip_path="../secret.txt", clip_status="ready", snapshot_path="../../secret.txt")

    def mock_go2rtc(request: httpx.Request):
        if request.url.path == "/api/frame.jpeg":
            return httpx.Response(200, stream=httpx.ByteStream(b"\xff\xd8live"))
        if request.url.path == "/api/stream.mp4":
            assert request.url.params["src"] in ("front_sub", "front_main")
            return httpx.Response(200, stream=httpx.ByteStream(b"\x00\x00\x00\x18ftypmp42" + b"x" * 1000))
        return httpx.Response(404)

    app = create_app(cfg, transport=httpx.MockTransport(mock_go2rtc))
    client = TestClient(app, follow_redirects=False)
    return client, store, cfg, clip


def login(client) -> None:
    r = client.get("/login")
    csrf = re.search(r'name="csrf" value="([^"]+)"', r.text).group(1)
    r = client.post("/login", data={"password": PASSWORD, "csrf": csrf})
    assert r.status_code == 303 and "cw_session" in r.cookies


def test_pages_need_login(env):
    client, *_ = env
    for path in ["/", "/live", "/health", "/events/evA", "/events/evA/clip.mp4", "/live/front/frame.jpg"]:
        r = client.get(path)
        assert r.status_code == 303 and r.headers["location"] == "/login", path


def test_login_wrong_password_csrf_and_rate_limit(env):
    client, *_ = env
    r = client.post("/login", data={"password": PASSWORD, "csrf": "nope"})
    assert r.status_code == 403
    r = client.get("/login")
    csrf = re.search(r'name="csrf" value="([^"]+)"', r.text).group(1)
    codes = [client.post("/login", data={"password": "wrong password!", "csrf": csrf}).status_code for _ in range(6)]
    assert codes[:5] == [401] * 5 and codes[5] == 429


def test_list_and_event_page(env):
    client, *_ = env
    login(client)
    r = client.get("/")
    assert r.status_code == 200 and "/events/evA" in r.text and "/events/evB" in r.text
    assert client.get("/?camera=front&date=2000-01-01").text.count("/events/ev") == 0
    r = client.get("/events/evA")
    assert r.status_code == 200 and 'src="/events/evA/clip.mp4"' in r.text
    assert r.headers["referrer-policy"] == "no-referrer"
    assert "default-src 'self'" in r.headers["content-security-policy"]


def test_range_seeking(env):
    client, _, _, clip = env
    login(client)
    data = clip.read_bytes()
    r = client.get("/events/evA/clip.mp4")
    assert r.status_code == 200 and r.headers["accept-ranges"] == "bytes" and r.content == data
    r = client.get("/events/evA/clip.mp4", headers={"Range": "bytes=1000-1999"})
    assert r.status_code == 206
    assert r.headers["content-range"] == f"bytes 1000-1999/{len(data)}"
    assert r.content == data[1000:2000]
    r = client.get("/events/evA/clip.mp4", headers={"Range": "bytes=-500"})
    assert r.status_code == 206 and r.content == data[-500:]
    r = client.get("/events/evA/clip.mp4", headers={"Range": f"bytes={len(data) + 10}-"})
    assert r.status_code == 416


def test_signed_link_grants_one_event_only(env):
    client, store, cfg, clip = env
    ev = store.get("evA")
    s = Signer(KEY)
    tok = s.event_token("evA", ev.link_nonce, 3600)
    r = client.get(f"/events/evA?t={tok}")
    assert r.status_code == 200 and f"clip.mp4?t={tok}" in r.text
    r = client.get(f"/events/evA/clip.mp4?t={tok}", headers={"Range": "bytes=0-9"})
    assert r.status_code == 206 and r.content == clip.read_bytes()[:10]
    assert client.get(f"/events/evA/snapshot.jpg?t={tok}").status_code == 200
    # same token on another event, or the list page
    assert client.get(f"/events/evB?t={tok}").status_code == 403
    assert client.get(f"/?t={tok}").status_code == 303


def test_expired_tampered_and_revoked_tokens_rejected(env):
    client, store, *_ = env
    ev = store.get("evA")
    s = Signer(KEY)
    expired = s.event_token("evA", ev.link_nonce, -1)
    assert client.get(f"/events/evA?t={expired}").status_code == 403
    good = s.event_token("evA", ev.link_nonce, 3600)
    payload, mac = good.split(".")
    flipped = payload[:-2] + ("A" if payload[-2] != "A" else "B") + payload[-1]
    assert client.get(f"/events/evA?t={flipped}.{mac}").status_code == 403
    assert client.get(f"/events/evA?t={payload}.{mac[:-1]}x").status_code == 403
    other_key = Signer("o" * 40).event_token("evA", ev.link_nonce, 3600)
    assert client.get(f"/events/evA?t={other_key}").status_code == 403
    assert client.get("/events/evA?t=garbage").status_code == 403
    store.revoke_links("evA")
    assert client.get(f"/events/evA?t={good}").status_code == 403


def test_path_traversal_returns_4xx(env):
    client, store, *_ = env
    login(client)
    for path in ["/events/evEvil/clip.mp4", "/events/evEvil/snapshot.jpg",
                 "/events/..%2F..%2Fsecret.txt/clip.mp4", "/events/%2e%2e/clip.mp4",
                 "/events/evA/..%2F..%2F..%2Fsecret.txt", "/live/..%2Fx/frame.jpg"]:
        r = client.get(path)
        assert 400 <= r.status_code < 500, (path, r.status_code)
        assert b"top secret" not in r.content


def test_health(env):
    client, store, *_ = env
    login(client)
    store.set_health("camera.front.last_frame", f"{time.time():.3f}")
    store.set_health("camera.front.state", "IDLE")
    r = client.get("/health", headers={"accept": "application/json"})
    h = r.json()
    assert h["cameras"][0]["online"] is True and h["cameras"][0]["state"] == "IDLE"
    assert h["disk_free_gb"] > 0
    assert "online" in client.get("/health").text


def test_live_proxy_and_viewer_cap(env):
    client, *_ = env
    login(client)
    r = client.get("/live")
    assert r.status_code == 200 and "/live/front/sub.mp4" in r.text and "rtsp" not in r.text
    r = client.get("/live/front/frame.jpg")
    assert r.status_code == 200 and r.content.startswith(b"\xff\xd8")
    r = client.get("/live/front/sub.mp4")
    assert r.status_code == 200 and b"ftyp" in r.content[:16]
    assert client.get("/live/nope/sub.mp4").status_code == 404


def test_viewer_cap_limits_concurrent_streams():
    from camwatch.web.app import Viewers

    v = Viewers(2)
    assert v.acquire("a") and v.acquire("a") and not v.acquire("a")
    v.release("a")
    assert v.acquire("a")


def test_rate_limiter_windows():
    t = [0.0]
    rl = RateLimiter([(2, 60)], clock=lambda: t[0])
    assert rl.allow("ip") and rl.allow("ip") and not rl.allow("ip")
    t[0] = 61
    assert rl.allow("ip")


@pytest.mark.rtsp
def test_live_view_through_go2rtc_on_lan(tmp_path, pw_hash):
    """Real go2rtc pulling a local RTSP test camera; credentials only in env."""
    from camwatch.web.live import Go2rtc, free_port_for_tests
    from rtsp_camera import TEST_PASS, TEST_USER, MediaMTX, Publisher, wait_for_stream

    srv = MediaMTX(tmp_path).start()
    pub = Publisher(srv.url("sub")).start()
    port = free_port_for_tests()
    conf = tmp_path / "config.yaml"
    conf.write_text(f"""cameras:
  - name: front
    main_url: rtsp://${{T_CAM_USER}}:${{T_CAM_PASS}}@127.0.0.1:{srv.port}/sub
    sub_url: rtsp://${{T_CAM_USER}}:${{T_CAM_PASS}}@127.0.0.1:{srv.port}/sub
web: {{admin_password_hash: x, link_signing_key: x}}
storage: {{root: {(tmp_path / 's').as_posix()}}}
""")
    g = Go2rtc(str(Path(__file__).resolve().parents[1] / "bin" / "go2rtc.exe"), conf, tmp_path / "g2", port)
    environ = dict(os.environ, T_CAM_USER=TEST_USER, T_CAM_PASS=TEST_PASS)
    try:
        wait_for_stream(srv.url("sub"))
        g.start(env=environ)
        assert TEST_PASS not in (tmp_path / "g2" / "go2rtc.yaml").read_text()
        time.sleep(1.5)
        root = tmp_path / "s"
        root.mkdir()
        EventStore(Layout(root).db())
        cfg = AppConfig.model_validate({
            "cameras": [{"name": "front", "main_url": "rtsp://x/m", "sub_url": "rtsp://x/s"}],
            "web": {"admin_password_hash": pw_hash, "link_signing_key": KEY},
            "storage": {"root": str(root)}, "live": {"go2rtc": {"api_port": port}}})
        client = TestClient(create_app(cfg), follow_redirects=False)
        login(client)
        r = client.get("/live/front/frame.jpg")
        assert r.status_code == 200 and r.content[:2] == b"\xff\xd8" and len(r.content) > 2000
        with client.stream("GET", "/live/front/sub.mp4") as resp:
            assert resp.status_code == 200
            head = b""
            for chunk in resp.iter_raw():
                head += chunk
                if len(head) > 4096:
                    break
        assert b"ftyp" in head[:64] and b"moov" in head
        print(f"\nlive: frame.jpg {len(r.content)} bytes, stream.mp4 first {len(head)} bytes ok")
    finally:
        g.stop()
        pub.stop()
        srv.stop()


def test_direction_arrow_on_card_and_event_page(env):
    client, store, *_ = env
    store.add_direction("evA", "door →")
    login(client)
    assert '<span class="dir" title="tripwire crossing">door →</span>' in client.get("/").text
    assert "<dt>Crossing</dt><dd>door →</dd>" in client.get("/events/evA").text
    assert "Crossing" not in client.get("/events/evB").text


def _csrf(client) -> str:
    return re.search(r'name="csrf" value="([^"]+)"', client.get("/events/evA").text).group(1)


def test_label_event_real_false_clear(env):
    client, store, cfg, _ = env
    login(client)
    assert "Was this real?" in client.get("/events/evA").text
    tok = _csrf(client)
    assert client.post("/events/evA/label", data={"label": "real", "csrf": "bad"}).status_code == 403
    assert client.post("/events/evA/label", data={"label": "maybe", "csrf": tok}).status_code == 400
    assert client.post("/events/nope/label", data={"label": "real", "csrf": tok}).status_code == 404
    r = client.post("/events/evA/label", data={"label": "false", "csrf": tok})
    assert r.status_code == 303 and r.headers["location"] == "/events/evA"
    assert '<span class="badge bl false">false alarm</span>' in client.get("/").text
    client.post("/events/evA/label", data={"label": "real", "csrf": tok})
    from camwatch.labels import LabelStore
    assert LabelStore(Path(cfg.storage.root) / "labels.db").get("evA") == "real"
    client.post("/events/evA/label", data={"label": "clear", "csrf": tok})
    assert LabelStore(Path(cfg.storage.root) / "labels.db").get("evA") is None


def test_shared_link_cannot_label(env):
    client, store, cfg, _ = env
    ev = store.get("evA")
    tok = Signer(KEY).event_token("evA", ev.link_nonce, 3600)
    page = client.get(f"/events/evA?t={tok}")
    assert page.status_code == 200 and "Was this real?" not in page.text
    r = client.post("/events/evA/label", data={"label": "real", "csrf": "x"})
    assert r.status_code == 303 and r.headers["location"] == "/login"


def test_setup_page_needs_login_and_shows_current_config(env):
    client, *_ = env
    assert client.get("/setup/front").status_code == 303
    login(client)
    assert client.get("/setup/nope").status_code == 404
    page = client.get("/setup/front").text
    assert 'id="current"' in page and '"detector": "running_avg_local"' in page and "/static/setup.js" in page
    assert client.get("/static/setup.js").status_code == 200


def test_labels_export_lists_labelled_clips(env):
    import sys as _sys
    _sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
    import labels_export
    from camwatch.labels import LabelStore

    client, store, cfg, _ = env
    root = Path(cfg.storage.root)
    assert labels_export.export(root) == []
    ls = LabelStore(root / "labels.db")
    ls.set("evA", "real")
    ls.set("evB", "false")  # no clip yet: skipped
    rows = labels_export.export(root)
    assert [(r["event_id"], r["label"]) for r in rows] == [("evA", "real")] and rows[0]["clip"].endswith("clip.mp4")


def test_health_shows_detection_cost_and_setup_shows_guide(env):
    client, store, cfg, _ = env
    store.set_health("camera.front.ms_per_frame", "2.40")
    store.set_health("camera.front.last_frame", f"{time.time():.3f}")
    login(client)
    page = client.get("/health").text
    assert "Detection ms/frame" in page and "2.40" in page and 'pill warn' in page
    assert "Which detector for this camera?" in client.get("/setup/front").text

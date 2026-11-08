"""Dashboard: login, event list, /events/{id} player, live view, /health.

Access rules
* Every page needs a session cookie, except `/events/{id}` and its media, which
  also accept `?t=<token>` signed for that one event (the Zalo link).
* Media is looked up by event id in the database and resolved under the
  storage root; the client never supplies a path.
* State-changing requests (login, logout, revoke) need a CSRF token.
"""

from __future__ import annotations

import logging
import secrets
import shutil
import time
from datetime import datetime
from pathlib import Path

import httpx
from fastapi import FastAPI, Form, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response, StreamingResponse
from jinja2 import Environment, PackageLoader, select_autoescape

from ..config import AppConfig
from ..events import EventReader, Layout, UnsafePath, safe_path
from .auth import RateLimiter, Signer, verify_password
from .live import stream_name

log = logging.getLogger(__name__)

SESSION_COOKIE = "cw_session"
CSRF_COOKIE = "cw_csrf"

APP_JS = """
document.querySelectorAll('img[data-refresh]').forEach(function (img) {
  var base = img.getAttribute('src').split('?')[0];
  setInterval(function () { img.src = base + '?_=' + Date.now(); }, Number(img.dataset.refresh));
});
document.querySelectorAll('video[data-fallback]').forEach(function (v) {
  v.addEventListener('error', function () {
    v.style.display = 'none';
    var img = document.getElementById(v.dataset.fallback); if (img) { img.style.display = 'block'; }
  });
});
"""


class Viewers:
    def __init__(self, cap: int):
        self.cap = cap
        self.n: dict[str, int] = {}

    def acquire(self, key: str) -> bool:
        if self.n.get(key, 0) >= self.cap:
            return False
        self.n[key] = self.n.get(key, 0) + 1
        return True

    def release(self, key: str) -> None:
        self.n[key] = max(0, self.n.get(key, 0) - 1)


def create_app(cfg: AppConfig, reader: EventReader | None = None, go2rtc_url: str | None = None,
               transport: httpx.AsyncBaseTransport | None = None) -> FastAPI:
    layout = Layout(Path(cfg.storage.root))
    reader = reader or EventReader(layout.db())
    signer = Signer(cfg.web.link_signing_key.get_secret_value())
    pw_hash = cfg.web.admin_password_hash.get_secret_value()
    secure = cfg.web.public_base_url.startswith("https://")
    login_limit = RateLimiter([(5, 60), (20, 3600)])
    viewers = Viewers(cfg.live.max_viewers_per_camera)
    cameras = [c.name for c in cfg.cameras]
    go2rtc = go2rtc_url or f"http://127.0.0.1:{cfg.live.go2rtc.api_port}"
    env = Environment(loader=PackageLoader("camwatch.web", "templates"), autoescape=select_autoescape())
    env.filters["dt"] = lambda ts: datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M:%S") if ts else "-"

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def headers(request: Request, call_next):
        resp = await call_next(request)
        resp.headers["Referrer-Policy"] = "no-referrer"
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; script-src 'self'; "
            "style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        resp.headers.setdefault("Cache-Control", "private, no-store")
        if secure:
            resp.headers["Strict-Transport-Security"] = "max-age=31536000"
        return resp

    # -- helpers ------------------------------------------------------------
    def session(request: Request) -> dict | None:
        tok = request.cookies.get(SESSION_COOKIE)
        return signer.verify("session", tok) if tok else None

    def render(name: str, request: Request, status: int = 200, **ctx) -> HTMLResponse:
        s = session(request)
        html = env.get_template(name).render(logged_in=bool(s), csrf=(s or {}).get("c", ""), cameras=cameras, **ctx)
        return HTMLResponse(html, status_code=status)

    def require_login(request: Request) -> dict:
        s = session(request)
        if not s:
            raise HTTPException(status_code=303, headers={"Location": "/login"})
        return s

    def check_csrf(request: Request, token: str) -> None:
        s = session(request)
        expected = (s or {}).get("c") or request.cookies.get(CSRF_COOKIE)
        if not expected or not token or not secrets.compare_digest(expected, token):
            raise HTTPException(status_code=403, detail="bad csrf token")

    def client_ip(request: Request) -> str:
        peer = request.client.host if request.client else "?"
        # behind cloudflared every request comes from loopback; use the edge's header there
        if peer in ("127.0.0.1", "::1"):
            return request.headers.get("cf-connecting-ip", peer)
        return peer

    def event_access(request: Request, event_id: str):
        ev = reader.get(event_id)
        if ev is None:
            raise HTTPException(404)
        token = request.query_params.get("t")
        if session(request):
            return ev, None
        if token and signer.check_event_token(token, ev.id, ev.link_nonce):
            return ev, token
        if token:
            raise HTTPException(403, "link expired or invalid")
        raise HTTPException(status_code=303, headers={"Location": "/login"})

    def media(ev, rel: str | None, media_type: str):
        if not rel:
            raise HTTPException(404)
        try:
            p = safe_path(layout.root, rel)
        except UnsafePath:
            raise HTTPException(400) from None
        if not p.is_file():
            raise HTTPException(404)
        return FileResponse(p, media_type=media_type, headers={"Cache-Control": "private, max-age=3600"})

    # -- routes ---------------------------------------------------------------
    @app.get("/static/app.js")
    def app_js():
        return Response(APP_JS, media_type="application/javascript",
                        headers={"Cache-Control": "public, max-age=3600"})

    @app.get("/login", response_class=HTMLResponse)
    def login_form(request: Request):
        csrf = secrets.token_urlsafe(16)
        resp = render("login.html", request, login_csrf=csrf, error=None)
        resp.set_cookie(CSRF_COOKIE, csrf, httponly=True, samesite="strict", secure=secure, max_age=3600)
        return resp

    @app.post("/login")
    def login(request: Request, password: str = Form(...), csrf: str = Form(...)):
        check_csrf(request, csrf)
        if not login_limit.allow(client_ip(request)):
            return render("login.html", request, status=429, login_csrf=csrf, error="Too many attempts. Wait a minute.")
        if not verify_password(pw_hash, password):
            log.warning("failed login from %s", client_ip(request))
            return render("login.html", request, status=401, login_csrf=csrf, error="Wrong password.")
        tok, _ = signer.session_token(cfg.web.session_hours * 3600)
        resp = RedirectResponse("/", status_code=303)
        resp.set_cookie(SESSION_COOKIE, tok, httponly=True, samesite="lax", secure=secure,
                        max_age=int(cfg.web.session_hours * 3600))
        resp.delete_cookie(CSRF_COOKIE)
        return resp

    @app.post("/logout")
    def logout(request: Request, csrf: str = Form(...)):
        check_csrf(request, csrf)
        resp = RedirectResponse("/login", status_code=303)
        resp.delete_cookie(SESSION_COOKIE)
        return resp

    @app.get("/", response_class=HTMLResponse)
    def index(request: Request, camera: str | None = None, date: str | None = None, page: int = 0):
        require_login(request)
        since = until = None
        if date:
            try:
                d = datetime.strptime(date, "%Y-%m-%d")
            except ValueError:
                raise HTTPException(400, "date must be YYYY-MM-DD") from None
            since = d.timestamp()
            until = since + 86400
        if camera and camera not in cameras:
            raise HTTPException(400, "unknown camera")
        events = reader.list(camera=camera or None, since=since, until=until, limit=50, offset=max(0, page) * 50)
        return render("list.html", request, events=events, camera=camera or "", date=date or "", page=page)

    @app.get("/events/{event_id}", response_class=HTMLResponse)
    def event_page(request: Request, event_id: str):
        ev, token = event_access(request, event_id)
        q = f"?t={token}" if token else ""
        return render("event.html", request, ev=ev, q=q, token_access=bool(token))

    @app.get("/events/{event_id}/clip.mp4")
    def event_clip(request: Request, event_id: str):
        ev, _ = event_access(request, event_id)
        return media(ev, ev.clip_path if ev.clip_status == "ready" else None, "video/mp4")

    @app.get("/events/{event_id}/snapshot.jpg")
    def event_snapshot(request: Request, event_id: str):
        ev, _ = event_access(request, event_id)
        return media(ev, ev.snapshot_path, "image/jpeg")

    @app.get("/live", response_class=HTMLResponse)
    def live(request: Request, stream: str = cfg.live.default_stream):
        require_login(request)
        if stream not in ("sub", "main"):
            raise HTTPException(400)
        return render("live.html", request, stream=stream)

    async def _proxy(path: str, params: dict, media_type: str, key: str | None = None):
        client = httpx.AsyncClient(base_url=go2rtc, transport=transport, timeout=httpx.Timeout(10, read=30))
        try:
            req = client.build_request("GET", path, params=params)
            upstream = await client.send(req, stream=True)
        except httpx.HTTPError:
            await client.aclose()
            if key:
                viewers.release(key)
            raise HTTPException(502, "live view unavailable") from None
        if upstream.status_code != 200:
            await upstream.aclose()
            await client.aclose()
            if key:
                viewers.release(key)
            raise HTTPException(502, "live view unavailable")

        async def body():
            try:
                async for chunk in upstream.aiter_raw():
                    yield chunk
            finally:
                await upstream.aclose()
                await client.aclose()
                if key:
                    viewers.release(key)

        return StreamingResponse(body(), media_type=media_type, headers={"Cache-Control": "no-store"})

    @app.get("/live/{camera}/{stream}.mp4")
    async def live_stream(request: Request, camera: str, stream: str):
        require_login(request)
        if camera not in cameras or stream not in ("sub", "main"):
            raise HTTPException(404)
        key = f"{camera}/{stream}"
        if not viewers.acquire(key):
            raise HTTPException(429, "too many viewers for this camera")
        return await _proxy("/api/stream.mp4", {"src": stream_name(camera, stream)}, "video/mp4", key)

    @app.get("/live/{camera}/frame.jpg")
    async def live_frame(request: Request, camera: str):
        require_login(request)
        if camera not in cameras:
            raise HTTPException(404)
        return await _proxy("/api/frame.jpeg", {"src": stream_name(camera, "sub")}, "image/jpeg")

    def health_data() -> dict:
        h = reader.health()
        now = time.time()
        du = shutil.disk_usage(layout.root)
        cams = []
        for c in cameras:
            last = h.get(f"camera.{c}.last_frame")
            age = now - float(last[0]) if last else None
            cams.append({"name": c, "online": age is not None and age < 30, "last_frame_age_s": age,
                         "state": (h.get(f"camera.{c}.state") or ("?",))[0],
                         "restarts": int((h.get(f"camera.{c}.restarts") or ("0",))[0])})
        r = cfg.record
        return {"cameras": cams, "disk_free_gb": round(du.free / 1e9, 1), "disk_total_gb": round(du.total / 1e9, 1),
                "retention": {"events_days": r.event_retention_days, "idle_days": r.idle_retention_days,
                              "ring_s": r.main_ring_seconds, "min_free_gb": r.min_free_gb},
                "last_notification": (h.get("notify.last") or (None,))[0],
                "service_heartbeat_age_s": now - h["service.heartbeat"][1] if "service.heartbeat" in h else None}

    @app.get("/health")
    def health(request: Request):
        require_login(request)
        data = health_data()
        if "application/json" in request.headers.get("accept", ""):
            return JSONResponse(data)
        return render("health.html", request, h=data)

    return app

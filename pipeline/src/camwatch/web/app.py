"""Dashboard: login, event list, /events/{id} player, live view, /health.

Access rules
* Every page needs a session cookie, except `/events/{id}` and its media, which
  also accept `?t=<token>` signed for that one event (the Zalo link).
* Media is looked up by event id in the database and resolved under the
  storage root; the client never supplies a path.
* State-changing requests (login, logout, revoke, label) need a CSRF token.
* Labels ("real" / "false alarm") go to labels.db, owned by this process; events.db
  stays read-only here. `/setup/{camera}` draws masks and tripwires on a live frame
  and prints YAML to paste into the config; it never writes the config itself.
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
from ..labels import LabelStore
from .auth import RateLimiter, Signer, verify_password
from .live import stream_name

log = logging.getLogger(__name__)

SESSION_COOKIE = "cw_session"
CSRF_COOKIE = "cw_csrf"

STATIC = Path(__file__).resolve().parent / "static"


def fmt_duration(s: float | None) -> str:
    if not s or s < 0:
        return "0 s"
    s = int(round(s))
    return f"{s} s" if s < 60 else f"{s // 60} min {s % 60:02d} s"


def fmt_ago(s: float | None) -> str:
    if s is None:
        return "never"
    s = int(s)
    if s < 60:
        return f"{s} s ago"
    if s < 3600:
        return f"{s // 60} min ago"
    return f"{s // 3600} h ago"


def day_label(ts: float, now: float) -> str:
    d, today = datetime.fromtimestamp(ts).date(), datetime.fromtimestamp(now).date()
    delta = (today - d).days
    if delta == 0:
        return "Today"
    if delta == 1:
        return "Yesterday"
    return d.strftime("%A, %d %B %Y")


def group_by_day(events, now: float):
    groups: list[tuple[str, list]] = []
    for ev in events:
        label = day_label(ev.start_ts, now)
        if not groups or groups[-1][0] != label:
            groups.append((label, []))
        groups[-1][1].append(ev)
    return groups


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
    cam_cfg = {c.name: c for c in cfg.cameras}
    _labels: list[LabelStore] = []

    def labels() -> LabelStore:
        if not _labels:
            _labels.append(LabelStore(layout.root / "labels.db"))
        return _labels[0]

    go2rtc = go2rtc_url or f"http://127.0.0.1:{cfg.live.go2rtc.api_port}"
    env = Environment(loader=PackageLoader("camwatch.web", "templates"), autoescape=select_autoescape())
    env.filters["dt"] = lambda ts: datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M:%S") if ts else "-"
    env.filters["hms"] = lambda ts: datetime.fromtimestamp(ts).strftime("%H:%M:%S") if ts else "-"
    env.filters["dur"] = fmt_duration
    env.filters["ago"] = fmt_ago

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
        ctx.setdefault("active", "")
        if s and "status" not in ctx:
            h = reader.health()
            now = time.time()
            ctx["status"] = {c: (h.get(f"camera.{c}.last_frame") is not None
                                 and now - float(h[f"camera.{c}.last_frame"][0]) < 30) for c in cameras}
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
    @app.get("/static/{name}")
    def static(name: str):
        types = {"app.js": "application/javascript", "theme.js": "application/javascript", "app.css": "text/css",
                 "icon.svg": "image/svg+xml", "setup.js": "application/javascript"}
        if name not in types:  # fixed allow-list: no client path reaches the filesystem
            raise HTTPException(404)
        return Response((STATIC / name).read_bytes(), media_type=types[name],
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
        now = time.time()
        midnight = datetime.fromtimestamp(now).replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
        today = len(reader.list(since=midnight, limit=10000))
        return render("list.html", request, events=events, groups=group_by_day(events, now), camera=camera or "",
                      date=date or "", page=page, today_count=today, active="events",
                      labels=labels().many([e.id for e in events]))

    @app.get("/events/{event_id}", response_class=HTMLResponse)
    def event_page(request: Request, event_id: str):
        ev, token = event_access(request, event_id)
        q = f"?t={token}" if token else ""
        ctx = {"ev": ev, "q": q, "token_access": bool(token), "active": "events"}
        if token:
            data = signer.verify("link", token) or {}
            ctx["expires"] = datetime.fromtimestamp(float(data.get("x", 0))).strftime("%H:%M, %d %b %Y")
        else:
            ctx["newer"], ctx["older"] = reader.neighbors(ev)
            ctx["label"] = labels().get(ev.id)
        # timeline: where the motion sits inside the clip (percent of clip length)
        if ev.clip_start_ts and ev.clip_end_ts and ev.clip_end_ts > ev.clip_start_ts:
            span = ev.clip_end_ts - ev.clip_start_ts
            a = max(0.0, (ev.start_ts - ev.clip_start_ts) / span)
            b = min(1.0, ((ev.end_ts or ev.start_ts) - ev.clip_start_ts) / span)
            ctx["tl"] = {"left": round(100 * a, 1), "width": round(max(1.0, 100 * (b - a)), 1),
                         "seek": round(max(0.0, ev.start_ts - ev.clip_start_ts - 1), 1), "span": round(span, 1)}
        return render("event.html", request, **ctx)

    @app.post("/events/{event_id}/label")
    def event_label(request: Request, event_id: str, label: str = Form(...), csrf: str = Form(...)):
        require_login(request)  # shared links can view, never label
        check_csrf(request, csrf)
        if reader.get(event_id) is None:
            raise HTTPException(404)
        if label not in ("real", "false", "clear"):
            raise HTTPException(400, "label must be real, false or clear")
        labels().set(event_id, None if label == "clear" else label)
        return RedirectResponse(f"/events/{event_id}", status_code=303)

    @app.get("/setup/{camera}", response_class=HTMLResponse)
    def setup(request: Request, camera: str):
        require_login(request)
        if camera not in cameras:
            raise HTTPException(404)
        c = cam_cfg[camera]
        current = {"mask": [[list(p) for p in poly] for poly in c.mask],
                   "tripwires": [{"name": t.name, "p1": list(t.p1), "p2": list(t.p2), "allowed": t.allowed}
                                 for t in c.tripwires],
                   "detector": c.detector}
        return render("setup.html", request, camera=camera, current=current, active="setup")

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
        return render("live.html", request, stream=stream, active="live")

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

    def health_data_full() -> dict:
        d = health_data()
        h = reader.health()
        d["disk_used_pct"] = round(100 * (1 - d["disk_free_gb"] / d["disk_total_gb"]), 1) if d["disk_total_gb"] else 0
        d["events_total"] = len(reader.list(limit=100000))
        last = h.get("notify.last")
        d["last_notification_age_s"] = time.time() - last[1] if last else None
        return d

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
                         "restarts": int((h.get(f"camera.{c}.restarts") or ("0",))[0]),
                         "ms_per_frame": float(h[f"camera.{c}.ms_per_frame"][0]) if f"camera.{c}.ms_per_frame" in h else None,
                         "detector": cam_cfg[c].detector})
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
        return render("health.html", request, h=health_data_full(), active="health")

    return app

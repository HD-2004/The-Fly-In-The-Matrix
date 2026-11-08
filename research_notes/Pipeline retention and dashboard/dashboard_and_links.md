# Lightweight self-hosted dashboard + Zalo deep links for a small camera event pipeline

Research date: 2026-11-09. About 20 tool calls. Items marked UNVERIFIED were not confirmed from a fetched source this session.

## 1. What existing products show; minimal v1 feature set

### Takeaway
Frigate, UniFi Protect, Scrypted and Viseron all converge on: event/review list with thumbnails, a timeline for scrubbing, filters (camera, object, date), live view, and storage/health. Frigate itself says to use Review (not Explore) to see "what happened" quickly. A v1 only needs the event list, an event detail page with clip, and a simple health/storage panel.

### Cited Findings
- Frigate Review groups activity into review items (time segments on one camera) sorted into Alerts / Detections / Motion; filterable by date, object type, camera; shown as a grid of thumbnail cards beside a vertical timeline; hover/swipe plays a short preview. Alerts default to person/car. — [Frigate Review docs](https://docs.frigate.video/usage/review) (via search summary; page itself not fetched directly)
- Frigate's History page has a scrubbable vertical timeline for one camera, with the main player and secondary camera previews kept in sync. — [Frigate History docs](https://docs.frigate.video/usage/history) (via search summary)
- Frigate Explore is for finding a specific tracked object after the fact; docs recommend Review for quick checks. — [Frigate Explore docs](https://docs.frigate.video/usage/explore) (via search summary)
- UniFi Protect 5.2.42 added a timeline view to the detection player and alarm history; Protect 6.0 added a unified "Find Anything" search/filter, zone-based spatial filters, and multi-camera scrubbing. — [Ubiquiti Protect 6.0 blog](https://blog.ui.com/article/introducing-protect-6-0), [LazyAdmin 5.2.42 overview](https://lazyadmin.nl/home-network/unifi-protect-5-2-42-overview/) (via search summary)
- UniFi Protect 7.0 introduced "intelligent storage budgeting". — [Ubiquiti Protect 7.0 blog](https://blog.ui.com/article/introducing-protect-7-0) (via search summary)
- Scrypted NVR: Timeline and Events views are powered by Smart Detections; linked sensors/locks can add events to the timeline; remote browser/app access requires cloud access to be enabled. — [Scrypted NVR features](https://docs.scrypted.app/scrypted-nvr/features.html) (via search summary)
- Viseron: responsive mobile-friendly web UI (TypeScript React), events view and timeline view, camera grid, live view with PTZ, continuous recording, tiered storage with retention, lookback recording. — [Viseron docs](https://viseron.netlify.app/docs/documentation/)
- Frigate system/storage and Explore details beyond the above were not retrievable (several docs URLs returned 404).

### Inferences
- Minimal v1 pages:
  1. `/` (or `/events`): reverse-chronological list with thumbnail, camera, label, time, duration, filter by camera/label/date, auto-refresh.
  2. `/events/{id}`: HTML5 `<video>` clip, snapshot poster, metadata, prev/next. This is the Zalo deep-link target.
  3. `/health`: disk used/free vs retention, per-camera last-frame/last-event age, pipeline status.
  4. `/login` (and a signed-link route, see section 3).
  5. Optional v1.1: per-camera latest snapshot grid ("live-ish"), then go2rtc live view.
- Defer to later: continuous-recording timeline scrubber, multi-camera sync, review/reviewed state, zones.
- Event DB fields (my design, not sourced): `id` (stable UUID/ULID, never sequential), `camera_id`, `label`, `score`, `start_ts`, `end_ts`, `clip_path` (relative, under a media root), `thumb_path`, `snapshot_path`, `clip_codec` (h264/hevc), `clip_duration`, `clip_bytes`, `status` (recording/ready/failed/expired), `created_at`, `notified_at`, `reviewed` (optional), `link_nonce`/`link_revoked_at` (for revocation, section 3). Store paths relative so no absolute path or RTSP URL reaches the client.

### Gaps
- Official Frigate docs for Storage/System pages and Explore specifics were not read directly.
- UniFi/Scrypted details come from search summaries, not full pages.

## 2. Tech stack: serving seekable mp4, thumbnails, live updates, live view

### Takeaway
FastAPI/Starlette `FileResponse` supports HTTP Range natively (Starlette 0.39.0+), so serving mp4 for seeking needs no custom code. Server-rendered Jinja + a little JS/HTMX plus SSE is the smallest stack. For live view, start with periodic snapshot, then add go2rtc (MIT) MSE/WebRTC if needed.

### Cited Findings
- Starlette 0.39.0 added "HTTP Range to FileResponse" (PR #2697); `Accept-Ranges: bytes` is sent. — [Starlette release notes via search](https://sources.debian.org/src/starlette/0.50.0-1/docs/release-notes.md), [Starlette PR commit](https://github.com/encode/starlette/commit/65bfd74307f593505aaa4c399f73e4d90cd8aa78)
- Starlette 0.49.1 fixed a security vulnerability in Range header parsing in FileResponse (GHSA-7f5h-v6xp-fcq8); Starlette 1.5.1 limits FileResponse to 100 ranges and rejects inverted single-byte ranges. Pin a recent version. — [Starlette releases](https://github.com/encode/starlette/releases) and search summary above
- Latest Starlette release seen: 1.10.0 (24 Oct; year not shown on page, presumably 2026). — [Starlette releases](https://github.com/encode/starlette/releases)
- FastAPI docs state FileResponse sets `Content-Length`, `Last-Modified`, `ETag`, but that page does not mention Range; Range support comes from Starlette. — [FastAPI custom responses](https://fastapi.tiangolo.com/advanced/custom-response/)
- go2rtc: MIT license; outputs include WebRTC, MSE (fMP4), HLS, mp4, mjpeg, jpeg; endpoint `/api/stream.mp4?src=<stream>`; `/api/frame.jpeg` appears in docs as an API path (not documented in detail on the README). — [go2rtc README](https://github.com/AlexxIT/go2rtc)
- Frigate live modes: jsmpeg (no go2rtc, <=720p, <=10 fps, no audio), MSE (default with go2rtc), WebRTC (needs port 8555 TCP/UDP; remote access needs port forward, Tailscale may need candidates). MSE/HLS need no extra internet access. iOS MSE needs iOS 17.1+. — [Frigate live docs](https://docs.frigate.video/configuration/live/)
- Frigate recommends H.264 + AAC for widest compatibility and avoiding "+" codecs; black Live view with working debug view often means H.265 or incompatible audio. — [Frigate live docs](https://docs.frigate.video/configuration/live/)

### Inferences
- Recommended v1 stack: FastAPI + Jinja2 templates, plain `<video controls playsinline preload="metadata" poster=...>`, small vanilla JS or HTMX for filters, SSE endpoint (`StreamingResponse`, `text/event-stream`) for "new event" pushes; SQLite for events. No SPA build step needed. SSE is simpler than websockets for one-way updates and works behind Tailscale/Cloudflare proxies (proxy buffering behavior UNVERIFIED).
- Serve media via a route that resolves a DB row to a path under a fixed root; return `FileResponse(path, media_type="video/mp4")`. Putting nginx/Caddy in front is optional.
- Thumbnails: generate a JPEG at event-creation time (ffmpeg single frame) and serve statically with long cache headers.
- Live view: v1 = auto-refreshing latest snapshot (every 2-5 s, via go2rtc `/api/frame.jpeg` or own capture). v2 = embed go2rtc MSE/WebRTC; keep go2rtc bound to localhost and proxy through the authenticated dashboard so RTSP URLs/credentials never reach the browser.
- Licenses/maintenance of FastAPI, Jinja2, HTMX, itsdangerous: not verified this session (training memory says MIT/BSD-3/BSD-2/BSD-3; UNVERIFIED).

### Gaps
- Starlette official docs page (starlette.io) was unreachable (DNS error); Range details come from release-note search results.
- No fetched source for HTMX/FastAPI license or maintenance status.
- SSE behavior through Cloudflare Tunnel/Tailscale proxies not verified.

## 3. Deep links and signed tokens

### Takeaway
Use `/events/<random-id>` plus a signed, expiring token (`?t=...`) so the Zalo link works without login but cannot be guessed. Implement revocation with a server-side nonce/version check, since stateless signed tokens cannot be revoked by themselves.

### Cited Findings
- itsdangerous `URLSafeTimedSerializer` is the timestamped URL-safe serializer (output chars: letters, `_`, `-`, `.`). — [itsdangerous URL-safe docs](https://itsdangerous.palletsprojects.com/en/stable/url_safe/) (that page did not cover `max_age`, signing-vs-encryption, or license)
- Frigate's own auth: JWT in cookie, session default 24 h, rate limiting with SlowApi strings, `trusted_proxies`, and the docs describe no public shareable links. Frigate port 8971 is authenticated; 5000 is unauthenticated and "limited". — [Frigate authentication docs](https://docs.frigate.video/configuration/authentication/)
- Frigate notifications docs do not describe a deep link to specific events; Frigate push needs HTTPS and the authenticated 8971 port. — [Frigate notifications docs](https://docs.frigate.video/configuration/notifications/)

### Inferences (design, not sourced)
- Token payload: `{event_id, scope:"view", nonce}`; sign with HMAC (itsdangerous `URLSafeTimedSerializer(secret, salt="event-link")`, verify with `max_age`, or JWT HS256 with `exp`). Signed is not encrypted; do not put sensitive data in the payload. Keep `max_age` short-ish (for example 24-72 h) and per-event, not per-user.
- Unguessability comes from the signature (256-bit HMAC) plus a random event ID (ULID/UUIDv4); never use sequential ints in URLs.
- Revocation: store per-event `link_nonce` (or global `token_epoch`); include in token; reject if it mismatches. Rotating the secret revokes all links.
- Scope the token to exactly that event's page and its media sub-requests (`/events/<id>/clip.mp4?t=...`), not the whole dashboard. Optionally set a short-lived cookie after first valid visit so the video Range requests do not each need the query token; but note in-app browsers may block cookies (UNVERIFIED), so keep token-in-URL for media as well.
- Add `Referrer-Policy: no-referrer` and `Cache-Control: private` so the token does not leak via Referer headers.
- Use HTTPS only; token in query string appears in server logs, so redact it.

### Gaps
- itsdangerous `max_age` semantics, license and maintenance not confirmed from fetched pages.
- Zalo bot API link-handling specifics (URL length limits, whether Zalo scrapes links) not researched; see section 4.

## 4. Reachability from a phone away from home

### Takeaway
Lowest setup: Tailscale Funnel (public HTTPS on `*.ts.net`, no domain, no port forward), but it has uncapped-by-you bandwidth limits and Funnel is beta; viewers on the phone need no Tailscale app. Tailscale Serve is tailnet-only, requiring the app on the phone. Cloudflare Tunnel needs a domain on Cloudflare and has a video-related ToS ambiguity.

### Cited Findings
- Tailscale Funnel: public internet exposure; ports 443, 8443, 10000 only; bandwidth limited by non-configurable limits; requires v1.38.3+, MagicDNS, HTTPS certs, `funnel` node attribute in policy; available on all plans but beta; TLS only; URL on `tailnet-name.ts.net`. — [Tailscale Funnel docs](https://tailscale.com/kb/1223/funnel)
- Tailscale Serve: shares a local service within the tailnet only, automatic TLS cert, reverse proxy to a local web server; public exposure is Funnel's job. — [Tailscale Serve docs](https://tailscale.com/kb/1242/tailscale-serve)
- Cloudflare Tunnel: `cloudflared` makes outbound-only connections, no public IP needed; publishing an app requires adding a website (domain) to Cloudflare. — [Cloudflare Tunnel overview](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/), [Create remote tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-remote-tunnel/)
- Cloudflare's 2023 ToS update removed the HTML vs non-HTML Section 2.8 and moved the restriction to a CDN-specific section; video and large files hosted outside Cloudflare remain restricted on the CDN. The sources do not state whether this applies to Tunnel. — [Cloudflare blog: updated ToS](https://blog.cloudflare.com/updated-tos/?hl=en-US) (via search summary)
- Frigate: WebRTC needs port 8555 and forwarding; MSE/HLS do not. — [Frigate live docs](https://docs.frigate.video/configuration/live/)
- No documentation was found on Zalo's in-app browser or link-preview behavior or its mp4 playback; only generic webview advice (correct `Content-Type: video/mp4`, `muted playsinline`, fall back to "open in default browser"). — [Blings webview guide](https://help.blings.io/developers/getting-started/advanced-topics/webview-integration) (not Zalo-specific)
- WireGuard: not researched this session.

### Inferences
- A link in a Zalo message must be reachable by the phone without VPN → Funnel or Cloudflare Tunnel (or port-forwarding). Tailscale Serve/WireGuard work only if the phone has the VPN active, which breaks "tap link in Zalo" convenience unless the user installs Tailscale.
- Because Funnel is public, the signed-token scheme and rate limiting (section 5) are mandatory. Funnel bandwidth limits make multi-MB clips risky; keep clips short/small, and test.
- Cloudflare Tunnel with a free account and cheap domain has less ambiguity risk for small personal use, but serving video through it is a ToS grey area per the sources above; verify the current Service-Specific Terms before relying on it (UNVERIFIED).
- Zalo likely opens links in its in-app browser (WebView) and may fetch the URL server-side for a preview (UNVERIFIED). Mitigations: make the link `GET` idempotent and non-consuming (no one-time tokens that a preview crawler would burn), serve a lightweight HTML page with Open Graph tags that expose only a thumbnail (consider whether to expose it), and keep the page working with H.264 so the in-app WebView plays it.

### Gaps
- Zalo in-app browser capabilities, user-agent, link-preview crawler behavior: no source found; needs on-device testing.
- Funnel exact bandwidth numbers: docs say limits exist but give no figures.
- Cloudflare free-tier Tunnel terms for video: not confirmed. WireGuard not covered.

## 5. Authentication and security

### Takeaway
Follow Frigate's model: password-hashed login, JWT/session cookie, login rate limiting, trusted proxy awareness, and never expose the unauthenticated internal port. Add path-traversal-safe media lookup by ID, CSRF protection for state-changing routes, and keep RTSP credentials server-side.

### Cited Findings
- Frigate: PBKDF2-SHA256 with 600,000 iterations; JWT cookie with refresh, also usable as bearer token; min password 12 chars; failed-login rate limit string e.g. `1/second;5/minute;20/hour`; behind a proxy set `trusted_proxies` or all clients share the proxy IP and one attacker can lock out everyone; unauthenticated port 5000 treats every request as admin-level. — [Frigate authentication docs](https://docs.frigate.video/configuration/authentication/)
- Starlette Range-parsing vulnerability fixed in 0.49.1 (GHSA-7f5h-v6xp-fcq8); a later release limits ranges to 100. — see section 2 sources.
- go2rtc docs mention restricting API paths in a security example (`/api/frame.jpeg`), implying go2rtc API should not be exposed directly. — [go2rtc README](https://github.com/AlexxIT/go2rtc)

### Inferences (design, not sourced)
- Login: single/few users, argon2 or bcrypt (or PBKDF2 like Frigate), `HttpOnly; Secure; SameSite=Lax` session cookie; rate limit `/login` and token endpoints (slowapi or a small in-memory/SQLite limiter); behind Funnel/Cloudflare read the real client IP only from trusted proxy headers.
- CSRF: SameSite cookies plus CSRF token on any POST (delete event, revoke link). Read-only GETs for media/pages carry no state change.
- Path traversal: never accept a filename from the client; look up `clip_path` from DB by event ID and verify `resolved.is_relative_to(MEDIA_ROOT)`.
- RTSP credentials: keep in server-side config/env; go2rtc bound to 127.0.0.1; do not render URLs or camera config in templates/API responses.
- Headers: HSTS, `X-Content-Type-Options: nosniff`, CSP, `Referrer-Policy: no-referrer`.
- Keep Starlette/FastAPI patched given the Range CVE.

### Gaps
- No fetched source on FastAPI-specific CSRF libraries or slowapi maintenance status.

## 6. Mobile UI and browser codec support

### Takeaway
H.264 + AAC in MP4 is the only safe universal choice. H.265 plays in Safari/iOS and increasingly in Chrome/Edge/Firefox but is conditional on OS/hardware, and Zalo's in-app WebView behavior is unknown. Stream-copied H.265 clips are therefore risky for a link meant for any phone; transcode to H.264 for the shared clip (or at least for the Zalo-linked version).

### Cited Findings
- MDN: AVC (H.264) supported in all versions of Chrome, Edge, Firefox, Opera, Safari; recommends MP4 with AVC + AAC as a broadly supported fallback. HEVC support is conditional: Chrome on hardware-supported devices (Windows 8+, Linux, ChromeOS), all devices on macOS Big Sur+ and Android 5.0+; Firefox Windows 134+/macOS 136+/Linux 137+/Android 137+ (hardware only on Android; Windows software needs paid extension); Safari on macOS High Sierra+. MDN's own tables conflict with its prose for Firefox/Safari. — [MDN video codecs guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Video_codecs)
- caniuse HEVC: Chrome partial from 107; Safari desktop supported from 13; Safari iOS supported from 11; Firefox partial from 137; Chrome for Android listed partial; Samsung Internet from 21; global usage 94.75%. — [caniuse HEVC](https://caniuse.com/hevc)
- go2rtc codec table: Chrome desktop/Android 136+ H.265 for WebRTC/MSE/HTTP; Safari 14+ for WebRTC/MSE/HLS (WebRTC H.265 from Safari 18); iPhone Safari MSE H.265 not in table but footnote says iOS 17.1+; Firefox H.264 only. — [go2rtc README](https://github.com/AlexxIT/go2rtc)
- Frigate: some browsers do not support H.265; fix is transcode `#video=h264#audio=aac`. — [Frigate live docs](https://docs.frigate.video/configuration/live/)
- Frigate has an `apple_compatibility` option setting the `hvc1` tag on HEVC recordings for Apple players; Safari reportedly needs the `hvc1` brand rather than `hev1`; remuxing with `-c copy -tag:v hvc1` is a reported fix. — [Frigate commit](https://git.laurivan.com/Mirrors/blakeblackshear.frigate/commit/6a83f40135b59b10d6307645c5b5e206c360108f) and [ffmpeg ticket 7480](https://trac.ffmpeg.org/ticket/7480) (via search summary)
- Viseron describes a responsive, mobile-friendly UI. — [Viseron docs](https://viseron.netlify.app/docs/documentation/)

### Inferences
- `-c copy` mp4 from RTSP segments plays in browsers if codec is H.264/AAC (or Opus-incompatible audio dropped). Use `-movflags +faststart` (moov at front) for progressive mp4 so seeking and quick start work with Range requests; fragmented mp4 (`+frag_keyframe+empty_moov`) also plays but needs care for duration/seek. I did not find a fetched source for faststart/fMP4 browser behavior (training knowledge, UNVERIFIED).
- If cameras output H.265: tag `hvc1`, test on target phones; for the Zalo link, produce an H.264 transcode (e.g. `-c:v libx264 -preset veryfast -crf 26 -c:a aac -movflags +faststart`) lazily, only for clips that are viewed, or when the notification is sent. Transcoding cost is small for ~10-30 s clips.
- Decision rule: camera H.264 → stream copy + faststart; camera H.265 → copy with `hvc1` for local Safari use but transcode to H.264 for the shared link unless on-device tests prove Zalo WebView plays HEVC.
- Mobile UI: single-column cards, 16:9 thumbnails, `<video playsinline controls preload="metadata">`, large touch targets, no hover-dependent interactions (Frigate uses swipe on mobile).

### Gaps
- Zalo in-app browser (Android WebView / iOS WKWebView) HEVC support: no source found; requires on-device test.
- No official source fetched for faststart/fMP4 behavior in browsers.
- Android Chrome HEVC support: caniuse says "partial", MDN says all Android 5.0+ devices; unresolved conflict, treat as device-dependent.

## Key questions, short answers
- Minimal v1 pages and fields: see section 1 Inferences (event list, event detail with clip, health, login, signed-link route; fields listed).
- Serving seekable clips: `FileResponse` with Range (Starlette >= 0.39.0, use latest for CVE fix) + faststart mp4. Stream-copied H.265 plays in Safari (if `hvc1`), on newer Chrome/Edge with hardware decode, but not reliably everywhere; Zalo WebView unknown, so transcode to H.264 for shared clips.
- Secure link scheme: random event ID + HMAC/JWT signed expiring token, short expiry, nonce for revocation, scope to one event, no-referrer, idempotent GET (section 3).
- Free low-setup reachability: Tailscale Funnel (no domain, public HTTPS, ports 443/8443/10000, beta, bandwidth limits) is the least setup; Cloudflare Tunnel needs a domain and has an unresolved video ToS question.

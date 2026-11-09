# Camera event pipeline v1: specification

Values marked "default" are chosen from the retention research (see [retention notes](../../research_notes/Pipeline%20retention%20and%20dashboard/)) and are all config keys. Anything marked "suggestion" has no vendor source and must be tuned on real clips with the replay harness.

## Repository layout (target)

```
pipeline/
  pyproject.toml
  config.example.yaml
  FINDINGS.md                 # measurements and test results from the build machine
  src/camwatch/
    config.py                 # pydantic models, ${ENV} secret substitution
    supervisor.py             # also health alerts (camera offline, disk low)
    worker.py                 # per-camera process
    state.py                  # per-camera state machine (pure, frame timestamps)
    source.py                 # FrameSource: RtspSource (ffmpeg subprocess), FileSource (replay)
    detector/                 # base.py, running_avg.py (default), frame_diff.py, mog2.py, knn.py
    recorder.py               # ffmpeg segment writers (MPEG-TS segments)
    promote.py                # ring -> event folder, H.264 mp4 faststart
    events.py                 # SQLite (WAL), janitor, disk guard
    service.py                # event service: single DB writer, promotion scheduling
    notify/                   # zalo.py, policy.py (dedup/cooldown/cap/quiet hours)
    web/                      # FastAPI app: auth, events, player, live, health, signed links
    redact.py                 # strips credentials from URLs/logs
  tests/
  tools/                      # replay.py, bench.py (detector comparison), measure.py, envreport.py
  Dockerfile, docker-compose.yml
```

Python, `ffmpeg`/`ffprobe` via subprocess, `go2rtc` for live view. Pin versions only after checking them on the build machine (`pip index versions <pkg>`); do not trust versions written in these docs. Starlette must be a release that includes the fix for GHSA-7f5h-v6xp-fcq8 (Range parsing).

## Config (YAML, validated by pydantic)

```yaml
cameras:
  - name: front
    main_url: rtsp://${CAM_USER}:${CAM_PASS}@192.168.1.10/main
    sub_url:  rtsp://${CAM_USER}:${CAM_PASS}@192.168.1.10/sub
    detector: running_avg        # running_avg | frame_diff | mog2 | knn
    mask: []                     # polygons, normalized coords
detect:
  analysis_height: 100-180       # suggestion
  blur_kernel: 5                 # suggestion
  threshold: 25-30               # suggestion
  min_area_pct: 0.1-0.3          # suggestion
  alpha: 0.01-0.05               # suggestion
  global_change_gate: 0.5-0.8    # suggestion: changed fraction => recalibrate, no event
  min_consecutive_frames: 2-3    # suggestion
record:
  segment_seconds: 10            # default (Frigate); camera GOP <= 2 s required, verify with ffprobe
  main_ring_seconds: 30          # default
  pre_roll_seconds: 5            # default (Frigate 5, Ring 4-6)
  post_roll_seconds: 10          # default (Reolink 8-15, Dahua 10, Frigate 5)
  merge_window_seconds: 30       # suggestion: retrigger inside the window extends the same event
  max_clip_seconds: 300          # default (Tapo 3 min, Arlo 5 min); longer events chain to a next clip
  event_retention_days: 30       # default (Nest Aware, Tapo, Eufy)
  idle_retention_days: 7         # default (continuous history: Ring 14, Nest 10)
  min_free_gb: 20
  emergency_free_minutes: 60     # delete oldest when under ~1 h of headroom (Frigate)
state:
  # active_hold_seconds removed in the build: merge_window_seconds already decides
  # how long an event stays open after the last motion (see FINDINGS.md, M3)
  idle_after_minutes: 10-15      # suggestion
  min_dwell_seconds: 60          # suggestion: up fast, down slow
live:
  go2rtc: {binary: go2rtc, api_port: 1984}
  default_stream: sub            # main only on explicit request, max viewers per camera
web:
  bind: 127.0.0.1:8080           # exposed only through the tunnel
  public_base_url: https://cam.example.com
  admin_password_hash: ${ADMIN_PASSWORD_HASH}
  link_signing_key: ${LINK_SIGNING_KEY}
  link_ttl_hours: 24             # suggestion
notify:
  zalo:                          # block style: ${...} inside a {...} flow map is invalid YAML
    bot_token: "${ZALO_BOT_TOKEN}"
    chat_id: "${ZALO_CHAT_ID}"
  cooldown_seconds: 60           # suggestion
  max_per_hour: 20               # suggestion
  quiet_hours: "23:00-06:00"     # suggestion: digest instead of push
storage:
  root: D:/camwatch
```

## State machine per camera

- `IDLE`: main ring segments older than `main_ring_seconds` are deleted. The idle tier keeps recording the sub stream.
- `ACTIVE`: entered immediately on an event. Segments from `now - pre_roll` are promoted into `events/<camera>/<YYYYMMDD-HHMMSS>-<id>/` and kept until `post_roll` after the last event. Retriggers inside `merge_window_seconds` extend the same event; a clip is capped at `max_clip_seconds` and a longer event chains into a new linked clip.
- Back to `IDLE` only after `idle_after_minutes` of quiet, and never before `min_dwell_seconds` in a state.
- As built: the ring is trimmed to `main_ring_seconds` in both states, except segments an open event or a pending promotion still needs (from its start minus `pre_roll`). This keeps the ring bounded even when a camera stays `ACTIVE` for hours. The IDLE/ACTIVE state is reported on `/health`.
- As built: events still open after a crash are closed at their start time on restart and promoted with `[start - pre_roll, start + post_roll]`.

## Detectors and the comparison

All detectors implement one interface (`process(gray_frame, ts) -> score/bool`) so the replay harness can run them on the same clips.

- `running_avg` (default, Frigate-style): downscale to gray, Gaussian blur, `cv2.absdiff` against a running-average background, threshold, dilate once, keep contours above min area. If the changed fraction exceeds `global_change_gate`, recalibrate and emit no event. Frigate's internal constants (10-frame gate, 0.05, 0.2) are **unverified**: read `frigate/motion/improved_motion.py` before copying them.
- `frame_diff`: plain absolute difference between consecutive gray frames.
- `mog2`, `knn`: OpenCV background subtractors (MOG2 `varThreshold` 16 and KNN `dist2Threshold` 400 are OpenCV defaults; MOG2 shadow pixels are 127, threshold the mask at 255).
- `reichardt` (added after v1 at the owner's request, experimental, not the default): Hassenstein-Reichardt correlator with a lamina-like high-pass and divisive normalisation. The flyvis connectome model was benchmarked offline only (`tools/flyvis_bench.py`, separate venv). Neither beat the classic detectors; see FINDINGS.md, "Fly-brain comparison".

`tools/bench.py` runs each detector over a labeled clip set and reports event precision/recall, false alarms per camera-hour, detection latency and CPU per stream, with bootstrap confidence intervals. Clip set: 10-20 labeled clips from the real cameras (day, night/IR, rain, shadows, lights switching), plus a CDnet 2014 subset if time allows. The default detector is whichever wins on the user's own clips; the result goes in `FINDINGS.md`.

As built (2026-11-09): the owner has no cameras yet, so the first benchmark ran on 31 CDnet 2014 videos plus 4 with synthetic light switching. It must be re-run on the owner's clips when the cameras arrive (see FINDINGS.md, M2).

## Dashboard

Pages (FastAPI + server-rendered templates, minimal JS):

| Route | Purpose |
|---|---|
| `/login` | Password login, session cookie, rate-limited |
| `/` | Event list: thumbnail, camera, time, duration, detector score; filters by camera and date |
| `/events/{id}` | Clip player (seekable mp4 via HTTP Range), snapshot, metadata; **the target of the Zalo link** |
| `/live` | Live view per camera via go2rtc (MSE/HLS over HTTP; latest-snapshot refresh as fallback) |
| `/health` | Camera online/offline, last frame age, disk free, retention, worker restarts, last notification |

Event table fields (design, not sourced): `id` (random, non-sequential), `camera`, `start_ts`, `end_ts`, `duration_s`, `snapshot_path`, `clip_path`, `codec`, `detector`, `score`, `status` (open/closed), `notified_at`, `link_nonce`, `parent_id` (chained clips).

Access control and links:
- Zalo link = `/events/{id}?t=<token>` where the token is HMAC-signed over `{id, expiry, nonce}`. A valid token grants read-only access to that event only. Revoke by changing the event's `link_nonce`.
- Send `Referrer-Policy: no-referrer`. Resolve media by event id, never by a client-supplied path (guard against path traversal). Never expose RTSP URLs or credentials to the browser. Use CSRF protection on any state-changing form.

Codec rule: clips shared through links must be H.264 + AAC in mp4 with faststart. H.265 support in browsers and in-app webviews is inconsistent; transcode when the camera records H.265 (see risks).

## Live view

- go2rtc (MIT) pulls each camera once and re-streams: MSE/HLS go through the dashboard (authenticated reverse proxy). WebRTC is for LAN use only; a Cloudflare Tunnel proxies HTTP, and whether WebRTC media can traverse it is **unverified** (assume it cannot).
- Default to the sub stream; main stream only on request; cap concurrent viewers per camera. If streaming works poorly over the tunnel, fall back to a refreshed latest snapshot (e.g. every 2 s).
- go2rtc `#video=`/hardware syntax is not in its README: test before relying on it.

## Notifications

- Zalo Bot Platform: `POST https://bot-api.zaloplatforms.com/bot${TOKEN}/sendMessage` (`chat_id`, `text` 1-2000 chars) and `/sendPhoto` (`chat_id`, `photo` as a URL, optional `caption`). No `sendVideo`; the message carries the dashboard link instead.
- The snapshot must be fetchable by Zalo over HTTPS, so it is served from the dashboard host with a signed URL. Confirm whether multipart upload works.
- Obtain `chat_id`: the user messages the bot once; read `chat.id` from `getUpdates` (fails while a webhook is set; result shape object vs list is unconfirmed).
- All sends go through the policy layer: dedup, per-camera cooldown, hourly cap, 429 backoff, quiet-hours digest.

## Reachability

Cloudflare Tunnel (free) from the dashboard host to a hostname on the owner's domain. It needs a domain on Cloudflare; a no-domain quick tunnel is acceptable for testing only. Whether Cloudflare's terms allow serving video through the tunnel is **unverified**: read the current Service-Specific Terms and test large mp4 and live streams early. Fallback: Tailscale Funnel (no domain; ports 443/8443/10000; still beta). Never port-forward the cameras or RTSP.

## Milestones and acceptance tests

| # | Milestone | Acceptance test |
|---|---|---|
| M0 | Timeboxed Frigate evaluation (at most half a day) on the same cameras. | Written decision: adopt Frigate (stop and report), or continue custom, with reasons. |
| M1 | Skeleton: config, `FrameSource` (File + Rtsp), replay tool, redaction, environment report (OS, CPU, GPU, Python, ffmpeg). | `pytest` passes; replaying a synthetic clip yields golden events; no credentials appear in logs. |
| M2 | Detectors (`running_avg`, `frame_diff`, `mog2`, `knn`) + `bench.py` + event table. | Synthetic clips: static gives 0 events, moving block gives 1, global brightness jump gives 0. Benchmark report on 10+ real labeled clips committed to `FINDINGS.md`. |
| M3 | Recorder, ring, promotion, H.264 faststart output, state machine, janitor, disk guard. | A fake event at t yields a clip covering `[t - pre_roll, t + post_roll]` that plays in Chrome; ring size stays bounded; low disk deletes oldest first. |
| M4 | Event service + dashboard (login, list, `/events/{id}`, `/health`, signed links) + live view. | Range seeking works; an expired or tampered token is rejected; a path-traversal attempt returns 4xx; live view shows a camera on LAN. |
| M5 | Zalo notifier + policy + Cloudflare Tunnel. | Mock Zalo server tests dedup, cooldown, cap, 429 backoff, quiet hours. One live message with snapshot and link reaches the real chat, and the link opens the right clip on a phone over mobile data. |
| M6 | Supervisor, RTSP resilience, health alerts, packaging. | Kill and restart a local test RTSP stream: worker reconnects with backoff; camera-offline alert fires once; `docker compose up` (or documented service install) starts everything. |

## Security requirements

- Never log or print RTSP URLs or tokens; redact credentials (ffmpeg stderr echoes URLs).
- Secrets only through environment or an untracked `.env`; never commit them.
- Cameras on an isolated VLAN, default passwords changed, UPnP and cloud/P2P disabled on cameras, no port forwarding.
- Force RTSP over TCP (UDP loss looks like motion).
- Dashboard bound to localhost; reachable only through the tunnel; login with a password hash (argon2 or bcrypt), rate limiting, HTTPS terminated by the tunnel.

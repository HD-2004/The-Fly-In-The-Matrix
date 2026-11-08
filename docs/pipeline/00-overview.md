# Camera event pipeline v1: overview

Status: design approved by the project owner, not yet built. Evidence behind every choice is in [`reports/Camera event pipeline v1.md`](../../reports/Camera%20event%20pipeline%20v1.md) and the raw notes in [`research_notes/`](../../research_notes/) (`Camera event pipeline v1/` and `Pipeline retention and dashboard/`).

## Goals (v1)

1. Detect events on 1-4 RTSP/ONVIF IP cameras from grayscale pixel change, with no model training, and compare the traditional methods (frame differencing, MOG2, KNN) on real clips.
2. Cut storage: keep only low-cost footage while idle; keep full resolution (plus pre-roll) when an event happens.
3. Show events on a dashboard: event list, clip player, live view, system health.
4. Notify through a free Zalo bot: a message with a snapshot and a link that opens that event on the dashboard.

## Non-goals (v1)

- Training or fine-tuning any model.
- Fly-brain models (flyvis, Reichardt, Brian2 brain model, FlyGym). Deferred to a later research track; see the [feasibility notes](../../research_notes/Camera%20event%20pipeline%20v1/flybrain_feasibility.md).
- Camera-side bitrate/resolution reconfiguration (ONVIF/vendor APIs). Research found it fragile.
- Fallback notification channels (Telegram, ntfy, email). The dashboard link replaces sending the clip file.
- Cloud storage or exposing cameras or RTSP to the internet.

## Key design decision: "raise quality on event" is a retention choice

Always ingest **both** streams of every camera:

- **Sub stream** (low res, e.g. 640x360): decoded to grayscale for detection, and recorded continuously as the cheap **idle tier**.
- **Main stream** (full res): recorded with `-c copy` into a short **ring of segments**. Segments are kept only if an event overlaps them (plus pre-roll and post-roll).

So full resolution with pre-roll already exists when an event fires, and there is no race against a camera reconfiguration.

## Data flow

```
camera main ─► Main ring (copy, 30 s) ─► Clip promotion (5 s pre, 10 s post) ─► Event clips (H.264, 30 d) ─┐
camera sub  ─► Idle tier (copy, 7 d)                                                                       │
camera sub  ─► Gray decoder ─► Detector (diff / MOG2 / KNN) ─► State machine ─► Event service (SQLite) ──┤
                                                                                      │                   ▼
                                                                                      └─► Notifier ─► Zalo bot ──link──► Dashboard
                                                                       go2rtc live restream ───────────────────────────► (events, player, live, health)
```

## Components

| Component | Responsibility |
|---|---|
| Supervisor | One worker process per camera, heartbeat watchdog, exponential backoff with jitter |
| Camera worker | Decode sub stream to gray (ffmpeg subprocess, rawvideo), run the selected detector, drive the IDLE/ACTIVE state machine |
| Recorder | Two ffmpeg `-c copy` segment writers per camera (main ring, sub idle tier) |
| Clip promotion | On an event, copy ring segments `[t - pre_roll, t_last + post_roll]` into an event folder, remux/transcode to H.264 mp4 with faststart for sharing |
| Event service | Single owner of SQLite (WAL): events, snapshots, retention janitor, disk guard, health alerts |
| Notifier | Dedup, cooldown, hourly cap, quiet hours, 429 backoff; Zalo message = snapshot + signed link to `/events/{id}` |
| Dashboard | Web UI: event list with thumbnails, `/events/{id}` clip player, live view, `/health`, login, signed-link access |
| Live view | go2rtc restream of the sub stream (main stream on demand); served through the dashboard with auth |
| Replay harness | Runs the same worker code on an MP4 with frame-derived timestamps, for tuning, CI and the detector comparison |
| Reachability | Cloudflare Tunnel (free) in front of the dashboard; Tailscale Funnel as the documented alternative |

## Build order

See [01-spec.md](01-spec.md) for milestones with acceptance tests, [02-agent-prompt.md](02-agent-prompt.md) for the prompt to give the build machine's agent, and [03-risks-and-checks.md](03-risks-and-checks.md) for what must be measured or tested before trusting the design.

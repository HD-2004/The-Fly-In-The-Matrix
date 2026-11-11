# Camera event pipeline v1: findings

Build machine log. Every number below has the command that produced it. Negative results are kept.

## Environment report

Command: `.venv\Scripts\python tools\envreport.py D:\` (2026-11-09)

| Item | Value |
|---|---|
| OS | Windows 11 Home Single Language (10.0.26200) |
| CPU | 12th Gen Intel Core i5-12500H (12 cores / 16 threads) |
| GPU | Intel Iris Xe Graphics; NVIDIA GeForce RTX 4060 Laptop GPU (driver 573.22) |
| Python | 3.12.10 |
| ffmpeg / ffprobe | 9.0.2-full_build-www.gyan.dev (winget `Gyan.FFmpeg`), has `libx264` and `h264_nvenc` |
| Disk free | 104.6 GB of 253.2 GB on D: (was 4.6 GB before the owner freed space) |
| Docker | 29.8.0, Linux engine (Docker Desktop) |
| go2rtc | v1.9.15 (2026-10-25), `go2rtc_win64.zip` from GitHub releases |
| mediamtx | v1.21.3 (2026-10-25), used only as a local test RTSP server |

### Python packages (pinned after `pip index versions <pkg>` on this machine)

| Package | Version | License (from installed metadata) |
|---|---|---|
| numpy | 2.5.4 | BSD-3-Clause (+ bundled 0BSD/MIT/Zlib/CC0) |
| opencv-python-headless | 5.0.0.93 | Apache-2.0 |
| pydantic | 2.14.3 | MIT |
| pyyaml | 6.0.3 | MIT |
| fastapi | 0.162.2 | MIT |
| starlette | 1.10.0 | BSD-3-Clause |
| uvicorn | 0.54.0 | BSD-3-Clause |
| jinja2 | 3.1.6 | BSD-3-Clause |
| python-multipart | 0.0.33 | Apache-2.0 (needed by FastAPI form parsing) |
| argon2-cffi | 25.1.0 | MIT (password hashing) |
| httpx | 0.28.1 | BSD-3-Clause (Zalo client, go2rtc proxy, tests) |
| pytest | 9.2.0 | MIT (dev only) |

No AGPL dependency. go2rtc and mediamtx are MIT. `itsdangerous` and `slowapi` were not added: signed links and login rate limiting use the standard library (`hmac`, `hashlib`).

The OpenCV version conflict in the research (4.14 vs 5.0) is settled: `pip index versions opencv-python-headless` lists 5.0.0.93 as latest, and `cv2.__version__` prints `5.0.0`.

## M0: Frigate evaluation and decision

**Status: done as a desk decision. A hands-on evaluation on the cameras was not possible: the owner has no cameras yet.**

What was checked:
- Frigate's motion code, read directly: [improved_motion.py](https://raw.githubusercontent.com/blakeblackshear/frigate/master/frigate/motion/improved_motion.py). The constants the research marked unverified are **confirmed**: averaging starts after `motion_frame_count >= 10`; calibration ends when `pct_motion < 0.05` and `len(motion_boxes) <= 4`; the calibration learning rate is `0.2`; `lightning_threshold` triggers recalibration. New finding: a `skip_motion_threshold` option (disabled by default) drops frames above a changed fraction.
- Frigate implements one motion detector, so it cannot run the required four-way comparison.
- Frigate's documented auth has no public, per-event signed links ([Frigate authentication docs](https://docs.frigate.video/configuration/authentication/)); the Zalo deep link needs exactly that.
- Frigate targets Linux/Docker; this host is Windows 11.

**Decision: continue custom.** Reasons: the v1 goals need the detector comparison and per-event signed links, which Frigate does not provide. Frigate stays the reference design: its motion algorithm is re-implemented as `running_avg` and its recording defaults (10 s segments, 5 s pre-capture, emergency delete under ~1 h headroom) are used.

**Re-check when cameras arrive:** run Frigate for 30 minutes on the same cameras and compare event counts with `running_avg`. If Frigate's recording and UI would suffice and Zalo can link to Frigate's own UI, revisit the decision.

## M1: skeleton

Command: `.venv\Scripts\python -m pytest -q` → `9 passed in 5.15s`

Covered: `${ENV}` substitution (missing variable names only the variable, never a value), defaults from the spec, `FileSource` timestamps from frame pts (200 frames, last ts 19.9 s), replay of four synthetic H.264 clips against `tests/golden/synthetic.json` (static 0, moving block 1, brightness jump 0, light toggle 0), the replay CLI, and an `RtspSource` connection failure whose logs and exception contain `rtsp://***@` and never the password.

Problems found:
- **Spec YAML is invalid.** `zalo: {bot_token: ${ZALO_BOT_TOKEN}, chat_id: ${ZALO_CHAT_ID}}` in `01-spec.md` fails `yaml.safe_load` (`expected ',' or '}', but got '{'`), because `{` starts a nested flow map. `config.example.yaml` uses block style with quoted values.
- First redaction regex for Zalo's `/bot<token>/` path also matched `//bot-api.zaloplatforms.com/` and left the token visible. Caught by the test, fixed with a lookbehind.

## M2: detectors, benchmark, event table

### Synthetic acceptance (all four detectors)

`.venv\Scripts\python -m pytest -q tests\test_m2_detectors.py` → `26 passed` (checked again in the final run of all tests). For each of `running_avg`, `frame_diff`, `mog2`, `knn`: static clip 0 events, moving block 1 event (start 5.0-5.5 s, end 7.5-8.5 s), global brightness jump (+70) 0 events, light toggled off/on twice 0 events; a mask over the block's band hides it; the first bright frame is reported as `gated` with score > 0.8. `tools/bench.py` on the synthetic set gives P = R = 1, 0 false alarms, latency 0-0.5 s.

Bug found by the tests: a fresh OpenCV KNN model marks every pixel as foreground until it has samples, so the global gate re-seeded it forever and KNN never detected anything. Fixed by feeding the seed frame 10 times after every reset (`detector/mog2.py`).

### Benchmark data: not the owner's cameras

**The spec asks for 10+ labeled clips from the real cameras. The owner has no cameras yet, so this benchmark uses public data. Re-run it on the owner's clips before trusting the default.**

- [CDnet 2014](http://changedetection.net/) (`dataset2014.zip`, 3,918,467,615 bytes, from `https://changedetection.vitalab.usherbrooke.ca/static/dataset/dataset2014.zip`), per-pixel ground truth. 31 videos: baseline (day, 4), badWeather (snow, 4; **no rain category exists**), nightVideos (6), shadow (6), thermal (5, the closest to IR night footage; real IR cut-filter switching is not covered), dynamicBackground (water/trees, 6).
- Light switching: CDnet has none. 4 extra runs (office, PETS2006, backdoor, busStation) multiply brightness by 0.4 in alternating 20 s blocks. Real footage, synthetic lighting change, ground truth unchanged. Reported as its own scene `light_switch_aug`.
- CDnet publishes no frame rate; 25 fps is assumed for timing. Frames before each video's temporal ROI are used as warm-up and not scored.
- Ground-truth event = frames whose motion pixels (value 255) cover at least `min_area_pct` (0.1 %) of the frame, merged across gaps of 1 s or less, dropped if shorter than 0.3 s. Predicted event = state-machine output with the spec defaults (merge window 30 s). Match = overlap within 1 s.
- Total: 35 runs, 84,973 scored frames, 0.94 h of video, 112 ground-truth events.
- The winner rule was fixed before the run (event F1 first, then false alarms per camera-hour, then frame F1 and CPU) but was not written down until now.

Command: `.venv\Scripts\python tools\bench.py bench\cdnet_manifest.json --out bench\cdnet_results.json --boot 1000` (about 25 min; full per-clip output in `bench/cdnet_results.json`). Ran at the same time as the 4-stream CPU measurement, which used about 20 % of one of 16 threads.

| Detector | Event P | Event R | Event F1 | False alarms / cam-hour | Latency s | Frame F1 | CPU % of 1 core | ms/frame |
|---|---|---|---|---|---|---|---|---|
| running_avg | 0.95 [0.85, 1.00] | 0.99 [0.97, 1.00] | 0.97 [0.92, 1.00] | 2.1 [0.0, 6.6] | -0.35 [-0.56, 0.00] | 0.76 [0.67, 0.83] | 1.6 [1.4, 1.7] | 0.63 |
| frame_diff | 0.95 [0.89, 1.00] | 0.92 [0.83, 0.98] | 0.94 [0.88, 0.98] | 2.1 [0.0, 5.9] | 2.30 [0.58, 5.68] | 0.42 [0.33, 0.52] | 1.3 [1.1, 1.5] | 0.52 |
| mog2 | 0.95 [0.86, 1.00] | 1.00 [1.00, 1.00] | 0.97 [0.93, 1.00] | 2.1 [0.0, 7.0] | -0.03 [-0.43, 0.62] | 0.73 [0.63, 0.81] | 2.4 [2.2, 2.6] | 0.94 |
| knn | 0.90 [0.81, 1.00] | 0.99 [0.97, 1.00] | 0.95 [0.89, 1.00] | 4.2 [0.0, 9.2] | 0.19 [-0.29, 0.95] | 0.77 [0.67, 0.85] | 2.2 [2.0, 2.4] | 0.87 |

95 % bootstrap intervals over clips in brackets. Negative latency means motion was flagged before the ground truth crossed its 0.1 % area threshold. CPU is detector time only (input 240-480 rows, downscaled to 100), at 25 fps; decode cost is measured separately below.

Per scene (event F1 / false alarms per cam-hour / frame F1):

| Scene | clips | minutes | running_avg | frame_diff | mog2 | knn |
|---|---|---|---|---|---|---|
| day | 4 | 2.9 | 1.00 / 0 / 0.98 | 1.00 / 0 / 0.65 | 1.00 / 0 / 0.88 | 1.00 / 0 / 0.94 |
| light_switch_aug | 4 | 3.3 | 1.00 / 0 / 0.85 | 0.89 / 18 / 0.20 | 1.00 / 0 / 0.82 | 0.89 / 18 / 0.86 |
| night | 6 | 8.2 | 1.00 / 0 / 0.56 | 0.95 / 0 / 0.51 | 1.00 / 0 / 0.57 | 1.00 / 0 / 0.58 |
| shadow | 6 | 9.4 | 1.00 / 0 / 0.85 | 0.93 / 6 / 0.60 | 1.00 / 0 / 0.85 | 1.00 / 0 / 0.88 |
| snow | 4 | 11.9 | 0.83 / 10 / 0.58 | 0.96 / 0 / 0.36 | 0.83 / 10 / 0.40 | 0.77 / 15 / 0.40 |
| thermal_ir | 5 | 12.0 | 0.96 / 0 / 0.91 | 0.76 / 0 / 0.23 | 1.00 / 0 / 0.91 | 0.96 / 0 / 0.94 |
| wind_water | 6 | 8.9 | 1.00 / 0 / 0.47 | 0.97 / 0 / 0.48 | 1.00 / 0 / 0.50 | 1.00 / 0 / 0.52 |

Where the false alarms came from (unmatched predicted events): running_avg 2 in snowFall; mog2 2 in blizzard; knn 2 in blizzard, 1 in snowFall, 1 in backdoor+light_switch; frame_diff 1 in backdoor, 1 in backdoor+light_switch.

**Result: `running_avg` stays the default.** It ties `mog2` on event F1 (0.97) and false alarms (2.1/h), has higher frame F1 (0.76 vs 0.73) and uses about 2/3 of mog2's CPU. The intervals of running_avg, mog2 and knn overlap almost completely: on this data, they are not distinguishable at the event level. `frame_diff` is clearly worse: lower recall (0.92), 2.3 s mean latency, frame F1 0.42, and 18 false alarms/h under light switching.

Limits, stated plainly:
- Event counts are small: 0.94 h total, so false alarms per hour have wide intervals (0-7/h), and the 30 s merge window turns most CDnet clips into one predicted event.
- CDnet is not IP-camera H.264 footage at night with IR: compression artefacts, IR switching, rain on the lens and insects are not covered.
- Detector parameters were not tuned; all four use the spec suggestions.

### Event table

SQLite in WAL mode, one writer (`events.EventStore`), read-only readers for the dashboard (`events.EventReader`). Columns are the spec's list plus `clip_start_ts`, `clip_end_ts`, `clip_status` (pending/ready/failed/expired) and `created_at`. IDs are `secrets.token_urlsafe(9)` (72 random bits). Paths are stored relative to the storage root. `test_event_table_roundtrip` checks WAL mode, chained `parent_id`, nonce revocation, and that the update method only accepts known column names.

## M3: recorder, ring, promotion, state machine, janitor, disk guard

Test camera: [mediamtx](https://github.com/bluenviron/mediamtx) v1.21.3 bound to 127.0.0.1 with a throwaway test password, fed by ffmpeg from Python frames (640x360, 10 fps, GOP 1 s). Every frame carries its index as a 24-bit barcode, so the clip's first and last frame can be mapped back to the time the camera worker saw them.

Acceptance: `.venv\Scripts\python -m pytest -s tests\test_m3_recording.py`

```
clip frames 100..289 (190), window frames 106..256, duration 19.00 s, codec h264, faststart True
browser: {'ok': True, 'duration': 19, 'w': 640, 'h': 360, 't': 18}
```

- A fake event at t gives a clip from frame 100 to 289; the window [t - 5 s, t + 10 s] is frames 106 to 256, so it is covered with 0.6 s and 3.3 s to spare. H.264, `moov` before `mdat`.
- The clip loads in headless Chrome/Edge (`--headless=new --dump-dom`): `loadedmetadata` fires, duration 19 s, seeking to the last second works.
- H.265 source (libx265) is transcoded to H.264 yuv420p with faststart, window covered.
- Ring with 2 s segments and a 10 s ring, trimmed every second for 25 s: at most 7 segments (≤ ring/segment + 2).
- End to end (worker decodes the RTSP sub stream → running_avg → state machine → event service → promotion): motion switched on for 3 s gives exactly one event, detected 0.44 s after motion started, clip `ready`, H.264, covering [start - 5 s, last motion + 10 s].
- Unit tests: merge window extends/splits events, chaining at 300 s with `parent_id`, "up fast, down slow" with `min_dwell_seconds`, segment selection, path-traversal guard, ring trimming that keeps an open event's pre-roll, retention (idle 7 d, events 30 d), disk guard deletes oldest first across idle segments and event clips, required headroom = max(`min_free_gb`, 60 min × measured write rate).
- Crash recovery: events left `open` after a restart are closed and promoted (unit test, and in Docker below).

Problems found and fixed while getting this to pass:
1. **Clips started 1-2 s too late.** Two causes, measured with the barcode:
   - ffmpeg's frame-threaded H.264 decoder held frames back: the worker saw each frame 1.75 s after it was cut into a segment (16 threads). `-threads 1 -flags low_delay -fflags nobuffer` on the sub-stream decoder cut this to 0.20 s from publish to detector. One thread is enough for a sub stream.
   - A segment named T starts at the first keyframe after T, up to one GOP later. With a 1 s GOP the content began 0.71 s after the name.
   Promotion now takes `SAFETY_S = 2.5 s` extra on each side (covers the spec's maximum 2 s GOP and the 1 s name resolution). Clips are a few seconds longer than the window.
2. `active_hold_seconds` (spec, `state:`) has no job left: `merge_window_seconds` already decides when an event closes. Removed from the spec in this commit.
3. The spec says the ring is not trimmed while ACTIVE; a camera that stays ACTIVE for hours would then grow the ring without bound. Built instead: trim always, keep only what open events and pending promotions need. Spec updated.
5. The end-to-end test failed about one run in two: the event was recorded, then vanished. The test storage sat on C:, which has 9.9 GB free, below the default `min_free_gb: 20`, so the disk guard correctly deleted the "oldest" event. The test now sets `min_free_gb: 0` (the guard has its own tests), and the guard logs a warning for every deletion. **Production note: with the defaults, a storage root with under 20 GB free deletes recordings continuously.** The owner chose this repo's drive (D:, 90 GB free now).
4. A segment writer killed on Windows (`TerminateProcess`) cannot finish its file. Segments are MPEG-TS, so only the last one is cut short; mp4 segments would lose their `moov`.

Event snapshot: at event open, the worker writes the gray sub-stream frame (≤ 360 rows) as `snapshot.jpg`, so the notification does not wait for the clip. After promotion it is replaced with a color frame from the clip at the peak score.

## M4: event service, dashboard, live view

Acceptance: `.venv\Scripts\python -m pytest -s tests\test_m4_dashboard.py`. Covered:

- Login with argon2id hash, wrong password 401, CSRF token required (403 without it), login rate limit 5/min and 20/h per client IP (6th attempt → 429). Behind cloudflared every request comes from loopback, so `CF-Connecting-IP` is used only when the peer is loopback.
- Every page redirects to `/login` without a session, except `/events/{id}` and its media with a valid `?t=` token.
- HTTP Range on `/events/{id}/clip.mp4`: `bytes=1000-1999` → 206 with `Content-Range: bytes 1000-1999/102400` and the exact bytes; suffix range `-500` works; out-of-range → 416. Starlette 1.10.0 is newer than the GHSA-7f5h-v6xp-fcq8 fix (0.49.1).
- Signed links: HMAC-SHA256 over `{event id, nonce, expiry}`. Rejected (403): expired, one changed payload character, a truncated signature, a token signed with another key, garbage, a token for another event, and any token after `link_nonce` is rotated. A token never opens the event list.
- Path traversal: a DB row pointing at `../secret.txt`, and URLs with `..%2F`, `%2e%2e`, return 4xx and never the file.
- Headers on every response: `Referrer-Policy: no-referrer`, CSP `default-src 'self'` (no inline script), `X-Frame-Options: DENY`, `nosniff`, HSTS when the public URL is https.
- `/health` (HTML and JSON): per camera online/offline, last frame age, IDLE/ACTIVE, worker restarts; disk free; retention; last notification.
- Live view through go2rtc 1.9.15 with a real RTSP stream: `/live/front/frame.jpg` returned a 22,186-byte JPEG and `/live/front/sub.mp4` an fMP4 stream (`ftyp` and `moov` in the first 69 kB), both behind login. Viewer cap per camera returns 429.

**go2rtc and secrets (checked on this machine):** go2rtc expands `${ENV}` in its YAML, and its `/api/streams` output masks credentials (`rtsp://***@127.0.0.1:1/x`). The generated `go2rtc.yaml` therefore holds `${CAM_PASS}` references, never the password, and the test asserts the password is not in the file. go2rtc listens on 127.0.0.1 only, with its RTSP and WebRTC listeners disabled.

Not tested: a real camera on the LAN (none available; the stream came from the local mediamtx test camera), MSE in a phone browser, HLS.

## M5: Zalo notifier and tunnel

Acceptance part 1, mock Zalo server (a local HTTP server that speaks the documented API shape): `.venv\Scripts\python -m pytest tests\test_m5_notify.py` → 13 passed.

- Event message = `sendPhoto` with the snapshot as an HTTPS URL carrying its own signed token, caption with time and a signed `/events/{id}?t=` link; the token verifies for that event and nonce.
- Dedup (same event twice → one send); per-camera cooldown 60 s (other cameras unaffected); "+N more suppressed" is counted per camera and attached to that camera's next message; hourly cap (3 in the test) with the window sliding.
- 429: both HTTP 429 and HTTP 200 with `error_code: 429` are retried; delays 1, 2, 4 s ±30 % jitter, capped at 60 s, at most 6 tries; 400 is not retried.
- Quiet hours 23:00-06:00: events are held and sent as one digest after 06:00 ("3 events during quiet hours: front 2, back 1" plus links).
- Health alerts fire once until cleared; the clear sends one "back online" message.
- `getUpdates` handles `result` as an object (as in the docs sample) or a list.
- The bot token never appears in logs (`/bot***/`).

Bug found by the tests: the "+N suppressed" count was read when the sender thread sent a message, so it landed on the wrong message, and on another camera's message. Now it is taken per camera when the send is decided.

Docs read for this milestone (2026-11-09): [sendMessage](https://bot.zapps.me/docs/apis/sendMessage/) (text 1-2000 chars, response `{"ok": true, "result": {"message_id", "date"}}`, new optional `parse_mode`/`text_styles`), [getUpdates](https://bot.zapps.me/docs/apis/getUpdates/) (sample `result` is a single object), [error codes](https://bot.zapps.me/docs/error-code/) (400, 401, 403, 404, 408, 429; no quota numbers). The [sendPhoto page](https://bot.zapps.me/docs/apis/sendPhoto/) renders its parameters with JavaScript and returned only the page footer to a plain fetch; the `photo` = URL design follows the research notes and must be confirmed on the live API.

**Acceptance part 2 is blocked (needs the owner):**

| Must test (03-risks) | Status |
|---|---|
| Bot Platform free at our volume | not tested: no bot yet |
| Push to a stored chat_id days later | not tested |
| `sendPhoto` with our HTTPS URL; multipart; size limit | not tested |
| Link opens and plays the clip in Zalo's in-app browser (iOS, Android) | not tested |
| 429 quota | not tested (backoff implemented anyway) |
| `getUpdates` result shape | docs sample = object; code accepts both |
| One live message reaches the phone; link opens the clip over mobile data | not tested |

**Cloudflare.** Not set up: the owner has no domain, and creating accounts or buying a domain is the owner's step (hard rule). The current [Service-Specific Terms](https://www.cloudflare.com/service-specific-terms-application-services/) (updated 2026-09-28) say, under "Content Delivery Network (Free, Pro, or Business)", that non-Enterprise customers must use paid services (Stream, Images, Developer Platform) to serve video and other large files via the CDN, and Cloudflare may limit or disable such use. The page has no Tunnel-specific section. A tunnel hostname is proxied through the same network, so serving event clips through a free tunnel is at least a grey area, and the research claim "unverified" stays open. Range seeking and MSE through the tunnel: not tested.

The compose file has an optional `cloudflared` service (`cloudflare/cloudflared:2026.10.7`, profile `tunnel`) that needs only `TUNNEL_TOKEN` in `.env`.

## M6: supervisor, RTSP resilience, alerts, packaging

Acceptance part 1: `.venv\Scripts\python -m pytest -s tests\test_m6_supervisor.py`

```
timeline: [('killed', 0), ('offline', 15.1), ('online', 12.5)]
worker restarts after kill (s): [1.6, 3.6, 9.7, 16.3, 23.5, 32.1, 40.2] gaps: [2.0, 6.1, 6.6, 7.2, 8.6, 8.1]
main recorder restarts: 8
alerts: [('camera.cam.offline', 'Camera cam is offline (no frames for 15 s)')]
clears: [('camera.cam.offline', 'Camera cam is back online')]
2 passed in 63.38s
```

The test stream was stopped for about 45 s and started again (test timings: offline after 15 s, backoff 1 s doubling to an 8 s cap; production defaults are 60 s and 60 s). The worker process restarted with growing delays, both recorders restarted, the offline alert fired once, and frames returned 12.5 s after the stream came back.

Two bugs found by this test:
1. **Hang on shutdown.** `multiprocessing.Event.set()` blocked forever after a worker that was waiting on that Event had been terminated. The shared Event was removed; workers are terminated directly. Each worker also gets its own queue, replaced on restart, because terminating a process that holds a queue's writer lock can block other writers.
2. **Offline alert never fired.** Each restart reset the camera's "last frame" time. Only real frames update it now.

RTSP: TCP is forced in every ffmpeg/ffprobe command (`-rtsp_transport tcp`); `-timeout` is the socket I/O timeout in microseconds (`ffmpeg -h demuxer=rtsp` on ffmpeg 9.0.2 lists `-timeout` and `-rtsp_transport`; there is no `-stimeout`). In-process watchdog: `RtspSource` raises `SourceStalled` after 10 s without a frame. Supervisor watchdog: heartbeat every 5 s, restart after 30 s silence.

Acceptance part 2, packaging: `docker compose -f tests/compose/docker-compose.test.yml up -d --build` (Docker 29.8.0, Compose v5.5.1). The image is `python:3.12.16-slim-trixie` plus Debian ffmpeg, tzdata and go2rtc v1.9.15 (linux_amd64), running as a non-root user. A fake camera container (`bluenviron/mediamtx:1.21.3-ffmpeg` publishing `testsrc2`) stood in for the camera. Checked over HTTP on 127.0.0.1:18080:

```
login 303
health [{'name': 'fake', 'online': True, 'last_frame_age_s': 2.17, 'state': 'ACTIVE', 'restarts': 0}]
event FtwjwGnAEeEp clip 206 bytes 0-1023/1956987
```

`docker compose restart camwatch` during an open event: the log shows `recovered open event FtwjwGnAEeEp on fake after restart` and `clip ready (16.2 s, h264)` 0.8 s later. Before that fix, open events were stuck "pending" forever after a restart. Also found: the container ran in UTC; quiet hours and segment names use local time, so the image now installs tzdata and compose sets `TZ` (default `Asia/Ho_Chi_Minh`). The documented Windows install (Task Scheduler) is in README.md; it was not registered on this machine.

## Final test run

Command: `.venv\Scripts\python -m pytest -q -rs -o faulthandler_timeout=400` (all milestones, including the RTSP tests against mediamtx and go2rtc):

```
78 passed, 1 warning in 234.58s (0:03:54)
```

The warning is Starlette 1.10 deprecating `httpx` in its TestClient (test-only). `pytest -m "not rtsp"` runs the 72 tests that need no RTSP server in about 20 s.

## Must measure (03-risks-and-checks.md)

| Item | Result | Command |
|---|---|---|
| Real bitrates and codec per stream | **not measured: no cameras.** Tool ready | `tools/measure.py probe <ENV_VAR_WITH_URL>` |
| Camera GOP / keyframe interval | **not measured: no cameras.** Same tool prints min/mean/max keyframe interval | same |
| CPU/RAM for N decoded sub streams | 4 synthetic H.264 streams, 640x360, 10 fps, 512 kbit/s, 10 min: ffmpeg decode 1.2-1.3 % of one core each, 30 MB each; Python process (4 readers + 4 running_avg) 15.1 % of one core, 56 MB; detector 0.71-0.79 ms/frame; 10.0 fps sustained per stream | `tools/measure.py streams --n 4 --minutes 10` |
| Sub stream resolution and fps | **not measured: no cameras** | camera UI / probe |
| H.265 → H.264 transcode of a 30 s clip | libx264 veryfast crf23: 1440p 20 fps 4 Mbit/s: 4.8 s wall, 50.1 CPU-s (6.3x realtime); 1080p: 3.0 s, 30.7 CPU-s (10.1x). **h264_nvenc fails**: "Driver does not support the required nvenc API version. Required: 13.1 Found: 13.0 ... minimum required Nvidia driver for nvenc is 610.00" (installed 573.22). Decision: CPU libx264 (`record.transcode: auto`) | `tools/measure.py transcode [--size 1920x1080]` |

The first 4-stream run reported 0.0 % CPU for the Python process: the Win32 `GetProcessTimes` call lacked `argtypes`, so the 64-bit handle was truncated. Fixed, re-run; numbers above are from the second run. Synthetic streams are low-detail; real camera streams at higher bitrates will decode slower.

Storage estimate (from the spec's formula, 1 Mbit/s = 10.8 GB/day) cannot be recomputed without real bitrates.

## Docs claims: confirmed or refuted

| Claim (source) | Verdict | Evidence |
|---|---|---|
| Frigate constants 10-frame gate, 0.05, 0.2 are unverified (03-risks) | **Confirmed** in source; also ≤ 4 boxes for calibration exit | improved_motion.py, read 2026-11-09 |
| OpenCV version conflict 4.14 vs 5.0 | **5.0.0.93** is current | `pip index versions`, `cv2.__version__` = 5.0.0 |
| Starlette needs the GHSA-7f5h-v6xp-fcq8 fix | Pinned 1.10.0 (fix in 0.49.1); Range tests pass | M4 |
| FileResponse supports Range (0.39+) | **Confirmed** on 1.10.0: 206, suffix ranges, 416 | M4 |
| MOG2 shadows = 127, threshold at 255 | Implemented; synthetic tests pass | M2 |
| `-c copy` cuts only at keyframes; GOP ≤ 2 s needed | **Confirmed**, and segment content starts up to one GOP after its clock-aligned name; clips need a 2.5 s margin | M3 barcode test |
| ffmpeg command lines "constructed, not run" | Now run on ffmpeg 9.0.2; segment muxer, concat, faststart work. Frame-threaded decoding adds ~1.75 s latency unless `-threads 1 -flags low_delay` | M3 |
| go2rtc `#video=` syntax untested | Not used; `/api/stream.mp4` and `/api/frame.jpeg` work through the proxy | M4 |
| go2rtc config can hold `${ENV}` | **Confirmed** (go2rtc 1.9.15) | M4 |
| Spec config YAML | **Refuted**: `zalo: {bot_token: ${...}}` is not valid YAML | M1 |
| `active_hold_seconds` in the state machine | Redundant with `merge_window_seconds`; removed | M3 |
| "ring not trimmed in ACTIVE" | Unbounded if a camera stays ACTIVE; replaced | M3 |
| Hardware encode available (RTX 4060) | **Refuted on this driver**: NVENC needs driver ≥ 610 for ffmpeg 9 | Must measure |
| CPU for 4 sub streams "10-25 % of one core" (unsourced estimate) | Decode ~5 % + Python ~15 % ≈ 20 % of one core, on synthetic 640x360 10 fps streams | Must measure |
| Fragmented MP4 / TS safer than faststart mp4 for in-progress files | Followed: TS segments, faststart only for finished clips | M3 |
| Detector ranking "running avg first, then frame diff, then MOG2/KNN" (judgment) | Partly: running_avg ≈ mog2 ≈ knn at event level; frame_diff last, not second | M2 |
| Zalo getUpdates result shape | Docs sample is an object; handled both ways | M5 |
| Cloudflare video on free plan | Current terms restrict video via the free CDN; no Tunnel-specific text | M5 |
| Zalo free tier, push days later, sendPhoto by URL, in-app playback | **Not tested** (no bot) | M5 |

## Proposals (not built)

1. **Re-run M2 on the owner's clips** as soon as cameras exist: 10-20 clips, labeled as `{"video": ..., "events": [[s, e], ...]}` in a manifest; `bench.py` already accepts that format. Add real IR switching and rain.
2. **Reachability without a domain:** Tailscale Funnel (`*.ts.net`, free, beta, bandwidth limits) avoids buying a domain and the Cloudflare video question. It needs a Tailscale account created by the owner.
3. **Color snapshot at event open:** take the snapshot from go2rtc `/api/frame.jpeg` instead of the gray sub-stream frame. Small change; adds a dependency on go2rtc being up.
4. **NVENC:** update the NVIDIA driver to ≥ 610 if H.265 cameras are bought and CPU transcode becomes a problem (it costs about 5 s of all cores per 30 s 1440p clip now).
5. **Detector tuning:** sweep `threshold` and `min_area_pct` with `bench.py` on the owner's clips; snow caused all running_avg false alarms here.
6. **Frigate re-check** (M0) once cameras exist.

## Fly-brain comparison (added 2026-11-09, after v1)

Requested by the owner after the v1 build. Fly-brain models were out of scope for v1; this section tests them against the four classic detectors on the same data and code path.

### Pass bar (written before any fly-model result was seen)

A fly model "does better" only if, on the HELD-OUT clips, both hold:
1. event F1 at least 0.02 above the best classic detector, **or** fewer false alarms per camera-hour with event recall no more than 0.02 below it; and
2. CPU per stream at most 3x that of `running_avg`.

Otherwise it stays off. Ties count as "not better".

### Protocol

- Models: `reichardt` (Hassenstein-Reichardt correlator with a lamina-like front end, numpy, in `src/camwatch/detector/reichardt.py`) and `flyvis` (Lappalainen et al. 2024 pretrained connectome model, offline probe only, see below).
- Equal tuning budget: every detector gets 6 values of its main knob (`tools/tune.py`), scored on 6 tuning clips (one per category: pedestrians, skating, fluidHighway, busStation, park, canoe). Those clips and their light-switch copies are excluded from the report.
- Report: `tools/bench.py --tuned` on the 28 remaining runs, same metrics and bootstrap as M2.

### Tuning (tuning clips only)

`.venv\Scripts\python tools\tune.py bench\cdnet_manifest.json --out bench\tuned.json`: every classic and Reichardt setting reached event F1 1.00 on the 6 tuning clips, so frame F1 decided:

| Detector | knob | chosen | tuning frame F1 |
|---|---|---|---|
| running_avg | threshold | 45 (top of grid) | 0.80 |
| frame_diff | threshold | 25 | 0.68 |
| mog2 | varThreshold | 64 (top of grid) | 0.76 |
| knn | dist2Threshold | 600 | 0.81 |
| reichardt | emd_threshold | 0.016 | 0.80 |
| flyvis | T4/T5 energy threshold | 0.205 | 0.78 |

flyvis grid: the first grid (0.5x to 16x of the 99th percentile of quiet-frame energy) only detected at its lowest value (event F1 0.92, then 0.56, then nothing). It was moved to 1/32x to 1x before any held-out clip was scored (`runtime/flyvis_grid1.err`). Two picks sit at the top of their grid; a wider grid could change them.

### Held-out result (28 runs, 0.76 h, never used for tuning)

Classic + Reichardt: `.venv\Scripts\python tools\bench.py bench\cdnet_manifest.json --tuned bench\tuned.json --out bench\heldout_results.json`. flyvis: `.venv-flyvis\Scripts\python tools\flyvis_bench.py bench\cdnet_manifest.json --out bench\flyvis_results.json`.

| Detector | Event P | Event R | Event F1 | False alarms / cam-hour | Latency s | Frame F1 | Compute per frame |
|---|---|---|---|---|---|---|---|
| running_avg | 0.94 [0.85, 1.00] | 0.97 [0.92, 1.00] | **0.96** [0.90, 1.00] | **2.3** [0.0, 7.1] | 0.34 | 0.72 | 0.50 ms CPU, 1 thread |
| mog2 | 0.92 [0.81, 1.00] | 0.99 [0.96, 1.00] | 0.95 [0.89, 1.00] | 3.5 [0.0, 9.0] | 0.38 | 0.72 | 0.85 ms CPU |
| **flyvis** | 0.92 [0.81, 1.00] | 0.96 [0.90, 1.00] | 0.94 [0.88, 0.99] | 3.5 [0.0, 8.9] | 0.67 | 0.69 | 2.9 ms **GPU** (RTX 4060); 31.9 ms CPU on 12 threads |
| frame_diff | 0.95 [0.87, 1.00] | 0.92 [0.83, 0.98] | 0.93 [0.87, 0.98] | 2.3 [0.0, 6.6] | 2.55 | 0.44 | 0.43 ms CPU |
| knn | 0.89 [0.78, 1.00] | 0.99 [0.97, 1.00] | 0.93 [0.87, 0.99] | 4.6 [0.0, 10.3] | 0.37 | 0.75 | 0.79 ms CPU |
| **reichardt** | 0.89 [0.79, 1.00] | 0.98 [0.93, 1.00] | 0.93 [0.87, 0.99] | 4.6 [0.0, 10.4] | -0.04 | 0.72 | 0.76 ms CPU |

Per scene, event F1 / false alarms per cam-hour / frame F1:

| Scene | running_avg | mog2 | knn | frame_diff | reichardt | flyvis |
|---|---|---|---|---|---|---|
| day | 1.00 / 0 / 0.92 | 1.00 / 0 / 0.83 | 1.00 / 0 / 0.91 | 1.00 / 0 / 0.63 | 1.00 / 0 / 0.92 | 1.00 / 0 / 0.89 |
| light_switch_aug | 1.00 / 0 / 0.86 | 0.86 / 23 / 0.79 | 0.86 / 23 / 0.86 | 0.86 / 23 / 0.24 | 0.86 / 23 / **0.91** | 0.86 / 23 / 0.74 |
| night | 1.00 / 0 / 0.56 | 1.00 / 0 / 0.55 | 1.00 / 0 / 0.57 | 0.95 / 0 / 0.55 | 1.00 / 0 / 0.57 | 1.00 / 0 / 0.58 |
| shadow | 1.00 / 0 / 0.85 | 1.00 / 0 / 0.86 | 1.00 / 0 / 0.87 | 0.92 / 7 / 0.66 | 0.92 / 7 / **0.91** | 1.00 / 0 / 0.83 |
| snow | 0.83 / 12 / 0.51 | 0.79 / 12 / 0.31 | 0.73 / 18 / 0.26 | 0.93 / 0 / 0.26 | 0.83 / 12 / 0.48 | 0.81 / 12 / 0.42 |
| thermal_ir | 0.84 / 0 / 0.79 | 1.00 / 0 / 0.84 | 0.95 / 0 / 0.90 | 0.78 / 0 / 0.26 | 0.90 / 0 / 0.79 | 0.84 / 0 / 0.75 |
| wind_water | 1.00 / 0 / 0.49 | 1.00 / 0 / 0.57 | 1.00 / 0 / 0.52 | 0.97 / 0 / 0.47 | 1.00 / 0 / 0.45 | 1.00 / 0 / 0.48 |

### Verdict against the pass bar

| Model | Event F1 vs best (0.96) | False alarms vs best (2.3/h) | Compute vs running_avg | Bar |
|---|---|---|---|---|
| reichardt | -0.03 | 4.6/h (more) | 1.5x CPU | **fail** |
| flyvis | -0.02 | 3.5/h (more) | GPU needed; on CPU ~64x wall time, on 12 threads | **fail** |

**Neither fly model beats the classic detectors.** Both are in the same range: every confidence interval overlaps running_avg's. Where they differ, they are worse: more false alarms, and flyvis reacts 0.3 s later. flyvis also needs a GPU to run in real time; on CPU alone one stream already uses 80 % of the 40 ms frame budget across 12 threads. `running_avg` stays the default; `reichardt` stays available as an experimental option; flyvis stays an offline probe outside the camwatch dependencies.

Where the fly models did something useful:
- Reichardt had the best pixel accuracy (frame F1 0.91) under light switching and shadows. Its event-level false alarms there (23/h, 7/h) come from one or two extra events in very short clips, the same count as most other detectors.
- flyvis needs no camera-specific tuning beyond one threshold, and its motion energy separates moving from still frames by about 10x (1.01 vs 0.10 on pedestrians).
- Both give motion direction for free (Reichardt `last_direction`; flyvis T4/T5 a-d are direction-tuned). No v1 feature uses direction. A tripwire or wrong-way rule would be the place to retest them.

Fairness notes and limits:
- Same frames, gate, debounce, state machine and metrics for all six. Same 6-value tuning budget. Held-out clips never used for tuning.
- flyvis sees a 721-column hexagonal eye (about 31 columns across the frame); small or distant objects are below its resolution. Higher resolution would mean tiling the eye, which multiplies the cost.
- flyvis uses one pretrained network (`flow/0000/000`, best of 50 on its training task), trained on natural movies for optic flow, not on surveillance video. No retraining (out of scope: no model training).
- The held-out classic run shared the CPU with the flyvis run part of the time; its CPU numbers are slightly high (running_avg 0.50 ms/frame here vs 0.63 ms in M2, which shared the CPU with the stream test).
- 0.76 h of held-out video, CDnet only, no rain, no real IR switching. Re-run on the owner's clips (Proposals, item 1).

Windows note: flyvis 1.2.0 (tested upstream on Linux only) failed on Windows building its connectome cache: `datamate` deletes an HDF5 file it still holds open (`PermissionError: [WinError 32]`). `tools/flyvis_bench.py` patches that function at import (close, then delete); no site-packages file is changed. torch 2.14.1+cu126 runs on the RTX 4060 with driver 573.22. Licenses: flyvis MIT, torch BSD-3-Clause; pretrained weights come from the authors' Google Drive and their license was not checked. Neither is a camwatch dependency.

## Fly-brain edges (tested 2026-11-09)

Summary tables with sources: `research_notes/Camera event pipeline v1/flybrain_edges.md`. Raw numbers: `bench/edges/*.json`.

### Setup

- Same pass bar as the fly-brain comparison (written before results).
- New code: `src/camwatch/detector/experimental.py` (ReichardtPlus with pooled normalisation / wide-field subtraction / size inhibition / low-fps delay, stabilised running_avg, ESTMD, LGMD), `tools/fly_features.py` (one flyvis simulation per clip with six readouts), `tools/edges.py` (all tests).
- Equal tuning: every new variant got 6 values on the same 6 tuning clips (`edges.py tune`, `bench/edges/tuned_edges.json`). The linear readout was also fitted only on those clips.
- New CDnet data: cameraJitter (4), PTZ (4), intermittentObjectMotion (6), turbulence (4), lowFramerate (4, real fps 0.17-1). Noise copies of 6 held-out clips (Gaussian σ12, JPEG q15).
- Synthetic tests insert objects into 8 real CDnet scenes (fall, fountain02, boats, snowFall, blizzard, highway, lakeSide, fluidHighway).

### Bugs found while testing (fixed)

1. **flyvis saw only the centre of large frames.** BoxEye resizes frames *smaller* than its 391x391 lattice but crops larger ones. 29 of 69 runs are larger (e.g. 720x480). `flyvis_bench.render` now resizes every frame. Re-run on the 28 held-out runs: T4/T5 readout F1 0.94, false alarms 3.5/h, the same as before, so the earlier verdict stands.
2. The low-fps benchmark dropped every event: at 0.17 fps one frame is longer than the 1 s merge gap and shorter than the 0.3 s minimum. Gap, minimum length and match tolerance now scale with the frame interval (no change at ≥ 4 fps; M2 tests pass).
3. RAM and GPU limits: clips are streamed at eye size; flyvis states are stored in chunks of ≤ 80-200 steps.

### Held-out static clips (28 runs) with every readout

| Detector | Event F1 | False alarms/h | Recall | Frame F1 | ms/frame |
|---|---|---|---|---|---|
| running_avg | 0.96 [0.90, 1.00] | 2.3 | 0.97 | 0.72 | 0.97 CPU |
| running_avg_stab | 0.97 [0.91, 1.00] | 2.3 | 1.00 | 0.72 | 1.55 CPU |
| mog2 | 0.95 | 3.5 | 0.99 | 0.72 | 1.54 |
| reichardt / pooled | 0.93 / 0.94 | 4.6 / 4.6 | 0.98 / 0.99 | 0.72 / 0.74 | 1.4 / 1.7 |
| fly T4/T5 (baseline readout) | 0.94 | 3.5 | 0.96 | 0.70 | 3.2 GPU |
| fly receptors only | 0.93 | 3.5 | 0.95 | 0.65 | 3.2 GPU |
| fly all non-T4/T5 cells | 0.95 | 3.5 | 0.98 | 0.73 | 3.2 GPU |
| fly linear readout | 0.95 | 3.5 | 0.98 | 0.72 | 3.2 GPU |
| **fly flow decoder** | **0.98 [0.96, 1.00]** | **0.0** | 0.97 | 0.67 | 3.2 GPU |
| fly flow decoder, median removed | 0.98 | 0.0 | 0.97 | 0.67 | 3.2 GPU |
| cascade (running_avg AND fly T4/T5) | 0.94 | 3.5 | 0.96 | 0.69 | flyvis on 76 % of frames |

### Other sets (event F1 / false alarms per hour; frame F1 where it decides)

| Set | running_avg | mog2 | reichardt | best fly readout | best other variant |
|---|---|---|---|---|---|
| Moving camera (8) | 1.00 / 0, frame 0.62 | 1.00 / 0, 0.56 | 1.00 / 0, 0.64 | all 1.00; jitter frame F1 T4/T5 0.91 vs ra 0.88 | frame_diff PTZ frame F1 0.48 |
| Noise (18) | 0.96 / 0 | **1.00 / 0** | 0.90 / 5.0 | 0.96 / 0 (all) | reichardt_pooled 0.94 / 3.3 |
| Stopped objects (6), frame recall | 0.83 | 0.72 | 0.80 | fly 0.79 | **slow background 0.96** (hybrid with fly: 0.96) |
| Snow + turbulence (7) | 0.91 / 6.7 | 0.81 / 13.3 | 0.90 / 6.7 | **flow decoder 1.00 / 0** | — |
| Low frame rate (4) | 0.48 / 8.9 | 0.57 / 7.4 | no detections | T4/T5 0.49; retimed 0.48 | **reichardt_lowfps 0.56 / 4.3** |

### Synthetic tests

| Test | Result |
|---|---|
| Small targets, detection at 1 % false cells (AUC) | 3 px: **ESTMD 0.74 (0.97)**, frame_diff 0.57, reichardt 0.51, running_avg 0.38, flyvis tiled 0.30, flyvis whole 0.00. 5 px: frame_diff 0.58, ESTMD 0.56, reichardt 0.53, flyvis tiled 0.52, flyvis whole 0.22. mog2 is binary, so it gets one operating point (0.11-0.16) |
| Looming AUC, approach vs pass-by/recede (64 trials) | flyvis LPLC2-style **0.87 [0.77, 0.95]**, Reichardt LPLC2-style 0.76, blob growth 0.66, LGMD 0.59; blob growth given the object's location **1.00** |
| Direction, mean error (within 22.5°) | classic centroid 15° (80 %), Reichardt 21° (69 %), flyvis calibrated linear 50° (47 %); clean background: 0.2°, 0.6°, 4.6° |
| Contrast, smallest detected at grey 30 / 120 / 200 | running_avg none / 64 % / 32 %; mog2 64 % all; reichardt 32 % all; reichardt_pooled 32 % all; flyvis none / 32 % / 16 % |
| CPU cost at 240 rows | running_avg 0.23 ms, Reichardt 1.40 ms, ESTMD 1.18 ms, LGMD 0.11 ms |
| Linux (Docker python:3.12-slim, CPU) | flyvis builds and simulates with no patch: 45,669 cells, 287 ms/frame on 6 threads (machine busy) |

### Verdict

- **flyvis flow decoder** meets the accuracy bar (0 vs 2.3 false alarms/h at equal recall; 0 vs 6.7 in bad weather). It fails the cost bar (GPU 3.2 ms; CPU about 32 ms vs ≤ 3x running_avg), and its intervals overlap running_avg's. Proposal: run it as an optional GPU confirm stage for alerts, after a re-test on the owner's clips.
- Narrow wins: ESTMD for 3 px targets, LPLC2-style looming when no tracker exists, delay-scaled Reichardt below 1 fps, Reichardt's light-level invariance.
- Not fly-specific: the stopped-object fix is a classic slow background; stabilisation helps running_avg most on PTZ recall.
- Not testable here: FPGA/neuromorphic power (edge 7), a trained connectome backbone (edge 8, needs training).
- `running_avg` stays the default. All new variants are experimental and off by default.

## Where does reichardt beat running_avg? Scenario sweep (2026-11-09)

Question from the owner: run many scenarios, find where `reichardt` has an edge over the classic `running_avg`, and report where it does not.

### Rule for "edge" (written before any scenario was run)

- Both detectors use the thresholds picked by the earlier equal-budget tuning on clean clips (`running_avg` threshold 45, `reichardt` 0.016). Same frames, gate, debounce, state machine, metrics.
- Per scenario, the quantity is the paired difference (reichardt minus running_avg), bootstrap over clips (1000 resamples, 95 % interval), for frame F1, event F1 and false alarms per camera-hour.
- **Edge** = the interval for frame F1 or event F1 is above 0 (or the false-alarm interval below 0), the effect is at least 0.03 F1 or 1 false alarm/h, and reichardt wins on at least 2/3 of the clips.
- **Classic edge** = the same, reversed. **No difference** = anything else.
- Robustness check: both detectors also get the best of 7 threshold values chosen on the scenario itself (an upper bound for each, not a fair deployment setting). An edge that only exists at the fixed thresholds is reported as a threshold effect.
- Real footage: 10 CDnet clips not used for tuning (highway, office, PETS2006, bungalows, peopleInShade, backdoor, winterStreet, bridgeEntry, fountain01, fountain02; 16.7 k frames), each scenario applies one perturbation to every frame. Synthetic objects: an empty-street frame with sensor noise, 6 seeds x 4 passes per scenario.

### Results (28 scenarios; `tools/scenarios.py run` then `report`; raw: `bench/scenarios/*.json`, `bench/scenarios_summary.json`)

Δ = reichardt minus running_avg at the fixed tuned thresholds. "Best-case Δ" = frame F1 when each detector gets the best of 7 thresholds chosen on that scenario.

| Verdict | Scenario | Fixed Δ frame F1 [95 %] | Clips won | Best-case Δ | What it means |
|---|---|---|---|---|---|
| **Edge, survives retuning** | syn_fast (12 px/frame, 1 s crossing) | +0.17 [+0.14, +0.20] | 6/6 | +0.07 | Real but small; synthetic only |
| **Edge only at fixed threshold** | dim30 (brightness x0.3) | +0.51 [+0.33, +0.69] | 10/10 | -0.04 | running_avg threshold 45 fails in the dark; retuned to 10 it matches |
| | dim15 | +0.78 [+0.64, +0.90] | 10/10 | -0.05 | running_avg frame F1 0.00 at threshold 45; retuned to 6 it recovers |
| | dim08 | +0.77 [+0.63, +0.88] | 10/10 | +0.02 | same |
| | noise8 + dim30 | +0.52 [+0.30, +0.72] | 10/10 | -0.03 | same |
| | haze40 (contrast x0.4) | +0.05 [+0.01, +0.10] | 7/9 | -0.04 | same |
| | haze20 (contrast x0.2) | +0.14 [+0.06, +0.25] | 7/7 | -0.04 | same |
| **No difference** | clean, ramp (sun drift), flicker12, light switch, cloud shadow, noise σ20, JPEG q10, shake 2 px, shake 5 px, rain, 5 fps | -0.08 to +0.02, all intervals include 0 | 2-6 of 8-10 | -0.05 to +0.03 | Tie. reichardt made one extra event on shadow/backdoor in every scenario (7.7 false alarms/h over 0.13 h; one event) |
| | syn_normal, syn_lowcontrast (10 %), syn_small (4x8 px) | -0.01 to 0.00 | - | -0.01 to 0.00 | Tie (both miss 10 % contrast and 4x8 px at fixed thresholds; both find them retuned) |
| **Threshold-dependent, both ways** | syn_dim | 0.00 (both 0) | - | **+0.22** | Retuned, reichardt wins |
| | syn_flicker (±12 % gain flicker) | **-0.40** [-0.46, -0.32] | 0/6 | **+0.32** | Fixed: classic wins. Retuned: reichardt wins |
| **Classic edge** | fps1 (1 fps) | -0.78 [-0.90, -0.61] | 0/10 | -0.81 | reichardt detects nothing. With the delay matched to the frame gap: event F1 0.87, 7.7 false alarms/h, frame F1 0.72 vs running_avg 1.00 / 0 / 0.78. Still behind |
| | syn_verylow (5 % contrast) | 0.00 (both 0) | - | **-0.99** | Retuned running_avg finds it; reichardt cannot at any threshold |
| | syn_stand (stands 20 s) | -0.14 [-0.15, -0.13] | 0/6 | **-0.37** | Both lose a still object; reichardt loses it faster |
| | syn_slow (0.3 px/frame) | -0.99 | 0/6 | -0.03 | Frame level only; see caveat 1 |
| | syn_noisy (σ14, 20 % contrast) | -0.20 [-0.27, -0.13] | 0/6 | -0.00 | Fixed threshold only |

Counts: 1 edge that survives retuning (small, synthetic), 6 edges that exist only because running_avg's single threshold does not follow brightness or contrast, 14 ties, 2 threshold-dependent in both directions, 5 where the classic wins.

### What to conclude

- **reichardt's edge is "no retuning": the same threshold works at 100 %, 30 % and 8 % brightness** (frame F1 0.77-0.79 at every level, running_avg 0.82 → 0.27 → 0.00). The cause is the divisive normalisation in its front end. The classic detector can reach the same accuracy but needs a lower threshold (6-10 instead of 45) set per camera. No scenario showed higher peak accuracy than a tuned running_avg on real footage.
- **A tuned running_avg is as good on every real-footage scenario** (best-case Δ between -0.06 and +0.03). That includes lighting changes, noise, compression, shake and rain, which were the places a fly-eye detector was expected to help.
- **reichardt is clearly worse** at very low frame rates, at very low contrast (5 %), on objects that stop, and on noisy sensors at a fixed threshold.
- Likely use: a camera whose scene brightness swings a lot (night, dusk, auto-exposure) and that nobody retunes. Cheaper alternative to test first: normalise running_avg's threshold by local mean brightness (not done here).

### Caveats

1. Synthetic objects appear all at once inside the frame. That onset transient fires reichardt for a few frames, so `syn_slow` shows event F1 1.00 beside frame F1 0.00: event-level numbers for reichardt are flattering there; frame-level numbers are the honest ones. Real objects enter from an edge.
2. Only 10 real clips and about 25 events per scenario: event F1 and false alarms per hour have wide intervals. Frame F1 is the steadier measure.
3. Dim and haze scenarios scale decoded frames; they do not add the extra sensor noise a real low-light camera has (one combined case, noise σ8 + dim30, is included and behaves the same).
4. Thresholds were tuned on clean daytime clips. Best-case numbers pick the best of 7 values on the scenario's own data, so they favour both detectors equally and slightly overstate each.
5. One synthetic background (empty street with σ2 noise), 6 seeds. Moving-camera (PTZ), real IR switching and real rain on a lens were not reproduced beyond the shake and streak models above.

## Eight follow-up tests for a reichardt edge (2026-11-09, rule written before running)

Tests: (1) classic control with a brightness-normalised threshold, (2) low light with real sensor-style noise and real night clips, (3) H.264 keyframe pulsing, (4) auto-exposure hunting and a day-to-night ramp, (5) low-contrast walkers and why PETS2006 favours reichardt, (6) speed band 0.5-40 px/frame and real cars, (7) a signed, time-integrated reichardt on swaying trees and water, (8) direction at a tripwire without a tracker.

Rule (unchanged from the scenario sweep, plus a threshold-free check):
- **Fixed-threshold edge**: Δ frame F1 or Δ event F1 ≥ 0.03 with the 95 % bootstrap interval above 0 (or false alarms ≥ 1/h fewer, interval below 0), and the challenger wins ≥ 2/3 of clips. Thresholds: running_avg 45, reichardt 0.016, mog2 64 (earlier tuning); new variants get the best of a 7-value grid on the same 6 tuning clips.
- **Threshold-free edge**: frame-level ROC from a 7-value threshold grid per detector; Δ AUC ≥ 0.02 with the interval above 0, or Δ recall at 1 % false-positive frames ≥ 0.05 with the interval above 0. This compares the detectors at their best operating points, so a fixed-threshold edge that disappears here is a threshold effect.
- Pairs: reichardt vs running_avg, and reichardt vs two new classic controls that normalise the change by brightness (running_avg_norm: threshold × scene mean / 128; running_avg_local: change ÷ local mean brightness, the same normalisation reichardt's front end uses). If a control matches reichardt, the edge is the normalisation, not the fly correlator.
- DarkVision (real paired low-light video) was searched for and no public download was found; test 2 uses CDnet's real night clips and a Poisson photon-noise model instead.

### Results of the eight tests (`tools/edge8.py`; raw `bench/edge8/*.json`, full table `bench/edge8/report.md`)

New variants tuned on the 6 tuning clips: running_avg_norm 45, running_avg_local 45, reichardt_signed 0.008.
"Fixed" = fixed thresholds; "free" = threshold-free ROC check. Challenger listed first.

| # | Test | Fixed-threshold result | Threshold-free result | Verdict |
|---|---|---|---|---|
| 1 | dim ×0.3 / ×0.15 / ×0.08, noise + dim | reichardt +0.51 to +0.78 frame F1 vs plain running_avg; **tie or classic** vs running_avg_norm and running_avg_local | tie vs all three (Δ AUC −0.04 to +0.02) | The dark-scene edge is the brightness normalisation, not the correlator. A one-line classic change removes it. |
| 1 | haze ×0.4, ×0.2 | reichardt +0.05 / +0.14 vs plain; at ×0.2 still **+0.13 / +0.14 vs norm and local** (7/7 clips) | tie (reichardt AUC 0.79 vs 0.84-0.85) | Fixed-threshold edge only: reichardt's default sits better for very low contrast; at best settings the classic is as good or better. |
| 1 | light switch | tie | **reichardt vs plain running_avg: Δ AUC +0.108 [+0.011, +0.165]**; tie vs norm/local | Normalisation again. |
| 1 | sun ramp, flicker ±12 %, cloud shadow | tie | tie | — |
| 2 | real CDnet night clips (6) | tie (0.57 vs 0.57) | tie | No edge on real night footage. |
| 2 | photon noise with auto-gain (20 e⁻) | tie / classic (local +0.04) | tie | — |
| 2 | photon noise, dark (40 e⁻, 15 % brightness) | reichardt +0.78 vs plain; **classic** vs norm and local (−0.05) | tie | Normalisation. |
| 3 | H.264 keyframe pulsing (120 kbit/s, 1 s GOP; pulse 1.9-14.8× the normal frame change) | tie | tie | Neither detector is hurt: the 2-frame debounce and the global gate absorb the pulse. Not an edge. |
| 4 | auto-exposure hunting | tie | tie | — |
| 4 | **sunset, no gain (light 100 % → 4 % over 60 s, photon noise)** | reichardt +0.26 vs plain (9/10 clips, −7.7 false alarms/h); tie vs norm/local | **reichardt vs norm: Δ recall@1 %FP +0.06 [+0.02, +0.57]; vs local: Δ AUC +0.123 [+0.001, +0.204]** | **The one threshold-free edge over the normalised controls.** Lower bounds are near 0, so weak evidence. |
| 4 | sunset with auto-gain | tie | tie | — |
| 5a | why PETS2006 favours reichardt | — | — | Not low contrast: PETS people have **median Weber contrast 0.57** (office 0.21, backdoor 0.15) but cover only **1.0 % of the frame** (office 7 %). The edge there is probably small objects at the 100-row analysis size; untested. |
| 5b | walkers at 5-25 % contrast, entering from the edge | tie at 5-20 %; +0.25 at 25 % (threshold effect) | **classic at 5 % (Δ AUC −0.13) and 10 % (−0.04)**; tie at 15-25 % | Classic is better for faint objects. |
| 6 | speed 0.5-40 px/frame | +0.25 to +0.29 at 2-4 px/frame (threshold effect); classic at 8 px/frame; reichardt adds ~11 false alarms/h at 16-40 px/frame | **classic at 0.5 px/frame (Δ AUC −0.07) and 16-40 px/frame (−0.03 to −0.14)**; tie at 1-8 | The earlier "fast mover" edge does **not** reproduce once objects enter from the frame edge; it was the pop-in onset (caveat 1 of the sweep). |
| 6 | real cars (4 clips) | tie | tie | — |
| 7 | swaying trees/water: signed, 0.5 s-integrated reichardt | signed < plain reichardt < running_avg < **mog2** (frame F1 0.45 / 0.46 / 0.51 / 0.58) | signed AUC 0.70, reichardt 0.76, running_avg 0.76, mog2 0.89 | Integration does not cancel water/leaf motion; mog2 is the right classic tool here. |
| 8 | direction at a tripwire, per lane, no tracker (72-144 crossings per case) | reichardt (one fixed setting) 92 / 94 / 94 / 94 % in single, two-way, flicker, dim | best classic per case (oracle threshold) 89 / 91 / 89 / 94 %; its best threshold varies 2 → 20 grey levels | Tie in accuracy (differences of 2-4 crossings). The first dim run (classic 43 %) was a threshold artefact: with thresholds down to 2 the classic reaches 94 %. Reichardt's advantage is that one setting works in every case. |

### Conclusion

- Across 35 runs and the direction test, **reichardt never beats a brightness-normalised classic detector at fixed settings on real footage** except in very hazy scenes (contrast ×0.2), and that edge disappears at best settings.
- **Threshold-free, its only edge over the normalised controls is the sunset ramp without camera gain** (light falling 25×, photon noise rising), with weak evidence. Everything else is a tie or a classic win.
- What looked like reichardt edges earlier (dark scenes, fast movers, direction in the dark) are explained by (a) its built-in divisive brightness normalisation, (b) a better-placed default threshold, and (c) the pop-in artefact of synthetic objects.
- **Practical outcome**: `running_avg_local` (change ÷ local mean brightness, `src/camwatch/detector/experimental.py`) keeps running_avg's strengths and gains reichardt's light-level invariance; it is the candidate to promote, not reichardt. Proposal only, not changed in the defaults.
- Still untested: small objects at the 100-row analysis size (the PETS2006 lead), real IR switching, a real dusk recording.

## Goal: make Reichardt a useful, measured part of camwatch (2026-11-09)

### Pre-registered protocol (written before any KR run; not to be changed after results)

Common rules
- Thresholds of every new variant: equal budget, best of a 6-7 value grid on the 6 tuning clips (`tools/tune.py` TUNING_CLIPS), picked by event F1, then false alarms/h, then frame F1. Anything learned ("light training") is fitted only on tuning clips or calibration seeds, never on test data.
- Intervals: 95 % bootstrap over clips (1000 resamples) for F1 and false alarms/h; Wilson intervals for proportions (direction accuracy).
- Pass = the point estimate meets the bar. The interval is always reported; a pass whose interval crosses the bar is labelled "weak pass".

KR1 fly_hybrid
- Design: running_avg_local decides motion. Reichardt casts a second vote: a frame counts only if Reichardt changed pixels fall inside the running_avg_local foreground (dilated) at least once within the last 0.5 s. Reichardt also reports direction.
- Test set: the 28 held-out CDnet runs (`bench/cdnet_manifest.json` minus tuning clips) plus every real-footage task of `tools/edge8.py` tests 1-4, 6 (real cars) and 7.
- Bar: pooled event F1 of fly_hybrid ≥ running_avg_local's, and false alarms/h at least 1.0 lower, on the combined set.

KR2 direction tripwire
- Scenes: 9 backgrounds (6 static, 3 dynamic CDnet scenes), walkers entering from the frame edge, crossing a vertical line; cases one-way, two-way (two lanes, opposite directions), flicker ±12 %, dim (×0.15 + noise). At least 80 crossings per case, ≥ 320 total. Seeds 9000+ (calibration used seeds 100+ on a clean textured background only).
- Rule: allowed direction "left to right". An alert fires when presence (running_avg_local foreground in the line zone) is seen and the accumulated Reichardt horizontal output over the zone during presence has the allowed sign.
- One fixed setting for all cases.
- Bars: (a) direction correct on ≥ 95 % of all crossings; (b) wrong-direction crossings raise no alert in ≥ 95 % of cases. Also reported: allowed-direction crossings that alert (recall), and a classic baseline (centroid slope of the same foreground) at the same fixed setting.
- Secondary check (not a bar): real direction on CDnet highway/traffic from ground-truth tracks.

KR3 night mode
- Design: per camera, if `camera_gain: false` and the running mean brightness of the sub stream falls below 50 grey levels (fixed a priori), detection switches from running_avg_local to Reichardt; it switches back above 60 (hysteresis).
- Tests: edge8 `t4_sunset` (no gain) and `t2_night_real` (6 real CDnet night clips).
- Bar, on each test separately: frame F1 ≥ the best of running_avg, running_avg_norm, running_avg_local at fixed thresholds, and false alarms/h no higher than that detector's.

KR4 small objects
- Real: all 28 held-out runs; ground-truth-positive frames are grouped by foreground share: small 0.2-1 %, large > 1 %. Synthetic: walkers sized to 0.2, 0.5 and 1 % of the frame on the 9 backgrounds.
- Measure: frame recall at 1 % false-positive frames (threshold-free, from each detector's grid), Reichardt minus running_avg_local, within the small group.
- Answer "yes" only if Δ ≥ 0.05 with the interval above 0 on BOTH real and synthetic data; otherwise "no", recorded as a negative result.

KR5 cost
- ms/frame of each new detector on a 640x360 sub-stream frame (single thread, i5-12500H), and 4 cameras at 10 fps running in parallel processes for 120 s. Bar: ≤ 2 ms/frame per camera and no dropped frames.

KR6 real footage: blocked until the owner records ≥ 10 labelled clips. Nothing becomes a default before it passes.

### Results (2026-11-09, `tools/fly_kr.py`; raw data and tables in `bench/fly_kr/`, full tables in `bench/fly_kr/report.md`)

Changes made before any KR test run, disclosed here:
- fly_hybrid vote now follows the protocol text exactly: Reichardt changed pixels (energy > vote threshold) inside the dilated running_avg_local foreground. The first draft compared boxes.
- Tripwire normal had the wrong sign (top -> bottom line gave right -> left). Fixed so it matches its docstring.
- Tripwire calibration (clean synthetic texture, seeds 100+) first used presence 45 only and found 80 % of crossings. A presence threshold {20, 30, 45} was added to the calibration grid, on calibration data only, before the KR2 test run. The first calibration is kept in `kr2_calib_v1_presence45only.json`.

| KR | Command | Bar | Result [95 %] | Verdict |
|---|---|---|---|---|
| tune | `fly_kr.py tune` | best of 7 vote values on the 6 tuning clips | all values tie on event F1 1.000 and 0 FA/h; tie rule picks 0.002 | vote = 0.002 |
| KR1 | `fly_kr.py kr1 --workers 8` (234 clip runs) | Δ event F1 ≥ 0 and ≥ 1.0 FA/h saved | Δ event F1 +0.000 [+0.000, +0.000]; FA/h 0.5 vs 0.5, saved +0.0 [+0.0, +0.0]; Δ frame F1 +0.000 [-0.001, +0.001] | **FAIL** |
| KR2 | `fly_kr.py kr2calib`, `fly_kr.py kr2` (333 crossings, seeds 9000+) | direction ≥ 95 %; wrong way quiet ≥ 95 % | direction 91.0 % [87.4, 93.6]; wrong way quiet 96.9 % [93.0, 98.7] (n = 162) | **FAIL** (part b passes) |
| KR3 | `fly_kr.py kr3` | frame F1 ≥ best classic, FA/h not higher, on each test | t4_sunset: -0.001 [-0.034, +0.044] vs running_avg_local; t2_night_real: -0.014 [-0.038, +0.009] vs running_avg; FA/h equal (0) | **FAIL** (t4 is a tie) |
| KR4 | `fly_kr.py kr4` | Δ recall@1 %FP ≥ 0.05, CI > 0, real and synthetic | real small: -0.002 [-0.008, +0.010]; synthetic small: +0.008 [+0.000, +0.012] | **NO** |
| KR5 | `fly_kr.py kr5` | ≤ 2 ms/frame; 4 cameras real time | fly_hybrid + 2 tripwires 0.91 ms (p95 1.21); night_mode 0.99 ms; 4 cams x 10 fps x 120 s: 4800 frames, 0 dropped | **PASS** |
| KR6 | n/a | ≥ 10 owner clips | no owner clips | **BLOCKED** |

What the numbers say:
- KR1: the vote never vetoes anything. At every vote threshold on the tuning clips the result equals running_avg_local, and on the 234 test runs fly_hybrid and running_avg_local raise the same events. The bar also needed 1 FA/h saved, but running_avg_local itself makes only 0.5 FA/h on this set (2.3 on the 28 held-out runs), so the bar was out of reach.
- KR2, by background (diagnosis, not a bar): static scenes 222 crossings, Reichardt direction 99.5 %, wrong way quiet 100 %; centroid 98.6 % and 99.1 %. Dynamic scenes (water, fountain) 111 crossings: Reichardt 73.9 % and 89.4 %; centroid 70.3 % and 68.1 %. Reichardt is better than the centroid baseline overall (wrong way quiet 96.9 % vs 90.1 %, CIs do not overlap), but moving water in the line zone breaks both. Dynamic scenes also produced 260 spurious crossings (137 Reichardt alerts). Secondary check on real CDnet tracks: not run.
- KR3: on the real night clips night_mode never switched (night share 0.00); their mean grey stays above 50 because of street lights, so it ran running_avg_local all the time. On t4_sunset it switched for 37 % of frames and tied running_avg_local (0.778 vs 0.779).
- KR4: the pre-registered measure is close to degenerate. Dynamic CDnet scenes keep the false-positive frame rate at 13-40 % even at the strictest grid value, so recall at 1 % FP is read off the straight line to (0, 0) and is ≤ 0.04 for both detectors. Extra check (not a bar), recall at 5 % / 10 % FP: real small 0.074 / 0.148 Reichardt vs 0.085 / 0.170 running_avg_local; synthetic 0.098 / 0.156 vs 0.076 / 0.148. No consistent advantage. Answer: no.

Outcome: running_avg stays the default. Reichardt adds value only as the direction signal of a tripwire in static scenes. It is cheap enough for that (KR5).

Product work (commit 410204c, scope items 2 and 5, all off by default): per-camera `tripwires` (need `detector: fly_hybrid`), presence 20 and line setting from the KR2 calibration, crossings stored in the new `events.direction` column (added in place on old databases), shown on dashboard cards and the event page, and named in the Zalo text. `tripwire_gate: true` holds the Zalo alert until an allowed-direction crossing. Only for lines with no moving water or trees in the zone (KR2: 99.5 % there, 73.9 % with water). 108 tests pass (`pytest -m "not rtsp"`).

## Improvement round R1: coherent motion (pre-registered 2026-11-09, before any R1 code was run)

Why: KR1 found that the Reichardt vote never vetoes, and KR2 found that moving water breaks direction (73.9 %). Real objects move one way for a while. Water, leaves and heat shimmer move every way. Two lines of work use this idea:
- [Enzweiler, Wildes and Herpers](https://vision.eecs.yorku.ca/publications/motion_motioncoherence.pdf) detect targets by "coherent motion energy", meaning how much one motion dominates local structure.
- [Tian and Hampapur](http://media-lab.ccny.cuny.edu/wordpress/YLTCCNYHomepage/Publications/Tian_Motion05.pdf) keep "salient motion", meaning motion that keeps one direction over time.
- In flies, the small-object cell LC11 is suppressed by local background motion ([Keleş et al., Cell Reports 2020](https://www.cell.com/cell-reports/fulltext/S2211-1247(20)30086-3)).

The signed Reichardt output measures this directly, with no tracker.

Designs (fixed now):
- `fly_coherent`: running_avg_local (45) gives the boxes. Each pixel keeps an exponential average (tau 0.5 s) of the signed Reichardt outputs (rh, rv) and of their size, sqrt(rh² + rv²). Reichardt runs at energy floor 0.002. For a box, C = |sum of averaged (rh, rv)| / sum of averaged size. A box counts only if C ≥ c. The usual debounce follows. c = 0 is the same as running_avg_local.
- Tripwire method `coherent`: per frame, f = flow along the normal summed over the zone foreground, and m = sum of |flow along the normal|. Over a crossing, coherence = |Σf| / Σm, and the sign comes from Σ f·|f|/m. If coherence < k, the crossing has sign 0 (no direction, no alert).
- Classic baselines, tuned the same way: centroid slope (as in KR2), and `farneback` = the same coherent rule fed with OpenCV Farnebäck dense optical flow instead of Reichardt.

Training ("light training"), on seen data only:
- c from {0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6}. Training clips: the 6 tuning clips plus dynamicBackground boats, fall and fountain02. These were used before as tests, so they are not used again as tests. Pick rule: event F1, then false alarms/h, then frame F1; the first grid value wins a tie.
- Tripwire setting per method: presence {running_avg_local 20, running_avg_local 30, mog2 64} × half width {3, 5, 8} × min px {3, 6, 12} × k {0, 0.1, 0.2, 0.3, 0.5} (k only for coherent and farneback), gap 0.3 s. Calibration streams: the clean texture (seeds 200+) plus the 9 KR2 backgrounds (seeds 300+), cases one-way and two-way. Pick rule: direction correct, then wrong-way quiet, then fewest spurious alerts.

Tests (fresh data, never used before):
- R1-D: the 22 CDnet clips never used in any test (cameraJitter 4, intermittentObjectMotion 6, lowFramerate 4, PTZ 4, turbulence 4), at 25 fps as stored. fly_coherent vs running_avg_local (45); mog2 (64) is reported as well.
  - Bar: pooled event F1 ≥ running_avg_local's, and false alarms/h at least 1.0 lower (the KR1 bar).
- R1-T: walkers as in KR2 (same 4 cases; trials per background 9, 5, 9, 9; seeds 9100+) on 12 fresh backgrounds. Static: medians of the 6 intermittentObjectMotion clips. Dynamic: fountain01, overpass, turbulence0-3. That gives 444 crossings.
  - Bars for coherent Reichardt on ALL: direction correct ≥ 95 % (no direction counts as wrong) and wrong-way quiet ≥ 95 %.
  - Edge claim: direction correct minus the best classic baseline (by direction correct on ALL), with a 95 % bootstrap over streams, interval > 0.
- Same CI and "weak pass" rules as the goal protocol.

### R1 results (`tools/fly_r1.py train|testd|calib|testt`; data in `bench/fly_r1/`)

| Test | Bar | Result [95 %] | Verdict |
|---|---|---|---|
| train | pick c | all c tie on event F1 1.000 and 0 FA/h; frame F1 picks c = 0.3 | c = 0.3 |
| R1-D, 22 fresh clips | Δ event F1 ≥ 0 and ≥ 1 FA/h saved vs running_avg_local | Δ event F1 +0.000; both 0.0 FA/h; Δ frame F1 +0.014 [-0.036, +0.067] | **FAIL** (the bar cannot move: running_avg_local already has 0 false alarms) |
| R1-D vs mog2 (report only) | n/a | Δ event F1 +0.042 [+0.000, +0.102]; FA/h 0.0 vs 4.7; turbulence 0.0 vs 14.7 FA/h | fly_coherent ahead of mog2 |
| R1-T, 444 fresh crossings | direction ≥ 95 %, wrong-way quiet ≥ 95 % | direction 94.4 % [91.8, 96.2]; wrong-way quiet 98.6 % [96.1, 99.5] | **FAIL** (by 0.6 points) |
| R1-T edge claim | Reichardt − best classic > 0 | best classic is farneback at 95.7 %; Δ −1.4 points [−3.1, +0.2] | **no edge** |

Notes:
- Coherence lifted Reichardt on moving water from 73.9 % (KR2) to 90.5 %, on new scenes. Static scenes: 98.2 %. Wrong-way quiet on dynamic scenes: 97.5 % (KR2: 89.4 %). Centroid on the same scenes: 86.5 % dynamic, 91.9 % overall.
- Frame F1 by group vs running_avg_local: turbulence +0.112 [−0.026, +0.204], PTZ +0.014 [+0.002, +0.027], lowFramerate −0.264 [−0.350, −0.039]. Reichardt needs frame-to-frame overlap, so 0.17-1 fps hurts it.
- Cost (640x360, one thread, analysis 178x100): Reichardt 0.47 ms, fly_coherent 0.92 ms, Farnebäck flow alone 2.11 ms. Reichardt gives about the same direction as dense optical flow for about 1/4.5 of the cost. Farnebäck plus presence breaks the 2 ms KR5 budget.
- Still open: spurious alerts. Moving water makes "crossings" with no person: 183 Reichardt alerts on 6 dynamic scenes (farneback 260, centroid 194).

## Improvement round R2: background-motion map (pre-registered 2026-11-09, before any R2 code was run)

Why: the remaining errors are water and shimmer in the line zone. Fly LC11 cells are suppressed by local background motion (Keleş et al. 2020, above). The classic counterpart is a per-pixel clutter or "dynamic region" map, as used by background models for waving trees.

Design (fixed now):
- Each pixel keeps a slow average (tau 20 s, updated only on frames with no crossing active on that wire) of the motion size seen there: |r·n| for the tripwire, flow from the same source.
- In a crossing, each pixel's flow is divided by (1 + B/b0), where B is that average and b0 is the median of B over the zone plus a small floor. Coherence and sign then use these weighted flows as in R1.
- The same map is applied to farneback, for fairness. Centroid weights pixels the same way.
- Light training: weight strength s in {0, 0.5, 1, 2} (weight = 1 / (1 + s·B/b0)). s is calibrated with the R1 settings fixed, on the R1 calibration streams plus the R1 test streams (now seen), by the R1 pick rule.

Test (fresh): 13 backgrounds never used for tripwires. Each background is 9 + 5 + 9 + 9 trials, so 572 crossings; seeds 9300+.
- Dynamic: badWeather blizzard, snowFall, wetSnow; cameraJitter badminton, boulevard, sidewalk, traffic.
- Static: shadow copyMachine, cubicle, peopleInShade; thermal corridor, diningRoom, library.

Bars:
- Reichardt ALL: direction ≥ 95 % and wrong-way quiet ≥ 95 % (as KR2).
- Spurious alerts per 100 crossings at least 30 % lower than Reichardt R1 (s = 0) on the same streams.
- Edge claim vs best classic as in R1.

### R2 results (`tools/fly_r2.py calib|test`; data in `bench/fly_r2/`)

The protocol said 572 crossings; that was an arithmetic slip. Two-way trials hold 2 walkers, so 13 backgrounds × (9 + 10 + 9 + 9) = 481. The stream plan itself was not changed.

| Test | Bar | Result [95 %] | Verdict |
|---|---|---|---|
| calib | pick s | Reichardt s = 2 (direction 0.961 vs 0.957 at s = 0; spurious alerts 195 vs 198) | s = 2 |
| R2, 481 fresh crossings | direction ≥ 95 %, wrong-way quiet ≥ 95 % | 92.1 % [89.3, 94.2]; 94.6 % [90.9, 96.8] | **FAIL** |
| R2 spurious alerts | ≥ 30 % fewer than R1 | 46.8 vs 49.3 per 100 crossings (−5 %) | **FAIL** |
| R2 edge | vs best classic (centroid 93.6 %) | −1.5 points [−4.4, +1.7] | **no** |

Notes:
- Static scenes (6 fresh, 222 crossings): Reichardt 100.0 % [98.3, 100] direction and 100 % wrong-way quiet, with 0 spurious crossings. Farneback 99.1 %, centroid 97.7 %.
- Dynamic scenes (snow and camera jitter, 259 crossings): Reichardt 85.3 %, farneback 88.4 %, centroid 90.0 %.
- Why the map failed: on water and snow the zone is almost always "active", so the map, which learns only between crossings, hardly learns. The design flaw is in the pre-registered rule, so it is recorded as a negative result, not patched.

## Improvement round R3: two-cue agreement (pre-registered 2026-11-09, before any R3 run)

Why: in R1 and R2 most errors and spurious alerts are on dynamic scenes, where every method is fooled by the same presence. Two cues that fail in different ways can check each other: Reichardt flow (local motion) and the centroid path across the line (where the foreground moves over time). Dual-beam door sensors use the same idea.

Design (fixed now, no new parameter):
- Method `fused`: R1 coherent Reichardt (R1 setting, s = 0). The direction counts only if the centroid slope of the same crossing has the same sign; otherwise sign 0 (no alert).
- Classic counterpart: the same rule with farneback flow, at the farneback R1 setting.

Test: new seeds 9500+ on all 25 R1 and R2 test backgrounds (12 static, 13 dynamic). The backgrounds were seen in earlier tests; there is no new parameter to fit. Same 4 cases, so 25 × 37 = 925 crossings.

Bars:
- fused Reichardt ALL: direction ≥ 95 % and wrong-way quiet ≥ 95 %.
- Spurious alerts per 100 crossings at least 30 % lower than coherent Reichardt (R1) on the same streams.
- Edge claim vs fused farneback, as in R1.

### R3 results (`tools/fly_r3.py test`; data in `bench/fly_r3/`)

The pre-registration above and the run were started in the same step. The text was written before any R3 output was seen.

| Test | Bar | Result [95 %] | Verdict |
|---|---|---|---|
| fused direction | ≥ 95 %, wrong-way quiet ≥ 95 % | 85.7 % [83.3, 87.8]; 98.1 % [96.5, 99.0] | **FAIL** |
| spurious alerts | ≥ 30 % fewer than coherent | 24.9 vs 42.9 per 100 crossings (−42 %) | **PASS** |
| edge vs farneback_fused | Δ > 0 | −3.7 points [−6.0, −1.6] | **classic ahead** |

Same streams (925 crossings), single cues: coherent Reichardt 92.0 % [90.1, 93.6], farneback 93.7 % [92.0, 95.1], centroid 91.8 % [89.8, 93.4]. Static: 97.5 %, 97.7 % and 96.4 %. Dynamic: 86.9 %, 90.0 % and 87.5 %. Agreement halves false alerts, but it throws away about 6 points of real crossings, because the two cues often disagree on true crossings in clutter.

## Improvement round R4: learned crossing filter (pre-registered 2026-11-09, before any R4 code was run)

Why: R3 showed that hand-made rules trade real crossings for fewer false alerts. "Light training" is allowed, so a small learned filter can weigh the cues instead.

Design (fixed now):
- For each crossing the tripwire records 8 numbers:
  - duration and frame count;
  - flow coherence |Σf|/Σm;
  - mean flow size per frame;
  - |centroid slope| and |centroid net move along the normal|;
  - mean foreground pixels per frame;
  - flow-centroid sign agreement (0/1).
- A logistic regression (numpy, L2 1e-2, features standardised on the training set) gives p(real person). A crossing alerts only if its direction is allowed and p ≥ 0.5.
- The same filter, with the same 8 features, is trained for farneback flow (its own R1 setting). Centroid gets its own filter too, without the flow features.
- Training data: new runs of the R1 test (seeds 9100+) and R2 test (seeds 9300+) streams. Both are seen data. Label: matched to a ground-truth crossing = real, otherwise spurious.

Test: new seeds 9700+ on the 25 backgrounds (925 crossings).

Bars, for Reichardt with the filter, against coherent Reichardt with no filter on the same streams:
- (a) spurious alerts per 100 crossings at most half;
- (b) allowed-direction crossings that alert at least the unfiltered rate minus 3 points;
- (c) wrong-way quiet ≥ 95 %.

Edge claim: filtered Reichardt has fewer spurious alerts per 100 crossings than filtered farneback, with a 95 % bootstrap over streams below 0. It must also pass (b) and (c).

### R4 results (`tools/fly_r4.py train|test`; data in `bench/fly_r4/`)

| Test | Bar | Result [95 %] | Verdict |
|---|---|---|---|
| (a) spurious alerts | ≤ half of unfiltered | 5.1 vs 44.2 per 100 crossings (−88 %) | ok |
| (b) allowed alerted | ≥ unfiltered − 3 points | 80.5 % [76.7, 83.9] vs 93.7 % | **no** |
| (c) wrong-way quiet | ≥ 95 % | 99.8 % [98.8, 100] | ok |
| R4 overall | all three | (b) fails | **FAIL** |
| edge vs farneback+filter | fewer spurious, CI < 0, and pass | −3.9 per 100 [−7.3, −1.1], but R4 failed (b) | **no** (the two filters also sit at different recall, 80.5 vs 84.2 %) |

Training: 1932 Reichardt crossings (961 real), train accuracy 0.854; farneback 0.844; centroid 0.842. The filter at p ≥ 0.5 is too strict: it removes 88 % of false alerts but also 13 points of real ones, mostly on dynamic scenes (70.7 % alerted).

## Improvement round R5: filter operating point (pre-registered 2026-11-09, before any R5 run)

Design: the R4 models are kept. The cut-off τ (in place of 0.5) per method is the largest value in {0.05, 0.10, ..., 0.50} that keeps allowed-alerted on the training streams ≥ unfiltered − 2 points. The training streams are the R4 training streams, re-run with the same seeds.

Test: new seeds 9900+ on the 25 backgrounds (925 crossings). Bars as in R4: (a), (b) and (c).

Edge claim (threshold-free): spurious alerts per 100 crossings at the τ where each method's allowed-alerted equals its own unfiltered rate − 3 points (linear interpolation over τ in 0.01 steps). Reichardt minus farneback, 95 % bootstrap over streams, CI < 0.

### R5 results (`tools/fly_r5.py tau|test`; data in `bench/fly_r5/`)

| Test | Bar | Result [95 %] | Verdict |
|---|---|---|---|
| cut-off τ | pick on training streams | Reichardt 0.15, farneback 0.10, centroid 0.10 | n/a |
| (a) spurious alerts | ≤ half of unfiltered | 26.9 vs 44.3 per 100 (−39 %) | no |
| (b) allowed alerted | ≥ unfiltered − 3 points | 92.2 % [89.4, 94.3] vs 93.1 % | ok |
| (c) wrong-way quiet | ≥ 95 % | 97.4 % [95.5, 98.5] | ok |
| R5 overall | all three | (a) fails | **FAIL** |
| edge at matched recall | Reichardt − farneback < 0 | −2.0 per 100 [−9.2, +7.4] | **no** |

## Where the improvement rounds end (R1-R5)

| Round | Idea | Gain | Bar |
|---|---|---|---|
| R1 | coherent motion (one direction dominates) | water direction 74 → 90 %; wrong-way quiet on water 89 → 98 % | fail by 0.6 points |
| R2 | per-pixel background-motion map | none (the map cannot learn while water keeps the zone busy) | fail |
| R3 | flow must agree with centroid path | false alerts −42 %, real crossings −6 points | fail |
| R4 | learned filter, p ≥ 0.5 | false alerts −88 %, real alerts −13 points | fail |
| R5 | learned filter, recall-kept cut-off | false alerts −39 %, real alerts −0.9 points | fail (needed −50 %) |

Conclusion:
- On direction, Reichardt now ties dense optical flow (Farnebäck) and the centroid baseline within the intervals in every round. That holds on static scenes (97-100 %) and dynamic ones (85-91 %). It costs 0.47 ms against 2.11 ms. Its one measured edge is cost.
- Every remaining error is the same for all three methods. In water, snow or camera shake, the presence detector sees "something" in the zone that is not a person. Better motion cues cannot fix a "what is it" question. Every motion-based fix (R2-R5) trades real alerts for fewer false ones along the same curve for Reichardt and farneback (R5 matched-recall Δ −2.0 [−9.2, +7.4]).
- The detector side (KR1, R1-D) cannot be scored further on CDnet. All 63 CDnet clips are now used, and event F1 is 1.000 with 0 false alarms/h for running_avg_local on the fresh set, so no bar there can move.
- What could still improve it is outside the fly-motion approach, or needs data we do not have:
  1. the owner's own labelled clips (KR6), which would also give real false-alarm rates;
  2. an object check (is it a person?), for example the OpenCV HOG people detector (BSD licence), run only on crossings.
- Product change from this evidence: the tripwire now uses the R1 setting (coherent Reichardt, presence 30, k 0.1). Defaults are unchanged; tripwires stay off unless configured.

## Improvement round R6: tripwire on real footage (pre-registered 2026-11-09, before any R6 code was run)

Why: R1-R5 used synthetic walkers. The KR2 "secondary check" (real direction from ground-truth tracks) was never run. Real people and cars may behave unlike the synthetic blobs, so real footage is the next test that can change a conclusion. No parameter is fitted in R6: all methods use their R1 settings.

Data: every CDnet 2014 clip on disk except the 4 PTZ clips (moving camera): 49 clips. Frames are the evaluated (temporalROI) range, played at 25 fps.

Ground truth crossings, from the CDnet masks only:
- The line is chosen per clip from 6 candidates: vertical at x = 0.3, 0.5, 0.7 and horizontal at y = 0.3, 0.5, 0.7, each spanning the frame. The pick is the candidate with the most GT crossings; ties go to the first.
- A GT crossing is a centroid tripwire (half width 6, min px 6, gap 0.3 s) run on the GT foreground (value 255, nearest-neighbour resize to analysis size). It must have net move along the normal ≥ 6 analysis px and sign ≠ 0. Its direction is that sign.
- Allowed direction: positive.

Methods: coherent Reichardt, farneback and centroid, each at its R1 setting, on the real frames.

Scoring (fly_kr.score_tripwire, tolerance 0.5 s):
- direction correct (no direction counts as wrong);
- wrong-way quiet;
- allowed alerted;
- spurious alerts per hour (crossings matched to no GT crossing).

Bars, for Reichardt on all clips pooled (Wilson intervals):
- direction ≥ 95 % and wrong-way quiet ≥ 95 %.

Edge claim, vs the better of farneback and centroid by direction:
- Δ direction with a 95 % bootstrap over clips, interval > 0;
- or spurious alerts per hour lower with the interval < 0, at no worse direction (Δ direction interval upper bound > 0).

Reported by CDnet category as well.

### R6 results (`tools/fly_r6.py run`; data in `bench/fly_r6/`)

There are 296 real ground-truth crossings in 46 of 49 clips.

| Method | Direction correct [95 %] | Wrong-way quiet [95 %] (n = 141) | Allowed alerted | Spurious alerts/h |
|---|---|---|---|---|
| Reichardt (coherent) | 86.8 % [82.5, 90.2] | 93.6 % [88.3, 96.6] | 91.0 % | 162 |
| Farnebäck | 88.5 % [84.4, 91.7] | 89.4 % [83.2, 93.4] | 93.5 % | 168 |
| Centroid | 80.1 % [75.1, 84.2] | 85.1 % [78.3, 90.0] | 81.9 % | 145 |

- Bar (Reichardt direction ≥ 95 %, wrong-way quiet ≥ 95 %): **FAIL**.
- Edge vs Farnebäck: Δ direction −1.7 points [−4.3, +1.2]; Δ spurious/h −5.6 [−41.2, +25.3]. Verdict: **no**.

By category:
- Reichardt is at 95-100 % on baseline, cameraJitter, dynamicBackground and intermittentObjectMotion.
- It is weakest on lowFramerate (55.6 %, n = 9), badWeather (73.0 %) and turbulence (77.8 %).
- Real footage agrees with R1-R5: Reichardt and optical flow tie on direction. Reichardt is better than the centroid baseline, by 6.7 points.

**End of the improvement loop.** Six pre-registered rounds, on synthetic and real data, leave no motion-only change that beats the classic methods. Reichardt stays useful for one thing: tripwire direction at about 1/4.5 of the cost of optical flow. The next steps that could change this need new inputs: the owner's labelled clips (KR6), or a person check, which is a non-motion cue.

## Round R7: person check on tripwire crossings (pre-registered 2026-11-10, before any R7 code was run)

Why: R1-R6 showed that the errors left are "what is it" errors (water, snow, shimmer), not motion errors. A people detector answers "what is it". OpenCV's built-in HOG people detector (Dalal & Triggs 2005; BSD licence, ships with OpenCV, no download) is the cheapest standard choice.

Design (fixed now):
- On each coherent-Reichardt crossing (R6 setup and settings, real CDnet footage), take up to 3 frames spread over the crossing time. Frames come from a 5 fps buffer of the original-resolution frames.
- Each frame is cropped to a band of 30 % of the frame around the line, upscaled ×2 if under 360 rows. HOG is run with stride 8, padding 8 and scale 1.05.
- The crossing score is the highest HOG weight of a box that overlaps the line.
- The crossing alerts only if its direction is allowed and score ≥ w0.

Scope: "person cameras" only. These 20 clips were chosen from the CDnet scene descriptions before any run:
- baseline office, pedestrians, PETS2006;
- badWeather skating;
- cameraJitter badminton, sidewalk;
- dynamicBackground overpass;
- intermittentObjectMotion sofa, tramstop;
- nightVideos tramStation;
- shadow backdoor, busStation, copyMachine, cubicle, peopleInShade;
- thermal corridor, diningRoom, lakeSide, library, park.

Split: sort the 20 by full name. Even positions (0, 2, ...) are calibration, odd positions are test, so 10 and 10.

Training: w0 from {−0.5, 0, 0.25, 0.5, 1.0}. The pick is the largest w0 that keeps allowed-alerted on the calibration clips ≥ the unchecked rate − 5 points.

Bars, on the 10 test clips, person check vs coherent Reichardt alone:
- (a) spurious alerts per hour at most half;
- (b) allowed-alerted at least the unchecked rate − 5 points;
- (c) mean HOG time per crossing ≤ 300 ms on one thread.

Reported but not judged: the same check on the 29 non-person clips, where it is expected to drop real car crossings.

R7 amendment (2026-11-10, before any R7 run): OpenCV 5.0 (the pinned `opencv-python-headless==5.0.0.93`) no longer has `cv2.HOGDescriptor`, so the HOG design cannot run. It is replaced by the NanoDet-Plus-m-1.5x 416 detector from the OpenCV model zoo. It is Apache 2.0, a 3.8 MB ONNX file run by `cv2.dnn`, SHA-256 recorded in `src/camwatch/objcheck.py`, and takes about 35 ms per frame on one thread.
- The whole frame is checked. A box counts if the tripwire segment passes through it.
- Score = highest "person" confidence.
- The w0 grid becomes {0.1, 0.2, 0.3, 0.4, 0.5}.
- Everything else is unchanged: clips, split, pick rule and bars.

### R7 results (`tools/fly_r7.py run`; data in `bench/fly_r7/`)

| Test clips (10 person scenes) | Allowed alerted [95 %] | Spurious alerts/h |
|---|---|---|
| no check | 97.8 % [88.7, 99.6] | 119.5 |
| person ≥ 0.1 | 39.1 % [26.4, 53.5] | 39.8 |

- Bars: (a) spurious ≤ half: ok (−67 %). (b) allowed-alerted ≥ −5 points: **no** (−58.7 points). (c) 227 ms per crossing: ok. Verdict: **FAIL**.
- No w0 in the grid kept calibration recall within 5 points; the rule then falls back to the lowest value, 0.1.
- Non-person clips (not judged): real alerts drop from 89.2 % to 28.0 %, as expected.
- Why: CDnet people are small (often 15-40 px tall at 320x240), seen from above, in the dark, or in thermal images. NanoDet finds a person at the line in under half of real crossings. A small COCO detector at CDnet resolution is too weak to gate alerts. Not added to the product; `src/camwatch/objcheck.py` stays an unused helper.

## Round R8: fresh public data, LASIESTA (pre-registered 2026-11-10, before any R8 code was run)

Data: LASIESTA ([Cuevas, Yáñez and García, CVIU 2016](https://mx.gti.ssr.upm.es/data/lasiesta_database)), CC BY-SA 4.0. It is used for local testing only and not shipped (`data/` is git-ignored). It has never been used in this project.
- The 20 static-camera sequences: I_SI/CA/OC/IL/MB/BS 01-02 and O_CL/RA/SN/SU 01-02. The SM (simulated camera motion) and MC (moving camera) sets are left out.
- Frames 352x288, played at 25 fps.
- Ground truth: red, green and yellow pixels are moving objects 1-3, white is a moving object at rest, grey is uncertain.

R8-D, detection at fixed settings, no fitting:
- Detectors: fly_coherent (c 0.3), fly_hybrid (vote 0.002), running_avg_local (45), running_avg (45), mog2 (64).
- A frame is positive if red, green, yellow or white pixels cover ≥ 0.1 % of it (the bench rule).
- Scores: frame F1 and event F1, pooled over sequences, 95 % bootstrap over sequences.
- Edge claim: fly_coherent minus the best classic (running_avg_local, running_avg or mog2, best by frame F1), Δ frame F1 interval > 0.

R8-T, tripwire direction, no fitting:
- Line choice and ground-truth crossing rule as in R6, but per object: each object colour has its own GT centroid tripwire, and GT crossings are the union.
- Methods: coherent Reichardt, farneback and centroid at R1 settings.
- Bars as in R6: Reichardt direction ≥ 95 % and wrong-way quiet ≥ 95 %.
- Edge claim vs the better classic, as in R6.

### R8 results (`tools/fly_r8.py detect|wire`; data in `bench/fly_r8/`)

R8-D (20 sequences, fixed settings):

| Detector | Frame F1 [95 %] | Event F1 | FA/h |
|---|---|---|---|
| running_avg_local | 0.940 [0.908, 0.970] | 1.000 | 0 |
| fly_hybrid | 0.939 [0.898, 0.973] | 1.000 | 0 |
| running_avg | 0.929 [0.892, 0.962] | 1.000 | 0 |
| mog2 | 0.903 [0.844, 0.955] | 1.000 | 0 |
| fly_coherent | 0.900 [0.851, 0.944] | 1.000 | 0 |

Edge (fly_coherent − running_avg_local): Δ frame F1 −0.039 [−0.084, −0.009]. Verdict: **classic ahead**. The coherence filter drops frames where people turn or stop.

R8-T (28 GT crossings in 19 sequences):

| Method | Direction correct [95 %] | Wrong-way quiet | Spurious alerts/h |
|---|---|---|---|
| Reichardt | 85.7 % [68.5, 94.3] | 100 % (n = 15) | 21 |
| Farnebäck | 89.3 % [72.8, 96.3] | 80 % | 10.5 |
| Centroid | 78.6 % [60.5, 89.8] | 80 % | 0 |

- Bar: **FAIL**.
- Edge vs Farnebäck: Δ −3.6 points [−11.1, 0.0]. Verdict: **no**.
- Fresh public data agrees with CDnet: Reichardt ties optical flow on direction and is not better than running_avg_local for detection.

## 42 pain-point cases (pre-registered 2026-11-10, before any case was generated or run)

Runner: `tools/fly42.py`. No fitting: every detector uses the fixed setting it already has.
- Classic: running_avg 45, running_avg_local 45, mog2 64. running_avg_stab is added for camera-motion cases 15-18 and 41.
- Fly: reichardt 0.016, fly_hybrid (vote 0.002), fly_coherent (c 0.3), reichardt_ego (ReichardtPlus ego=True, 0.016).

Kinds of case:
- **real**: an effect is added to 6 CDnet clips with people and real masks (baseline pedestrians, office, PETS2006; shadow backdoor, peopleInShade; thermal corridor). At most the first 1500 frames of each clip. Unit = clip.
- **syn**: walkers made on the PC (as in edge8) on the 6 static CDnet medians, with the nuisance drawn in. 4 passes per background with 8 s gaps. GT = the target named in the case. Unit = background.
- **las**: unused LASIESTA camera-motion sequences. Unit = sequence.
- **wire**: tripwire direction as in R1. Coherent Reichardt is the fly side; farneback and centroid are the classic side. Unit = stream.
- **loom**: approach vs not, threshold-free AUC. Fly side: LGMD peak rise. Classic side: slope of the running_avg_local foreground area. Unit = trial.

Verdict per case:
- Each side's best detector is picked by event F1, then FA/h, then frame F1 (point estimates).
- Δ = fly best − classic best, with a 95 % bootstrap over units (1000 resamples).
- **fly** if any of these holds with the interval on the fly side of 0, and none holds the other way: Δ event F1 ≥ +0.03; Δ FA/h ≤ −1.0; Δ frame F1 ≥ +0.03. For las, frame F1 is checked first, because sequences are 10-17 s long.
- **classic** for the mirror case. **mixed** if both hold. **tie** otherwise.
- wire: Δ direction correct, margin 0.03. loom: Δ AUC, margin 0.05.

Cases (GT = what should alert):
- Light (real unless noted): 1 headlight sweeps at night (syn, dark, bright blob, GT walkers); 2 tree-shadow dapple; 3 sun glints; 4 TV screen; 5 rolling lamp bands; 6 lightning; 7 local street light on/off; 8 night walker with flashlight (syn); 9 day/night IR switch; 10 drifting window light.
- Weather and lens: 11 raindrops on lens; 12 fog drifting; 13 insects near the lens (syn, night); 14 waving spider web; 15 small shake (las SM 04-09); 16 strong shake (las SM 10-12); 17 slow pan (las SM 01-03); 18 handheld (las MC); 19 autofocus blur pulses; 20 veiling glare and dirt.
- Moving background: 21 ceiling fan (syn); 22 flapping flag; 23 swaying branch at a tripwire (wire); 24 busy road behind a yard (syn, GT people only); 25 moving clouds (syn).
- People and objects (syn unless noted): 26 walking toward the camera; 27 walking away; 28 approach vs pass (loom); 29 creeping at 0.1 px/frame; 30 walker behind fence bars; 31 crowd of 3 in one lane (wire); 32 two people passing in one lane (wire); 33 pet (GT person only); 34 bird, small and fast (GT bird); 35 thrown ball (GT ball); 36 door swings open (GT door); 37 car arriving at night with glare (GT car).
- Camera and stream (real unless noted): 38 dropped frames; 39 changing frame rate; 40 temporal noise-reduction smear; 41 rolling-shutter wobble; 42 fisheye (syn).

### 42 cases, first run: control check (added after the run, before any reading of the syn verdicts)

A control case 0 (the same synthetic walkers, no nuisance) was run after the 42 cases. Result: fly reichardt frame F1 0.95 vs running_avg 0.43, a Δ of +0.525 [+0.277, +0.817]. Verdict: "fly". So in this generator the fly side wins with no nuisance at all.
- Cause: the walkers have ±30 % contrast, about 30 grey levels, which is below the classic fixed threshold of 45. Brightness-normalised Reichardt still sees them. This is the threshold-placement effect already found in edge8, not a nuisance effect.
- The 16 syn verdicts of the first run are therefore **not valid** as nuisance tests. They are kept in `bench/fly42/` and not counted.

**Syn rerun (v2), pre-registered now:**
- Walker contrast is ±60 % for day scenes; night cases keep their own contrast. Everything else is unchanged: seeds, nuisances and rule.
- Output goes to `bench/fly42v2/`.
- A syn case counts only if control case 0 is a **tie** in v2. Each syn Δ is also reported minus the control's Δ.

### 42 cases: results (`tools/fly42.py run` and `run --v2`; data in `bench/fly42/` and `bench/fly42v2/`)

The v2 control (case 0) is a **tie**: Δ frame F1 −0.000 [−0.008, +0.010], so the v2 syn cases count. The final verdicts use v1 for real, las, wire and loom cases (26) and v2 for syn cases (16).

**Tally of 42: fly 2, classic 9, tie 31.**

| # | Case | Fly best vs classic best | Main Δ [95 %] | Verdict |
|---|---|---|---|---|
| 1 | headlight sweep (night) | fly_coherent vs running_avg_local | frame F1 +0.037 [+0.007, +0.070] | **fly** |
| 13 | insects near lens (night) | fly_coherent vs running_avg_local | frame F1 +0.072 [+0.055, +0.088] | **fly** |
| 18 | handheld camera (LASIESTA MC) | reichardt_ego vs mog2 | frame F1 −0.062 [−0.127, −0.033] | classic |
| 20 | glare and dirt | reichardt vs running_avg | frame F1 −0.139 [−0.222, −0.024] | classic |
| 21 | ceiling fan | reichardt_ego vs mog2 | frame F1 −0.230 [−0.280, −0.186] | classic |
| 23 | branch at tripwire | coherent Reichardt vs farneback | direction −0.150 [−0.250, −0.067] | classic |
| 24 | busy road | fly_coherent vs mog2 | frame F1 −0.284 [−0.305, −0.266] | classic |
| 29 | creeping 0.1 px/frame | fly_hybrid vs mog2 | frame F1 −0.143 [−0.380, −0.004] | classic |
| 31 | crowd in one lane | coherent Reichardt vs farneback | direction −0.056 [−0.094, −0.017] | classic |
| 33 | pet (GT person only) | reichardt_ego vs mog2 | frame F1 −0.094 [−0.119, −0.079] | classic |
| 37 | car at night with glare | fly_coherent vs mog2 | frame F1 −0.110 [−0.144, −0.072] | classic |

Ties (31): 2-12, 14-17, 19, 22, 25-28, 30, 32, 34-36, 38-42.

Notes:
- Event F1 is 1.00 for both sides in most cases. A nuisance that never stops makes one long event, and that event overlaps the real one. Only frame F1 separates the detectors there.
- Both fly wins are at night. The coherence filter ignores large, blurry, erratic or sweeping bright blobs better than running_avg_local. The margins are small: +0.04 and +0.07 frame F1.
- mog2 beats every fly variant on repeating nuisances (fan, cars on a road, pet) and on very slow creeping.
- Fly shake cancel (reichardt_ego) did not help on real shaky or handheld LASIESTA footage. Cases 15-17 are ties; case 18 favours classic.
- Bird (34) and thrown ball (35): no detector finds them. They are below the minimum area at 100 analysis rows.
- Loom (28): LGMD AUC 0.576 vs area growth 0.597. Tie. Its classic side uses threshold 45 at ±30 % contrast, so it may be handicapped too. The result is a tie either way.
- First-run syn verdicts (v1, 9 "fly") were withdrawn by the control check. They came from walker contrast below the classic threshold, not from the nuisances.

## Follow-up tests N1-N4 (pre-registered 2026-11-10, before any N-run)

Runner: `tools/fly_next.py`. The ideas came from the 42 cases, so each test uses **new seeds** (5200+) or data the idea never saw. Same settings, bootstrap and verdict wording as the 42-case rule unless stated.

N1, MOG2 for busy scenes (mog2 64 vs running_avg 45 and running_avg_local 45):
- Data: cases 21 fan, 24 road and 33 pet (v2 generator, walker contrast 0.6), and control case 0. 6 backgrounds each, seeds 5200+.
- Pass: mog2 Δ frame F1 vs running_avg ≥ +0.05, interval > 0, on all three busy cases pooled. FA/h no higher. On the control, Δ frame F1 ≥ −0.02 (point).

N2, fly filter for night (fly_coherent vs the best of running_avg, running_avg_local and mog2):
- Data: cases 1 headlights and 13 insects (seeds 5300+), plus the 6 real CDnet night clips (whole temporalROI, no effect). fly_coherent was never run on those clips.
- Pass: on synthetic night pooled, Δ frame F1 ≥ +0.03 with interval > 0. On the real night clips, Δ frame F1 ≥ −0.02 (point) and FA/h no more than +1.0 higher.

N3, larger analysis picture for small, fast things:
- Variants: running_avg at 100 rows (today); at 200 rows; at 200 rows with min_area_pct 0.02. mog2 at 200 rows with min_area_pct 0.02 is reported too.
- Data: cases 34 bird and 35 ball (seeds 5400+), control case 0 (seeds 5450+), and the 28 held-out CDnet runs (real false alarms).
- Pass for the best 200-row variant vs today: event recall on bird+ball pooled ≥ +0.30 with interval > 0; control Δ frame F1 ≥ −0.02; held-out FA/h no more than +1.0 higher; ≤ 2 ms per 640x360 frame.

N4, zoomed person check:
- Same as R7, but each check frame is cut into square tiles along a band of 30 % of the frame around the line, 25 % overlap. Each tile is enlarged to 416 for NanoDet. Up to 2 frames per crossing.
- w0 is picked on the R7 calibration clips by the R7 rule, from {0.1, 0.2, 0.3, 0.4, 0.5}.
- Test: the R7 test clips, plus all 20 static LASIESTA sequences as fresh data for the person check.
- Pass, as R7: spurious alerts/h ≤ half; allowed-alerted ≥ −5 points; ≤ 300 ms per crossing. Checked on the R7 test clips and on LASIESTA separately; both must pass.

### N1-N4 results (`tools/fly_next.py n1|n2|n3|n4`; data in `bench/fly_next/`)

| Test | Main result [95 %] | Other bars | Verdict |
|---|---|---|---|
| N1 MOG2, busy scenes | frame F1 0.964 vs running_avg 0.767: Δ +0.196 [+0.136, +0.260] | FA/h equal (0); control Δ +0.132 | **PASS** |
| N2 fly filter, night | synthetic: fly_coherent 0.743 vs running_avg_local 0.683, Δ +0.059 [+0.041, +0.078] | real night clips: Δ −0.003 [−0.023, +0.015] vs running_avg, FA/h equal | **PASS** |
| N3 200 rows + min area 0.02 % | bird+ball event recall 0.812 vs 0.146: Δ +0.667 [+0.417, +0.875] | control Δ +0.061; held-out FA/h 2.3 vs 2.3, event F1 0.970 vs 0.956; 0.76 ms/frame | **PASS** |
| N4 zoomed person check | R7 test: allowed alerted 93.5 % vs 97.8 % (R7 unzoomed: 39.1 %) | spurious 97.8 vs 119.5/h (−18 %, needed −50 %); 911 ms per crossing; LASIESTA: −50 % spurious but −7.7 points alerted | **FAIL** |

Notes:
- N1: on the control, mog2 is also ahead of running_avg (+0.132), but not of running_avg_local (0.951 vs 0.940). Against running_avg_local, mog2 gains +0.23 on busy scenes and +0.01 on the control. So most of the busy-scene gain is real. mog2 costs about 1-3 ms/frame. It is already selectable per camera (`detector: mog2`).
- N2: the fly side's only confirmed edge is synthetic night nuisances, by a small margin. On real night footage it ties. `fly_coherent` is not yet a selectable detector.
- N3: raising the analysis picture to 200 rows alone does nothing (recall 0.000); the minimum area must drop with it. With both, the default detector improves on small, fast objects and on the 28 held-out CDnet runs (event F1 +0.014), with no extra false alarms, at 0.76 ms/frame. This is the first test in the project where a **settings** change beats the shipped defaults on held-out data. mog2 at 200 rows costs 2.88 ms, which breaks the 2 ms budget.
- N4: zooming fixes the R7 miss problem, but the person model then also "finds" people in clutter, so false alerts barely drop. It is too slow on one thread.

Safety review of the new dashboard pages (label and setup):
- The label POST needs a session and a CSRF token. The label value is whitelisted and the event must exist. Shared-link users cannot label (tested).
- The setup page needs a login. Camera names are checked against config. Config JSON is rendered with Jinja `tojson`, which escapes `<`, `>`, `&` and `'`, inside a `type="application/json"` block. The CSP keeps `script-src 'self'`. No camera URLs or secrets reach the page. setup.js writes only `textContent` and `value`.
- labels.db has a fixed path under the storage root. Nothing to fix.

## Fly speed-up (2026-11-10, no result change)

In fly_hybrid, fly_coherent and night_mode, the Reichardt half now reuses the presence half's shrunk and blurred frame. Both halves have the same config and mask. fly_coherent's running averages now use `cv2.accumulateWeighted` and `cv2.magnitude`.
- Check: `tools/fly_equiv.py record` before the change and `check` after. Outputs were recorded for 4 fly detectors × 3 CDnet clips × 2 settings, 600 frames each. Result: **identical**, with 0 motion-flag, 0 box and 0 score differences.
- Speed (`tools/fly_speed.py`, 640x360, one thread):

| Detector | 100 rows before → after | 200 rows + min area 0.02 % before → after |
|---|---|---|
| fly_coherent | 0.99 → 0.71 ms | 2.56 → 1.97 ms |
| fly_hybrid | 0.87 → 0.66 ms | n/a → 1.84 ms |
| night_mode | 0.99 → 0.85 ms | n/a → 1.82 ms |

- `fly_coherent` is now a selectable detector (`detector: fly_coherent`). It is off by default.

## N5: fly detectors at the better settings (pre-registered 2026-11-10, before any N5 run)

Why: N3 showed that 200 analysis rows with min area 0.02 % ("200s") improves the classic default. N5 asks whether the fly detectors gain more from the same change than the classic ones do.

Runner: `tools/fly_n5.py`.
- Every detector at 200s.
- Fly side: reichardt (0.016), fly_hybrid, fly_coherent.
- Classic side: running_avg (45), running_avg_local (45), mog2 (64).

Sets:
- S1 bird + ball (cases 34, 35; seeds 5600+).
- S2 synthetic night (cases 1, 13; seeds 5700+).
- S3 control (case 0; seeds 5650+). The v2 generator is used for S1-S3.
- R1 the 28 held-out CDnet runs.
- R2 the 6 real CDnet night clips.
- R3 the 20 static LASIESTA sequences. These were seen at 100 rows in R8-D; nothing is fitted on them.

Verdict per set: the 42-case rule (best fly vs best classic; Δ event F1 ≥ 0.03, Δ FA/h ≤ −1 or Δ frame F1 ≥ 0.03, with the interval on one side of 0).

Claim "fly helps at 200s" holds if all of these hold:
- fly wins at least one set;
- classic wins none of R1, R2, R3;
- S3 is a tie;
- the winning fly detector costs ≤ 2 ms per frame.

Reported, not judged: fly_coherent@200s minus fly_coherent@100 on every set.

### N5 results (`tools/fly_n5.py run`; data in `bench/fly_n5/`)

| Set | Fly best vs classic best (all at 200s) | Δ frame F1 [95 %] | Verdict | fly_coherent 200s − 100 |
|---|---|---|---|---|
| S1 bird+ball | fly_hybrid vs running_avg_local | −0.065 [−0.098, −0.037] | classic | +0.328 [+0.245, +0.405] |
| S2 synthetic night | fly_coherent vs running_avg_local | +0.072 [+0.053, +0.093] | **fly** | +0.011 |
| S3 control | reichardt vs mog2 | −0.002 [−0.009, +0.007] | tie | +0.034 |
| R1 28 held-out CDnet | fly_hybrid vs running_avg_local | +0.001 [−0.000, +0.002]; FA/h 1.2 vs 1.2 | tie | +0.002 |
| R2 real night | fly_coherent vs mog2 | +0.008 [−0.025, +0.058] | tie | +0.008 |
| R3 LASIESTA | fly_hybrid vs running_avg | +0.001 [−0.019, +0.024] | tie | +0.006 |

Claim "fly helps at 200s": **PASS**. The fly side wins synthetic night, ties every real set, the control is a tie, and fly_coherent@200s costs 1.97 ms.
- At 200s, both sides improve on small objects. Classic improves more (S1 classic).
- On real data, held-out CDnet false alarms fall from 2.3/h (N3, 100 rows) to 1.2/h on both sides.
- Recommended for a night camera: `detector: fly_coherent` with `analysis_height: 200`, `min_area_pct: 0.02`.

## N6: coherence filter on MOG2 presence (pre-registered 2026-11-10, before any N6 code was run)

Why: MOG2 wins on repeating backgrounds (fan, road, pet: N1). The coherence filter wins at night (N2, N5). One detector could take both: MOG2 boxes (varThreshold 64), kept only if their Reichardt motion is coherent (same c = 0.3, tau 0.5 s). Name: `fly_coherent` with `presence: mog2`. No new parameter is fitted.

Runner: `tools/fly_n6.py`. Variants at 100 rows and at 200s:
- fly_coherent_mog2;
- mog2 (64);
- fly_coherent (local presence);
- running_avg_local (45).

Sets, new seeds:
- B busy (cases 21, 24, 33; seeds 5800+);
- N synthetic night (cases 1, 13; seeds 5900+);
- C control (case 0; seeds 5950+);
- R1 held-out CDnet; R2 real night; R3 LASIESTA.

Pass, at one setting (100 or 200s, whichever fits the cost bar, and 200s if both fit):
- fly_coherent_mog2 vs mog2: Δ frame F1 ≥ +0.03, interval > 0, on N;
- vs mog2: Δ frame F1 ≥ −0.02 (point) on B, C, R1, R2 and R3, with FA/h no more than +1.0 higher;
- vs running_avg_local: Δ frame F1 ≥ +0.03, interval > 0, on B;
- cost ≤ 2 ms per 640x360 frame.

### N6 results (`tools/fly_n6.py run`; data in `bench/fly_n6/`)

| Setting | Night vs mog2 | Busy vs running_avg_local | Other sets vs mog2 | Cost | Verdict |
|---|---|---|---|---|---|
| 100 rows | +0.025 [+0.009, +0.046] (needed +0.03) | +0.238 | R1 FA/h +2.3 | 0.85 ms | **FAIL** |
| 200s | +0.033 [+0.018, +0.051] | +0.281 [+0.230, +0.326] | R1 FA/h +1.2 (limit +1.0) | 2.68 ms (limit 2) | **FAIL** |

Notes:
- The filter keeps MOG2's busy-scene gain and adds a small night gain. It fails on cost at 200s, and it adds false alarms on held-out CDnet. Dropping a frame mid-event splits one event into two.
- fly_coherent@200s measured 2.03 ms in this run (1.97 ms earlier). The 24-hour test run was sharing the CPU. N5's cost bar (≤ 2 ms) is therefore met only at the edge.

## N7: two fixes for N6 (pre-registered 2026-11-10, before any N7 code was run)

Changes to fly_coherent (options, defaults unchanged):
- `fly_height: 100`: the Reichardt half runs at 100 rows while presence runs at the camera's analysis height. Boxes are scaled to the Reichardt map. This cuts cost.
- `hold_s: 1.0`: a presence box that overlaps a box judged coherent within the last 1 s is kept, so an event is not split. It is a fixed a-priori value.

Runner: `tools/fly_n7.py`. Same sets as N6 with new seeds: busy 6000+, night 6100+, control 6150+; plus R1, R2, R3.
- Test A: fly_coherent_mog2 at 200s with fly_height 100 and hold 1 s. Pass = the N6 bars, unchanged.
- Test B (efficiency): fly_coherent (local) at 200s with fly_height 100 and hold 1 s, vs fly_coherent@200s as in N5. Pass = Δ frame F1 ≥ −0.01 (point) on every set, FA/h no higher, and cost ≤ 1.7 ms.

## Soak run (`tools/soak.py`; data in `bench/soak/`)

Planned for 24 h. All processes stopped together at 13:19, after 5.7 h. There was no error in the log and no low-disk stop. The host session restarted around then. The user then asked to end the run, and it was not restarted. The checks below cover the 5.7 h only.

| Measure | Hour 1 | End (5.7 h) |
|---|---|---|
| Processes | 15 | 15 (none died) |
| Memory, largest process | 75.2 MB | 86.0 MB (+10.8) |
| Memory, all | 553.6 MB | 645.8 MB (+92.2) |
| Handles | 4370 | 4479 (+2.5 %) |
| Events per full hour | 176-180 | |
| Storage | 4.8 GB | 12.6 GB (about 23 MB/min, 2 cameras) |
| Dashboard failures | 0 | |

All 5 checks: **pass**. This is a 5.7 h result, not 24 h. Total memory grew by about 16 MB/h. That is too little time to call it a leak; a longer run would be needed.

### N7 results (`tools/fly_n7.py run`; data in `bench/fly_n7/`)

Defaults are unchanged: `tools/fly_equiv.py check` gives identical outputs.

| Test | Main result [95 %] | Cost | Verdict |
|---|---|---|---|
| A: coherence on MOG2, Reichardt at 100 rows, 1 s hold | night vs mog2 +0.001 [+0.000, +0.002] (needed +0.03); other sets within bars | 2.27 ms (limit 2) | **FAIL** |
| B: fly_coherent with Reichardt at 100 rows, 1 s hold, vs fly_coherent@200s | night −0.061 [−0.073, −0.048]; real night −0.012; LASIESTA +0.019; held-out +0.006 | 1.69 ms (limit 1.7) | **FAIL** |

Why: the night gain needs the Reichardt map at full size. On a 100-row map, small bright blobs blur into the people next to them. The 1 s hold also keeps nuisance boxes that touch a recent coherent box. Both fixes remove the one thing the filter was good at.

Outcome: N5 stands. For a night camera, use `detector: fly_coherent` at 200 rows and min area 0.02 %, about 2.0 ms per frame. The N7 options (`fly_height`, `hold_s`) stay in the code, off by default.

## Changes requested 2026-11-11 ("do all of it except the labelled clips")

These steps came from the list of open ideas. No existing test, pass bar or result was changed.

1. **Product default: 200 rows + min area 0.02 %.** Set in `AppConfig` (`src/camwatch/config.py`) and filled in for any `detect:` section that omits these two keys. The class default `DetectConfig()` is unchanged (100 rows, 0.1 %), so the research tools and their recorded results are unaffected. Basis: N3 (held-out event F1 0.956 → 0.970, no extra false alarms, 0.76 ms) and N5 (fly side ties on every real set). The detector name default stays `running_avg`, so running_avg remains the default detector.

2. **Speed-up for fly_coherent at 200 rows: not reached.** Profile (400 frames, 640x360): two Gaussian blurs and one resize take most of the time. Both blurs run on every frame, and the picture must shrink on every frame, so no skip or cache keeps the output identical. An approximate blur would change the output and would need its own pre-registered test. Not done. Current cost remains about 2.0 ms.

3. **Stricter timing score.** Added to `tools/bench.py` (report only): for each ground-truth event, the temporal IoU and onset error of the best overlapping prediction. Pre-registered question: on S1 and S2 (N5 data and seeds), do detectors that tie on event F1 separate on mean IoU, with 95 % bootstrap intervals not overlapping? Event F1 must match the N5 table, as a cross-check that the same data is used.

4. **Example config for night cameras.** Added to `config.example.yaml`, commented out.

### Timing score results (`tools/fly_timing.py`; data in `bench/fly_timing/`, report only)

Cross-check: event F1 matches the N5 table (fly_hybrid 0.945 vs 0.95; running_avg_local 0.968 vs 0.97), so the same data was used.

| Set | Detector | Event F1 | Mean IoU [95 %] | Onset error s [95 %] |
|---|---|---|---|---|
| S1 bird+ball | running_avg_local | 0.968 | 0.760 [0.626, 0.870] | 0.136 [0.082, 0.205] |
| S1 bird+ball | fly_hybrid | 0.945 | 0.639 [0.522, 0.744] | 0.289 [0.214, 0.364] |
| S1 bird+ball | fly_coherent | 0.909 | 0.599 [0.504, 0.675] | 0.208 [0.159, 0.260] |
| S1 bird+ball | running_avg | 0.857 | 0.713 [0.574, 0.825] | 0.144 [0.086, 0.221] |
| S2 night | mog2 | 1.000 | 0.281 [0.177, 0.387] | 12.05 [6.74, 17.41] |
| S2 night | fly_coherent | 1.000 | 0.199 [0.114, 0.307] | 17.59 [12.65, 22.22] |
| S2 night | running_avg_local | 1.000 | 0.193 [0.111, 0.299] | 17.59 [12.65, 22.22] |
| S2 night | running_avg | 1.000 | 0.000 [0.000, 0.000] | 7.36 [7.23, 7.50] |

Reading:
- On the night set, event F1 is 1.00 for all, so it cannot separate them. The timing score separates running_avg (0.000) from the others. It does not separate fly_coherent from running_avg_local, because their intervals overlap.
- The score is strict by design. A match counts within 1 s, so a near miss gives an IoU of 0. This is why running_avg and mog2 show 0 on some events.
- No verdict changed. The score is for reading only.

## Rougher blur for fly_coherent (pre-registered 2026-11-11, before any code change or run)

Why: the 2.0 ms cost at 200 rows is mostly the sigma-6 Gaussian blur of the presence average, run every frame (FINDINGS "Changes requested 2026-11-11", item 2).

Change: option `local_blur="box"` in `FlyCoherent`, presence `local` only. The sigma-6 Gaussian blur becomes a 21x21 box blur. A box of width 21 has the same spread (sigma about 6.1). The default stays `gauss`, so nothing changes unless the option is set.

Tests, on the same data and seeds as N5 (sets S1, S2, S3, R1, R2, R3):
- Speed: `coh_box` against `coh_gauss` at 200 rows, 400 frames of 640x360, one thread. Bar: `coh_box` at most 1.5 ms per frame.
- Accuracy, against the gauss version:
  - (a) every set: Δ frame F1 (box minus gauss) at least −0.01 (point estimate);
  - (b) every set: FA/h at most 1.0 higher;
  - (c) S2 synthetic night: box still beats running_avg_local by at least +0.03 frame F1, with the 95 % interval above 0.
- Pass only if the speed bar and (a), (b) and (c) all hold.
- Default outputs must still match `tools/fly_equiv.py check`.
- If the box version is faster but fails (a)–(c), report it and keep the default.

### Rougher blur results (`tools/fly_blur.py speed`; data in `bench/fly_blur/speed.json`)

| Version | ms per frame (200 rows, one thread) |
|---|---|
| coh_gauss (default) | 2.07 |
| coh_box (21x21 box) | 1.85 |

Speed bar (≤ 1.5 ms): **FAIL**. The box blur saves about 11 %. The accuracy test (a)–(c) was not run, because the pre-set rule already gives a FAIL on speed. The option `local_blur="box"` is in the code, off by default. Defaults unchanged: `fly_equiv check` gives EQUIVALENT, and 120 tests pass.

## Product default changed by user request (2026-11-11)

- Default detector: `running_avg` → `running_avg_local` (`CameraConfig.detector`).
- Default threshold: 30 → 45 (`AppConfig.detect`). Analysis height 200 rows and min area 0.02 % stay as set earlier.
- This overrides the goal rule "running_avg stays the default until KR1 and KR6 pass". The user asked for the change explicitly. KR1 failed and KR6 is blocked (no labelled clips). Nothing here counts as a pass.
- Evidence used:
  - `running_avg_local` at threshold 45 and 200 rows was tested in N5 (S1–S3, R1–R3). The fly detectors tied it on all real sets.
  - Its tuned threshold is 45 (`bench/edge8/tuned.json`).
  - `running_avg` at 45 and 200 rows was tested in N3. It passed there.
  - On the synthetic night set (`tools/diag_onset.py`), `running_avg_local` sees the walker on 652 of 652 frames. `running_avg` sees it on 0 of 652.
- Unresolved: on the same night set the timing score is mixed. `running_avg_local` has the higher mean IoU (0.193 vs 0.000) and the larger onset error (17.6 s vs 7.4 s). The onset error is not explained yet.
- Tests: 120 pass. Three default-value assertions were updated to the new defaults (`tests/test_m1_skeleton.py`, `tests/test_fly.py`, `tests/test_m4_dashboard.py`).
- Demo clips (`storage/demo/data`, 12.29 GB) were deleted on user request. Git does not track them, so this cannot be undone.

## Investigation: "late" onset on night clips (2026-11-11)

Tool: `tools/diag_onset2.py` (read-only; N5 S2 frames, seeds and settings; output `bench/diag_onset2.json`).

Verified:
- Case 1 (headlights), unit 0: `running_avg_local` starts each event at the walker's entry (onset 0.00 s, IoU 0.66). `running_avg` starts about 7.2 s late. It sees none of the walker's 652 frames at threshold 45 (`tools/diag_onset.py`), and its alerts come after the walker leaves.
- Case 13 (insects), units 0 and 1: `running_avg_local` gets one merged predicted event, 0.12 s to about 58 s, covering all four walkers. The later walkers' onset errors (14.8, 29.6, 44.4 s) are the distance to that event's start. The first alert is on time.
- Median onset error per matched event: case 1 `running_avg` 7.14 s, `running_avg_local` 7.4 s; case 13 `running_avg` 8.08 s, `running_avg_local` 22.2 s. Case 1 `running_avg_local` was not traced event by event.

Implications:
1. The high onset error for `running_avg_local` is a merging effect, not a late alert.
2. The scoring counts one long event as a match for every walker it covers. Event F1 stays 1.00 and hides the merging. Matching is many-to-one.
3. Product risk: nuisance motion (insects, in this test) can merge later people into one event. The product's merge window is 30 s (`RecordConfig`). The tests used 5 s, so the risk in the product is probably larger. Not yet tested.

Still open:
- The 7 s tail after each walker for `running_avg` is not explained.
- Not done: one-to-one event matching in the scores (needs a new pre-registered rule), and any product change for nuisance merging.

## One-to-one matching and merge-window test (pre-registered 2026-11-11, before any code or run)

Why: the old event F1 matches many-to-one. One long event counts as a match for every walker it covers (FINDINGS "Investigation: late onset", 2026-11-11).

Rule change, handled without rewriting old results:
- The old event F1, FA/h and all earlier reported numbers keep their rules and values. Nothing already reported is re-scored.
- New columns: one-to-one (o2o) precision, recall and F1, and `merged_pred`, the number of predicted events that overlap two or more ground-truth events.
- o2o matching: pairs must overlap within the 1 s tolerance. Pairs are taken greedily by temporal IoU, highest first. Each ground-truth event and each predicted event is used at most once.

Merge-window test:
- Detector: running_avg_local at 200 rows, min area 0.02 %, threshold 45 (the product default). running_avg is shown for reference.
- Windows (seconds): 5, 10, 20, 30. Reference window: 30 (product default).
- Data, all seeded as in N5:
  - I, insects: case 13, six backgrounds, seeds 5710–5715.
  - H, headlights: case 1, seeds 5700–5705.
  - C, control: case 0, seeds 5650–5655.
  - R, the 28 held-out CDnet runs.
- Each detector runs once per unit. Only the state machine changes between windows, so the detector output is identical across windows.
- Bootstrap: 95 % over units, 1000 resamples.

Verdict for each window below 30 (a candidate change):
- (a) I: merged predicted events at most half of the 30 s count (point estimate).
- (b) I: o2o F1 at least 0.05 above the 30 s value, with the 95 % interval above 0.
- (c) C and H: o2o F1 no more than 0.02 below the 30 s value (point estimate).
- (d) R: old event F1 no more than 0.01 below, and FA/h no more than 1.0 above, the 30 s value.
- A window that passes is a candidate. The product default changes only if the user chooses it. Every window is reported either way.

### Merge-window results (`tools/fly_merge.py run`; data in `bench/fly_merge/`)

No window passes for running_avg_local (the product default), and none passes for running_avg.

| Window | running_avg_local, insects: one-to-one F1 | running_avg, insects: one-to-one F1 | running_avg_local, held-out FA/h | running_avg, held-out FA/h |
|---|---|---|---|---|
| 5 s | 0.40 | 1.00 | 22.1 | 16.3 |
| 10 s | 0.40 | 0.40 | 12.8 | 9.3 |
| 20 s | 0.40 | 0.40 | 7.0 | 7.0 |
| 30 s (product) | 0.40 | 0.40 | 1.2 | 2.3 |

Reading:
- running_avg_local, insects: its motion never pauses long enough for any window to split the walkers. One merged event covers each clip, and the one-to-one F1 is 0.40 at every window. The old event F1 still reads 1.000.
- running_avg, insects at 5 s: one-to-one F1 rises to 1.00, so it splits correctly. But on the 28 held-out real clips, event F1 drops by 0.093 and FA/h rises by 13.9. That fails bar (d).
- The "merged" count is not reliable on its own. It counts an event that reaches two walkers within the 1 s tolerance, so a long event spanning an 8 s gap is counted. One-to-one matching is the better measure.
- The synthetic sets give nearly identical units, so their intervals collapse to a point.
- Old results are unchanged. One-to-one scoring is added as new columns.

## Plan phase 0: groundwork (2026-11-11; plan in `PLAN.md`)

Done:
- 0.1 `bench.flag_frames()` streams frames with the ground truth reduced to one flag per frame, so tests can run without holding every frame in memory. 
- 0.2 `fly_kr.run_pool` limits workers to the plan maximum (3) and to free RAM (1.5 GB per worker, 2 GB kept free).
- 0.3 `tools/detcache.py` saves detector outputs once and rescores them later, so no detector is rerun.
- 0.4 `bench.report` adds one-to-one F1, mean IoU and onset error.
- 0.6 `tests/test_tools.py` checks three things: fly detector outputs match `bench/fly_equiv/before.json` (the first 120 frames, two settings); cache rescoring equals a full run; the seed registry refuses reuse.
- 0.7 The seed registry is `tools/seeds.py`, with the list in `bench/used_seeds.json`. Earlier ranges were added by hand from this file.

0.5 rescore N2, N3, N5 with one-to-one matching (pre-registered; report only, no verdict):
- Tool: `tools/rescore_o2o.py`. It reruns the exact N2, N3 and N5 jobs (same seeds) into `bench/rescore_o2o/`.
- Gate: every old field (event counts, frame counts, false alarms) must equal the original JSONs, row by row. If any differs, the rescore is void and is not reported.
- Then report o2o F1 next to event F1 for each set and detector.

## Plan phase 1: alerts for people who arrive during nuisance motion (pre-registered 2026-11-11, before any phase-1 code or run)

Problem (FINDINGS "Investigation: late onset"): insect motion keeps a `running_avg_local` event open. With the product's 30 s merge window, a person who arrives later inside that event opens no new event, so no new Zalo alert is sent.

Candidates (presence = running_avg_local 45 at 200 rows, min area 0.02 %):
- `fly_coherent` (existing: only coherent boxes count as motion).
- `fly_gate(N)`: presence boxes count as motion only if a coherent box (the fly_coherent rule, c 0.3) was seen within the last N seconds, N in {1, 2, 4}.
- Classic side: running_avg_local (the product default) and mog2 (64), both at 200 rows.

Data: the synthetic generator (walker contrast 0.6) with the gap between passes set to 45 s, longer than the product merge window. Four passes per unit, six backgrounds. Product RecordConfig and StateConfig (merge window 30 s).
- Calibration (seeds 7000-7019, claimed): case 13 insects, case 21 fan.
- Test (seeds 7100-7159, claimed): case 13 insects, 1 headlights, 0 control, 21 fan, 24 road.
- Held-out real: the 28 CDnet runs (seen before; no fitting on them).

Measures, per walker (ground-truth event):
- **alert recall**: a predicted event *starts* between 1 s before and 3 s after the walker appears (a new event means a new alert).
- **false opens/h**: predicted event starts not within 1 s of any walker, per hour.
- On CDnet: event F1 and FA/h as before.

Choosing N: highest mean alert recall over the calibration sets (cases 13, 21). Ties go to the larger N.

Pass bars for the chosen candidate (fly_gate(N) or fly_coherent, whichever has the higher test insect alert recall), vs running_avg_local:
- (a) insects: alert recall at least +0.25, with the 95 % bootstrap interval (over units) above 0;
- (b) cases 0, 1, 21, 24: alert recall no more than 0.05 below (point), and false opens/h no more than 1.0 above;
- (c) held-out CDnet: event F1 no more than 0.01 below, FA/h no more than 1.0 above (point);
- (d) cost at most 2.0 ms per 640x360 frame, one thread.

Pass = candidate for a product option, off by default. Fail = recorded, and no product change.

## Plan phase 2: fly motion detector bake-off (pre-registered 2026-11-11, before any phase-2 run)

Variants of the Reichardt correlator (`ReichardtPlus` options; all off by default, default outputs unchanged — checked by `tests/test_tools.py`):
- V0 baseline (classic Hassenstein-Reichardt, offset 2).
- V1 ON/OFF split, two-quadrant (`mixed_w=0`: only ON×ON and OFF×OFF, like T4/T5 cells).
- V2 ON/OFF split, mixed quadrants at half weight (`mixed_w=0.5`).
- V3 three-arm detector (`arm3_k=4`: preferred-side product divided by the null-side delayed arm, Barlow-Levick style).
- V4 multi-offset pooling (`offsets=(1, 2, 4)`).
- V5 motion adaptation (`adapt_s=2`).
- `tau_from_dt` has no effect at 25 fps (tau stays 0.1 s). It is reported only, on the 4 CDnet lowFramerate clips (seen data, no fitting).

Gate 0, speed: the variant alone, 640x360 at 200 rows, one thread, at most 1.5 ms per frame. Slower variants are dropped.

Calibration (seeds 7600-7699, claimed):
- Direction: tripwire streams as in R1 (4 cases, 9 seen backgrounds), coherent tripwire at the R1 setting. Score: direction correct.
- Night: `fly_coherent` at 200 rows with the variant inside, cases 1 and 13, 6 backgrounds. Score: frame F1.
- Calibration score = mean of the two. The pick is the best variant that passes gate 0 and beats V0 by at least 0.01. If none does, the phase ends with "no variant".

Confirmation of the pick vs V0 (seeds 7700-7799, claimed):
- (a) direction correct, R1 test backgrounds (12) × 4 cases: Δ ≥ +0.02, with the 95 % bootstrap over streams above 0;
- (b) night frame F1 (cases 1, 13): Δ ≥ −0.01 (point);
- (c) real crossings (R6, 49 CDnet clips; seen, no fitting): Δ direction ≥ −0.02 (point).
Pass = a candidate option. No default changes.

### Phase 0.5 results (`tools/rescore_o2o.py`; `bench/rescore_o2o/report.md`)

Gate: every old field is identical on N2 (18 rows), N3 (46) and N5 (84). The rescore is valid and the runs are deterministic.

| Set | Detector | Event F1 (old) | o2o F1 [95 %] |
|---|---|---|---|
| N2 insects (case 13) | running_avg_local / fly_coherent | 1.000 / 1.000 | 0.400 / 0.400 |
| N2 real night | running_avg_local / fly_coherent | 1.000 / 1.000 | 0.429 / 0.429 [0.293, 0.632] |
| N5 S2 synthetic night | running_avg_local / fly_coherent @200s | 1.000 / 1.000 | 0.545 / 0.545 [0.400, 0.685] |
| N5 R1 held-out CDnet | running_avg_local / fly_coherent @200s | 0.984 / 0.970 | 0.465 / 0.485 [0.379, 0.638] |

Reading: one-to-one matching shows that many-to-one event F1 near 1.0 hides heavy merging, with o2o F1 of 0.40-0.55. Under o2o, fly and classic still tie. No verdict changes; the N2 and N5 frame-F1 verdicts stand. Full tables: `bench/rescore_o2o/report.md`.

### Phase 1 results (`tools/fly_p1.py calib|test`; data in `bench/fly_p1/`)

Calibration: alert recall was 0.25 for N = 1, 2 and 4. Only the first walker in each clip got an alert. By the tie rule, N = 4.

| Test set | running_avg_local | mog2 | fly_coherent | fly_gate4 |
|---|---|---|---|---|
| insects: alert recall | 0.250 | 0.250 | 0.250 | 0.250 |
| fan | 0.250 | **1.000** | 0.250 | 0.250 |
| road | 0.250 | **1.000** | 0.250 | 0.250 |
| headlights | 1.000 | 0.833 | 1.000 | 1.000 |
| control | 0.958 | 1.000 | 0.958 | 0.958 |
| CDnet event F1 / FA/h | 0.984 / 1.2 | 0.984 / 1.2 | 0.970 / 2.3 | 0.969 / 2.3 |

- Verdict, candidate fly_coherent: (a) insects Δ +0.000, so it fails; (c) CDnet FA/h 2.3 vs 1.2, so it fails. **FAIL**. Phase 1 stops here, and task 1.11 is not done.
- Why: box coherence on frames with only insects has a median of 0.48, and 76 % are at or above the 0.3 cut-off. On walker frames the median is 0.84. For the fan, nuisance frames have a median of 0.90 (100 % ≥ 0.3), because each blade moves one way locally. The coherence filter passes these nuisances, so the event never closes.
- mog2 already solves the fan and road cases (alert recall 1.00), because it learns repeating backgrounds. Nothing fixes the insects case yet.
- Untested idea for later: a higher cut-off (about 0.7) may separate insects from walkers (0.48 vs 0.84 median). It would need a new pre-registered test with fresh seeds. It cannot help with the fan.
- The CDnet "alert recall" column is not meaningful. CDnet ground-truth events are long and frame-based, so it is left out of the verdict, as planned.

### Phase 2 results (`tools/fly_p2.py speed|calib`; data in `bench/fly_p2/`)

| Variant | ms/frame (200 rows) | Calib direction | Calib night F1 | Score |
|---|---|---|---|---|
| V0 baseline | 1.11 | 0.940 | 0.764 | 0.852 |
| V1 two-quadrant ON/OFF | 1.85 | dropped (speed) | | |
| V2 ON/OFF, mixed 0.5 | 1.86 | dropped (speed) | | |
| V3 three-arm (k 4) | 1.49 | 0.922 | 0.784 | 0.853 |
| V4 multi-offset (1, 2, 4) | 1.49 | 0.952 | 0.759 | 0.855 |
| V5 adaptation (2 s) | 1.22 | 0.937 | 0.763 | 0.850 |

- Pick rule: beat V0 by at least 0.01. No variant does (the best is V4, +0.003). Verdict: **no variant**. Phase 2 ends at calibration, and confirmation is not run.
- Trade-offs seen, on calibration data only and not confirmed: V4 gains direction (+0.012); V3 gains night F1 (+0.020) but loses direction (−0.018).
- The ON/OFF split costs about 0.75 ms extra in numpy; it would need a faster build to be tested.
- `tau_from_dt` was not run. CDnet stores its lowFramerate clips at a nominal 25 fps, so the measured frame interval is always 0.04 s and the option cannot act. It needs real time stamps.

## Plan phase 3: small targets with ESTMD (pre-registered 2026-11-11, before any phase-3 run)

Detector `FlyStmd` (in code, not registered as a product detector): running_avg_local (45) presence OR ESTMD hits above a threshold T. Both at 200 rows, min area 0.02 %. ESTMD runs on the resized frame without the pre-blur.

Characterisation (task 3.3): ESTMD peak vs background 99.9th percentile, for synthetic dark squares of 3-24 px at 2-6 px/frame. Report only.

Calibration of T over {1e-6, 3e-6, 1e-5, 3e-5, 1e-4}:
- Data: bird (case 34) and ball (case 35), seeds 7200-7219 (claimed); and the 6 CDnet tuning clips (seen) for false alarms.
- Pick: the T with the highest bird+ball frame F1, among those whose tuning-clip FA/h is no more than 1.0 above running_avg_local's.

Test vs running_avg_local, both at 200s:
- Data: seeds 7300-7329 (claimed): bird 34, ball 35, control 0, insects 13; plus the 28 held-out CDnet runs.
- (a) bird+ball pooled: frame F1 Δ ≥ +0.03, with the 95 % interval over units above 0;
- (b) control: frame F1 Δ ≥ −0.02 (point);
- (c) insects: frame F1 Δ ≥ −0.02 (point);
- (d) held-out CDnet: event F1 Δ ≥ −0.01 and FA/h Δ ≤ +1.0 (point);
- (e) cost ≤ 2.0 ms per 640x360 frame.
Pass = a candidate option, with no default change.

### Phase 3 results (`tools/fly_p3.py char|calib|test`; data in `bench/fly_p3/`)

Characterisation: ESTMD peaks for 2-6 px targets at 3-6 px/frame, 104-395 times above background. It is weaker for slow targets (1 px/frame: 8-60×), very fast small ones (12 px/frame: 3-7×) and large blobs (24 px: 4-8×). This matches its size selectivity. ESTMD alone costs 0.62 ms at 267x200.

Calibration: T = 3e-6 was picked. Bird+ball frame F1 was 0.946 vs 0.731 for running_avg_local, with 0 FA/h on the tuning clips.

Test (seeds 7300-7329, plus 28 held-out CDnet runs):

| Set | running_avg_local frame F1 | fly_stmd frame F1 | Event F1 (ral / stmd) | FA/h (ral / stmd) |
|---|---|---|---|---|
| bird | 0.517 | **0.923** | 0.979 / 1.000 | 0 / 0 |
| ball | 0.842 | **0.949** | 1.000 / 1.000 | 0 / 0 |
| control | 0.964 | 0.977 | 0.979 / 1.000 | 0 / 0 |
| insects | 0.654 | 0.653 | 1.000 / 1.000 | 0 / 0 |
| CDnet held-out | 0.759 | 0.732 | 0.984 / 1.000 | 1.2 / 0.0 |

Bars:
- (a) bird+ball Δ frame F1 +0.207 [+0.132, +0.294]: ok.
- (b) control +0.012: ok.
- (c) insects −0.001: ok.
- (d) CDnet event F1 +0.016, FA/h −1.2: ok.
- (e) cost **2.23 ms on the first run: FAIL**.

Speed fix after the run, with no change to outputs: `FlyStmd` reuses the presence half's resized frame (`Detector._resized`) instead of resizing again. The rerun is identical on 6 test units (0 field differences), and `fly_equiv check` is EQUIVALENT. Cost is now **1.82 ms** against the unchanged bar (≤ 2.0 ms).
- Verdict: **PASS after a speed fix**. The first run failed (e) only, and the fix changes no output. The bar was not moved.
- This is the first fly circuit in the project to beat the classic default on a pre-registered fresh test by a wide margin (+0.21 frame F1 on small fast targets). It also had fewer false alarms on real CDnet.
- Caveats: real CDnet frame F1 is 0.027 lower; no real bird clips were tested; the margin is from synthetic targets.
- Product: `detector: fly_stmd` is now selectable. It is off by default.

## Plan phase 4: looming, fair retest (pre-registered 2026-11-11, before any phase-4 run)

Fix: in fly42 case 28 the walker had contrast 0.3, below the classic threshold of 45, so the classic side may have been handicapped. Here both sides see the same frames at contrast 0.6.

Trials (`tools/fly_p4.py`): per background, 12 trials (4 approach, 4 recede, 4 pass), 150 frames each, on the 6 static CDnet medians. Label: approach = 1, else 0.
- Fly score: LGMD (locust looming cell) membrane, mean of the last 25 frames minus the first 25 after the walker appears.
- Classic score: slope of the running_avg_local (45) foreground area over time, divided by its mean.

Calibration (seeds 7400-7405, claimed): LGMD inhibition weight w_i in {0.3, 0.6, 0.9, 1.2}. Pick: highest AUC; ties go to 0.6 (the default).

Test (seeds 7500-7511, claimed; 2 seeds per background, 144 trials):
- (a) fly AUC at least 0.05 above classic AUC, with the 95 % bootstrap over trials above 0;
- (b) fly AUC ≥ 0.75;
- (c) LGMD cost ≤ 0.5 ms per frame (it runs beside a detector).
Pass = an "approaching" tag is worth building (task 4.6). Fail = recorded, and nothing built.

Real data, report only (LASIESTA, seen): fly and classic scores for I_SI_02 (a person walks toward the camera) against I_SI_01, I_OC_01 and O_SU_02 (people cross the view).

### Phase 4 results (`tools/fly_p4.py calib|test|real`; data in `bench/fly_p4/`)

- Calibration AUC for w_i 0.3 / 0.6 / 0.9 / 1.2: 0.576 / 0.591 / 0.601 / 0.625. Pick: 1.2. The classic area-growth score already reached AUC 1.000 on calibration.
- Test (144 trials): fly AUC 0.625, classic AUC **1.000**. Δ −0.375 [−0.469, −0.283]. LGMD costs 0.31 ms/frame.
- Bars: (a) no, (b) no, (c) ok. Verdict: **FAIL**. The "approaching" tag (task 4.6) is not built.
- Why: once the walker is clearly visible, the growth of the foreground area separates approach from recede and pass perfectly. LGMD's membrane barely rises: mean score +0.0015 for approach vs +0.0039 for pass.
- The earlier fly42 case 28 "tie" (0.576 vs 0.597) was caused by the low contrast, as suspected. The fair retest favours classic.
- Real LASIESTA, report only. Both scores rank I_SI_02 (walks toward the camera) highest of the four sequences: fly +0.035 vs at most +0.019 for the others; classic +0.012 vs at most +0.003. Four sequences are too few for any claim.

## Plan phase 5: camera shake, fly-style (pre-registered 2026-11-11, before any phase-5 run)

Estimator `wide_field_shift` is a bank of whole-field correlators at 1/4 size over shifts of ±2 (about ±8 analysis px), with sub-pixel refinement. It is the analogue of the fly's HS/VS tangential cells.
- Sanity check on known shifts (done before writing this): errors 0.1-0.6 px up to 5 px; clips at about ±5-8 px.
- Cost: 0.23 ms, against 0.90 ms for `cv2.phaseCorrelate`.

Detectors, all at 200 rows, min area 0.02 %, threshold 45:
- `stab_fly`: running_avg_local with its background shifted by the fly estimate.
- `stab_phase`: the same, with phase correlation (the classic stabiliser).
- `running_avg_local`: no stabilisation.

Data: the 6 CDnet person clips of the 42-case set (pedestrians, office, PETS2006, backdoor, peopleInShade, corridor), first 1500 frames, with fresh random jitter (seeds 7800-7829, claimed):
- J2: random integer shift in [−2, 2] px per frame (input pixels);
- J5: in [−5, 5];
- J0: no shake (control).

Bars for stab_fly vs running_avg_local:
- (a) J2 and J5 pooled: FA/h at least 1.0 lower or frame F1 at least +0.03 higher, with the 95 % interval over clips on the right side of 0;
- (b) J0: frame F1 Δ ≥ −0.01 (point);
- (c) cost ≤ 2.0 ms per 640x360 frame.

Fly edge claim (vs stab_phase): on J2+J5, frame F1 Δ ≥ +0.03 with the interval above 0, or a tie with lower cost.

LASIESTA I_SM and O_SM (simulated motion) are report only, because they were seen in the 42 cases.

### Phase 5 results (`tools/fly_p5.py run`; data in `bench/fly_p5/`)

| Set | running_avg_local | stab_fly | stab_phase |
|---|---|---|---|
| J0 frame F1 | 0.930 | 0.901 | 0.915 |
| J2 frame F1 | 0.883 | 0.867 | 0.867 |
| J5 frame F1 | 0.869 | 0.867 | 0.867 |
| LASIESTA SM (report) | 0.787 | 0.792 | 0.783 |
| Cost ms/frame | 1.02 | 1.51 | 2.03 |

FA/h is 0 for all three on every set.

- Bars: (a) shaken Δ frame F1 −0.009 [−0.024, −0.001], FA/h equal: no. (b) J0 −0.030: no. (c) 1.51 ms: ok. Verdict: **FAIL**.
- Edge vs stab_phase: identical results on shaken clips, at 3/4 of the cost. Verdict: tie, cheaper.
- Why: at 200 rows with the 5x5 blur, one dilation and threshold 45, running_avg_local barely reacts to jitter of up to 5 input px. Shake costs it only 0.05-0.06 frame F1 and gives no false alarms, so there is little for any stabiliser to fix. Shifting the background also smears it a little, which costs about 0.02-0.03 on still clips.
- The fly wide-field estimator matches phase correlation's results at 25 % lower cost. That is useful only if a camera with large shake is found. No product change.

## Plan phase 6: distil the flyvis flow decoder into a CPU model (pre-registered 2026-11-11, before any training)

Teacher: the cached flyvis outputs (`data/fly_features/*__s4.npz`, network flow/0000/000), per frame and per column (721 hexagonal columns), from the flow decoder. Teacher detector signal = `fly_flow` = the largest, over columns, of the size of the flow's change from its 2 s running mean (`tools/edges.py`). It earlier gave event F1 0.98 with 0 FA/h, on the GPU.

Student (`tools/fly_p6.py`), CPU only, numpy and OpenCV:
- 12 feature maps on a 60x60 grid of the frame, all causal: the normalised signal (x − slow mean)/slow mean; its change over 1, 2 and 4 frames; x and y gradients; Reichardt outputs at offsets 1 and 2 (h and v); and a gradient-flow estimate (u, v).
- Each map is sampled at each column centre and its 3x3 neighbours (±2 grid cells), giving 108 inputs per column.
- A shared MLP 108→32→2 predicts the teacher flow per column. The student signal uses the same readout as the teacher.

Training (light training): the 6 tuning clips only, every 3rd frame, 240 random columns per frame, gated frames left out. Adam with MSE, 30 epochs, run in `.venv-flyvis` on the GPU. Weights are saved to `bench/fly_p6/student.npz`.

Gates and bars:
- (a) Fidelity gate, on the 28 held-out runs: median over clips of the Pearson r between the student and teacher per-frame signals ≥ 0.7. If it fails, phase 6 stops.
- Detection: thresholds come from the same 6-value grid and pick rule (`edges.fly_grid`, `edges.pick`) on the tuning clips, separately for teacher and student. The cached global-gate flags are used for both.
- (b) Student vs teacher on the 28 held-out runs: event F1 ≥ teacher − 0.03 and FA/h ≤ teacher + 1.0.
- (c) Student vs running_avg_local at 200 rows (N5 R1: event F1 0.984, FA/h 1.2, same clips): event F1 ≥ 0.984 and FA/h ≤ 1.2.
- (d) Cost ≤ 2.0 ms per 640x360 frame, one thread.
- Pass on (a), (b) and (d) = "flyvis distilled to CPU". (c) decides whether it is worth a product option.

Deviation from PLAN 6.5: inference is plain numpy, not ONNX/OpenCV. It is simpler and has no extra file format.

### Phase 6 results (`tools/fly_p6.py extract|train|eval`; data in `bench/fly_p6/`)

- Training: 752,640 column samples from the 6 tuning clips. Validation MSE 0.62 (target variance 1), so the student explains about 38 % of the per-column flow variance on training clips.
- (a) Fidelity on the 28 held-out runs: median r **0.687** (range 0.248-0.913). Per-column flow R² is −0.06, so it does not copy the flow field itself, only the detection signal, partly. Gate 0.7: **FAIL**. Phase 6 stops by the pre-set rule.
- Report only (not judged, because the gate failed), held-out runs: teacher event F1 0.984, FA/h 0.0; student 0.952, FA/h 2.3. Student cost 0.65 ms/frame.
- Why: the flyvis flow decoder's output depends on its network state over time and on fine hexagonal sampling (13 px boxes). A per-column MLP on 12 local features cannot reproduce it. A recurrent student, or one trained on all non-test clips, might pass; that would need a new pre-registered test.
- Product: none. flyvis stays an offline, GPU-only probe.

## Plan phase 7: rework night mode (pre-registered 2026-11-11, before any phase-7 run)

7.1, light levels (descriptive): CDnet night clips have a median grey of 73-121, the same range as day clips (74-213). Their share of pixels below 50 is 0.01-0.25, against 0-0.38 for day clips, and saturation does not separate them either. These cameras have automatic gain, so **no brightness rule can tell CDnet night from day**. Task 7.3 (switch on the dark-pixel share) is dropped on this evidence. The existing switch (mean grey < 50 with `camera_gain: false`) is kept for truly dark, no-gain cameras. Synthetic night frames have a mean grey of 22 and do trigger it.

7.4, design: option `night_detector="fly_coherent"` in `NightMode`. By day it reports the presence half (running_avg_local, shared); at night it reports fly_coherent, the detector proven on night nuisances (N2, N5). The default `night_detector="reichardt"` is unchanged and covered by `fly_equiv`.

Test, all at 200 rows, min area 0.02 %, threshold 45, `camera_gain: false`:
- `nm_fly` (new option), `nm_old` (current night_mode), running_avg_local.
- (a) synthetic night, cases 1 and 13, seeds 7900-7911 (claimed): nm_fly frame F1 at least +0.03 above both nm_old and running_avg_local, each with the 95 % interval above 0;
- (b) edge8 t4_sunset (10 clips, light falls to 4 % without gain; seen, no fitting): Δ frame F1 vs running_avg_local ≥ −0.01, FA/h no more than +1.0;
- (c) 28 held-out CDnet runs (with gain, so no switch is expected): Δ event F1 ≥ −0.01, FA/h no more than +1.0 vs running_avg_local;
- (d) cost ≤ 2.0 ms per frame.
Pass = a product option `night_detector: fly_coherent`, off by default.

### Phase 7 results (`tools/fly_p7.py run`; data in `bench/fly_p7/`)

| Set | nm_fly | nm_old | running_avg_local |
|---|---|---|---|
| synthetic night frame F1 | **0.758** | 0.673 | 0.688 |
| t4_sunset frame F1 | 0.691 | 0.730 | 0.712 |
| CDnet held-out event F1 / FA/h | 0.984 / 1.2 | 0.984 / 1.2 | 0.984 / 1.2 |

Bars:
- (a) night: +0.085 vs nm_old [+0.067, …] and +0.070 vs running_avg_local [+0.049, …]: ok.
- (b) sunset: −0.021: **no**.
- (c) CDnet: equal (no switch, as expected): ok.
- (d) **2.19 ms: no**.
Verdict: **FAIL**.
- Why: during the sunset ramp the switch moves to fly_coherent while people are still well lit. There the coherence filter drops frames where people turn or stop (as in R8-D). Running the fly half on every frame, so that the switch needs no warm-up, costs 0.2 ms over budget.
- `night_detector: fly_coherent` stays in the code as an option, off by default and not in the config. The old night mode also still loses to running_avg_local on sunset (0.730 vs 0.712, inside noise). Neither is worth recommending.

## Plan phase 8: tripwire split into segments (pre-registered 2026-11-11, before any phase-8 run)

Problem: one tripwire gives one direction per crossing, so two people crossing opposite ways on the same line at the same time cancel out. fly42 cases 31 and 32 put everyone at nearly the same height (0-6 px apart), where no split along the line can separate them. Those cases are not reused.

Design: one full-height vertical line (x = 0.5), split into S equal segments. Each segment is its own coherent-Reichardt tripwire (R1 setting). S = 4 is fixed a priori. Baseline: S = 1, the same line unsplit.

Data: the R1 stream generator (two lanes, walkers enter from the frame edge). Cases one-way, two-way (two lanes, opposite directions, start within ±10 frames), flicker and dim. 12 R1 test backgrounds (seen, with other seeds). Fresh seeds 8000-8029 (claimed). The ground-truth wire is the segment that holds the walker's centre height; for S = 1 it is the whole line.

Bars, S = 4 vs S = 1:
- (a) two-way: direction correct at least +0.10, with the 95 % bootstrap over streams above 0;
- (b) one-way, flicker and dim pooled: direction correct no more than 0.02 lower (point);
- (c) spurious alerts per 100 crossings no more than 10 higher.
Real crossings (task 8.5, the R6 clips) are checked only if (a)-(c) pass.

### Phase 8 results (`tools/fly_p8.py run`; data in `bench/fly_p8/`; seeds 8000-8047, the claim was extended to 8048 before the run)

| Case | S1 direction | S4 direction | Crossings | S1 spurious/100 | S4 spurious/100 |
|---|---|---|---|---|---|
| one-way | 0.824 | 0.898 | 108 | 25.9 | 99.1 |
| two-way | 0.467 | **0.875** | 120 | 14.2 | 68.3 |
| flicker | 0.778 | 0.815 | 108 | 32.4 | 141.7 |
| dim | 0.898 | 0.926 | 108 | 25.0 | 85.2 |

Bars:
- (a) two-way Δ **+0.408** [+0.291, +0.525]: ok.
- (b) other cases 0.880 vs 0.833: ok.
- (c) spurious alerts **97.7 vs 24.1 per 100: no**.
Verdict: **FAIL**. Task 8.5 (real crossings) is not run.
- Why (c) fails: a walker is about 40 px tall, so it covers two 60 px segments. The second segment reports its own crossing, usually with the right direction. It counts as spurious, because the ground truth names only the segment holding the walker's centre. Part of (c) is this scoring rule, and part is real: in the product, each extra crossing would be one more "door →" label, though not an extra Zalo alert in gate mode.
- Next step, not run: merge same-direction crossings of neighbouring segments that overlap in time into one, then retest with fresh seeds and the same bars.

## Plan phase 9: product polish (2026-11-11)

- 9.1 README "Which detector when" table: each row cites its test and cost. "Not recommended" lists reichardt alone, night_mode and fly_hybrid without tripwires.
- 9.2 The setup page shows the same guide and the camera's current detector.
- 9.3 Health page: detection ms/frame per camera. Workers time `detector.process` and send the 5 s average with each heartbeat; the service stores `camera.<name>.ms_per_frame`. Values over 2.0 ms are marked.
- 9.4 Clip bitrate, measured, no option added. The soak run wrote about 23 MB/min for 2 cameras on one demo stream: main 1280x720 at about 1.6 Mbit/s, sub at about 0.6 Mbit/s (earlier demo measurement). Event clips are stream copies, so a bitrate cap would need re-encoding every clip on the CPU, and the camera's own bitrate setting does that for free. Not built.
- 9.5 `tools/autostart.ps1 install|status|uninstall` wraps the README Task Scheduler commands. **Not run**: installing a task changes the system, so the owner runs it.
- 9.6 `camwatch check -c config.yaml` and a startup log both list warnings for unwise combinations, each citing its finding: night_mode with camera gain; fly_hybrid without tripwires; a gate with only "both" lines; fly detectors below 200 rows; fly_stmd with a large min area; plain reichardt; high total cost; and the 30 s merge window with nuisance motion. The example config gives one warning (the merge window).
- 9.7 Tests: 136 pass (`-m "not rtsp"`). On live RTSP, 5 of 6 passed. `test_fake_event_clip_covers_window_and_plays` failed once, alongside the other live tests, and passed alone on rerun. It is timing-sensitive and was not changed.

## Plan summary (phases 0-10, 2026-11-11; `PLAN.md`)

| Phase | Fly circuit or idea | Verdict | Product |
|---|---|---|---|
| 0 | groundwork (memory cap, cache, o2o scores, seed registry) | done | research tools |
| 1 | coherence gate to split insect-merged events | FAIL (insect coherence median 0.48 ≥ cut-off 0.3) | none; mog2 already solves fan/road |
| 2 | Reichardt variants (ON/OFF, three-arm, multi-offset, adaptation) | no variant beats baseline by 0.01 | options in code, off |
| 3 | ESTMD small-target cell (`fly_stmd`) | **PASS** after an output-identical speed fix: small targets +0.21 frame F1, 0 FA/h on real CDnet | `detector: fly_stmd` (per camera) |
| 4 | LGMD looming cell, fair retest | FAIL (classic area growth AUC 1.00 vs 0.63) | none |
| 5 | wide-field (HS/VS-style) stabiliser | FAIL (running_avg_local already robust); ties phase correlation at lower cost | code only |
| 6 | flyvis distilled to CPU | FAIL at fidelity gate (r 0.687 < 0.7) | none |
| 7 | night mode with fly_coherent at night | FAIL (sunset −0.021, 2.19 ms); brightness cannot tell CDnet night from day | option in code, off |
| 8 | tripwire split into segments | FAIL on spurious alerts (two-way direction +0.41) | none |
| 9 | product polish | done | README guide, setup guide, health ms/frame, `camwatch check`, autostart script |

Default changes proposed (task 10.3): **none**. fly_stmd is better only where far small targets matter; on real CDnet frame F1 it is 0.027 lower. It stays a per-camera choice. Checks: 136 tests pass, `fly_equiv check` EQUIVALENT.

Best next steps, needing new pre-registered tests:
1. Coherence cut-off around 0.7 for the insect problem (phase 1 measured 0.48 vs 0.84).
2. Merge neighbouring same-direction segment crossings (phase 8).
3. Real far-target footage for fly_stmd.

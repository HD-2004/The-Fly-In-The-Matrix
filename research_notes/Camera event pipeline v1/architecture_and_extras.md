# Small self-hosted multi-camera (1-4 RTSP/ONVIF) event-detection pipeline: reference architectures and extras

Research date 2026-11-09. Verified = read from a fetched page this session. UNVERIFIED = author knowledge or inference, not confirmed by a fetched source. Several fetches failed (Frigate architecture/advanced pages 404, OpenCV docs 403, Zalo docs empty, PyAV page lacked av.open); those are listed as gaps.

## What process/data architecture is simplest and robust for 1-4 cameras in Python?

### Takeaway
Copy Frigate's shape at small scale: one supervised worker process per camera (decode, grayscale-diff, pre-roll ring), a single event/DB/notify process, and recording by ffmpeg stream-copy rather than re-encoding. Frigate's own docs confirm motion gating, multiprocessing, and no-re-encode segment storage; the details of per-camera process layout below are the author's design (UNVERIFIED as Frigate internals).

### Cited Findings
- Frigate "leverages multiprocessing heavily with an emphasis on realtime over processing every frame", runs object detection in separate processes, and uses a lightweight motion detector to decide where detection runs. — [Frigate GitHub README](https://github.com/blakeblackshear/frigate)
- Frigate: when motion is detected, regions of the frame are sent to the object detector (motion gates detection). — [Frigate planning setup](https://docs.frigate.video/frigate/planning_setup)
- Frigate recordings are segmented mp4 files in `YYYY-MM-DD/HH/<camera>/MM.SS.mp4` (UTC), written without re-encoding, first into a cache and moved to disk only after validation and retention matching. — [Frigate record docs](https://docs.frigate.video/configuration/record)
- Frigate pre_capture/post_capture default 5 s each, pre-capture up to 60 s; retention modes `all`, `motion` (default), `active_objects`; overlapping events share segments to avoid duplicate storage. — [Frigate record docs](https://docs.frigate.video/configuration/record)
- Frigate exports are never removed by retention; if free space falls below about one hour of recording headroom it deletes the oldest recordings regardless of retention. — [Frigate record docs](https://docs.frigate.video/configuration/record)
- Frigate tracks usage from its database, so it will not match `df`/`du`; snapshots, previews, exports and DB use space outside the recording total. — [Frigate record docs](https://docs.frigate.video/configuration/record)
- Viseron: self-hosted local-only NVR, component-based, MIT, configured via Docker plus a built-in web config editor, supports motion/object/face detection with YOLO/Darknet/TensorFlow/Coral. Details (recorder, pre-roll, config schema) were not on the repo page; docs at viseron.netlify.app not fetched. — [Viseron GitHub](https://github.com/roflcoopter/viseron)
- Frigate recommends hardware decode for multi-camera setups; 4 GB RAM basic minimum; one entry-level accelerator fits 1-6 cameras. — [Frigate planning setup](https://docs.frigate.video/frigate/planning_setup)

### Inferences
- Recommended v1 layout (author design, UNVERIFIED against any single reference):
  1. `supervisor` (parent): spawns one `camera_worker` per camera via `multiprocessing` (spawn), monitors heartbeats, restarts with exponential backoff (1 s to 60 s cap, jitter), and kills hung workers (heartbeat older than ~30 s).
  2. `camera_worker`: opens the sub-stream (low-res, e.g. 640x360, 5-10 fps) for detection and keeps a short in-memory ring buffer of encoded packets (pre-roll). A second main-stream connection (or a separate `ffmpeg -c copy -f segment` child) writes segments for recording. Separating detect and record streams follows the Frigate pattern (stream roles; the planning page did not confirm this, treat as UNVERIFIED).
  3. Worker emits small event messages (camera, start_ts, end_ts, score, snapshot path) on a `multiprocessing.Queue` with a bounded size (drop oldest on overflow) to `event_service`.
  4. `event_service`: single writer to SQLite (WAL mode), dedup/rate-limit/quiet-hours, clip finalization, notification dispatch (Zalo), retention/janitor, health alerts. A single DB writer avoids SQLite lock contention.
  5. `web` (optional v1.5): FastAPI read-only timeline/snapshot viewer bound to localhost or the Tailscale interface.
- Threads vs processes: for 1-4 cameras at sub-stream resolution, one process per camera is mostly for fault isolation (a hung ffmpeg/OpenCV read cannot freeze others) and GIL avoidance; this is a design judgment, not a sourced claim.
- Prefer ffmpeg stream-copy for recording (no CPU for encode) and use the decoded sub-stream only for detection; "adaptive quality for storage" then means choosing which stream/segments to keep, or a post-hoc transcode of kept clips, rather than live re-encode.

### Gaps
- Frigate's architecture page (docs.frigate.video/frigate/architecture) returned 404; its exact per-camera process model, shared-memory frame passing and watchdog behavior were not verified. Fetch current URL from the docs nav before citing.
- Viseron internals (recorder, pre-roll implementation, config schema) not verified.
- Scrypted, Shinobi and MotionEye were not researched (tool-call budget); "what to copy" for them is unsourced. From author memory only, UNVERIFIED: MotionEye = simple motion-daemon front-end with min-change-percent and event hooks; Shinobi = Node-based NVR with many detection plugins; Scrypted = plugin hub with prebuffer/rebroadcast. Check each repo before relying.

## Which extras give the most value for least effort (rank top 10)?

### Takeaway
Highest value/effort: pre-roll, zones/masks (including static timestamp masks), notification dedup and cooldown, a self-health heartbeat (camera offline, disk low), and a replay mode. Defer web UI, second-stage classifier and ONVIF to v2. Ranking is author judgment informed by the sourced Frigate behaviors below.

### Cited Findings
- Frigate motion masks stop false motion (timestamps, sky, treetops) from triggering detection, but masked areas can still be detected/tracked, so masks "are not for hiding an area" (not a privacy feature in Frigate). — [Frigate masks docs](https://docs.frigate.video/configuration/masks)
- Frigate zones with `required_zones` only create review items when an object's bottom center enters the zone; detection continues across the whole frame. — [Frigate masks docs](https://docs.frigate.video/configuration/masks)
- Frigate object filter masks discard a detection if the bounding box bottom-center falls inside the mask. — [Frigate masks docs](https://docs.frigate.video/configuration/masks)
- Frigate emergency-deletes oldest recordings when headroom is under about an hour, and frequent emergency cleanups signal retention set above disk capacity. — [Frigate record docs](https://docs.frigate.video/configuration/record)
- Zalo OA tokens are refreshed via `https://oauth.zaloapp.com/v4/oa/access_token` using a refresh token and the app secret (third-party integration guides; official docs not retrieved). — [n8n Zalo OA token template](https://n8n.io/workflows/8675-automated-zalo-oa-token-management-with-oauth-and-webhook-integration)

### Inferences
Ranking (value/effort), author judgment:
1. Pre-roll ring buffer (copy-mode packets or segment cache) — high value, low-medium effort; Frigate's 5 s default / 60 s max is a sensible reference.
2. Static mask (e.g. camera timestamp overlay) and polygon include-zones — high value, low effort. For a grayscale-diff detector, a mask is applied to the diff before thresholding; unlike Frigate, a true privacy mask for stored video would need burn-in at record time (v2; costs re-encode).
3. Notification dedup: per-camera cooldown (e.g. 60-120 s), merge events within a gap window, global rate cap (e.g. N per hour), quiet hours with digest. Low effort. Numbers are suggestions, UNVERIFIED.
4. Health: per-camera "last frame age" heartbeat; alert after e.g. 60 s offline and on recovery (one alert each, not repeated); disk free % alert plus retention janitor that deletes oldest clips before the disk fills. Low effort, high value (Frigate's emergency-cleanup behavior is the model).
5. Replay mode: run the same worker code on an mp4 file with deterministic timestamps (see testing section). Low effort, very high leverage for tuning thresholds.
6. Auto-calibration against noise/lighting: adaptive threshold from rolling baseline plus global-brightness-change suppression (auto-exposure, IR cut switch flicker) — medium effort, directly reduces false alarms for grayscale diff. UNVERIFIED as a pattern in the reference projects.
7. SQLite event DB + snapshot per event with thumbnails — low effort; needed for notifications with images and later UI.
8. Secrets handling: env/secret-file substitution in config, URL credential redaction in logs — low effort, security-critical.
9. Second-stage person/vehicle classifier (pretrained YOLO, ONNX/OpenVINO CPU) run only on event keyframes — medium effort, large false-alarm reduction; do in v2 behind a flag.
10. Minimal timeline web UI over Tailscale — medium effort; v2. A static HTML list of events plus mp4 links served by FastAPI is a v1.5 stopgap.
Deferred/lower: ONVIF discovery/PTZ events, MQTT/Home Assistant, multi-user auth, face recognition, hardware accelerators.

### Gaps
- Zalo official API behavior (message endpoint, image attachment, access-token lifetime, send quotas, interaction-window rules) was not retrieved: developers.zalo.me returned no content and searches returned only third-party material. Must be verified at developers.zalo.me before design; treat Zalo as an unreliable/quota-limited channel and keep a fallback (e.g. Telegram or email) as a v2 option (suggestion).
- No sourced data on Scrypted/Shinobi/MotionEye feature sets (see above).

## What are the top reliability pitfalls with RTSP in OpenCV/ffmpeg and their fixes?

### Takeaway
OpenCV's `VideoCapture` has no built-in reconnect and can block indefinitely or freeze, so wrap reads in a watchdog and restart; force TCP transport and explicit timeouts via FFmpeg options; drain/grab to avoid stale-frame lag. PyAV or an ffmpeg subprocess with piped frames gives more control.

### Cited Findings
- FFmpeg RTSP demuxer: `rtsp_transport` accepts udp/tcp/udp_multicast/http/https; `timeout` is the socket TCP I/O timeout in microseconds; `rw_timeout` (all protocols) is in microseconds; `buffer_size` is bytes. `stimeout` is not documented on this page. — [FFmpeg protocols docs](https://ffmpeg.org/ffmpeg-protocols.html)
- FFmpeg's `reconnect*` options are documented for HTTP, not RTSP. — [FFmpeg protocols docs](https://ffmpeg.org/ffmpeg-protocols.html); a mailing-list thread reports reconnect switches made no difference for RTSP — [ffmpeg-user thread](https://ffmpeg.org/pipermail/ffmpeg-user/2025-January/058971.html) (from search snippet, thread body not read)
- OpenCV (3.3.1+) accepts FFmpeg options through the `OPENCV_FFMPEG_CAPTURE_OPTIONS` environment variable as `key;value|key;value` pairs, set before creating `VideoCapture` (search-result summary; the exact separator is UNVERIFIED, commonly documented as `|`). — [OpenCV issue 11619](https://github.com/opencv/opencv/issues/11619)
- OpenCV forum reports an RTSP stream timeout of about 30 s in the FFmpeg backend. — [OpenCV forum](https://forum.opencv.org/t/opencv-rtsp-stream-timeout/20252)
- Advice from a forum thread: compare against ffmpeg/ffplay outside OpenCV to isolate latency vs camera issues. — [OpenCV forum latency thread](https://forum.opencv.org/t/latency-in-rtsp-link/18201/2)
- Frigate: TCP is the implied RTSP default; switch to UDP only for cameras lacking TCP; per-camera quirks exist (Hikvision digest auth, TP-Link VIGI needs H.264 with Smart Coding off, Reolink prefers CBR). — [Frigate camera-specific docs](https://docs.frigate.video/configuration/camera_specific)
- PyAV exposes `open_timeout` and `read_timeout` on `av.container.Container`; descriptions/units not documented on the fetched page. — [PyAV container API](https://pyav.basswood.io/docs/stable/api/container.html)

### Inferences (fixes, author knowledge, UNVERIFIED unless cited above)
- Pitfall: `cap.read()` blocks forever on silent drop. Fix: run reader in a child process, update a shared heartbeat per frame, supervisor kills/restarts if stale > N s; set `rw_timeout`/`timeout` (microseconds) via FFmpeg options so reads fail instead of hanging.
- Pitfall: UDP packet loss gives gray/smeared frames (looks like a "change" to a diff detector). Fix: `rtsp_transport=tcp`; also discard frames flagged corrupt and require N consecutive changed frames.
- Pitfall: stale-frame lag because the decoder buffer fills while processing is slow. Fix: dedicated reader thread/process that always keeps only the latest frame, or `grab()` to skip; process at a fixed low FPS from the sub-stream.
- Pitfall: reconnect storms / camera lockout from rapid retries. Fix: exponential backoff with jitter; cap parallel connects.
- Pitfall: timestamp jumps or wrong clip lengths after reconnect. Fix: stamp frames with monotonic wall-clock at receipt; end any open event on disconnect.
- Pitfall: H.264 "smart codec" / variable GOP causing long keyframe gaps hurts pre-roll starts. Fix: ensure keyframe interval 1-2 s in camera settings; start clips at the preceding keyframe.
- Pitfall: credentials in logged URLs (`rtsp://user:pass@host`). Fix: build URL at connect time from secrets, redact with regex `//[^@/]+@` in all log output and exception messages (ffmpeg stderr also echoes URLs).
- Prefer PyAV or `ffmpeg -i ... -f rawvideo pipe:` subprocess over `cv2.VideoCapture` for finer control and killable child processes (design judgment).

### Gaps
- OpenCV docs (CAP_PROP_OPEN_TIMEOUT_MSEC, CAP_PROP_READ_TIMEOUT_MSEC, CAP_PROP_BUFFERSIZE) returned 403; whether `CAP_PROP_BUFFERSIZE` affects the FFmpeg backend is unconfirmed. Verify against docs.opencv.org for the installed version.
- Exact `av.open` timeout semantics and units in PyAV not verified.
- Frigate's watchdog/restart implementation not verified (advanced config page 404).

## How to test the pipeline deterministically without live cameras?

### Takeaway
Make the frame source an injectable interface and drive it from recorded mp4 files with a simulated clock; assert on emitted events. Optionally serve files as RTSP to test the real reconnect path.

### Cited Findings
- Frigate's retention and masks behaviors (pre/post capture, motion vs all modes) provide ready acceptance criteria to mirror in tests. — [Frigate record docs](https://docs.frigate.video/configuration/record)
- No source retrieved on RTSP test servers (e.g. MediaMTX, ffmpeg `-re ... -f rtsp`); treat as UNVERIFIED author knowledge below.

### Inferences (author design, UNVERIFIED)
- `FrameSource` protocol: `read() -> (ts, ndarray) | None`; implementations `RtspSource`, `FileSource`. Detector takes timestamps from the frame, never `time.time()`, so results are reproducible.
- Replay mode CLI: `pipeline replay --config c.yaml --camera cam1 --clip sample.mp4 --speed max`; outputs events JSON; golden-file compare in CI. Pin decoder (same PyAV/ffmpeg version in Docker) and thread settings since decoding can differ slightly across builds.
- Fixture clips: short (5-20 s) 640x360 clips with labeled ground truth: empty scene, lighting change, person crossing, IR switch, noise, plus a synthetic one generated with numpy/OpenCV (moving rectangle) for exact-threshold tests.
- Unit tests: grayscale diff with synthetic frames, mask/zone geometry, dedup/cooldown/quiet-hours with injected clock, retention janitor on tmp dir, config validation (pydantic errors), log-redaction test.
- Fault-injection tests: loop a local RTSP server (MediaMTX or `ffmpeg -re -stream_loop -1 -i clip.mp4 -c copy -f rtsp rtsp://127.0.0.1:8554/x`) and kill/restart it to assert reconnect with backoff and that heartbeats trigger supervisor restart; fake Zalo endpoint via local HTTP mock to test 4xx/429/token-expired paths.
- Metric regression: record precision/recall on the labeled clip set; fail CI if worse than baseline.

### Gaps
- No verification of MediaMTX/ffmpeg RTSP test-server commands; confirm against their current docs.

## Config, DB, storage, notifications, security, remote access (cross-cutting)

### Takeaway
YAML + pydantic v2 with `${ENV}` secret substitution; SQLite WAL with one writer; Frigate-like dated directory layout; Tailscale Serve for tailnet-only remote access.

### Cited Findings
- `tailscale serve` shares a local service only within your tailnet (reverse proxy, HTTPS cert auto-provisioned); public exposure requires the separate `tailscale funnel`. Example: `tailscale serve localhost:3000`. — [Tailscale Serve docs](https://tailscale.com/kb/1242/tailscale-serve)
- Frigate camera docs show RTSP URL/auth variations (digest for newer Hikvision), reinforcing that credentials live in per-camera URLs and need handling. — [Frigate camera-specific docs](https://docs.frigate.video/configuration/camera_specific)
- Viseron configures via Docker and a web editor, MIT license. — [Viseron GitHub](https://github.com/roflcoopter/viseron)

### Inferences (author recommendations, UNVERIFIED)
- Config: pydantic `BaseSettings`/models with `extra="forbid"`, `SecretStr` for passwords, `${VAR}` expansion from env/Docker secrets, validate on startup and fail fast; `repr` never includes secrets. Per-camera: name, stream URLs (detect/record), fps, mask polygons, zones, thresholds, quiet hours, retention.
- SQLite: `PRAGMA journal_mode=WAL`, single writer process, tables `events(id, camera, start_ts, end_ts, score, clip_path, snapshot_path, notified_at, state)`, `camera_health`, `notifications`; timestamps UTC epoch. Layout: `data/clips/YYYY-MM-DD/<camera>/<HHMMSS>_<id>.mp4`, `data/snapshots/...jpg` (mirrors Frigate's dated layout).
- Notification policy: dedup by (camera, window), cooldown, hourly cap, quiet hours = queue and send digest; send low-res snapshot first, clip link later; health alerts bypass quiet hours only for storage-full.
- Time sync: run chrony/systemd-timesyncd or Windows Time on the host; store UTC; sanity-check camera clocks by comparing frame receipt time vs camera overlay (optional); never use camera time for ordering.
- Security pitfalls: default camera passwords (change on install; use a dedicated low-privilege RTSP/ONVIF user); put cameras on an isolated VLAN with no internet egress; never port-forward RTSP/ONVIF (use Tailscale/WireGuard); disable UPnP and cloud/P2P features on cameras; keep credentials out of URLs in logs, DB, notifications, and Docker image layers; bind web UI to localhost/tailnet, not 0.0.0.0; keep firmware updated.
- Docker: non-root user, read-only root fs, volumes for `/data`, secrets via env/file, healthcheck hitting the heartbeat file, `restart: unless-stopped`; use `--init`/tini to reap ffmpeg children. Logging: structured JSON (stdlib logging) with rotating files and redaction filter; metrics via a simple `/metrics` Prometheus endpoint or periodic stats log line (fps, last_frame_age, reconnects, queue depth, disk free).
- Second-stage classifier: pretrained YOLO (Ultralytics or ONNX Runtime/OpenVINO on CPU) on 1-3 keyframes per event, class filter person/vehicle/animal, confidence threshold; Frigate and Viseron both follow motion-gates-then-detector, so it fits the design. Note AGPL licensing of Ultralytics YOLO code (UNVERIFIED current terms; check) vs. permissively licensed alternatives.

### Gaps
- No sources retrieved for pydantic config patterns, SQLite WAL guidance, Docker hardening, Prometheus, or YOLO licensing; all above is author knowledge to verify during implementation.
- Zalo API specifics (see above) are the biggest unverified dependency for the notification feature.

## Priority summary (v1 vs v2)
- v1: supervised per-camera workers with backoff; TCP + timeouts + heartbeat watchdog; grayscale diff with mask/zones and brightness-change suppression; pre/post-roll via stream-copy segments; SQLite events; Zalo notify with dedup/cooldown/quiet hours; health and disk alerts with janitor; YAML+pydantic with secret redaction; replay mode and fixture tests; Docker packaging; Tailscale-only access.
- v2: YOLO second stage; web timeline UI; burned-in privacy masks; metrics endpoint; ONVIF events/discovery; fallback notification channel; adaptive storage tiers.

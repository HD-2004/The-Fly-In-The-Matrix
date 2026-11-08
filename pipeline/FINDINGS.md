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

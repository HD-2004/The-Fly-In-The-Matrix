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

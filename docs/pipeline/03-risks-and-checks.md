# Camera event pipeline v1: open risks and checks to run

The research could not settle these by reading. Each one must be tested on the real hardware or accounts, and the result written into `pipeline/FINDINGS.md`.

## Must measure on the target machine and cameras

| Item | How |
|---|---|
| Real bitrates and codec per stream | `ffprobe -show_streams` on main and sub; recompute storage (1 Mbps = 10.8 GB/day) |
| Camera GOP / keyframe interval | `ffprobe -show_frames`; `-c copy` cuts only at keyframes, so GOP must be about 2 s or less for 10 s segments and a 5 s pre-roll |
| CPU/RAM for N decoded sub streams | Run all streams for 10 minutes, record CPU per process |
| Sub stream resolution and fps available | Camera web UI / ONVIF profiles |
| H.265 to H.264 transcode cost | Time and CPU for transcoding a 30 s clip; decide CPU vs hardware encode |

## Must test on Zalo

| Item | Why it matters |
|---|---|
| Is the Bot Platform free at your volume? | Pricing page errored (HTTP 500) during research; the Terms mention future fees |
| Can the bot push to a stored `chat_id` days after the user last wrote? | Undocumented; if not, add a periodic keepalive or reconsider the channel |
| Does `sendPhoto` accept your HTTPS URL? multipart upload? size limit? | Only "image path/URL" is documented |
| Does the link open and play the clip inside Zalo's in-app browser (iOS and Android)? | No source found; needs on-device testing, with H.264 faststart |
| What is the 429 quota? | Not published; implement backoff and an hourly cap anyway |
| Shape of the `getUpdates` result (object vs list) | Docs sample is inconsistent |

Docs: https://bot.zapps.me/docs/. Do not use unofficial libraries (zca-js etc.): account-ban risk.

## Must test on Cloudflare Tunnel

| Item | Why it matters |
|---|---|
| Does Cloudflare's current terms allow serving video through the tunnel? | Research found no source on whether the CDN video restriction applies to Tunnel |
| Does HTTP Range seeking work for large mp4 through the tunnel? | Clip player depends on it |
| Do MSE/HLS live streams hold up through the tunnel (latency, stalls)? | WebRTC over a TCP/HTTP tunnel is assumed not to work (unverified) |
| Domain on Cloudflare available? | Named tunnels need one; quick tunnels are for testing only. Fallback: Tailscale Funnel |

## Unverified claims in the research (treat as hypotheses)

- Frigate algorithm constants (10-frame gate, 0.05, 0.2): read through a paraphrasing tool. Check the source.
- Retention defaults: only Frigate's pre/post-capture (5 s) and 10 s segments are documented first-hand. Synology, UniFi, Blue Iris, Hikvision and Dahua values came from search summaries, forums or manuals for other products. The merge window (30 s) is the author's suggestion.
- All suggested detector thresholds, cooldowns, hysteresis timers and the estimated CPU and storage figures.
- ffmpeg command lines and go2rtc `#video=` syntax were constructed from docs, not run.
- OpenCV version data conflicted (4.14 vs 5.0): pin only after `pip index versions`.
- Browser support for H.265 differs between caniuse and MDN; assume H.264 for shared clips.
- Licenses of FastAPI, HTMX, itsdangerous and slowapi's maintenance status were not verified.
- ultralytics (YOLO) is AGPL-3.0: relevant only if a YOLO tagger is added later.

## Missing evidence

No published false-alarm benchmark exists for these detectors on IP-camera footage (IR, rain, shadows). Collect 10-20 labeled clips from the real scenes early; they are the only valid benchmark for this project.

## Deferred (not in v1)

Fly-brain research track (flyvis, Reichardt correlator, lamina-style adaptive front-end; see the feasibility notes), YOLO person/vehicle tagging (tag, do not gate, so non-object events survive), ONVIF events and discovery, true privacy masking (burn-in at record time), camera-side quality switching, fallback notification channels, multi-user accounts.

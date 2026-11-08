# Adaptive video quality and storage optimization for IP cameras (1-4 cams, no GPU guaranteed)

Research date: 2026-11-09. Research budget was about 12 tool calls. Several vendor/spec items could not be verified from primary sources and are flagged in Gaps. Items marked [UNVERIFIED] come from my own knowledge, not a fetched source.

## Q1. Which is more reliable: reconfiguring the camera on the fly vs recording both streams and downgrading client-side? Switching latency?

### Takeaway
Client-side (always ingest main+sub, choose/downgrade in software) is the more reliable design, because it has no dependency on vendor APIs, no stream restart, and no persistence/reboot surprises. Camera-side reconfiguration saves camera uplink and avoids ingesting the main stream when idle, but a change usually restarts or disrupts the encoder/RTSP session, so it cannot guarantee a gap-free event start. Switching latency was not found in any primary source and has to be measured per camera.

### Cited Findings
- Frigate's documented pattern is two camera connections: main stream feeds `record`, sub stream feeds `detect`; the go2rtc restream copies the source without re-encoding. — [Frigate restream docs](https://docs.frigate.video/configuration/restream/)
- Vendor settings written over HTTP may not survive reboots: an IPCamTalk thread is titled "Dahuas lose custom bitrate upon reboot", and a user runs a daily script that re-applies the bitrate. — [IPCamTalk thread](https://ipcamtalk.com/goto/post?id=413869)
- Dahua exposes settings through `configManager.cgi?action=setConfig&<param>=<value>` over digest auth, and `getConfig` reads any config if the exact parameter name is known (forum-sourced; parameter names such as `Encode[0].MainFormat[0].Video.BitRate` should be checked against the Dahua HTTP API PDF). — [IPCamTalk](https://www.ipcamtalk.net/posts/1007374/), [Dahua HTTP API v1.40 PDF (third-party host)](https://data.nag.wiki/Dahua/IP_camera/DAHUA_HTTP_API_FOR_IPC%26SD-V1.40.pdf)
- Hikvision ISAPI: community example does `PUT /ISAPI/Streaming/channels/1` with an XML body and digest auth. Channel IDs follow channel*100+stream (101 = ch1 main, 102 = ch1 sub). Recommended flow is GET the channel XML (and capabilities) first, modify codec/resolution/bitrate fields, PUT the whole document back. Supported values and bitrate ranges vary by model. — [DEV Community](https://dev.to/gordinmitya/hikvision-camera-configuration-via-isapi-11oh), [Hikvision integration overview PDF](https://www.hikvision.com/content/dam/hikvision/vn/webinar/Thang3_Hikvision_Tich_Hop_He_Thong_Overview-of-3rd-Party-Integration.pdf)
- TP-Link's own guidance: video quality for Tapo is changed in the app, and "third-party integrations may result in the integration resetting the camera's quality". Whether SD-card recording follows the streaming quality is contradicted between forum answers (fixed 2K vs follows the setting). — [TP-Link KB 412496](https://community.tp-link.com/us/home/kb/detail/412496), [TP-Link forum](https://community.tp-link.com/en/home/forum/topic/771868)
- pytapo README documents only `getBasicInfo`, snapshots, SD-card download; no documented video-quality or event methods. Newer firmware may need cloud-account SPAKE2+ login (error -40211). — [pytapo](https://github.com/JurajNyiri/pytapo)
- ONVIF Media Service spec (PDF, created 2024-12-19) defines SetVideoEncoderConfiguration. I could not read its text (compressed PDF). A Jan 2026 ONVIF Media2 test spec revised the GovLength parameter of that request. — [ONVIF Media spec](https://www.onvif.org/specs/srv/media/ONVIF-Media-Service-Spec.pdf), [Media2 Configuration test spec 25.12](https://www.onvif.org/wp-content/uploads/2026/01/ONVIF_Media2_Configuration_Device_Test_Specification_25.12.pdf)

### Inferences
- Recommended architecture: client-side primary. Always ingest main (for full-res clips) and sub (for detection and low-res idle recording); the "downgrade" is a record-time or post-process choice. Optionally add camera-side reconfiguration only as a bandwidth optimization, with the camera's default profile left at "good enough" so a failed switch never loses footage.
- Camera-side switching is a race against the event: even a fast change (encoder restart, new keyframe) loses a few seconds right when the event begins. Pre-roll from an always-on main stream avoids this entirely. [Inference; latency not measured or sourced.]
- Because settings can revert (reboot, app, firmware), a camera-side design needs a reconcile loop (periodic GET and compare) like the Dahua workaround.
- Camera-side option is attractive only for: saving WAN/Wi-Fi bandwidth, cameras whose SD card or on-camera recording must be reduced, or a camera that cannot supply two simultaneous streams.

### Gaps
- No primary source on the actual latency of SetVideoEncoderConfiguration / ISAPI PUT / Dahua setConfig, or whether the RTSP session is dropped. Must be measured on the target cameras (suggest: script that changes bitrate and logs time until the next IDR with new parameters arrives).
- ONVIF spec text for ForcePersistence / reboot / active-stream behavior not read (PDF unreadable via fetch). Local copy of PDF saved by the fetch tool: C:\Users\Admin\.claude\projects\E--The-Fly-In-The-Matrix\2120f87f-f65f-4f82-8055-5f93fb245779\tool-results\webfetch-1794170075956-0o7ch0.pdf (can be extracted with a PDF reader).
- Imou open API (cloud) not researched; Tapo official local API for stream settings not found; Hikvision exact XML element names not verified from the official ISAPI PDF.

## Q2. ONVIF Python libraries: current status and gotchas

### Takeaway
`onvif-zeep-async` is the actively maintained fork (v4.3.0 released 2026-09-28, Python 3.10+, maintained by bdraco and hunterjm of the Home Assistant ecosystem). Original `python-onvif-zeep` is a separate, older line. The upstream docs do not state Media2 support.

### Cited Findings
- onvif-zeep-async latest on PyPI is 4.3.0, released September 28, 2026; requires Python 3.10+; PyPI maintainers bdraco and hunterjm. The PyPI page does not mention Media2. — [PyPI onvif-zeep-async](https://pypi.org/project/onvif-zeep-async/)
- Readthedocs lists dependencies zeep[async] >=4.1.0,<5.0.0 and httpx; the 4.0.0 changelog says "Migrate to using aiohttp". The docs and changelog disagree on the HTTP layer, so check the installed version. A 4.0.4 changelog entry fixed cameras that close the connection without a `Connection: close` header. — [readthedocs](https://python-onvif-zeep-async.readthedocs.io/en/latest/), [release listing](https://repos.ecosyste.ms/hosts/GitHub/repositories/openvideolibs%2Fpython-onvif-zeep-async/releases)
- A newer zeep-free SOAP client `onveef` exists (independent project, claims unverified). — [PyPI onveef](https://pypi.org/project/onveef/)
- go2rtc supports an `onvif` source that returns RTSP, but this is for pulling media, not for configuring encoders. — [go2rtc README](https://github.com/AlexxIT/go2rtc)

### Inferences
- Typical call sequence (from ONVIF Media v1 design, [UNVERIFIED against library docs]): `GetProfiles` -> `GetVideoEncoderConfigurationOptions(ConfigurationToken)` to learn allowed resolutions/bitrate/fps ranges -> modify the config returned by `GetVideoEncoderConfiguration` (change only the needed fields; send the full object back) -> `SetVideoEncoderConfiguration(Configuration, ForcePersistence=True/False)`.
- Gotchas worth coding around [from general experience, UNVERIFIED]: device clock skew breaks WS-Security UsernameToken auth (sync with `GetSystemDateAndTime`); many cameras reject out-of-range values with a SOAP fault; some require the profile to be unused or restart the stream; some firmware caps the number of simultaneous encoder configs; Media2 (`media2` service) is not implemented by all cameras, so fall back to Media v1.
- Because the library is async (aiohttp/httpx), run it in the same asyncio loop as the event pipeline and wrap calls with timeouts.

### Gaps
- Whether the library exposes Media2 service wrappers; verify in the repo source.
- Status of the older synchronous `python-onvif-zeep` (last release not checked).

## Q3. Concrete ffmpeg / go2rtc / MediaMTX examples for segment recording and pre-roll

### Takeaway
Use a segment-based design: record short (e.g. 10 s) stream-copy segments continuously into a rolling ring (idle tier), keep segments overlapping the event window plus pre-roll and promote them (copy/hardlink/move) to the event tier. MediaMTX and Frigate provide this natively; with plain ffmpeg use the segment muxer plus `segment_wrap` or deletion by age.

### Cited Findings
- ffmpeg segment muxer: `segment_time` (default 2 s) splits only exactly at keyframes; `segment_atclocktime=1` aligns splits to clock times (e.g. 900 s -> 12:00, 12:15...); `strftime=1` names files with strftime templates; `reset_timestamps=1` resets each segment near zero; `segment_wrap` wraps the index after a limit; `segment_list` writes flat/csv/ffconcat/m3u8 lists; `segment_format_options` can apply e.g. MP4 `faststart`. — [FFmpeg formats docs](https://ffmpeg.org/ffmpeg-formats.html)
- Rolling-buffer idea: `-c copy -f segment -segment_time 120 -segment_wrap 2` cycles files (Stack Overflow answer cited via search result). — [search result summary, SO source not fetched](https://kiwix.lema.org/stackoverflow.com_en_all_2023-11/questions/34473257/stream-mjpeg-to-file-but-keep-only-last-x-minutes)
- Viseron builds event clips by concatenating segments: `ffmpeg -f concat -safe 0 -i - -c:v copy out.mp4`. — [Viseron ffmpeg component](https://deploy-preview-526--viseron.netlify.app/components-explorer/components/ffmpeg)
- MediaMTX recording config keys: `record`, `recordPath` (with `%path %Y %m %d %H %M %S %f %z %s`), `recordFormat` (fmp4 or mpegts), `recordPartDuration`, `recordMaxPartSize`, `recordSegmentDuration`, `recordDeleteAfter` (0s disables), `runOnRecordSegmentComplete` hook. Doc example:
  `pathDefaults: record: yes; recordPath: ./recordings/%path/%Y-%m-%d_%H-%M-%S-%f_%z; recordFormat: fmp4; recordPartDuration: 1s; recordMaxPartSize: 50M; recordSegmentDuration: 1h; recordDeleteAfter: 1d`. — [MediaMTX record docs](https://mediamtx.org/docs/features/record)
- go2rtc has no native recording; it offers RTSP server on 8554, `ffmpeg:` and `exec:` sources, MP4 output suited to external recorders. — [go2rtc README](https://github.com/AlexxIT/go2rtc)
- Frigate: records in 10-second segments; `pre_capture`/`post_capture` default 5 s each, pre_capture max 60 s; modes `all`, `motion` (default), `active_objects`; separate `continuous.days`, `motion.days`, `alerts.retain.days`, `detections.retain.days` (decimals allowed). Example tiers: continuous 3 d, motion 7 d, alerts/detections 30 d. Frigate deletes oldest recordings regardless of retention if under about 1 h headroom. — [Frigate record docs](https://docs.frigate.video/configuration/record/)

### Example commands (my construction from the options above; test before relying; "-c copy" cuts only at keyframes, so set camera GOP to about 1-2 s)

1. Always-on stream-copy segment recorder (main stream, 10 s segments, one folder per hour):
```
ffmpeg -hide_banner -rtsp_transport tcp -i rtsp://127.0.0.1:8554/cam1_main \
  -map 0:v -c copy -an -f segment -segment_time 10 -segment_atclocktime 1 \
  -reset_timestamps 1 -strftime 1 -segment_format mp4 \
  -segment_format_options movflags=+faststart \
  "ring/cam1/%Y%m%d_%H%M%S.mp4"
```
   (Caveat [UNVERIFIED]: the segment muxer's mp4 output with `faststart` is shown in the FFmpeg docs; a crash can leave the in-progress file unplayable, so fragmented MP4 `movflags=+frag_keyframe+empty_moov` or MPEG-TS is safer. MediaMTX fMP4 parts avoid this.)

2. Pre-roll promotion (pseudocode logic): on event at time T, select ring segments with start in [T - pre_roll - seg_len, T + post_roll], copy them to `events/cam1/<event_id>/`; then optionally merge with `ffmpeg -f concat -safe 0 -i list.txt -c copy event.mp4`. Segment length bounds accuracy (Frigate states actual pre-capture can be slightly longer or shorter than configured).

3. Re-encode idle footage to low res / higher CRF / lower fps (nightly job, CPU x265/x264):
```
ffmpeg -i in.mp4 -vf "scale=-2:720,fps=5" -c:v libx265 -preset medium -crf 30 -tag:v hvc1 -an out_lowres.mp4
```
   For time-lapse: `-vf "setpts=PTS/30,fps=15"` (30x speed-up; drop frames via `-an`). Parameter values are my choices, not sourced.

4. go2rtc ingest of both streams and a transcoded copy (only if camera lacks sub stream):
```
streams:
  cam1_main: rtsp://user:pass@CAM/Streaming/Channels/101
  cam1_sub:  rtsp://user:pass@CAM/Streaming/Channels/102
  cam1_low:  ffmpeg:cam1_main#video=h264#...
```
   The go2rtc README fetched does not document `#video=` / `#hardware` parameters (they are in the project wiki, not verified here); check the wiki before use. Hikvision channel URL form (101/102) is from the Hikvision doc above.

5. MediaMTX: per-path recording of main with `recordDeleteAfter` for the full-res tier and a second path recording the sub stream with a longer `recordDeleteAfter` (e.g. 720h) for the idle low-res tier; use `runOnRecordSegmentComplete` to call the event/tier script. Config keys from MediaMTX docs above. MediaMTX has no built-in event-triggered pre-roll [UNVERIFIED; docs fetched show only continuous recording], so promotion logic must be external.

### Inferences
- Two cheap tier designs without GPU: (a) record sub stream continuously (about 0.3-1 Mbps), record main stream continuously into a short ring (e.g. 1-3 h) and promote on event; (b) record main continuously 3 days and run a nightly CPU re-encode to 720p/5 fps/CRF 30 H.265. Option (a) needs almost no CPU.
- Frigate already implements most of this (pre/post capture, tiered retention, restream). Per the "audit before building" rule, evaluating Frigate or reusing its approach is cheaper than a custom pipeline; the custom pipeline is justified only if the project needs its own event logic.
- Hysteresis/cooldown design (my recommendation): enter ACTIVE on event; remain ACTIVE for post_roll (e.g. 15-30 s) after the last event; extend the window on each new event (debounce); enter IDLE only after an idle timeout (e.g. 10-15 min of no events); minimum dwell time in each state (e.g. 60 s) to prevent flapping; for camera-side switching add a longer lower-direction delay than the upward direction (up instantly, down slowly).

### Gaps
- Exact go2rtc `#video`/`#hardware` syntax not verified (README fetch didn't cover it); verify at the go2rtc wiki.
- No official MediaMTX statement on pre-roll found.
- Frigate version-specific behavior (e.g. a GitHub discussion about retention regression in 0.16) not examined: https://github.com/blakeblackshear/frigate/discussions/19877

## Q4. Storage estimates per camera (4K / 1080p / 720p, H.264 vs H.265)

### Takeaway
Storage is linear in bitrate: 1 Mbps = 10.8 GB/day (decimal GB). Typical bitrates are my estimates (no primary source fetched); H.265 is commonly assumed to save about 30-50% vs H.264 at equal quality. Sourced facts about retention are in Q3.

### Cited Findings
- Frigate: Recordings total in its Storage page comes from its database, not a disk scan, and does not match `df`; snapshots, previews, exports, DB also use disk. — [Frigate record docs](https://docs.frigate.video/configuration/record/)
- Hikvision example: one PTZ model lists video bit rate 32 kbps to 16384 kbps (model-specific). — [Hikvision product page](https://www.hikvision.com/pl/products/IP-Products/PTZ-Cameras/Pro-Series/ds-2de7225iw-ae-s5-/)

### Inferences (computed; bitrates are assumptions [UNVERIFIED])
Formula: GB/day = Mbps x 86400 / 8 / 1000 = Mbps x 10.8. Per camera, continuous 24 h:

| Profile | Assumed bitrate | GB/day | GB for 30 days |
|---|---|---|---|
| 4K H.264, 8-16 Mbps | 12 Mbps | 130 | 3,890 |
| 4K H.265, 4-10 Mbps | 7 Mbps | 76 | 2,270 |
| 1080p H.264, 2-6 Mbps | 4 Mbps | 43 | 1,300 |
| 1080p H.265, 1-3 Mbps | 2 Mbps | 22 | 650 |
| 720p H.264, 1-2 Mbps | 1.5 Mbps | 16 | 490 |
| 720p H.265, 0.5-1 Mbps | 0.8 Mbps | 8.6 | 260 |
| Idle low (480p/5 fps H.265) | 0.25 Mbps | 2.7 | 81 |

Example tier budget for one 4K H.265 camera (7 Mbps main, 0.5 Mbps sub): event clips 3 days at, say, 2 h/day of activity = 3 x 2 x 3.15 GB/h = about 19 GB; idle low-res 30 days at 0.25-0.5 Mbps = 81-162 GB; total roughly 100-180 GB versus 2.3 TB for continuous 4K 30 days. For four cameras multiply (about 0.4-0.7 TB vs 9 TB). Event hours/day is an assumption.

Also: VBR (CBR vs VBR) cameras produce far lower average rates in static scenes, so actual idle bitrate with VBR can already be 20-50% of the peak [UNVERIFIED]; set max bitrate, not just target, when changing camera settings.

### Gaps
- No sourced real-world bitrates per resolution/codec; measure with `ffprobe` on the actual cameras (`ffprobe -show_entries format=bit_rate`), then recompute.
- H.265 savings figure not backed by a fetched source; Windows/no-GPU CPU cost of x265 re-encode not benchmarked (a 4K x265 medium re-encode on CPU is likely slower than real time on modest hardware [UNVERIFIED]; prefer 1080p/720p downscale or `-preset fast`/x264 for idle re-encode).

# Event detection on RTSP camera streams via grayscale pixel change (no training)

Research date: 2026-11-09. Budget-limited pass (~16 tool calls). Items without a link are flagged as inference or gap.

## 1. What is the simplest robust algorithm for "any event = grayscale pixels changed", and what are its failure modes?

### Takeaway
The simplest robust recipe is the one Frigate ships: downscale to grayscale, blur, absdiff against a slowly updated running-average background, threshold, dilate, then take contours above a minimum area. Add lightning/global-change suppression, a mask for known noisy regions, and event hysteresis (min consecutive frames, cooldown, pre-roll). It is cheap and needs no training, but it cannot tell lighting change, shadows, wind or insects from real events.

### Cited Findings
- Frigate's "improved motion" detector pipeline (read from source):
  - The frame is resized to a motion frame of `frame_height` rows (default 100) using `INTER_NEAREST` by default.
  - Optional contrast stretching uses the 4th/96th percentiles averaged over the last 50 frames.
  - Masked pixels are zeroed.
  - A Gaussian blur is applied with sigma=1 and radius `blur_radius` (default 1).
  - `cv2.absdiff` is taken against the running-average background.
  - `cv2.threshold` is applied at `config.threshold`, then one dilate pass.
  - `RETR_EXTERNAL` contours are kept if area > `contour_area`.
  - `pct_motion` = total contour area / motion-frame area. — [improved_motion.py](https://raw.githubusercontent.com/blakeblackshear/frigate/master/frigate/motion/improved_motion.py) (fetched via summarizer; not read verbatim)
- Frigate's background update is `cv2.accumulateWeighted(frame, avg, frame_alpha)`:
  - Averaging only starts after 10 consecutive frames with motion boxes, so brief motion does not pollute the background.
  - During "calibrating" the rate is a fixed 0.2. — [improved_motion.py](https://raw.githubusercontent.com/blakeblackshear/frigate/master/frigate/motion/improved_motion.py)
- Frigate lightning/IR handling:
  - If pct_motion > `lightning_threshold` the detector enters calibrating mode. Motion boxes are still returned and recording continues.
  - Calibration ends when pct_motion < 0.05 and there are at most 4 boxes.
  - `skip_motion_threshold`, if set, returns no boxes for frames whose changed fraction exceeds it. — [improved_motion.py](https://raw.githubusercontent.com/blakeblackshear/frigate/master/frigate/motion/improved_motion.py), [Frigate motion docs](https://docs.frigate.video/configuration/motion_detection/)
- Frigate docs: large changes such as PTZ moves or IR/colour switches pause object detection. Raising `lightning_threshold` makes those changes count as valid motion. It does not stop motion recordings. — [Frigate motion detection](https://docs.frigate.video/configuration/motion_detection/)
- Frigate docs advise masking regions with regular non-object motion (timestamps, wind-blown branches). Masks should not be used to hide areas where detection is wanted. — [Frigate motion detection](https://docs.frigate.video/configuration/motion_detection/)
- Motion (project) defaults:
  - `noise_level` 32 with `noise_tune` on (auto-adjusts noise threshold).
  - `threshold` 1500 changed pixels, with `threshold_tune` off.
  - `despeckle_filter` undefined; docs suggest `EedDl`.
  - `smart_mask_speed` 0 (disabled, start at 5), a self-learning mask for frequently moving areas.
  - `lightswitch_percent` 0 (disabled) and `lightswitch_frames` 5.
  - `minimum_motion_frames` 1 (docs recommend 1-5).
  - `event_gap` 60 s, `pre_capture` 0 (recommend 0-5), `post_capture` 0, `movie_max_time` 120 s, `framerate` 15.
  - `mask_file` is a PGM where white means detect, black means ignore and grey lowers sensitivity.
  - Source: [Motion config](https://motion-project.github.io/motion_config.html). The page was truncated in my fetch. Only the sections quoted here were read.
- OpenCV MOG2 and KNN:
  - MOG2 `varThreshold` defaults to 16 (squared Mahalanobis distance). `detectShadows` defaults to true and slows it slightly.
  - Shadows are marked 127 in the mask, so threshold at 255 to drop shadow pixels.
  - KNN `dist2Threshold` defaults to 400.0, with the same `detectShadows` flag.
  - Source: [OpenCV video_motion docs (4.x)](https://docs.opencv.org/4.x/de/de1/group__video__motion.html) via search snippet. Default values for `history` were not confirmed in this pass.
- Field reports are qualitative only. Shadows and clouds are common triggers for motion-based systems, and camera-built-in motion often gives many false positives. — [HA community thread](https://community.home-assistant.io/t/my-opinion-zoneminder-vs-motioneye-vs-shinobi/316831), [search aggregate, not a benchmark]

### Inferences
- Known failure modes (engineering reasoning, not individually sourced):
  - **Global light change** (clouds, lights on/off) changes most pixels at once. Handle with a changed-fraction gate (Frigate `lightning_threshold`, Motion `lightswitch_percent`).
  - **IR cut-filter switch** causes a full-frame change and a different noise profile. Treat it as a global change, re-seed the background, and allow a cool-down.
  - **Auto-exposure / AGC pumping** produces a slow or global brightness shift. Frigate's contrast stretch and running average partly absorb it, and normalizing frame mean brightness before differencing is a cheap addition.
  - **Compression artifacts** (I-frame pulses, macroblock shimmer) show as speckle. Blur, a threshold well above noise, and dilate or despeckle handle them. Periodic GOP-aligned bursts are a signature to look for in logs.
  - **Wind, rain, insects near the lens (IR-lit spiders/moths at night)** give small, fast, repetitive blobs. Use a minimum area, a minimum number of consecutive frames, masks, and optionally the second-stage person filter.
  - **Slow-moving or stationary objects** get absorbed into the background (ghosting after departure). The running average with low alpha trades this off against drift.
  - **Very small or distant objects** fall below `contour_area` after downscaling to 100 rows, which is aggressive for a 640x360 substream.
- A Frigate-style design is the best zero-training baseline. It is simple and purpose-built for security cameras, and its lightning/IR handling is explicit.

### Gaps
- No peer-reviewed or reproducible benchmark of false-alarm rates for these methods on IP camera footage was found.
- I did not read the Frigate source directly. The summary came from a fetch tool that paraphrases, so constants like 10 frames, 0.05, 4 boxes and 0.2 should be re-checked against the file.

## 2. Parameters and defaults used by Frigate and Motion

### Takeaway
Frigate defaults: threshold 30, contour_area 10, lightning_threshold 0.8, frame_alpha 0.01, frame_height 100, improve_contrast true, detect fps 5. Motion defaults are pixel-count based (threshold 1500, noise_level 32).

### Cited Findings
- Frigate `motion:` defaults — `threshold` 30 (1-255), `lightning_threshold` 0.8, `skip_motion_threshold` None, `improve_contrast` True, `contour_area` 10, `delta_alpha` 0.2, `frame_alpha` 0.01, `frame_height` 100. — [Frigate full reference](https://docs.frigate.video/configuration/advanced/reference)
  - The page is inconsistent on `enabled` (comment says default True, example shows False).
- Frigate `detect.fps` default 5; recommended to reduce camera FPS where possible. `record` pre_capture and post_capture default 5 s each for alerts and detections. — [Frigate full reference](https://docs.frigate.video/configuration/advanced/reference)
- Frigate tuning guidance:
  - Raise `threshold` until only visibly moving things produce boxes.
  - Contour area rule of thumb: 10 high sensitivity, 30 medium, 50 low.
  - Try disabling `improve_contrast` if threshold and contour area cannot be balanced.
  - Use day/night profiles via automation.
  - Overly sensitive settings raise CPU use and false positives.
  - A Motion Tuner UI exists.
  - Source: [Frigate motion detection](https://docs.frigate.video/configuration/motion_detection/)
- Motion defaults: see section 1 (noise_level 32, threshold 1500, event_gap 60, minimum_motion_frames 1, pre_capture 0, lightswitch_frames 5, framerate 15). — [Motion config](https://motion-project.github.io/motion_config.html)
- Frigate frame-diff step uses a very small frame (`frame_height` 100 rows), so area units in `contour_area` are pixels of that tiny frame. — [improved_motion.py](https://raw.githubusercontent.com/blakeblackshear/frigate/master/frigate/motion/improved_motion.py)

### Inferences
- Suggested starting values for a 640x360 gray substream (engineering inference, untested): keep the Frigate-like 100-180 row analysis size, blur 5x5 (or sigma 1 on the small frame), threshold 25-30, contour/blob area about 0.1-0.3% of frame, alpha 0.01-0.05, min 2-3 consecutive motion frames, cooldown 10-30 s, pre-roll 3-5 s from a ring buffer, global-change gate at 0.5-0.8 of the frame.

### Gaps
- Motion's `lightswitch`, `smart_mask`, `despeckle` behaviour was read only from the config page. No independent evaluation was found.
- The Frigate docs state units only loosely for `contour_area`.

## 3. CPU and RAM for 4 streams without a GPU

### Takeaway
I found no sourced per-stream CPU benchmark for the motion step. The main cost is decoding the H.264/H.265 substream, not the grayscale diff. The YOLO second stage is the expensive part on CPU.

### Cited Findings
- Frigate uses the CPU for motion detection, then sends only motion frames to the detector. Higher resolution and frame rate mean more decode work, so set them sensibly on the camera. Substreams are recommended. — [Frigate hardware](https://docs.frigate.video/frigate/hardware/)
- Frigate hardware page: the Beelink EQ13 (Intel N100) is the author's current favourite for several 1080p cameras with low-to-medium activity. Any Intel CPU with AVX and AVX2 running Debian should be fine. The page gives no CPU-only inference times or RAM guidance. — [Frigate hardware](https://docs.frigate.video/frigate/hardware/)
- YOLO26n (Ultralytics): CPU ONNX 38.9 +/- 0.7 ms at 640 px, 40.9 mAP50-95, 2.4M params, 5.5B FLOPs. The CPU model is not named in the table; the text cites an Intel Xeon @ 2.00 GHz. — [Ultralytics YOLO26](https://docs.ultralytics.com/models/yolo26/)
- A third-party Raspberry Pi 5 study measured YOLO26n ONNX at 133.2 ms per image (7.51 FPS). It found gains over YOLO11n much smaller than Ultralytics' claimed 43%. — [arXiv 2607.09835](https://arxiv.org/pdf/2607.09835)

### Inferences
- Unverified estimates: a 640x360 gray absdiff pipeline at 5 fps costs well under 1% of a core per stream. Decode of a 640x360 H.264 substream in software is typically a few percent of a core, so 4 streams plausibly fit in about 10-25% of one modern core plus tens of MB of RAM per stream. Measure on the target machine.
- A 38.9 ms YOLO26n call is about 26 fps at best on one stream. With a motion-gated trigger (a few inferences per second total), 4 cameras on a modest CPU look feasible. Always-on inference on all frames would not be.

### Gaps
- No published numbers for OpenCV absdiff/MOG2/KNN/Farneback timings at 640x360 were found in this pass. Farneback is known to be much heavier than frame differencing, but I have no source and no figure.
- No sourced RAM figures.

## 4. Comparison of approaches

### Takeaway
For "any event" detection with zero training, a tuned running-average background plus Frigate-style lightning gating beats raw frame differencing, and is simpler and more predictable than MOG2/KNN. Optical flow adds cost with little benefit for presence detection.

### Cited Findings
- MOG2/KNN have a built-in shadow class (value 127) that must be thresholded out. — [OpenCV docs](https://docs.opencv.org/4.x/de/de1/group__video__motion.html)
- Frigate (running-average background, per above) and Motion (pixel-count threshold with noise tuning, masks, smart mask) are the two reference implementations of the simple approach. See sections 1-2.
- ZoneMinder, Shinobi and Scrypted: community posts say Scrypted can rely on camera-side motion (low resource use). ZoneMinder is described as traditional blob motion detection. Shinobi needs motion tuning and its object detection is user-configured. Frigate is described as stronger for consistent detection. No measured false-alarm rates. — [HA forum](https://community.home-assistant.io/t/my-opinion-zoneminder-vs-motioneye-vs-shinobi/316831), [selfhosting.sh](https://dev.to/selfhostingsh/frigate-vs-zoneminder-35ji) (opinion sources)
- Viseron docs page I fetched has no detail on its motion components. — [Viseron docs](https://viseron.netlify.app/docs/components/background_subtractor/)

### Inferences
- Ranking for v1 (judgment, not benchmarked):
  1. Running-average background plus global-change gate (Frigate-style).
  2. Frame differencing (n vs n-k): cheapest, but it only sees edges of moving things and misses slow or stopped objects.
  3. MOG2/KNN: adaptive, but with more parameters and shadow handling. It helps for flickering or repetitive backgrounds.
  4. Farneback: dense flow is heavy and noisy under compression artifacts. It is useful only to separate direction or coherent motion, for instance to reject rain or foliage.
- Adopting Frigate or Motion wholesale is faster than writing it, but they bring recording and UI. A custom OpenCV script suits a custom pipeline.

### Gaps
- I did not read primary docs for ZoneMinder, Shinobi, Scrypted, Viseron or MotionEye beyond the above.
- No head-to-head accuracy study was found.

## 5. Python libraries and versions

### Takeaway
Version data conflicts for OpenCV. Check with `pip index versions` before pinning.

### Cited Findings
- opencv-python-headless on PyPI: page lists 5.0.0.93 (Jul 2, 2026) as latest release but also lists 4.14.0.94 dated Jul 28, 2026, so the page is internally inconsistent. Wheels are `cp37-abi3`. Only one OpenCV variant should be installed per environment. — [PyPI opencv-python-headless](https://pypi.org/project/opencv-python-headless/)
- Another search result reports opencv-python 4.13.0.92 (Feb 2026) on older mirrors, and 5.0.0.93 on a CERN mirror. — [pepy.tech](https://pepy.tech/projects/opencv-python), [CERN mirror](https://simple-repository.app.cern.ch/project/opencv_python)
- PyAV (`av`) 19.0.2 released 2026-10-21, requires Python >=3.12, BSD-3-Clause; bundled FFmpeg version not clear from the page (mentions 9.x and 8.x). — [PyPI av](https://pypi.org/project/av/)
- ultralytics 8.4.208 released 2026-11-08, AGPL-3.0, Python >=3.8. — [PyPI ultralytics](https://pypi.org/project/ultralytics/)
- Frigate recent releases: 0.17.x (0.17.2 maintenance); a 0.18.0 release exists with a Motion Search feature. — [GitHub v0.17.0](https://github.com/blakeblackshear/frigate/releases/tag/v0.17.0), [newreleases v0.18.0](https://newreleases.io/project/github/blakeblackshear/frigate/release/v0.18.0)

### Inferences
- Reasonable v1 stack: ffmpeg subprocess or PyAV for RTSP decode (low-res substream, TCP transport), `opencv-python-headless` for processing, numpy. Use a ring buffer of encoded or small frames for pre-roll. Note the AGPL licence if shipping `ultralytics`.

### Gaps
- Not checked: the numpy version compatible with each OpenCV build, ffmpeg release version, ONVIF libraries.
- PyAV's RTSP reliability on cameras was not researched.

## 6. Is a pretrained YOLO/person filter worth it as a second stage?

### Takeaway
Probably yes, if false alarms from foliage, shadows, rain or insects matter. Run it only on motion-triggered frames, so the cost is small. I found no measured evidence of the false-alarm reduction, only cost data.

### Cited Findings
- Frigate's architecture is exactly this: CPU motion detection first, then object detection only on frames with motion. — [Frigate hardware](https://docs.frigate.video/frigate/hardware/)
- Forum users say object detection is preferred over motion alone because of shadows, and that cameras' built-in motion produces many false positives. — [HA forum](https://community.home-assistant.io/t/my-opinion-zoneminder-vs-motioneye-vs-shinobi/316831)
- YOLO26n CPU cost: 38.9 ms (Ultralytics, 640 px, Xeon) versus 133.2 ms (Raspberry Pi 5). — see section 3 sources.

### Inferences
- Pretrained COCO classes cover person, car, cat, dog and so on. The second stage would drop events with no person/vehicle/animal, but it would also drop wanted non-object events (a door opened, light on). Make it a tag or filter, not the only trigger, if "any event" must be preserved.
- Small or distant objects at 640x360 can be missed, so consider running it on the full-resolution crop around the motion box.
- AGPL licensing of ultralytics matters. Alternatives with permissive licences exist but I did not verify them.

### Gaps
- No measured precision/recall for a YOLO second stage over motion triggers on night/IR footage.
- Licence alternatives (e.g. other pretrained detectors) not researched.

## Source quality notes
- Frigate and Motion docs are primary. Some fetched through a summarizing tool, so numbers should be spot-checked against the pages.
- PyPI pages gave inconsistent version information; do not pin from these notes.
- Forum/listicle sources are opinion, flagged as such.

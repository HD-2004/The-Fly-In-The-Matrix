# NVR/VMS pre/post-record, segment and retention defaults (1-4 camera installs)

Research date: 2026-11-09. Many vendor KB/manual pages were unreachable (403/404/redirect stubs) or give no defaults; those are flagged as gaps rather than filled from memory. Only ~half the requested systems yielded a hard default.

## What are the vendor defaults for pre-record and post-record (exact seconds, doc URLs)?

### Takeaway
Only Frigate (5 s / 5 s, pre max 60 s) has a clearly documented default pair. Synology documents a 5-300 s range (5 s baseline). Hikvision and Dahua NVR manuals describe the settings but I could not verify NVR defaults. UniFi Protect, Blue Iris, Scrypted and Shinobi defaults are unverified.

### Cited Findings
- Frigate: pre_capture and post_capture default to 5 seconds each, applied per review category (alerts, detections). Max pre_capture is 60 s. — [Frigate record docs](https://docs.frigate.video/configuration/record/)
- Frigate writes recordings in 10-second chunks, so pre-capture precision depends on segment boundaries. — [Frigate record docs](https://docs.frigate.video/configuration/record/)
- Synology Surveillance Station: pre- and post-recording each configurable 5-300 s; the 300 s setting is limited to models with 4 GB or more memory; settings above 10 s may affect performance (memory use); camera-count capacity baseline assumes 5 s pre-recording and longer values reduce the supported camera count. — [Synology Surveillance Station spec / KB (via search summary)](https://www.synology.com/en-global/knowledgebase/Surveillance/help/SurveillanceStation/recording_settings_recording); [software spec](https://www.synology.com/en-us/dsm/software_spec/surveillance_station). The KB page itself returned an empty stub when fetched, so the exact default pre/post value was not confirmed.
- Hikvision: pre-record = time recorded before the scheduled time/event (example in manual: 5 s pre-record, alarm at 10:00 -> recording starts 9:59:55); post-record = recording continues after event end (example: 5 s). No range or default stated on this page. — [Hikvision doc](https://enpinfo.hikvision.com/hkwsen/unzip/20230410194813_20373_doc/GUID-8BBD3EFF-36AD-4195-B746-EBE17FFFAAE3.html)
- Hikvision: settings live at Storage > Schedule > Advanced and apply only to event recording. — [Hikvision support](https://supportusa.hikvision.com/support/solutions/articles/17000130570-where-can-i-go-to-modify-the-pre-and-post-record-time-)
- Hikvision anecdote: one DS-7604NI-K1 reportedly had a 30 s minimum post-record while other NVRs allowed 5 s (forum, anecdotal). — [use-ip forum](https://forum.use-ip.co.uk/forum/goto/post?id=25460) (surfaced via search; not fetched)
- Dahua NVR4108-P quick start: pre-record 1-30 s depending on bit stream. A Dahua XVR (different product line) manual gives post-record 0-300 s, default 10 s. — [NVR4108-P manual](https://manualshive.com/en/manual/dahua/nvr4108-p/3832342?page=16); [Dahua 960H/XVR manual](https://manualmachine.com/dahua/960h/19612936-user-manual) (search-summary only, not fetched)
- Dahua users report pre-record is ignored when continuous recording is also scheduled; it works with alarm/motion/IVS only. — [ipcamtalk](https://www.ipcamtalk.com/threads/pre-record-not-working.74155) (forum, anecdotal)
- Blue Iris: pre-trigger buffer is on the Record tab (applies to triggered recording only); post-trigger is the "break time" on the Trigger tab; older posts say the pre-trigger buffer is set in frames (e.g. 24 frames = 3 s at 8 fps) and interacts with I-frame interval. Forum users cite 5 s pre and 10 s post. No official default found. — [ipcamtalk](https://ipcamtalk.com/goto/post?id=192806), [Blue Iris forum](https://blueirissoftware.com/forum/viewtopic.php?p=13597)
- ZoneMinder: Pre/Post Event Image Count are frame counts; docs suggest FPS as a reasonable starting point (about 1 s). Docs state "no specific default values" apply to the Buffers tab. Only explicit default: Alarm Frame Count = 1. — [ZoneMinder Buffers docs](https://zoneminder.readthedocs.io/en/latest/userguide/definemonitor/definemonitor_buffers.html)
- ZoneMinder: pre-event buffer should not exceed half of the ring buffer (Image Buffer Size). Forum configs seen: pre 10/post 10, and pre 30/post 60 frames. — [ZoneMinder forum](https://forums.zoneminder.com/viewtopic.php?p=52673) (search snippet only)
- Scrypted NVR: page says it records 24/7; no pre/post or retention info on the overview page. — [Scrypted docs](https://docs.scrypted.app/scrypted-nvr/)

### Inferences
- Across systems that document anything, 5 s is the common baseline for both pre and post (Frigate default, Synology minimum/baseline, Hikvision manual examples).
- Hikvision/Dahua rows in a comparison table must say "range per model; default not verified".

### Gaps
- UniFi Protect pre/post buffer values: the Ubiquiti help pages (help.ui.com/hc/en-us/articles/27723320017815, 29393161732119) returned 403; a search summary says motion settings include pre-event and post-event buffers but gave no numbers. Unverified.
- Blue Iris official help PDF defaults, Shinobi defaults (no Shinobi docs found), Synology exact default, Hikvision/Dahua NVR defaults: not found.
- Genetec/Milestone pre/post buffer defaults: not fetched.

## What max pre-record is practical given camera keyframe interval (GOP)? and how do systems merge repeated triggers?

### Takeaway
No source gave a GOP formula directly. The documented evidence: pre-record is bounded by memory (Synology) or buffer/segment structure (Frigate 10 s chunks, ZoneMinder ring buffer), and Blue Iris posts tie it to I-frames. Merging is done by post-record/break-time timers that restart on each trigger (documented for Blue Iris/Hikvision semantics only loosely).

### Cited Findings
- Frigate max pre_capture 60 s; recordings are 10 s chunks. — [Frigate record docs](https://docs.frigate.video/configuration/record/)
- Synology: >10 s pre/post uses more memory and reduces camera capacity. — [Synology KB](https://www.synology.com/en-global/knowledgebase/Surveillance/help/SurveillanceStation/recording_settings_recording) (via search summary)
- Blue Iris: post-trigger is "break time" after last triggering event (user uses +10 s after last trigger); Timers can end a trigger if not retriggered (user suggests 180 s) and cap max trigger duration (user suggests 1800 s). Forum-sourced, not defaults. — [ipcamtalk](https://ipcamtalk.com/goto/post?id=382694) (search snippet)
- Blue Iris older posts: pre-trigger depends on frame rate and I-frame interval. — [ipcamtalk](https://ipcamtalk.com/goto/post?id=192806)
- ZoneMinder: pre-event is a true ring buffer (must be <= half of Image Buffer Size); post-event is a count applied to captured frames. — [ZoneMinder docs](https://zoneminder.readthedocs.io/en/latest/userguide/definemonitor/definemonitor_buffers.html)

### Inferences
- Because decoding must start at a keyframe, the effective pre-roll is quantized to GOP: a 2 s GOP means actual pre-roll can exceed the target by up to ~2 s (inference, not sourced). Practical ceiling is therefore the ring length, not the GOP; keep GOP <= pre-roll.
- All reviewed designs implement "merge" as a post-roll timer that resets on each new trigger (inference from Blue Iris break-time and Frigate's post_capture semantics; Frigate's exact event-merge mechanism was not confirmed).

### Gaps
- No vendor doc found explaining GOP limits on pre-record or explicit event-merge/cooldown rules (Frigate, UniFi, Hikvision).

## Retention modes, typical days, storage-full behaviour

### Takeaway
Frigate retains by mode (all/motion/active_objects) and deletes oldest when under ~1 h of space remains. Milestone defaults to 7 days. Ubiquiti offers Auto or custom 7 days-3 years. 30-day is an industry convention, not a legal requirement.

### Cited Findings
- Frigate retain.mode options: all, motion (default), active_objects; continuous recording is disabled by default; retention values may be decimals (e.g. 0.5 days); when recording and tracked-object retention both match, the larger wins; docs give no default day values. — [Frigate record docs](https://docs.frigate.video/configuration/record/)
- Frigate storage-full: when less than roughly one hour of recording space remains (estimated from bitrate) it deletes oldest recordings, ignoring retention settings. — [Frigate record docs](https://docs.frigate.video/configuration/record/)
- A search result displayed a Frigate "default: 10" retain value from an old mirror of record.md; not verified or tied to a specific key. — [mirror](https://git.laurivan.com/Mirrors/blakeblackshear.frigate/src/commit/e3e03ec12fd85732b2a55c72b0a8672cc10107d2/docs/docs/configuration/record.md) (fetch failed, HTTP 522)
- Milestone XProtect (Web Client doc, 2020 R3): "By default, the retention time is seven days." — [Milestone](https://doc.milestonesys.com/2020R3/en-US/standard_features/sf_webc/webc_recordingsretention.htm)
- Hikvision "Expired Time": file deleted when deadline reached; 0 = never auto-deleted; actual retention depends on HDD capacity. — [Hikvision doc](https://enpinfo.hikvision.com/hkwsen/unzip/20230410194813_20373_doc/GUID-8BBD3EFF-36AD-4195-B746-EBE17FFFAAE3.html)
- Synology: "Keep the files within (days)" deletes older recordings; with a size limit set, rotation triggers when either threshold is exceeded. — [Synology KB (search summary)](https://www.synology.com/en-global/knowledgebase/Surveillance/help/SurveillanceStation/recording_settings_recording)
- UniFi Protect: Auto (delete oldest when full), Custom fixed windows from 7 days up to 3 years, and Enhanced retention (full resolution for a period, then low quality, then deleted). — [Ubiquiti help](https://help.ui.com/hc/en-us/articles/27723320017815) (search summary; page returned 403)

### Inferences
- Typical small-install norms: 7 days (Milestone default), 30 days common for commercial, longer needs explicit justification.

### Gaps
- Frigate default retain days not confirmed from official docs; Blue Iris, Scrypted, Shinobi, ZoneMinder storage-full and default retention not found.

## Industry/regulatory retention guidance (30-day norm, GDPR, ONVIF Profile G)

### Takeaway
No regulator sets a fixed period. ICO: keep only as long as needed, document it. EDPB: 72 h is a threshold for needing stronger justification; a few days often suffices. 30/31 days is trade convention. ONVIF Profile G covers edge recording/retrieval but not retention values.

### Cited Findings
- ICO: "You mustn't keep the CCTV footage for longer than you need it"; decide the period and record it in your CCTV policy; automatic overwrite can help. — [ICO](https://ico.org.uk/for-organisations/advice-for-small-organisations/cctv-and-dashcams/cctv-for-your-organisation-things-you-need-to-do/) (via search summary)
- 30/31-day figures come from commercial sites, not the ICO; treat as convention. — [Network Data Cabling](https://network-data-cabling.co.uk/knowledge-base/cctv/cctv-footage-retention-data-policies/), [Clearway](https://www.clearway.co.uk/news/how-long-should-i-keep-cctv-footage-for/) (search snippets only)
- EDPB Guidelines 3/2019: no fixed period; storage beyond 72 h requires more justification; damage usually detectable within 1-2 days; German DSK reported stricter. — [EDPB guidelines PDF](https://www.edpb.europa.eu/sites/default/files/files/file1/edpb_guidelines_201903_video_devices_en.pdf) (via search summaries, full PDF not read; verify paragraph numbers)
- ONVIF Profile G: devices record video on network or on device; clients configure/request/control recording; page does not mention retention or pre-event. — [ONVIF](https://www.onvif.org/profiles/profile-g/)

### Inferences
- A defensible small self-hosted default under GDPR-style regimes: short idle-tier retention (about 72 h) and longer event retention, each documented.

### Gaps
- Primary ICO video-surveillance guidance returned 403; US state rules not researched.

## Recommended defaults for a small self-hosted pipeline (derived, not sourced as a whole)

### Takeaway
Use Frigate-like 5 s defaults, bounded by GOP, a post-roll timer that resets on retrigger, 7-30 days for event clips and about 3 days for idle footage.

### Cited Findings
- Anchors: Frigate pre/post 5 s, pre max 60 s, 10 s segments ([Frigate](https://docs.frigate.video/configuration/record/)); Synology 5 s baseline, >10 s costly ([Synology](https://www.synology.com/en-global/knowledgebase/Surveillance/help/SurveillanceStation/recording_settings_recording)); Milestone 7 days ([Milestone](https://doc.milestonesys.com/2020R3/en-US/standard_features/sf_webc/webc_recordingsretention.htm)); EDPB 72 h threshold ([EDPB](https://www.edpb.europa.eu/sites/default/files/files/file1/edpb_guidelines_201903_video_devices_en.pdf)).

### Inferences
- Segment length: 10 s (Frigate precedent); use <= 2 s GOP.
- Ring length: 30 s rolling (pre-roll 5-10 s plus margin; stay under 60 s).
- Pre-roll: 5 s (up to 10 s with spare memory).
- Post-roll: 10 s (Dahua XVR default is 10 s; Frigate uses 5 s).
- Cooldown/merge window: about 30 s after last trigger, extending the same event; cap an event at about 30 min (Blue Iris users cite 1800 s).
- Event retention: 14 days default, 30 days if the owner documents a purpose.
- Idle-tier retention: 3 days (72 h, EDPB threshold) or 7 days (Milestone default).
- Storage-full: delete oldest idle footage first, and keep an emergency guard like Frigate's 1 hour of space headroom.

### Gaps
- Numbers above are design recommendations, not vendor-documented values.

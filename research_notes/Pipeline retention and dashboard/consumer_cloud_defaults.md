# Event-clip and retention defaults of consumer/cloud security cameras (research as of 2026-11-09)

Method note: figures come from official help or pricing pages where fetched. Several vendor pages returned 403 or 404 to the fetcher (Arlo FAQ, Wyze support, Eufy support), so some of those figures rest on search-result excerpts of the official page or on community posts. Each such figure is labelled. Nothing is invented. "UNVERIFIED" means no official source found.

## Pre-roll length offered, by product

### Takeaway
Only Ring and Reolink publish pre-roll numbers. Ring offers up to 4 s (battery) and up to 6 s (wired). Reolink offers roughly 4-8 s on NVR-recorded streams and about 5 s on SD, not adjustable. Nest, Arlo, Wyze, Eufy, Tapo, Imou and EZVIZ have no official pre-roll figure; users report none for Nest. Ring's pre-roll is the most explicit, so "4-6 s" is the visible upper bound.

### Cited Findings
- Ring Pre-Roll: up to 4 s before a motion event or doorbell press, on select battery devices, on by default and toggleable. Advanced Pre-Roll: up to 6 s, on all wired doorbells and cameras, always on. — [Ring: Pre-Roll and Advanced Pre-Roll](https://ring.com/support/articles/a4l6k/using-pre-roll-and-advanced-pre-roll)
- Ring Pre-Roll is silent (to save power). The Video Doorbell 3 Plus records it in black and white and low resolution. It requires a Ring Protect subscription to be stored. Source: search-result excerpt of [Ring help](https://support.ring.com/hc/articles/360038650731).
- Ring users complain of blurry or unusable pre-roll on Doorbell 4. — [Ring Community](https://community.ring.com/t/ring-video-doorbell4-and-blurry-start-to-recordings/145471)
- Reolink NVR article: pre-recording lasts 4-8 s depending on model and hardware version. Battery cameras (excluding the Altas and TrackMix LTE Plus series) do not support it. Source: search-result excerpt of [Reolink NVR record settings](https://support.reolink.com/articles/900003747226-How-to-Configure-Record-Settings-via-Reolink-NVRs-New-UI/?slug=rln36).
- A Reolink community staff reply says SD-card pre-record is about 5 s and not adjustable. — [Reolink community](https://community.reolink.com/post/39662) (search excerpt only; not opened)
- Reolink's post-motion article contains no pre-record information. — [Reolink post-motion recording](https://support.reolink.com/articles/900000645526-How-to-Set-up-Post-Motion-Recording-for-Reolink-Cameras/)
- Nest: the search found no official pre-roll setting. Forum users in a 2022 thread say Nest does not do pre/post roll. — [Google Nest Community](https://www.googlenestcommunity.com/t5/Cameras-and-Doorbells/Why-Is-Nest-Aware-Only-Recording-Short-Videos/m-p/137750) (search excerpt only)

### Inferences
- Pre-roll is a premium or hardware-dependent feature. Where it exists it is 4-8 s, with 4-6 s from Ring and about 5 s from Reolink SD.
- It tends to be silent or low quality because it is buffered, and is mostly a battery-camera concern.

### Gaps
- UNVERIFIED: official pre-roll figures for Arlo, Wyze, Eufy, Tapo, Imou, EZVIZ and Nest. The Arlo community only says pre-roll is not adjustable (Foresight), and that is not an official statement.
- Eufy "2 s pre-roll": no source found.

## Event clip length (min/max/default) and post-roll / cooldown

### Takeaway
Defaults cluster at about 15-30 s for battery devices (Ring 20 s, Nest 30 s default per community, Reolink 8-15 s, Wyze 12 s). Wired or plan-gated modes extend to "until motion stops" with a cap of 2-5 minutes (Arlo 5 min, Ring wired Auto up to 120 s, Tapo 3 min, Eufy 2 min). Free tiers usually add a long cooldown (Wyze 5 min).

### Cited Findings
- Ring battery devices: selectable 15/20/25/30/60/90/120 s, default 20 s. Ring wired devices: Auto (record until motion stops, up to 120 s) or fixed 50/60/90/120 s. Ring pages conflict on the wired default (Auto vs 60 s). Source: search-result excerpts of [Ring battery recording length](https://support.ring.com/hc/articles/360040293791) and [Ring wired recording length](https://ring.com/support/articles/6i632/Adjust-the-Video-Recording-Length-for-Wired-Devices).
- Arlo: "Record until activity stops" up to 5 min, or a fixed length of 10 s to 2 min. Source: search-result excerpt of [Arlo FAQ](https://www.arlo.com/en_gb/support/faq/1079027/How-do-I-adjust-Arlo-video-recording-length); the page itself returned 403.
- Arlo users report a minimum clip of about 16 s, a stop delay of about 5 s after motion ends, and a new clip started after a 10-15 s gap in motion. These are user reports, not Arlo statements. — [Arlo Community: minimum recording time](https://community.arlo.com/t5/Arlo-Secure/Arlo-Secure-app-minimum-recording-time/m-p/2452508) and [Record until activity stops](https://community.arlo.com/t5/Arlo-Pro/Record-until-activity-stops/td-p/1258363). Search-result excerpts only; threads not opened.
- Nest: a community reply lists max clip length options of 30 s, 1, 2 and 3 min, with a 30 s default. It also says a cooldown follows each notification and varies by alert type. — [Google Nest Community: adjust event length](https://www.googlenestcommunity.com/t5/Cameras-and-Doorbells/Adjust-event-length/td-p/342886) (search excerpt only; unofficial). Google's own page says only that the max clip length setting affects clip length. — [Google: video clips](https://support.google.com/googlehome/answer/9207572)
- Wyze free tier and Cam Plus Lite: 12 s clips, one per 5 minutes, stored 14 days. — [Wyze Cam Plus Lite](https://www.wyze.com/en-ca/pages/cam-plus-lite)
- Wyze full Cam Plus: unlimited event duration with no cooldown. Sound-triggered events stay at 12 s. Wyze battery cameras default to 12 s. Source: search-result excerpt of [Wyze support](https://support.wyze.com/hc/en-us/articles/360046719672-My-camera-with-Cam-Plus-only-records-12-second-videos) (page returned 403).
- Eufy: clip length is set under Power Manager > Customize Recording; the maximum is 2 min (120 s). Re-trigger interval is adjustable. Source: search-result excerpt of [Eufy support](https://service.eufy.com/article-description/How-to-Adjust-the-Length-of-the-Recording-Time-on-My-eufySecurity-Video-Devices) (fetch returned 404).
- Eufy default clip length: sources conflict (a third-party guide says up to 30 s; a Best Buy Q&A says about 120 s on the S220). Treat as UNVERIFIED. — [Best Buy Q&A](https://www.bestbuy.com/site/questions/eufy-solocam-s220-outdoor-battery-powered-security-camera-with-solar-charging-white/6547260/question/0ebb4453-c718-316a-b98d-b6e1d481b5b2)
- Reolink post-motion defaults: 15 s (PoE/plug-in smart-detection cameras and most Argus/Go models), 8 s (other battery cameras). Adjustable except on the KEEN Ranger PT. — [Reolink post-motion recording](https://support.reolink.com/articles/900000645526-How-to-Set-up-Post-Motion-Recording-for-Reolink-Cameras/)
- Reolink selectable post-motion durations: NVR 1/2/5/10 min (default 2 min); PoE/WiFi 15/30/60 s; battery 8/15/30 s. Source: search-result excerpt of the [Reolink NVR article](https://support.reolink.com/articles/900003747226-How-to-Configure-Record-Settings-via-Reolink-NVRs-New-UI/?slug=rln36); the post-motion page itself does not list these values.
- Tapo cloud: maximum 3 min per clip; a clip ends early when no moving object is detected. — [Tapo Care FAQ](https://tapo.com/us/faq/101)
- Ring Protect page gives no max event length. — [Ring Protect plans](https://ring.com/protect-plans)

### Inferences
- Industry defaults converge on: clip default 12-30 s on battery and up to 2-5 min cap on wired or paid modes.
- Post-roll after motion stops is about 5-15 s (Reolink 8-15 s; Arlo about 5 s per user tests). Cooldown is 0 for paid tiers and 5 min on free Wyze, with a few seconds to tens of seconds on Eufy and Nest (unverified).

### Gaps
- UNVERIFIED: official cooldown numbers for Ring, Arlo, Nest, Eufy, Tapo, Imou and EZVIZ. Nest's "5 min free / 30 s Aware" cooldown comes only from the third-party Trunetto and is not confirmed.
- UNVERIFIED: Imou and EZVIZ clip lengths. No source found.

## Cloud retention by paid tier and what is retained

### Takeaway
Retention tiers cluster at 7, 14, 30, 60 and 180 days. 30 days is the most common base tier, and 180 days is offered by Ring and Tapo's top tier. Event clips are the default; continuous recording is premium and short (10-14 days).

### Cited Findings
- Ring (Solo/Multi/Pro): up to 180 days of video playback on all three tiers. 24/7 Continuous Recording is a $3/mo per-camera add-on, stored up to 14 days. — [Ring Protect plans](https://ring.com/protect-plans)
- Nest Aware: event history up to 30 days. Nest Aware Plus: events up to 60 days plus 24/7 history up to 10 days (wired installs only for the Nest Cam battery). No subscription: up to 3 hours of event video on battery and some wired models. Dropping Plus to Aware loses event history older than 30 days. — [Google Home: event and 24/7 history](https://support.google.com/googlehome/answer/16593318)
- Nest 1st-gen Aware: 24/7 history of 5, 10 or 30 days on older models. — same Google page.
- Tapo Care (US): Tapo Cloud 30 days; Cloud Advanced and Advanced AI 180 days. — [Tapo Care FAQ](https://tapo.com/us/faq/101). Other regional Tapo pages list Basic 7 days and Premium 30 days, and an older community post says 30 days; treat as regional or outdated. — [Tapo regional page](https://www.tapo.com/ae/tapocare)
- Tapo Care has no 24/7 cloud recording; continuous recording is SD card or NAS only (not on battery models such as the C425). — search-result excerpts of Tapo FAQs, e.g. [Tapo continuous recording FAQ](https://www.tapo.com/faq/26/?app=tapo)
- Reolink Cloud: Basic plan 1/3/7 days; Standard/Premier 1/3/7/14/21/30 days. Storage time is user-adjustable. — [Reolink cloud storage time](https://support.reolink.com/hc/en-us/articles/8710708567449-How-to-Set-up-Cloud-Storage-Time-for-Reolink-Cameras/) (search excerpt)
- Wyze Cam Plus Lite: 14 days. — [Wyze Cam Plus Lite](https://www.wyze.com/en-ca/pages/cam-plus-lite)
- Eufy cloud: 30 days rolling on its plans per Eufy UK and CA product pages. One Digital Trends mention of 60 days conflicts. — [Eufy cloud security cameras](https://www.eufy.com/uk/blogs/security-camera/cloud-security-cameras); [Digital Trends](https://digitaltrends.com/home/comparison-security-camera-subscription-plans). A 90-day Eufy "Cloud Backup Plus" product page exists but was not opened. — [Eufy 90-day plan](https://www.eufy.com/products/app-cloud-plus-annualy-90d)
- Arlo: UK pages show plans retaining clips 7 days and 30 days; another page says Secure Plus is a rolling 30 days (60 days EU). Region-dependent. Source: search-result excerpts of [Arlo plan features](https://www.arlo.com/en_gb/support/faq/000062601/arlo-secure-plan-features) (fetch returned 403).
- Imou Protect: Basic includes 7 days, Plus includes 30 days. — [Imou FAQ](https://store.imoulife.com/en/pages/faq-smart-security-camera)
- EZVIZ CloudPlay: motion-triggered clips for 3, 7 or 30 days depending on plan and region (30-day trial in the US). — [EZVIZ CloudPlay](https://www.ezviz.com/us/page/cloud-play)

### Inferences
- Common values: 7 days (entry), 30 days (mainstream), 60 days (Nest Plus, Arlo EU), 180 days (Ring, Tapo premium).
- Continuous recording retention is 10-14 days (Nest Plus 10, Ring add-on 14), well below event-clip retention.

### Gaps
- UNVERIFIED: Wyze full Cam Plus retention days (only Lite's 14 was found); Eufy default plan retention beyond the 30-day statement; exact current Arlo tier tables.
- Pricing conflicts across regions and years; not recorded here as it is out of scope.

## Local/SD behaviour and continuous vs event-only

### Takeaway
SD recording is typically loop-overwrite of oldest footage and supports continuous mode on wired or plug-in cameras. Battery models are event-only. Cloud is event-only except for premium add-ons.

### Cited Findings
- Tapo SD: with the "Loop Recording" toggle on, the oldest files are deleted when the card is full; with it off, the camera stops recording. Battery cameras do not support continuous recording. — Tapo FAQ and community excerpts, e.g. [Tapo community: loop recording](https://community.tp-link.com/en/smart-home/forum/topic/584608)
- Reolink: default overwrite strategy is Oldest. Other options are No overwrite and time-based overwrite. — search excerpt of the [Reolink recording setup article](https://support.reolink.com/hc/en-us/articles/360015968874). One user reports a Reolink GO keeping only 30 days despite free card space (anecdotal). — [Reolink community](https://community.reolink.com/topic/2963/reolink-go-30-day-storage-maximum)
- Nest battery cameras and doorbells hold up to 1 hour of events in internal memory when offline. Source: search-result excerpt of a Google Nest help post (URL not captured; UNVERIFIED).
- Ring: cloud event clips; continuous recording only via the paid add-on. — [Ring Protect plans](https://ring.com/protect-plans)

### Inferences
- The norm is a local ring buffer overwriting oldest footage, with cloud holding event clips only.

### Gaps
- Arlo, Eufy, Imou and EZVIZ local-storage specifics were not researched in detail.

## Event grouping, and user complaints about short post-roll or fragmentation

### Takeaway
Vendors cap a motion event and then start a new one after motion pauses, which is the source of fragmentation complaints. Ring's "dwell" and Nest's event grouping were not confirmed from official sources.

### Cited Findings
- Tapo and Arlo end the clip when motion or object activity stops. — [Tapo Care FAQ](https://tapo.com/us/faq/101); Arlo community tests above.
- Arlo users want a minimum recording time because clips stop too early. Arlo said it would forward the feedback. — [Arlo Community](https://community.arlo.com/t5/Arlo-Secure/Arlo-Secure-app-minimum-recording-time/m-p/2452508)
- Wyze users repeatedly complain about 12 s clips with a 5-minute cooldown, and about Cam Plus cameras still recording 12 s. — [Wyze forum: 12 s with 5-min cooldown](https://forums.wyze.com/t/12-second-event-video-with-5-minute-cool-down-or-rest-period/186950); [Wyze forum: Cam Plus not recording longer](https://forums.wyze.com/t/cam-plus-assigned-to-cameras-but-not-recording-longer-videos/276305)
- Nest users report clips shorter than full events and "motion/sound activation gaps". — [Nest Community: clips not full length](https://www.googlenestcommunity.com/t5/Cameras-and-Doorbells/Some-camera-clips-not-full-length/m-p/643151); [Nest Community: activation gaps](https://www.googlenestcommunity.com/t5/Cameras-and-Doorbells/Motion-sound-activation-gaps/td-p/444127). Search titles only; not opened.
- Ring users report a wired device changed to Auto, shortening recordings. — [Ring Community: video recording length](https://community.ring.com/t/video-recording-length-auto/191673) (search excerpt)

### Inferences
- The most common complaints are short or cooled-down clips on free or battery tiers, and a fixed hard cap in the tens of seconds.

### Gaps
- UNVERIFIED: how Ring groups events or defines "dwell", and how Nest groups events versus 24/7 history. Google's retention page does not describe grouping. No official source found for either; do not assert.
- Eufy, Imou and EZVIZ grouping and cooldown: no source found.

## Derived industry-convergent values (inference, not vendor-stated)

- Pre-roll: 4-6 s where offered (Ring 4/6 s; Reolink about 5 s). Many vendors offer none.
- Post-roll after last motion: about 8-15 s (Reolink 8/15 s defaults; Arlo about 5 s per user tests).
- Clip default: 12-30 s on battery; 60-120 s on wired Auto.
- Clip cap: 2 min (Eufy, Ring wired fixed) to 3-5 min (Tapo 3, Arlo 5).
- Cooldown: none on paid tiers; 5 min on free Wyze; others UNVERIFIED.
- Retention: 7 / 30 / 60 / 180 days for events; 10-14 days for continuous.

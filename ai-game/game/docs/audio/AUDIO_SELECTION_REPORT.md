# Audio selection report

All 63 audio files from the 5 packs were measured with `tools/audio/analyze.py`. The measurements were: EBU R128 loudness, true peak and LRA (ffmpeg), sub-bass/low/mid/high balance, spectral flux (how busy or melodic the track is), startle spikes (+9 dB within 0.4 s) and loop-seam level. The raw numbers are in `asset-src/audio/manifests/analysis.json`.

**Listening by ear: NOT_TESTED.** The agent cannot hear audio. Every choice below rests on the measurements and on each author's own description, not on how the tracks sound. Someone should listen to them before release.

## Accepted

| Runtime id | Track | Why |
|---|---|---|
| n1_waiting | Depth Inside — Waiting (Loop) | 148 s, -19.3 LUFS, 0 spikes, low flux 0.75 (sparse, slow). Quiet enough for a "normal shift" night 1 |
| n2_pressure | Depth Inside — Pressure of Silence (Loop) | 139 s, 0 spikes, LRA 4.4. Steady pressure with no hits, for night 2 paranoia |
| n3_something | Depth Inside — Something is There (Loop) | 221 s, 0 spikes, almost no energy under 60 Hz, so it still works on phone speakers. The longest loop, so the least repetition on the hardest night |
| cam2_nameless | Depth Inside — Nameless (Loop) | Hollow low-mid drone for the corridor (sub 0.34). Mono, under the CCTV filter |
| cam3_silence | Prime — Silence LOOP | -28 LUFS, 0 spikes. The quietest bed, for a gallery that should feel "almost silent" |
| cam4_cave | Prime — Cave of Despair LOOP | -26.6 LUFS, large-room character, 3 small spikes |
| drone_cold / drone_near | mumusi — Gloomy Drone Loops 05 / 04 | 16 s seamless loops (hard-loop seam PASS), LRA ≤ 1.1, no melody. Used for the exterior and the office |
| tension_01 | mumusi — Gloomy Drone Loops 01 | 32 s, sub 0.01, flux 1.32 (restless texture). Its gain follows DREAD/CRITICAL |
| menu_sleep | Rob Cawley — Enter Sleep Mode (first 180 s) | Long-form ambient written as a bed. Mysterious without tiring the player |
| end_be1 | Depth Inside — Death's Name (Intro) | 15 s buildup for a 2.6 s ending that is then held on screen |
| end_be2 | Depth Inside — Before the End (first 60 s) | -23.7 LUFS, 0 spikes, LRA 8.8. Slow and tragic, not action music |
| end_be3 | Depth Inside — Death's Name (first 40 s) | Paranormal cinematic, 0 spikes |
| end_good | Rob Cawley — Dreamtime Healing (first 45 s) | Reflective, for relief. Its gain is set from its measured -12.8 LUFS |

## Rejected

| Track(s) | Reason |
|---|---|
| N91music — whole Free Horror Starter Pack (12 tracks) | Orchestral and cinematic, -11 to -18 LUFS, true peak -0.1 dBTP on almost every file. sp-underthestairs has 16 startle spikes. Too "action" and too loud for surveillance gameplay. Kept on disk only |
| Darkeyes — Somnum Europa, Peshawar, Signal Bleed | -6 / -4.3 / -12.9 LUFS with true peaks above 0 dB; 17 and 22 startle spikes in two of them |
| Darkeyes — Falling Deeper, Liyan | Heavy sub-bass (0.55) or a busy spectrum; not needed |
| Depth Inside — Boogeyman, One Minute to Rest | Sub-bass 0.54-0.63 (lost on phone speakers); Boogeyman Loop is loud (-15.9 LUFS) |
| Prime — Devils Chamber, Vast Darkness | 18-19 startle spikes per loop. They would read as fake scares |
| Prime — I Hear Things | LRA 24.8: very uneven, with spikes |
| Gloomy 02, 03 | 3 and 5 spikes; 03 has a 19.9 dB loop-edge jump |
| Legacy `sound/SoundDay1AndDay2.MP3`, `sound/SoundDay3.mp3` | Unverifiable or commercial-compilation source. Quarantined, see THIRD_PARTY_AUDIO.md |

## Loop preparation (tools/audio/seam_test.py, 5 transitions each)

| Loop | Hard loop (as shipped by author) | Runtime method |
|---|---|---|
| drone_cold, drone_near | PASS | AudioBuffer `loop = true` (gapless) |
| tension_01 | Seam jump PASS, edge level 6-7 dB | AudioBuffer loop. The author ships it as seamless |
| n1, n2, n3, cam2, cam3, cam4, menu | Several FAIL (seam jumps up to 0.16, or edge level up to 10 dB) | Two `<audio>` voices with a 2.5 s equal-power crossfade. The simulated crossfade passes for n1, n2, n3 and cam2 (≤ 5.4 dB deviation). cam3, cam4 and menu exceed the 6 dB heuristic, but the deviation may be the music itself. Listening: NOT_TESTED |

No intro/outro fades were added to loops. Trimmed one-shot cuts (be2, be3, good) get a 3 s fade-out so they never end on a hard cut.

# Audio QA report (2026-12-02)

Environment: Windows, Chrome 158 headless driven by playwright-core, Vite dev server at 127.0.0.1:5173. The scripts are scratch copies of `aud.mjs`, `aud2.mjs`, `aud3.mjs`, `aud4.mjs` and `perfaud.mjs`. They read `window.__audio` state; they do not listen to output.

**No human playtest and no listening by ear.** Every subjective item is NOT_TESTED.

| # | Test | Status | Evidence |
|---|---|---|---|
| 1 | Main menu | PASS | After the warning click: mode `menu`, `menu_sleep` playing, ctx `running` |
| 2 | Night 1 | PASS | `n1_waiting` bed at CALM 0.5, tension 0, room drone 0.6 |
| 3 | Night 2 | PASS | `n2_pressure`, state UNEASE at start |
| 4 | Night 3 | PASS | `n3_something`, state DREAD |
| 5 | Switching all 5 cameras (3 rounds) | PASS | Camera layer follows the camera. The bed stays `n2_pressure` with no restart. Each camera file was downloaded once in round 1; rounds 2-3 made 0 audio requests |
| 6 | Back to the office | PASS (code) | `setMode` leaving monitor calls `setCamera(null)`. Not separately scripted |
| 7 | Rear-view rotation | PARTIAL | Listener yaw follows `yaw + turn`. Spatial position was not checked by ear |
| 8 | Fly_Brain | PASS (unchanged) | The same synth calls, now routed to the ui bus |
| 9 | False report | PASS (unchanged) | `error()` on the ui bus. It does not trigger IMPACT |
| 10 | CAM 4 destroyed | PASS | Camera layer `dead4` = drone_near at rate 0.55. Restore re-selects `cam4_cave` (code path) |
| 11 | Roaming_Scare | PASS | Watched CAM 2 gave PRE_SCARE ×6 samples, then IMPACT ×9, then AFTERMATH |
| 12 | Painting Woman | PASS (code) | `canvasStretch()` + IMPACT on `painting_start`. Not scripted live |
| 13 | CAM 5 anomaly | PASS (unchanged) | The music does not react to unobserved anomalies (by design) |
| 14 | All four endings | PASS | be1 `end_be1`, be2 `end_be2`, be3 `end_be3`, good `end_good`. be2 levels sampled every 0.8 s followed the script: .6 (drag), 0 (darkness), .08 (wake), .5 (wax), .85 (reveal) |
| 15 | Pause / resume | PASS | Paused: ctx `suspended`, 0 playing elements. Resumed: ctx `running`, 1 element |
| 16 | Restart a night | PASS (code) | `beginNight` → `screen()` → `night(n)`. A channel holds one track, so a replay cannot stack |
| 17 | Return to menu | PASS (code) | `showMainMenu` → `music.menu()` stops the game layers |
| 18 | Browser backgrounding | PASS (code) | `visibilitychange` → `setHidden`. Not exercised in headless |
| 19 | Mobile autoplay (Android/iOS) | NOT_TESTED | No device. The context unlocks on the first click; blocked plays retry on the next pointerdown/touchend. M4A fallback when OGG is unsupported |
| 20 | Volume and mute | PASS | Music 30, SFX 60, reduced jumpscare, Volume 0 gave master 0, music/tension/cctv/cinematic 0.3, environment/entity/ui 0.6, jumpscare 0.3 |
| 21 | Repeated loop transitions | PARTIAL | Offline seam test: 5 transitions per loop (see the selection report). In-browser crossfade not verified by ear |
| 22 | Repeated scene transitions | PASS | 15 camera switches, no duplicate voices (≤ 1 playing element per long channel) |
| 23 | Cold-cache loading | PASS | Menu needs 1 file (1.6 MB, streamed). A night loads its bed + tension + room drone (~1.5-2.4 MB); camera layers load on first view (0.1-0.5 MB each) |
| 24 | Frame-time regression | PASS | Same scene with and without audio, 2 runs each. CAM 2: p50 33.4 vs 33.4 ms. Room: p50 16.7 vs 16.7 ms. Absolute FPS on this host was low during the test (other load), but showed no difference |
| — | `npm test` | PASS | 59/59, including 4 new music tests |
| — | `npm run build` | PASS | dist includes 28 audio files (21.4 MB: OGG + M4A) |
| — | Console errors | PASS | No page errors or HTTP ≥ 400 in the audio scripts |
| — | Clipping | PASS (by design) | Beds sit at -31 to -38 LUFS bus targets with peaks ≤ -1.3 dBTP after encoding. The buses are float, so clipping is not possible before Master |
| — | Horror effectiveness, repetition, masking by ear | NOT_TESTED | Needs a human listener |

## Not done (left open)

- Entity footsteps from animation foot-contact events: done only for the be2 mannequin (its 16 jerky steps) and the Roaming_Scare approach steps. Walking wax figures in other scenes have no footsteps.
- The other two music candidates (Pixabay / OpenGameArt) were not needed and were not searched.
- No separate Ambient volume slider. Ambience follows the SFX slider.

# Soundscape QA (non-musical pass, 2026-12-02)

The scripts are scratch copies of `sscape.mjs` and `perfaud.mjs`. They read `window.__audio` state; they do not listen to output. **Listening, horror effect and the human playtest: NOT_TESTED.**

| Test | Status | Evidence |
|---|---|---|
| No music in gameplay/endings | PASS | Night 1: drone_low .35, tone_office .80, hum_fluor .70. No music track on any channel. A unit test forbids the old music ids in all maps |
| Office ambience persists across camera switches | PASS | 10 switches on night 3. room/hum/bed ids and levels unchanged. 3 first-time downloads (corridor, CAM 3, CAM 4 layers), none after that |
| CCTV layers per camera | PASS | CAM 1: wind_night + crickets. CAM 4: rumble_far. CAM 4 destroyed: static_loop only |
| Micro events fire (timers forced short in QA) | PASS | Office: metal_far, step_behind, flicker, creak_behind. CCTV: c4_glass @CAM4. Max 2 live |
| Micro events suppressed in IMPACT/AFTERMATH/PRE_SCARE | PASS (code) | The `tick` guard. The state sequence was verified in the previous pass |
| Endings | PASS | be2: silence, then rumble_far .5 after the darkness cut. good: crickets .55. be1: nothing after the jumpscare |
| Spatial left/right | PASS (math) | Listener forward (-sin yaw, 0, -cos yaw), up +y gives right = +x, the same as the three.js camera. Not checked by ear or headphones |
| Mono speakers | PARTIAL | All assets are mono. No gameplay cue depends on panning. Not heard |
| Frame time | PASS | Room p50 5.6 ms with and without audio; CAM 2 p50 5.6-5.7 ms |
| `npm test` | PASS | 61/61 |
| `npm run build` | PASS | built in 0.6 s |
| Runtime size | PASS | Soundscape 3.1 MB OGG; whole audio folder 4.6 MB OGG |
| Mobile autoplay / iOS | NOT_TESTED | No device |
| Long session (> 10 min) repetition | NOT_TESTED | Needs a listener |

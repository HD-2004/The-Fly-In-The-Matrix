# Horror soundscape implementation

This replaces the adaptive *music* of the previous pass. Nothing musical plays during gameplay or endings. The main menu keeps one long ambient bed.

## Layers

| Layer | Where | Behaviour |
|---|---|---|
| 1 Physical environment | `room` = tone_office, `hum` = hum_fluor, synth CRT/room tone | Starts with the night and runs through every camera switch. Only dynamic silence or an ending changes it |
| 2 Subtle dread | `bed` = night drone, `tension` = texture (night 3) | Gain follows the presentation state (CALM .35 → CRITICAL 1). The music bus target is -40 LUFS |
| 3 Unexplained events | `MicroDirector` office events | creaks, knocks, scrapes, flicker, single steps |
| 4 Spatial presence | Same events through a PannerNode | Fixed world positions around the player. The listener turns with `yaw + turn`, so a sound behind stays behind after a 180° turn |
| 5 Entity presence | heavy_step, wax_joint, jointClick, scrape, canvas | Tied to real animation events only (Walk foot contact, Approach_Step, mannequin steps, turn scene) |
| 6 Dynamic silence | `AudioDirector.tick` | Every 45-125 s (cosmetic RNG) for 6-15 s. The hum drops first and deepest; room/bed fall to 10-45%. UI and cues are untouched |
| 7 Cinematic impact | existing synth jumpscare/scream | Only on real scares and endings |

## Buses

`Sfx.out` (Master, Volume slider) feeds 9 buses: music (drone), tension (texture), cctv, environment, spatial, entity, ui, jumpscare, cinematic.

| Slider | Buses |
|---|---|
| **Âm nền** (ambient) | music, tension, cctv, environment, spatial, cinematic |
| **Hiệu ứng** (SFX) | ui, entity, jumpscare |
| **Giảm tiếng hù** | jumpscare × 0.5 |

## CCTV vs physical

- **Physical** office sounds: an air lowpass (1.4 kHz on the room tone) or a PannerNode (`equalpower`, inverse distance, ref 0.8 m).
- **CCTV** sounds: highpass 220 Hz → lowpass 3.6 kHz → soft tanh saturation. They play only while that camera is on the monitor.
- Switching feeds crossfades the camera layers (1.2 s). The office layers keep running underneath.

## MicroDirector (`src/music.js`)

- **Event table:** `MICRO_EVENTS` has 22 events. Each has variants, scene (office or camera 1-5), positions, gain and rate ranges, a cooldown (≥ 30 s), a tier (common / rare / close) and per-night weights.
- **Scheduling:** common events every 15-40 s and rare ones every 35-90 s, scaled by night pace (n1 ×1.3, n3 ×0.8). 30% of timer hits play nothing. At most 2 events play at once. The last 2 events are excluded and variants rotate.
- **Close, human-like events** (breath, pass-by) start on night 2 and carry half weight.
- **Suppressed during:** IMPACT, AFTERMATH, PRE_SCARE, Painting_Woman, Roaming lunge, pause, hidden tab, menu and endings. Pending sources are stopped when leaving gameplay.
- **Fairness:** it never reads anomalies, so events happen whether or not anything is there.
- **Short samples:** each is decoded once (cached Promise). Nodes are created per event, not per frame, and disconnected on end.

## Foley sync

| Entity | Sync point |
|---|---|
| CAM 4 walking statues | `world3d.js` counts a step at each half Walk cycle (phase driven by distance). `main.js` plays heavy_step through CCTV for each new step while CAM 4 is on screen |
| Roaming_Scare | heavy_step on every `roamStepsDone` increment, louder each time |
| be2 mannequin | jointClick on each of the 16 quantised steps, plus step_wood on every 2nd. Drag: scrape per tug, chairFall |
| CAM 4 head turn | waxCrack + 5 wax_joint staggered over 0.5 s, then silence before the smash |

## Debug

Open `?audiodbg=1`. The panel shows the mode, state, silence timer, the micro timers, the last 5 micro events, channel tracks and levels, bus gains and live voices.

Console commands: `__audio.force('DREAD')`, `__audio.preview(id)`, `__audio.testSilence()`, `__audio.micro.fire(MICRO_EVENTS[i])` (import from the module in devtools).

## Rollback

- `git revert` the soundscape commit. The previous music version comes back.
- To re-create the removed music runtime files, run `python tools/audio/process.py` and then `python tools/audio/process_soundscape.py`. The raw packs are kept on disk.

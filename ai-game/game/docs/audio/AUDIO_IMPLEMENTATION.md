# Audio implementation

## Files

| File | Job |
|---|---|
| `src/audio.js` (`Sfx`) | The single AudioContext. Master gain (`out`, the Volume slider) and 8 buses. All synthesized SFX (unchanged sounds, now routed to buses). Spatial office sounds. New entity sounds |
| `src/music.js` (`AudioDirector`) | Adaptive soundtrack: channels, state machine, dynamic silence, camera layers, endings, debug panel |
| `src/audio_tracks.js` | GENERATED table: paths (ogg + m4a), measured LUFS, loop flag, duration |
| `public/assets/audio/{music,ambient,tension,cinematic}/` | Runtime files: 14 tracks, 9.0 MB OGG (+ 14 MB M4A fallback, never both loaded) |
| `tools/audio/` | `itch_dl.py` (download), `analyze.py`, `process.py` (encode, regenerate audio_tracks.js), `seam_test.py`, `make_manifest.py` |

## Signal flow

```
Sfx.out (Master: Volume slider)
 ├─ music      <- Channel bed (night bed)                 [Music slider]
 ├─ tension    <- Channel tension                          [Music slider]
 ├─ cctv       <- Channel cam -> HP 220 Hz -> LP 3.6 kHz -> tanh   [Music slider]
 │              + synthesized camera layers, waxStep
 ├─ cinematic  <- Channel cine (menu, endings)             [Music slider]
 ├─ environment <- Channel room -> LP 1.4 kHz ; synth room tone/CRT hum (envGain), thunder   [SFX slider]
 ├─ entity     <- creak, scrape, chairFall, smash, waxCrack, canvasStretch, jointClick, spatial rear sounds (PannerNode)   [SFX slider]
 ├─ ui         <- click, switchCam, report, error, brainOn, brainAlert, win   [SFX slider]
 └─ jumpscare  <- jumpscare, scream, stinger   [SFX slider x0.5 when "Giảm tiếng hù" is on]
```

Each track's gain is `TARGET[bus] - measured LUFS` (clamped -24..+6 dB), so beds sit about 8-12 dB under the gameplay cues. No file was normalized.

## Playback

- **Long loops (> 35 s):** two `HTMLAudioElement`s per track, each through one `MediaElementSource` (created once, cached). When a voice has 2.5 s left, the other starts at 0 and an equal-power curve crossfades them. Streaming keeps memory low on mobile.
- **Short loops (≤ 35 s):** fetched once, decoded once (the Promise is cached, so requests are not duplicated), and played with a looping `AudioBufferSourceNode`.
- **Channels** hold one track at a time. Changing the track crossfades it; replaying the same track only changes the level. Stopping fades out, then stops or pauses the voice and disconnects buffer nodes.
- **Per frame:** `music.tick()` does a few comparisons and, only when a target changes, schedules a `setTargetAtTime`. No nodes are created inside the render loop.

## State machine (`music.js`)

- The base state comes only from the night number, night progress, and whether the visible clock shows < 45 s. Hidden anomalies are never read, so the music cannot work as a detector.
- The base state must hold for 5 s before it changes (hysteresis).
- **IMPACT** (2.4 s) is triggered by events the player sees or hears anyway: `roam_lunge`, `painting_start`, `cam4_destroyed`. **AFTERMATH** lasts 9-14 s after it.
- **PRE_SCARE**: a Roaming_Scare is approaching on the feed the player is watching.
- **Dynamic silence**: every 45-125 s, on a separate cosmetic RNG, the bed, room and environment layers drop to 10-45% for 6-15 s. It is never tied to a scare and never runs during AFTERMATH. UI and cue sounds are not affected.

## Lifecycle

| Moment | Call |
|---|---|
| Content-warning "TÔI ĐÃ HIỂU" click (user gesture, unlocks autoplay) | `sfx.init(); music.attach(); music.menu()` |
| Night intro and between-night screens | `music.screen()` (fades out everything, prefetches the next bed) |
| Enter night | `music.night(n)` |
| Enter monitor / switch camera / leave monitor | `music.setCamera(cam | null, cam4Destroyed)`. The bed is never restarted |
| Pause / resume | `ctx.suspend()` plus pausing the `<audio>` elements |
| Tab hidden | `music.setHidden(true)` pauses all elements, including the menu |
| Ending | `music.ending(kind)`; be2 calls `music.endingTick()` every frame |
| Back to menu | `music.menu()` |
| First pointer/key after a blocked autoplay | `unlockAudio()` retries pending plays. Debug hashes start the night or ending music on that first click |

## Debug (developer only)

Open `?audiodbg=1` (a query parameter, so it does not trigger the `#` quick-test mode). It shows a panel with the mode, night, state, silence timer, each channel's track and level, the bus gains, the format, loaded files, live voices and the AudioContext state. Console commands: `__audio.force('DREAD' | null)`, `__audio.preview('n2_pressure')`, `__audio.testSilence()`.

## Rollback

- Full rollback: `git revert <audio commit>`. The game returns to the synthesized-only sound.
- Music only: remove the `music.*` calls in `src/main.js`, or empty `TRACKS` in `src/audio_tracks.js`. Every `Channel.play` then returns early.
- Re-encode: `python tools/audio/process.py`. It needs the raw packs in `asset-src/audio/downloads_raw/`; re-download them with `python tools/audio/itch_dl.py get <page> <dir>`.

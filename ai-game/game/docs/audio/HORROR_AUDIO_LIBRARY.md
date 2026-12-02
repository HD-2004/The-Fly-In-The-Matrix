# Horror audio library (non-musical soundscape, 2026-12-02)

Measurements come from `tools/audio/analyze.py`: loudness, peak, spectrum balance, startle spikes and loop seam. The raw numbers are in `asset-src/audio/manifests/sx_*.json`.

**Listening by ear: NOT_TESTED.** The agent cannot hear audio. Every choice rests on the measurements, file names, the authors' descriptions and the transform chain.

## Sources

| Pack | Result |
|---|---|
| Sounds From The Underground (Simon Peter Curran, CC0) | Downloaded (120 MB). 2 drones used |
| Lo-Fi Horror SFX (The2000demon, CC0) | Downloaded (6 WAV zips). Main source of foley and loops |
| Weird Horror Sound Pack (Dilvox) | Downloaded (12 WAV). 2 textures used |
| Free Horror SFX (Liminal Games, CC0, AI-assisted) | Downloaded (2 zips). 2 creaks and 1 footstep run used |
| Pixabay: Alone in Room, Dark Ambience, Disturbing Ambience 7, Horror Atmosphere | Downloaded through a browser session (the direct fetch was HTTP 403). Dark Ambience used |
| A Horror Sound Pack (Dylan Seibert) | **BLOCKED.** The itch.io file is a link to a 1.63 GB MEGA archive, which needs MEGA's own encrypted-download client |
| Sonniss GDC, Freesound | Not needed, so not searched. Freesound downloads also need an API account |

## Selected (by category)

| Cat | Id | From | Transform | Why |
|---|---|---|---|---|
| A room tone | tone_office | Pixabay Dark Ambience (164 s) | lowpass 900 Hz, mono | 0 spikes, LRA 7.6. Becomes a dull room presence under 900 Hz |
| A | rumble_far | Lo-Fi distant rumble loop | — | Large-hall resonance for CAM 4 |
| B drone | drone_low | Lo-Fi low drone loop | — | LRA 0.1, no melody. Night 1 pressure |
| B | drone_terminal / drone_endline | Underground "Terminal" / "End of the Line" | lowpass 5 kHz, mono | Long CC0 beds for nights 2 and 3; gain set from measured LUFS |
| B | tex_corridor / tex_gallery | Dilvox weird 70 / 110 | — | Unstable textures, 0-1 spikes, -36 / -29 LUFS |
| C micro | creak_a/b/c | Lo-Fi door creaks, Liminal creak 2 | lowpass 3-3.5 kHz | Single wooden creaks |
| C | step_wood_1..3 | Lo-Fi wood steps | — | Single steps behind the player, and the mannequin |
| C | steps_far | Liminal wooden footsteps 2 | lowpass 1.6 kHz + short echo | A distant walker in the corridor |
| C | knock_far / metal_scrape | Lo-Fi knock / metal clank | lowpass 700 Hz + echo / pitch 0.8 + echo | Through-the-wall sounds |
| C | cloth, breath_a, breath_rev, whisper_rev, pass_by | Lo-Fi paper rustle / breaths / whisper / pass-by | lowpass; breath 2 and whisper reversed | Human-like but unintelligible. No real voices |
| D entity | wax_joint_a/b | Lo-Fi creak, Liminal creak 4 | pitch 0.62 / 0.7 + lowpass | Dry, heavy "joint" of wax figures |
| D | heavy_step | Lo-Fi creature heavy step | -6 dB, lowpass 2.2 kHz | Wax figure foot contact |
| E analog | hum_fluor, flicker_buzz, relay_click, static_loop | Lo-Fi | static lowpass 4.5 kHz (less fatiguing) | Office ballast, tube flicker, relay, signal loss |
| F environment | wind_night, crickets, gate_rattle, glass_tap | Lo-Fi | crickets lowpass 6 kHz | CAM 1 normality; CAM 4 display case |

Total soundscape runtime: 32 files, 3.1 MB OGG. The whole `public/assets/audio` folder, menu included, is 4.6 MB OGG (+ M4A fallback).

## Rejected

| Candidate | Reason |
|---|---|
| All Lo-Fi stingers (10) and the cello dread loop | Musical or trailer-like. Layer 7 keeps the existing synthesized jumpscare only |
| Lo-Fi heartbeat loop and single beat | 11 spikes; a game cliché that tells the player how to feel |
| Lo-Fi creature growl, Liminal monster growls (12) | Monster growls are excluded by the brief |
| Lo-Fi ear ringing | High-band energy 1.0: harsh and fatiguing |
| Pixabay Horror Atmosphere (-8 LUFS, peak +0.1, 4 spikes), Disturbing Ambience 7 (LRA 20.6, 3 spikes), Alone in Room (LRA 19.7) | Too loud or too uneven for a bed |
| Underground "Platform 1" / "Mind The Gap" | -14.7 / -10.5 LUFS, peak -0.1. Terminal and End of the Line cover nights 2 and 3 |
| Dilvox weird 100 / 120 / 80 | Sub-bass 0.56-0.81 (lost on phones), LRA up to 23 |
| Lo-Fi UI set | The existing synthesized UI cues were kept, because players already know them |
| Previous music tracks (Depth Inside, mumusi, Prime, Darkeyes Dreamtime) | Removed from runtime: no music in gameplay or endings. Raw packs stay on disk |

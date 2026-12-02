"""Non-musical horror soundscape: encode + transform the selected SFX/ambience (2026-12-02, task 2).

Reads raw packs from asset-src/audio/downloads_raw (never modified), writes public/assets/audio/<category>/<id>.{ogg,m4a},
merges the entries into src/audio_tracks.js (TRACKS) and writes asset-src/audio/manifests/processed_soundscape.json.
Every output is encoded once from the original file (WAV where offered; Liminal/Pixabay ship MP3 only).

usage: python tools/audio/process_soundscape.py
"""
import hashlib
import json
import os
import re
import subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "asset-src", "audio", "downloads_raw")
OUT = os.path.join(ROOT, "public", "assets", "audio")
MAN = os.path.join(ROOT, "asset-src", "audio", "manifests")
L = "lofi/WAV/"
UG = "underground/Sounds From The Underground/"
LIM = "liminal/"
REV = "areverse,"
DOWN = lambda k: f"asetrate=44100*{k},aresample=44100,"  # pitch + speed down (heavier, slower)
ROOMY = "aecho=0.7:0.45:47|113:0.28|0.16,"  # small hard room, no long reverb tail

# id: (raw path, category, loop, kbps, filter chain prefix or "", role)
SEL = {
    # Category A - room tones / Category E - analog tech / Category F - environment (loops)
    "tone_office":   ("pixabay/freesound_community-dark_ambience-16918.mp3", "roomtone", True, 64, "lowpass=f=900,", "Security office room tone (physical, persistent)"),
    "hum_fluor":     (L + "ambience/amb_fluorescent_hum_loop.wav", "electronics", True, 48, "", "Fluorescent ballast hum (office)"),
    "static_loop":   (L + "ambience/amb_radio_static_loop.wav", "electronics", True, 48, "lowpass=f=4500,", "Signal-loss hiss (CAM 4 destroyed)"),
    "wind_night":    (L + "ambience/amb_wind_night_loop.wav", "environment", True, 56, "", "CAM 1 wind"),
    "crickets":      (L + "ambience/amb_crickets_loop.wav", "environment", True, 48, "lowpass=f=6000,", "CAM 1 normality; good-ending dawn"),
    "rumble_far":    (L + "ambience/amb_distant_rumble_loop.wav", "roomtone", True, 48, "", "CAM 4 large-hall resonance"),
    # Category B - psychological drones (non-musical beds)
    "drone_low":     (L + "ambience/amb_low_drone_loop.wav", "drone", True, 48, "", "Night 1 barely-there pressure"),
    "drone_terminal": (UG + "02. Terminal/Terminal_16_441.wav", "drone", True, 64, "lowpass=f=5000,", "Night 2 hollow drone"),
    "drone_endline": (UG + "03. End of the Line/EndOfTheLine_16_441.wav", "drone", True, 64, "lowpass=f=5000,", "Night 3 heavier drone"),
    "tex_corridor":  ("weird/weird pack 70.wav", "drone", True, 56, "", "CAM 2 corridor texture"),
    "tex_gallery":   ("weird/weird pack 110.wav", "drone", True, 56, "", "CAM 3 / Night 3 tension texture"),
    # Category C/D - micro events + entity foley (one-shots)
    "creak_a":       (L + "objects/door_creak_short.wav", "microevents", False, 64, "lowpass=f=3500,", "Single wooden creak"),
    "creak_b":       (L + "objects/door_creak_slow_02.wav", "microevents", False, 64, "lowpass=f=3000,", "Slow creak"),
    "creak_c":       (LIM + "horror_sfx_vol_1/Creaking Door/Creaking Door (2).mp3", "microevents", False, 64, "lowpass=f=3000,", "Creak variant"),
    "wax_joint_a":   (L + "objects/door_creak_short.wav", "entities", False, 64, DOWN(0.62) + "lowpass=f=2600,", "Wax joint (creak pitched down)"),
    "wax_joint_b":   (LIM + "horror_sfx_vol_1/Creaking Door/Creaking Door (4).mp3", "entities", False, 64, DOWN(0.7) + "lowpass=f=2400,", "Wax joint variant"),
    "step_wood_1":   (L + "footsteps/step_wood_01.wav", "microevents", False, 64, "", "Single wooden step"),
    "step_wood_2":   (L + "footsteps/step_wood_02.wav", "microevents", False, 64, "", "Single wooden step"),
    "step_wood_3":   (L + "footsteps/step_wood_03.wav", "microevents", False, 64, "", "Single wooden step"),
    "steps_far":     (LIM + "Wooden Foosteps/Wooden Foosteps (2).mp3", "microevents", False, 64, "lowpass=f=1600," + ROOMY, "Distant footsteps (corridor)"),
    "heavy_step":    (L + "presence/creature_step_heavy.wav", "entities", False, 64, "volume=-6dB,lowpass=f=2200,", "Wax figure heavy foot contact"),
    "knock_far":     (L + "objects/door_knock_3x.wav", "microevents", False, 64, "lowpass=f=700," + ROOMY, "Distant knock through walls"),
    "metal_scrape":  (L + "objects/metal_clank.wav", "microevents", False, 64, DOWN(0.8) + ROOMY, "Brief metallic scrape"),
    "gate_rattle":   (L + "objects/chain_rattle.wav", "microevents", False, 64, "lowpass=f=3000,", "CAM 1 old gate chain"),
    "glass_tap":     (L + "objects/glass_tap.wav", "microevents", False, 64, "lowpass=f=5000,", "CAM 4 display case tap"),
    "cloth":         (L + "objects/paper_rustle_note.wav", "microevents", False, 64, "lowpass=f=3200,", "Cloth/canvas rustle"),
    "breath_a":      (L + "presence/breath_slow_01.wav", "microevents", False, 64, "lowpass=f=2400,", "Quiet breath-like sound"),
    "breath_rev":    (L + "presence/breath_slow_02.wav", "microevents", False, 64, REV + "lowpass=f=2200,", "Reversed breathing texture"),
    "whisper_rev":   (L + "presence/whisper_texture.wav", "microevents", False, 64, REV + "highpass=f=300,lowpass=f=4000,", "Unintelligible reversed whisper"),
    "pass_by":       (L + "presence/presence_pass_by.wav", "microevents", False, 64, "lowpass=f=2600,", "Something passing by (L->R)"),
    "flicker_buzz":  (L + "objects/light_flicker_buzz.wav", "electronics", False, 64, "", "Fluorescent tube flicker"),
    "relay_click":   (L + "objects/light_switch_click.wav", "electronics", False, 64, "volume=-8dB,", "Relay click"),
}


def lufs(path):
    p = subprocess.run(["ffmpeg", "-nostats", "-hide_banner", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True, errors="ignore")
    tail = p.stderr[p.stderr.rfind("Summary:"):]
    i = float(re.search(r"I:\s+(-?[\d.]+)", tail).group(1))
    pk = float(re.search(r"Peak:\s+(-?[\d.]+|-inf)", tail).group(1).replace("-inf", "-99"))
    return i, pk


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def main():
    js_path = os.path.join(ROOT, "src", "audio_tracks.js")
    src = open(js_path, encoding="utf-8").read()
    table = json.loads(src[src.index("{"): src.rindex("}") + 1])
    manifest = []
    for tid, (rel, cat, loop, kb, flt, role) in SEL.items():
        srcf = os.path.join(RAW, rel)
        os.makedirs(os.path.join(OUT, cat), exist_ok=True)
        # one-shots: trim leading silence; everything: no fades on loops (author loops / runtime crossfade)
        af = flt + ("" if loop else "silenceremove=start_periods=1:start_threshold=-60dB,") + "aformat=channel_layouts=mono"
        outs = {}
        for ext, codec in (("ogg", ["-c:a", "libvorbis", "-b:a", f"{kb}k"]), ("m4a", ["-c:a", "aac", "-b:a", f"{kb}k", "-movflags", "+faststart"])):
            dst = os.path.join(OUT, cat, f"{tid}.{ext}")
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", srcf, "-af", af, "-ar", "44100", *codec, "-map_metadata", "-1", dst], check=True)
            outs[ext] = dst
        i, pk = lufs(outs["ogg"])
        dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", outs["ogg"]],
                                   capture_output=True, text=True).stdout)
        table[tid] = {"ogg": f"assets/audio/{cat}/{tid}.ogg", "m4a": f"assets/audio/{cat}/{tid}.m4a", "lufs": round(i, 1),
                      "peak": round(pk, 1), "loop": loop, "dur": round(dur, 2), "bus": cat}
        manifest.append({"id": tid, "role": role, "category": cat, "original": "asset-src/audio/downloads_raw/" + rel,
                         "original_sha256": sha(srcf), "transform": flt or "none", "encode": f"{kb} kbps mono 44.1 kHz",
                         "processed": [os.path.relpath(p, ROOT).replace("\\", "/") for p in outs.values()],
                         "processed_sha256": {k: sha(p) for k, p in outs.items()}, "processed_bytes": {k: os.path.getsize(p) for k, p in outs.items()},
                         "lufs_out": round(i, 1), "true_peak_out": round(pk, 1)})
        print(tid, round(i, 1), round(pk, 1), round(dur, 1), os.path.getsize(outs["ogg"]), flush=True)
    js = ("// GENERATED by tools/audio/process.py + process_soundscape.py -- do not edit by hand.\n"
          "// Runtime audio table: file paths (ogg + m4a fallback), measured integrated loudness (LUFS), loop flag.\n"
          "export const TRACKS = " + json.dumps(table, indent=1) + ";\n")
    open(js_path, "w", encoding="utf-8").write(js)
    json.dump(manifest, open(os.path.join(MAN, "processed_soundscape.json"), "w"), indent=1)


if __name__ == "__main__":
    main()

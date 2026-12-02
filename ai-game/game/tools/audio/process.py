"""Encode the selected tracks to web runtime files (OGG Vorbis + AAC/M4A fallback), record hashes,
and generate src/audio_tracks.js (runtime table: paths, measured loudness, loop flag).

Originals in asset-src/audio/downloads_raw are never modified. Each output is encoded ONCE from the
original (lossless WAV where the author offers it; Darkeyes ships only lossy OGG for runtime, so we
transcode its OGG once and say so in the manifest).

usage: python tools/audio/process.py
"""
import hashlib
import json
import os
import subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "asset-src", "audio", "downloads_raw")
OUT = os.path.join(ROOT, "public", "assets", "audio")
MAN = os.path.join(ROOT, "asset-src", "audio", "manifests")

# id: (raw path, out subdir, channels, kbps, loop, trim [start, dur] or None, role)
SEL = {
    "n1_waiting":        ("btsb/Waiting_Loop.wav", "music", 2, 96, True, None, "Night 1 bed"),
    "n2_pressure":       ("btsb/Pressure of Silence_Loop.wav", "music", 2, 96, True, None, "Night 2 bed / CAM 4 colour"),
    "n3_something":      ("btsb/Something is There_Loop.wav", "music", 2, 96, True, None, "Night 3 bed"),
    "cam2_nameless":     ("btsb/Nameless_Loop.wav", "ambient", 1, 64, True, None, "CAM 2 corridor ambience"),
    "cam3_silence":      ("prime/2-Silence/Silence LOOP.wav", "ambient", 1, 64, True, None, "CAM 3 gallery ambience"),
    "cam4_cave":         ("prime/1-Cave of Despair/Cave of Despair LOOP.wav", "ambient", 1, 64, True, None, "CAM 4 wax hall ambience"),
    "drone_cold":        ("gloomy/GloomyDroneLoops_BGM_mumusi/GloomyDroneLoops_05.wav", "ambient", 1, 64, True, None, "CAM 1 exterior drone"),
    "drone_near":        ("gloomy/GloomyDroneLoops_BGM_mumusi/GloomyDroneLoops_04.wav", "ambient", 1, 64, True, None, "CAM 5 / office near drone"),
    "tension_01":        ("gloomy/GloomyDroneLoops_BGM_mumusi/GloomyDroneLoops_01.wav", "tension", 2, 80, True, None, "DREAD/CRITICAL tension layer"),
    "menu_sleep":        ("darkeyes/OGG (game ready)/01 Enter Sleep Mode.ogg", "music", 2, 96, True, [0, 180], "Main menu"),
    "end_be1":           ("btsb/Death's Name_Intro.wav", "cinematic", 2, 128, False, None, "be1 buildup"),
    "end_be2":           ("btsb/Before the End.wav", "cinematic", 2, 128, False, [0, 60], "be2 capture + wax transformation"),
    "end_be3":           ("btsb/Death's Name.wav", "cinematic", 2, 128, False, [0, 40], "be3 painting"),
    "end_good":          ("darkeyes/OGG (game ready)/03 Dreamtime Healing (YAWURU GURRJIN).ogg", "cinematic", 2, 96, False, [0, 45], "good ending relief"),
}


def lufs(path):
    p = subprocess.run(["ffmpeg", "-nostats", "-hide_banner", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True, errors="ignore")
    tail = p.stderr[p.stderr.rfind("Summary:"):]
    import re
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
    table, manifest = {}, []
    for tid, (rel, sub, ch, kb, loop, trim, role) in SEL.items():
        src = os.path.join(RAW, rel)
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)
        tr = ["-ss", str(trim[0]), "-t", str(trim[1])] if trim else []
        # trimmed non-loop cuts get a 3 s fade-out so they never end on a hard cut
        af = ["-af", f"afade=t=out:st={trim[1] - 3}:d=3"] if trim and not loop else []
        outs = {}
        for ext, codec in (("ogg", ["-c:a", "libvorbis", "-b:a", f"{kb}k"]), ("m4a", ["-c:a", "aac", "-b:a", f"{kb}k", "-movflags", "+faststart"])):
            dst = os.path.join(OUT, sub, f"{tid}.{ext}")
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", src, *tr, *af, "-ac", str(ch), "-ar", "44100", *codec, "-map_metadata", "-1", dst], check=True)
            outs[ext] = dst
        i, pk = lufs(outs["ogg"])
        dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", outs["ogg"]],
                                   capture_output=True, text=True).stdout)
        table[tid] = {"ogg": f"assets/audio/{sub}/{tid}.ogg", "m4a": f"assets/audio/{sub}/{tid}.m4a", "lufs": round(i, 1),
                      "peak": round(pk, 1), "loop": loop, "dur": round(dur, 2), "bus": sub}
        manifest.append({"id": tid, "role": role, "original": "asset-src/audio/downloads_raw/" + rel, "original_sha256": sha(src),
                         "processed": [os.path.relpath(p, ROOT).replace("\\", "/") for p in outs.values()],
                         "processed_sha256": {k: sha(p) for k, p in outs.items()}, "processed_bytes": {k: os.path.getsize(p) for k, p in outs.items()},
                         "encode": f"{kb} kbps, {ch} ch, 44.1 kHz" + (f", trim {trim}" if trim else ""), "lufs_out": round(i, 1), "true_peak_out": round(pk, 1)})
        print(tid, round(i, 1), round(pk, 1), round(dur, 1), {k: os.path.getsize(p) for k, p in outs.items()}, flush=True)
    js = ("// GENERATED by tools/audio/process.py -- do not edit by hand.\n"
          "// Runtime audio table: file paths (ogg + m4a fallback), measured integrated loudness (LUFS), loop flag.\n"
          "export const TRACKS = " + json.dumps(table, indent=1) + ";\n")
    open(os.path.join(ROOT, "src", "audio_tracks.js"), "w", encoding="utf-8").write(js)
    json.dump(manifest, open(os.path.join(MAN, "processed.json"), "w"), indent=1)


if __name__ == "__main__":
    main()

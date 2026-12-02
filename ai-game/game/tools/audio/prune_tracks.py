"""Remove runtime tracks that the non-musical soundscape no longer uses (2026-12-02).
Originals stay in asset-src/audio/downloads_raw; re-create with process.py if ever needed."""
import json, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
UNUSED = ["n1_waiting", "n2_pressure", "n3_something", "cam2_nameless", "cam3_silence", "cam4_cave",
          "drone_cold", "drone_near", "tension_01", "end_be1", "end_be2", "end_be3", "end_good"]
p = os.path.join(ROOT, "src", "audio_tracks.js")
src = open(p, encoding="utf-8").read()
T = json.loads(src[src.index("{"): src.rindex("}") + 1])
for k in UNUSED:
    t = T.pop(k, None)
    if t:
        for ext in ("ogg", "m4a"):
            f = os.path.join(ROOT, "public", t[ext])
            if os.path.exists(f):
                os.remove(f); print("removed", t[ext])
head = src[: src.index("export const TRACKS")]
open(p, "w", encoding="utf-8").write(head + "export const TRACKS = " + json.dumps(T, indent=1) + ";\n")

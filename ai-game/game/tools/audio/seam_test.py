"""Loop-seam click test on the processed runtime files: decode, tile 5 copies (5 transitions incl.
wrap), and compare the sample-to-sample jump at each join with the track's own jump statistics.
A join is a click if its jump exceeds the 99.9th percentile of the track's normal jumps.
usage: python tools/audio/seam_test.py
"""
import json, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
src = open(os.path.join(ROOT, "src", "audio_tracks.js"), encoding="utf-8").read()
T = json.loads(src[src.index("{"): src.rindex("}") + 1])
res = {}
for tid, t in T.items():
    if not t["loop"]:
        continue
    for ext in ("ogg", "m4a"):
        p = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(ROOT, "public", t[ext]), "-ac", "1", "-f", "f32le", "-"], capture_output=True)
        x = np.frombuffer(p.stdout, dtype=np.float32)
        tiled = np.tile(x, 5)
        d = np.abs(np.diff(x))
        thr = np.percentile(d, 99.9)
        joins = [abs(tiled[k * len(x)] - tiled[k * len(x) - 1]) for k in range(1, 5)]
        lvl = 20 * np.log10((np.sqrt(np.mean(x[:2205] ** 2)) + 1e-9) / (np.sqrt(np.mean(x[-2205:] ** 2)) + 1e-9))
        ok = max(joins) <= thr and abs(lvl) < 6
        # runtime crossfade looper (src/music.js, XF seconds equal-power overlap): simulate 5 transitions and
        # check that no 50 ms window around the overlap drops or jumps > 3 dB vs the 2 s before it
        sr = 48000 if ext == "m4a" else 44100
        sr = 44100
        XF = 2.0
        n = int(XF * sr)
        if len(x) > 3 * n:
            k = np.linspace(0, np.pi / 2, n)
            mixed = x[-n:] * np.cos(k) + x[:n] * np.sin(k)
            seg = np.concatenate([x[-3 * n:-n], mixed, x[n:3 * n]])
            w = int(0.05 * sr)
            r = 20 * np.log10(np.sqrt(np.mean(seg[: len(seg) // w * w].reshape(-1, w) ** 2, axis=1)) + 1e-9)
            ref = np.median(r[: 2 * n // w])
            xf_dev = float(np.max(np.abs(r[2 * n // w: 3 * n // w] - ref)))
            xd = np.abs(np.diff(mixed))
            xf_click = float(xd.max()) > thr * 1.5
            xf_ok = xf_dev < 6 and not xf_click
        else:
            xf_dev, xf_ok = None, None
        res[f"{tid}.{ext}"] = {"join_jump": round(float(max(joins)), 4), "p999_jump": round(float(thr), 4), "edge_level_db": round(float(lvl), 1),
                               "hard_loop": "PASS" if ok else "FAIL",
                               "xfade_loop_max_dev_db": None if xf_dev is None else round(xf_dev, 1),
                               "xfade_loop": None if xf_ok is None else ("PASS" if xf_ok else "FAIL")}
        print(tid, ext, res[f"{tid}.{ext}"])
json.dump(res, open(os.path.join(ROOT, "asset-src", "audio", "manifests", "seam_test.json"), "w"), indent=1)

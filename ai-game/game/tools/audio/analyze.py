"""Objective audition of downloaded audio: loudness (EBU R128), peak, spectrum balance,
transient spikes, tonal/melodic activity and loop-seam continuity.

usage: python analyze.py <raw_dir> <out_json>
"""
import json
import os
import re
import subprocess
import sys

import numpy as np

SR = 22050
EXTS = (".wav", ".ogg", ".mp3", ".aif", ".aiff")


def ebur(path):
    p = subprocess.run(["ffmpeg", "-nostats", "-hide_banner", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True, errors="ignore")
    tail = p.stderr[p.stderr.rfind("Summary:"):]
    g = lambda k: float(re.search(k + r":\s+(-?[\d.]+|-inf)", tail).group(1).replace("-inf", "-99"))
    return {"lufs": g("I"), "lra": g("LRA"), "true_peak_db": g("Peak")}


def probe(path):
    p = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=sample_rate,channels,codec_name",
                        "-of", "json", path], capture_output=True, text=True)
    j = json.loads(p.stdout)
    st = j["streams"][0]
    return {"duration": round(float(j["format"]["duration"]), 2), "sr": int(st["sample_rate"]), "ch": st["channels"], "codec": st["codec_name"]}


def pcm(path):
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    return np.frombuffer(p.stdout, dtype=np.float32)


def spectral(x):
    n = 8192
    if len(x) < n * 2:
        return {}
    frames = np.lib.stride_tricks.sliding_window_view(x, n)[:: n * 4]
    spec = np.abs(np.fft.rfft(frames * np.hanning(n), axis=1)) ** 2
    f = np.fft.rfftfreq(n, 1 / SR)
    tot = spec.sum(axis=1) + 1e-12
    band = lambda lo, hi: float(np.median(spec[:, (f >= lo) & (f < hi)].sum(axis=1) / tot))
    # tonal activity: spectral flatness (low = tonal/melodic); flux = how fast the spectrum changes (melody/rhythm)
    flat = np.exp(np.mean(np.log(spec[:, 1:] + 1e-12), axis=1)) / (np.mean(spec[:, 1:], axis=1) + 1e-12)
    norm = spec / tot[:, None]
    flux = np.mean(np.sum(np.abs(np.diff(norm, axis=0)), axis=1)) if len(norm) > 1 else 0
    return {"sub_lt60": round(band(0, 60), 3), "low_60_250": round(band(60, 250), 3), "mid_250_2k": round(band(250, 2000), 3),
            "high_gt6k": round(band(6000, 11025), 3), "flatness": round(float(np.median(flat)), 4), "spectral_flux": round(float(flux), 3)}


def dynamics(x):
    w = int(0.4 * SR)
    if len(x) < w * 4:
        return {}
    rms = np.sqrt(np.mean(x[: len(x) // w * w].reshape(-1, w) ** 2, axis=1)) + 1e-9
    db = 20 * np.log10(rms)
    med = np.median(db)
    jumps = np.sum((db[1:] - db[:-1]) > 9)  # sudden +9 dB in 0.4 s = startle transient
    return {"rms_p10_db": round(float(np.percentile(db, 10)), 1), "rms_p90_db": round(float(np.percentile(db, 90)), 1),
            "loud_spikes": int(jumps), "frac_near_silent": round(float(np.mean(db < med - 20)), 3),
            "lead_silence_s": round(float(np.argmax(db > -60) * 0.4), 1), "tail_silence_s": round(float(np.argmax(db[::-1] > -60) * 0.4), 1)}


def seam(x):
    # loop seam: level and slope jump between the last and first 20 ms
    k = int(0.02 * SR)
    a, b = x[-k:], x[:k]
    ra, rb = np.sqrt(np.mean(a ** 2)) + 1e-9, np.sqrt(np.mean(b ** 2)) + 1e-9
    return {"seam_level_db": round(float(20 * np.log10(rb / ra)), 1), "seam_sample_jump": round(float(abs(x[0] - x[-1])), 4)}


def main():
    raw, out = sys.argv[1], sys.argv[2]
    rows = []
    for root, _, files in os.walk(raw):
        for fn in sorted(files):
            if fn.startswith("._") or not fn.lower().endswith(EXTS):
                continue
            path = os.path.join(root, fn)
            row = {"file": os.path.relpath(path, raw).replace("\\", "/")}
            row.update(probe(path))
            row.update(ebur(path))
            x = pcm(path)
            row.update(spectral(x)); row.update(dynamics(x)); row.update(seam(x))
            rows.append(row)
            print(json.dumps(row), flush=True)
            del x
    json.dump(rows, open(out, "w"), indent=1)


if __name__ == "__main__":
    main()

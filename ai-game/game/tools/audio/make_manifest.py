"""Build asset-src/audio/manifests/AUDIO_ASSET_MANIFEST.json (= AUDIO_DOWNLOAD_MANIFEST) from the
downloaded packs (hashes of the original archives) + processed.json (runtime files) + analysis.json."""
import hashlib, json, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "asset-src", "audio", "downloads_raw")
MAN = os.path.join(ROOT, "asset-src", "audio", "manifests")
DATE = "2026-12-02"
PACKS = {
    "btsb": {"title": "Before the Silence Breaks", "author": "Depth Inside", "url": "https://depth-inside.itch.io/before-the-silence-breaks",
             "license": "Free for personal and commercial use (itch.io page text)", "commercial": True, "attribution": "not required (credited anyway)", "modification": "not restricted on page"},
    "gloomy": {"title": "Gloomy Drone Loops", "author": "mumusi", "url": "https://mumusi-c21.itch.io/gloomydroneloops",
               "license": "Royalty-free, commercial use OK; pitch-shift/loop/edit allowed (itch.io page text)", "commercial": True, "attribution": "appreciated, not required: 'Music by mumusi'", "modification": "allowed"},
    "n91": {"title": "Free Horror Starter Pack", "author": "N91music", "url": "https://n91music.itch.io/free-horror-starter-pack",
            "license": "CC BY 4.0 (itch.io page text)", "commercial": True, "attribution": "REQUIRED: credit N91music", "modification": "allowed (CC BY 4.0)"},
    "darkeyes": {"title": "Darkeyes Ambient", "author": "Rob Cawley", "url": "https://robcaw.itch.io/darkeyes-ambient",
                 "license": "Custom licence (LICENCE.txt in pack): unlimited commercial projects, edit/loop/cut allowed, no resale of audio files, no Content ID", "commercial": True, "attribution": "appreciated, not required", "modification": "allowed"},
    "prime": {"title": "Scary Ambient Horror Music - 5 Pack", "author": "Prime Game Sound (Ryan McGaughey)", "url": "https://primegamesound.itch.io/scary-ambient-horror-5-pack",
              "license": "Free for personal or commercial projects (itch.io page text)", "commercial": True, "attribution": "appreciated", "modification": "not restricted on page"},
    "underground": {"title": "Sounds From The Underground", "author": "Simon Peter Curran (SimonPeter.wav)", "url": "https://simonpeterwav.itch.io/sounds-from-the-underground-free-drone-atmosphere-pack",
                    "license": "CC0 1.0 Universal (itch.io page text)", "commercial": True, "attribution": "not required", "modification": "allowed"},
    "weird": {"title": "Weird Horror Sound Pack", "author": "Dilvox", "url": "https://dilvox.itch.io/weird-pack",
              "license": "Royalty-free, game-ready, no attribution required (itch.io page text; no formal licence file)", "commercial": True, "attribution": "not required", "modification": "not restricted on page"},
    "lofi": {"title": "Lo-Fi Horror SFX - 70 sounds", "author": "The2000demon", "url": "https://the2000demon.itch.io/lofi-horror-sfx",
             "license": "CC0 (itch.io page text); synthesized in code by the author", "commercial": True, "attribution": "not required", "modification": "allowed"},
    "liminal": {"title": "Free Horror SFX (VN)", "author": "Liminal Games", "url": "https://liminal-space-dev.itch.io/free-horror-sfx-sounds",
                "license": "Asset licence CC0 1.0 on itch.io; page text: commercial use OK, modify OK, no attribution, do not redistribute/resell the pack itself. Page discloses AI-assisted sounds", "commercial": True, "attribution": "not required", "modification": "allowed"},
    "pixabay": {"title": "4 individual ambiences (Alone in Room, Dark Ambience, Disturbing Horror Ambience 7, Horror Atmosphere)", "author": "freesound_community / AlesiaDavina / SoundReality via Pixabay",
                "url": "https://pixabay.com/sound-effects/", "license": "Pixabay Content License (free commercial use, no attribution; no standalone redistribution)", "commercial": True, "attribution": "not required", "modification": "allowed"},
}
BLOCKED = [{"pack": "A Horror Sound Pack (Dylan Seibert)", "url": "https://dylanseibert-audio.itch.io/a-horror-sound-pack",
            "status": "BLOCKED", "reason": "itch.io file is only a link to a 1.63 GB MEGA archive; MEGA needs its own encrypted-download client. Not downloaded. Licence on page: free for commercial use, credit REQUIRED."}]


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


packs = []
for k, meta in PACKS.items():
    d = os.path.join(RAW, k)
    files = [f for f in os.listdir(d) if os.path.isfile(os.path.join(d, f))]
    packs.append({"pack_id": k, **meta, "download_date": DATE, "download_method": "official itch.io 'No thanks, just take me to the downloads' flow (tools/audio/itch_dl.py), $0, no login",
                  "archives": [{"file": f"asset-src/audio/downloads_raw/{k}/{f}", "bytes": os.path.getsize(os.path.join(d, f)), "sha256": sha(os.path.join(d, f))} for f in sorted(files)]})
processed = json.load(open(os.path.join(MAN, "processed.json")))
ss = os.path.join(MAN, "processed_soundscape.json")
if os.path.exists(ss):
    processed += json.load(open(ss))
for p in processed:
    p["pack_id"] = p["original"].split("/")[3]
    p["author"] = PACKS[p["pack_id"]]["author"]
    p["license"] = PACKS[p["pack_id"]]["license"]
quarantine = [
    {"file": "sound/SoundDay1AndDay2.MP3", "status": "QUARANTINED (not shipped)", "reason": "No author, source or licence recorded; MP3 tags show only 'LAME3.101'. Cannot verify rights."},
    {"file": "sound/SoundDay3.mp3", "status": "QUARANTINED (not shipped)", "reason": "Tags: artist 'HearTheGame', title 'Scariest Video Game Soundtracks 1/3 - Ambience | Halloween Music MIX' -> a compilation of commercial game soundtracks (YouTube mix). Not licensed for this game."},
]
json.dump({"generated": DATE, "packs": packs, "blocked": BLOCKED, "runtime_tracks": processed, "quarantined": quarantine}, open(os.path.join(MAN, "AUDIO_ASSET_MANIFEST.json"), "w"), indent=1)
print(len(packs), len(processed))

# Third-party audio

Checked on the official itch.io pages on 2026-12-02. Each pack was downloaded for $0 through itch.io's own "No thanks, just take me to the downloads" flow. Hashes for every archive and runtime file are in `asset-src/audio/manifests/AUDIO_ASSET_MANIFEST.json`.

| Pack | Author | Licence (as published) | Credit | Shipped in game |
|---|---|---|---|---|
| Before the Silence Breaks | Depth Inside | Free for personal and commercial use | Not required | Yes: Waiting, Pressure of Silence, Something is There, Nameless (loop versions); Before the End; Death's Name (+ intro) |
| Gloomy Drone Loops | mumusi | Royalty-free, commercial use OK, edits allowed. Readme: no redistribution or resale of the files as standalone assets | Appreciated: "Music by mumusi" | Yes: loops 01, 04, 05 |
| Scary Ambient Horror Music - 5 Pack | Prime Game Sound | Free for personal or commercial projects | Appreciated | Yes: Silence LOOP, Cave of Despair LOOP |
| Darkeyes Ambient | Rob Cawley | LICENCE.txt: unlimited commercial use, edits allowed. No resale or redistribution of the files, no Content ID registration | Appreciated: "Music by Rob Cawley - https://robcawley.bandcamp.com" | Yes: Enter Sleep Mode (first 180 s), Dreamtime Healing (first 45 s) |
| Free Horror Starter Pack | N91music | CC BY 4.0 | REQUIRED if used | No (rejected, see selection report) |

All shipped authors are credited in-game (main menu, **GHI CÔNG**).

## Rules for this repository

- The raw packs in `asset-src/audio/downloads_raw/` (~1 GB) are gitignored. Never publish them, or any processed copy, as a standalone download. The Gloomy and Darkeyes licences forbid it.
- Runtime files in `public/assets/audio/` are shipped only as part of the game.
- Risk: if this repository is public, the processed files can be fetched one by one. Normal web games work this way, but the Gloomy and Darkeyes "no redistribution" terms make a private repo the safer choice.

## Quarantined (not shipped)

| File | Reason |
|---|---|
| `sound/SoundDay1AndDay2.MP3` | No author, source or licence recorded. The tags only name the encoder (LAME). |
| `sound/SoundDay3.mp3` | The tags read "HearTheGame — Scariest Video Game Soundtracks 1/3 - Ambience \| Halloween Music MIX". This is a compilation of commercial game music, so it is not licensed for this game. Removing it from the repository is recommended. It was not deleted, because the owner must decide. |

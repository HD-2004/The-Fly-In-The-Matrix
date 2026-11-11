# camwatch: camera event pipeline v1

Self-hosted event detection, recording and notification for 1-4 RTSP cameras.
Design: [`docs/pipeline/`](../docs/pipeline/). Measurements and test results: [`FINDINGS.md`](FINDINGS.md).

## Layout

```
src/camwatch/
  config.py        pydantic config, ${ENV} substitution
  source.py        FrameSource: RtspSource (ffmpeg, TCP), FileSource, ImageSequenceSource
  detector/        running_avg (default), frame_diff, mog2, knn
  state.py         per-camera state machine (events, merge window, chaining, IDLE/ACTIVE)
  worker.py        per-camera detection loop (live and replay share it)
  recorder.py      ffmpeg -c copy segment writers (main ring, sub idle tier)
  promote.py       ring -> event clip, H.264 mp4 faststart (transcodes H.265)
  events.py        SQLite (WAL) event table, janitor, disk guard
  service.py       event service: single DB writer, promotion scheduling
  notify/          Zalo client, policy (dedup, cooldown, cap, quiet hours), sender
  web/             FastAPI dashboard, auth, signed links, go2rtc live proxy
  supervisor.py    processes, heartbeat watchdog, backoff, health alerts
tools/             replay.py, bench.py, measure.py, envreport.py
tests/             pytest; `-m "not rtsp"` skips the tests that need ffmpeg + mediamtx
```

## Install (Windows, this machine)

```powershell
winget install --id Gyan.FFmpeg -e --scope user        # ffmpeg 9.0.2 was used
cd pipeline
python -m venv .venv
.venv\Scripts\python -m pip install -e .[dev]
# go2rtc (live view) and mediamtx (tests only) go in bin\ :
#   https://github.com/AlexxIT/go2rtc/releases  (go2rtc_win64.zip -> bin\go2rtc.exe)
#   https://github.com/bluenviron/mediamtx/releases (windows_amd64 zip -> bin\mediamtx\)
```

## Configure

1. `copy config.example.yaml config.yaml` and set camera names, IPs and paths. Keep `${...}` references for every secret.
2. Create `pipeline\.env` (untracked, never commit it):

   ```
   CAM_USER=...
   CAM_PASS=...
   ADMIN_PASSWORD_HASH=...   # .venv\Scripts\python -m camwatch hash-password
   LINK_SIGNING_KEY=...      # .venv\Scripts\python -m camwatch gen-key
   ZALO_BOT_TOKEN=...
   ZALO_CHAT_ID=...
   ```
3. Check a camera stream without printing its URL: put the URL in an env var, then
   `.venv\Scripts\python tools\measure.py probe CAM_FRONT_MAIN_URL`.

## Run

```powershell
.venv\Scripts\python -m camwatch run -c config.yaml
```

The dashboard listens on `web.bind` (default `127.0.0.1:8080`). It is reachable from outside only through a tunnel.

### Run at boot (documented service install, Windows)

Task Scheduler, as the logged-in user so `.env` and the venv are found:

```powershell
$a = New-ScheduledTaskAction -Execute "D:\The-Fly-In-The-Matrix\pipeline\.venv\Scripts\python.exe" `
     -Argument "-m camwatch run -c config.yaml" -WorkingDirectory "D:\The-Fly-In-The-Matrix\pipeline"
$t = New-ScheduledTaskTrigger -AtLogOn
$s = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit 0
Register-ScheduledTask -TaskName camwatch -Action $a -Trigger $t -Settings $s
```

Undo: `Unregister-ScheduledTask -TaskName camwatch`.

### Docker Compose

```powershell
copy config.docker.example.yaml config.docker.yaml   # edit cameras
docker compose up -d --build
```

`docker-compose.yml` publishes the dashboard on the host's `127.0.0.1:8080` only. Recordings go to `./storage` (or `CAMWATCH_STORAGE`).

## Tunnel (Cloudflare)

The owner does these steps; they need a Cloudflare account and a domain on it:

1. Cloudflare dashboard -> Zero Trust -> Networks -> Tunnels -> Create tunnel (cloudflared).
2. Public hostname, e.g. `cam.<your-domain>` -> service `http://camwatch:8080` (Docker) or `http://localhost:8080` (Windows service).
3. Put the tunnel token in `.env` as `TUNNEL_TOKEN=...` and run `docker compose --profile tunnel up -d`
   (or install cloudflared on Windows and run `cloudflared tunnel run --token ...`).
4. Set `web.public_base_url: https://cam.<your-domain>`.

Read FINDINGS.md "Cloudflare" first: the current terms restrict serving video through the free CDN.

## Zalo bot

1. In the Zalo app, open "Zalo Bot Manager" and create a bot; its name must start with "Bot".
2. Put the token in `.env` as `ZALO_BOT_TOKEN`.
3. Send any message to the bot from your own Zalo account, then run
   `.venv\Scripts\python -m camwatch zalo-chat-id -c config.yaml` and put the printed id in `.env` as `ZALO_CHAT_ID`.
4. `.venv\Scripts\python -m camwatch zalo-test -c config.yaml` sends one test message.

## Tools

| Command | Purpose |
|---|---|
| `python tools/replay.py clip.mp4 --detector mog2` | events of a recorded clip, same code as live |
| `python tools/bench.py bench/cdnet_manifest.json --out r.json` | four-detector comparison with bootstrap CIs |
| `python tools/measure.py transcode` | H.265 -> H.264 cost |
| `python tools/measure.py streams --n 4 --minutes 10` | CPU/RAM for N decoded sub streams |
| `python tools/envreport.py` | environment report |
| `python -m camwatch check -c config.yaml` | warnings for unwise config combinations |
| `powershell -File tools\autostart.ps1 install` | start camwatch at logon (undo: `... uninstall`) |
| `python tools/seeds.py list` | test seeds already used (research tools refuse reuse) |
| `python tools/fly_equiv.py check` | fly detector outputs still match the recorded reference |

## Which detector when

Measured on public test videos (CDnet 2014, LASIESTA) with pass bars written before each run; details and
intervals in `FINDINGS.md`. Defaults: `detector: running_avg_local`, `analysis_height: 200`,
`min_area_pct: 0.02`, `threshold: 45`. Each camera can pick its own detector.

| The scene has | `detector:` | Evidence (score vs default) | Cost at 200 rows |
|---|---|---|---|
| nothing special | `running_avg_local` | best or tied on 28 held-out CDnet runs | 1.0 ms |
| fans, a busy road, pets | `mog2` | busy scenes frame F1 0.96 vs 0.77 (N1); new people get alerts (phase 1) | 1.6 ms |
| far birds, thrown objects | `fly_stmd` | small targets frame F1 0.92 vs 0.52, 0 FA/h on real clips (phase 3) | 1.8 ms |
| night with headlights or bugs | `fly_coherent` | synthetic night +0.06; ties on real night clips (N2, N5) | 2.0 ms |
| a door where direction matters | `fly_hybrid` + `tripwires` | 97-100 % right direction without water or trees in the line zone (R1-R6) | 1.8 ms |

Not recommended: `reichardt` alone (never beat the classic detectors), `night_mode` (does not switch on
cameras with automatic gain; phase 7 rework failed), `fly_hybrid` without tripwires (same events as the default).

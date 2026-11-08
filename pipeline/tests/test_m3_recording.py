"""M3 acceptance on a local RTSP test camera (mediamtx + ffmpeg publisher).

A fake event at wall time t must give a clip covering [t - pre_roll, t + post_roll],
H.264, faststart; the ring must stay bounded. Frame barcodes map clip content
back to publish time.
"""

import json
import os
import shutil
import subprocess
import time
from pathlib import Path

import threading

import cv2
import pytest

from camwatch.source import RtspSource
from camwatch.config import RecordConfig
from camwatch.events import EventStore, Janitor, Layout
from camwatch.promote import has_faststart, probe, promote, select_segments
from camwatch.recorder import SegmentWriter, list_segments
from rtsp_camera import MediaMTX, Publisher, decode_index, wait_for_stream

pytestmark = pytest.mark.rtsp
REC = RecordConfig()


def _browser() -> str | None:
    for p in [os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
              os.path.expandvars(r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"),
              os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
              os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
              os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe")]:
        if os.path.isfile(p):
            return p
    return shutil.which("chrome") or shutil.which("msedge")


def browser_plays(clip: Path, tmp: Path) -> dict:
    """Load the clip in headless Chrome/Edge and report what the <video> element saw."""
    exe = _browser()
    if not exe:
        pytest.skip("no Chrome or Edge found")
    tmp.mkdir(parents=True, exist_ok=True)
    html = tmp / "play.html"
    html.write_text(f"""<!doctype html><body><video id=v muted preload=auto src="{clip.name}"></video>
<pre id=out>pending</pre><script>
const v=document.getElementById('v'),o=document.getElementById('out');
v.addEventListener('loadedmetadata',()=>{{v.currentTime=Math.max(0,v.duration-1);}});
v.addEventListener('seeked',()=>{{o.textContent=JSON.stringify({{ok:true,duration:v.duration,w:v.videoWidth,h:v.videoHeight,t:v.currentTime}});}});
v.addEventListener('error',()=>{{o.textContent=JSON.stringify({{ok:false,code:v.error&&v.error.code}});}});
</script></body>""")
    shutil.copy(clip, tmp / clip.name)
    out = subprocess.run([exe, "--headless=new", "--disable-gpu", "--no-first-run", "--allow-file-access-from-files",
                          f"--user-data-dir={tmp / 'profile'}", "--virtual-time-budget=15000", "--dump-dom",
                          html.as_uri()], capture_output=True, text=True, timeout=90).stdout
    start = out.find('<pre id="out">')
    txt = out[start + 14: out.find("</pre>", start)]
    return json.loads(txt) if txt.startswith("{") else {"ok": False, "raw": txt, "browser": Path(exe).name}


def _frames_index(clip: Path) -> tuple[int, int, int]:
    cap = cv2.VideoCapture(str(clip))
    idx = []
    while True:
        ok, img = cap.read()
        if not ok:
            break
        idx.append(decode_index(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)))
    cap.release()
    return idx[0], idx[-1], len(idx)


@pytest.fixture
def camera(tmp_path, request):
    codec = getattr(request, "param", "libx264")
    srv = MediaMTX(tmp_path).start()
    pub = Publisher(srv.url("main"), fps=10, gop=10, codec=codec).start()
    try:
        wait_for_stream(srv.url("main"))
        yield srv, pub
    finally:
        pub.stop()
        srv.stop()


class DetectorClock:
    """Decode the stream like the camera worker does and remember, per frame
    index (barcode), the arrival time stamped by RtspSource."""

    def __init__(self, url: str):
        self.seen: dict[int, float] = {}
        self.src = RtspSource(url, height=360)
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()

    def _run(self):
        try:
            for fr in self.src.frames():
                self.seen[decode_index(fr.gray)] = fr.ts
        except Exception:
            pass

    def frame_at(self, ts: float) -> int:
        return min(self.seen, key=lambda i: abs(self.seen[i] - ts))

    def stop(self):
        self.src.close()


def _record_fake_event(srv, pub, root: Path, lead: float = 12.0):
    lay = Layout(root)
    writer = SegmentWriter("main", srv.url("main"), lay.ring("cam"), REC.segment_seconds, audio=False)
    writer.start()
    clock = DetectorClock(srv.url("main"))
    try:
        time.sleep(lead)
        t = time.time()  # the "event": a frame the detector sees now
        pub.event_frame = clock.frame_at(t)
        pub.detector_clock = clock
        # wait for the post-roll and for the segment holding it to be closed
        deadline = time.time() + 60
        while time.time() < deadline:
            segs = list_segments(lay.ring("cam"))
            if any(s.start > t + REC.post_roll_seconds for s in segs):
                break
            time.sleep(0.5)
        segs = list_segments(lay.ring("cam"))
    finally:
        writer.stop()
        clock.stop()
    return lay, t, segs


def _frame_at(pub, wall: float) -> int:
    """Frame index the detector saw at `wall` (extrapolated at the publish fps)."""
    clock = pub.detector_clock
    k = pub.event_frame
    return k + round((wall - clock.seen[k]) * pub.fps)


def test_fake_event_clip_covers_window_and_plays(camera, tmp_path):
    srv, pub = camera
    lay, t, segs = _record_fake_event(srv, pub, tmp_path / "storage")
    start, end = t - REC.pre_roll_seconds, t + REC.post_roll_seconds
    chosen = select_segments(segs, start, end, REC.segment_seconds)
    info = promote(chosen, tmp_path / "out", start, end, snapshot_ts=t)
    first, last, n = _frames_index(info.clip)
    want_first, want_last = _frame_at(pub, start), _frame_at(pub, end)
    print(f"\nclip frames {first}..{last} ({n}), window frames {want_first}..{want_last}, "
          f"duration {info.duration_s:.2f} s, codec {info.codec_out}, faststart {info.faststart}")
    assert first <= want_first and last >= want_last
    assert info.codec_out == "h264" and info.faststart and has_faststart(info.clip)
    assert info.snapshot and info.snapshot.stat().st_size > 1000
    played = browser_plays(info.clip, tmp_path / "browser")
    print("browser:", played)
    assert played.get("ok") and played["duration"] >= REC.pre_roll_seconds + REC.post_roll_seconds


@pytest.mark.parametrize("camera", ["libx265"], indirect=True)
def test_h265_source_is_transcoded_to_h264(camera, tmp_path):
    srv, pub = camera
    assert json.loads(subprocess.run(["ffprobe", "-v", "error", "-rtsp_transport", "tcp", "-show_streams", "-of",
                                      "json", srv.url("main")], capture_output=True, text=True).stdout
                      )["streams"][0]["codec_name"] == "hevc"
    lay, t, segs = _record_fake_event(srv, pub, tmp_path / "storage")
    start, end = t - REC.pre_roll_seconds, t + REC.post_roll_seconds
    info = promote(select_segments(segs, start, end, REC.segment_seconds), tmp_path / "out", start, end)
    first, last, _ = _frames_index(info.clip)
    assert info.transcoded and info.codec_in == "hevc" and info.codec_out == "h264" and info.faststart
    assert first <= _frame_at(pub, start) and last >= _frame_at(pub, end)
    assert probe(info.clip)["streams"][0]["pix_fmt"] == "yuv420p"


def test_ring_bounded_while_recording(camera, tmp_path):
    srv, pub = camera
    lay = Layout(tmp_path / "storage")
    store = EventStore(lay.db())
    rec = RecordConfig(segment_seconds=2, main_ring_seconds=10, pre_roll_seconds=2)
    j = Janitor(store, lay, ["cam"], rec)
    w = SegmentWriter("main", srv.url("main"), lay.ring("cam"), rec.segment_seconds, audio=False)
    w.start()
    counts = []
    try:
        for _ in range(25):
            time.sleep(1)
            j.trim_rings()
            counts.append(len(list_segments(lay.ring("cam"))))
    finally:
        w.stop()
    print("\nring segment counts:", counts)
    assert max(counts) <= rec.main_ring_seconds // rec.segment_seconds + 2
    assert counts[-1] >= 3


def make_cfg(root: Path, url: str, **record):
    from camwatch.config import AppConfig

    return AppConfig.model_validate({
        "cameras": [{"name": "cam", "main_url": url, "sub_url": url, "detector": "running_avg",
                     # the barcode row changes every frame, like a timestamp overlay: mask it
                     "mask": [[[0, 0], [1, 0], [1, 0.09], [0, 0.09]]]}],
        "record": record,
        "web": {"admin_password_hash": "x", "link_signing_key": "k" * 32},
        "storage": {"root": str(root)},
    })


def test_worker_detects_and_service_promotes(camera, tmp_path):
    import queue

    from camwatch.service import EventService
    from camwatch.worker import CameraWorker

    srv, pub = camera
    root = tmp_path / "storage"
    # min_free_gb=0: the disk guard is tested separately; with the default 20 GB it deleted
    # this test's event on a host with 9.9 GB free on C: (flaky failure, see FINDINGS.md)
    cfg = make_cfg(root, srv.url("main"), merge_window_seconds=5, min_free_gb=0)
    service = EventService(cfg)
    q: queue.Queue = queue.Queue()
    writer = SegmentWriter("main", srv.url("main"), service.layout.ring("cam"), 10, audio=False)
    writer.start()
    stop = threading.Event()
    worker = CameraWorker(cfg.cameras[0], cfg, q.put)
    th = threading.Thread(target=worker.run, args=(stop,), daemon=True)
    th.start()
    msgs = []
    try:
        t_end = time.time() + 120
        motion_on = time.time() + 12
        motion_off = motion_on + 3
        while time.time() < t_end:
            now = time.time()
            if motion_on <= now < motion_off:
                pub.motion.set()
            else:
                pub.motion.clear()
            try:
                while True:
                    m = q.get_nowait()
                    msgs.append(m)
                    service.handle(m)
            except queue.Empty:
                pass
            service.tick()
            evs = list(service.store.older_than(now + 1))
            if evs and all(e.clip_status != "pending" for e in evs) and now > motion_off:
                break
            time.sleep(0.3)
    finally:
        stop.set()
        writer.stop()
        th.join(10)
    kinds = [m["kind"] for m in msgs]
    evs = service.store.older_than(time.time() + 1)
    print("\nmessages:", [k for k in kinds if k != "heartbeat"], "events:",
          [(e.id, round(e.start_ts - motion_on, 2), round(e.duration_s or 0, 2), e.clip_status) for e in evs])
    assert len(evs) == 1
    ev = evs[0]
    assert ev.status == "closed" and ev.clip_status == "ready" and ev.codec == "h264"
    assert 0 <= ev.start_ts - motion_on <= 1.0  # detection latency
    clip = root / ev.clip_path
    first, last, _ = _frames_index(clip)
    lag = 0.5  # publish -> detector clock, measured ~0.2 s
    assert pub.times[first] <= ev.start_ts - cfg.record.pre_roll_seconds + lag
    assert pub.times[last] >= ev.end_ts + cfg.record.post_roll_seconds - lag
    assert (root / ev.snapshot_path).is_file()
    assert "heartbeat" in kinds and {"open", "close", "state"} <= set(kinds)

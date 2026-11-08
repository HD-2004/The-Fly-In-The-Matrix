"""M6: kill and restart a local RTSP stream; the worker reconnects with backoff,
the offline alert fires once, and clears once when frames return."""

import os
import threading
import time

import pytest

from camwatch.config import load_config
from camwatch.supervisor import Backoff, Supervisor
from rtsp_camera import TEST_PASS, TEST_USER, MediaMTX, Publisher, wait_for_stream


class RecordingNotifier:
    def __init__(self):
        self.alerts, self.clears, self.events = [], [], []

    def event_opened(self, event_id, camera, ts, snapshot):
        self.events.append(event_id)

    def health_alert(self, key, text):  # records every call: the supervisor must call it once
        self.alerts.append((key, text))

    def health_clear(self, key, text=None):
        if text:
            self.clears.append((key, text))


def test_backoff_grows_with_jitter_and_resets():
    b = Backoff(base_s=1, max_s=8, jitter=0.3, stable_s=60)
    delays = [b.failed(0) for _ in range(6)]
    assert 0.7 <= delays[0] <= 1.3 and 1.4 <= delays[1] <= 2.6 and 2.8 <= delays[2] <= 5.2
    assert all(d <= 8 * 1.3 for d in delays) and delays[5] >= 8 * 0.7
    b.healthy_since(started=100, now=161)
    assert b.failures == 0


@pytest.mark.rtsp
def test_stream_loss_reconnect_and_single_offline_alert(tmp_path, monkeypatch):
    srv = MediaMTX(tmp_path).start()
    pub = Publisher(srv.url("cam")).start()
    wait_for_stream(srv.url("cam"))
    monkeypatch.setenv("T_CAM_USER", TEST_USER)
    monkeypatch.setenv("T_CAM_PASS", TEST_PASS)
    conf = tmp_path / "config.yaml"
    conf.write_text(f"""cameras:
  - name: cam
    main_url: rtsp://${{T_CAM_USER}}:${{T_CAM_PASS}}@127.0.0.1:{srv.port}/cam
    sub_url: rtsp://${{T_CAM_USER}}:${{T_CAM_PASS}}@127.0.0.1:{srv.port}/cam
    mask: [[[0, 0], [1, 0], [1, 0.09], [0, 0.09]]]
web:
  admin_password_hash: x
  link_signing_key: {"k" * 40}
storage:
  root: {(tmp_path / "storage").as_posix()}
record:
  min_free_gb: 0
""")
    cfg = load_config(conf, dotenv=tmp_path / "none.env")
    notifier = RecordingNotifier()
    import logging

    from camwatch.redact import install_logging

    install_logging()
    logging.getLogger("camwatch.supervisor").setLevel(logging.INFO)
    sup = Supervisor(cfg, conf, notifier=notifier, stall_s=12, offline_s=15, backoff_base_s=1, backoff_max_s=8)
    th = threading.Thread(target=sup.run, daemon=True)
    th.start()
    worker = next(u for u in sup.units if u.name == "worker:cam")
    rec_main = next(u for u in sup.units if u.name == "recorder:cam:main")
    timeline = []
    try:
        def wait_until(cond, timeout):
            end = time.time() + timeout
            while time.time() < end:
                if cond():
                    return True
                time.sleep(0.5)
            return False

        assert wait_until(lambda: time.time() - sup.last_frame["cam"] < 3 and worker.handle is not None, 40), \
            "worker never produced frames"
        t_kill = time.time()
        pub.stop()  # camera goes away
        timeline.append(("killed", 0))
        assert wait_until(lambda: "cam" in sup.offline, 40)
        timeline.append(("offline", round(time.time() - t_kill, 1)))
        time.sleep(30)  # stay down: watch the backoff
        down_restarts = [round(t - t_kill, 1) for t in worker.restart_times if t > t_kill]
        pub = Publisher(srv.url("cam")).start()
        t_back = time.time()
        assert wait_until(lambda: "cam" not in sup.offline, 60), "worker did not reconnect"
        timeline.append(("online", round(time.time() - t_back, 1)))
    finally:
        sup.shutdown()
        th.join(10)
        pub.stop()
        srv.stop()
    gaps = [round(b - a, 1) for a, b in zip(down_restarts, down_restarts[1:])]
    print("\ntimeline:", timeline, "\nworker restarts after kill (s):", down_restarts, "gaps:", gaps,
          "\nmain recorder restarts:", rec_main.restarts, "\nalerts:", notifier.alerts, "\nclears:", notifier.clears)
    offline_alerts = [a for a in notifier.alerts if a[0] == "camera.cam.offline"]
    assert len(offline_alerts) == 1
    assert notifier.clears == [("camera.cam.offline", "Camera cam is back online")]
    assert len(down_restarts) >= 3
    # exponential growth until the 8 s cap; then capped (+-30 % jitter, plus ~2-3 s for the
    # child to spawn, probe and fail, which is part of each measured gap)
    assert gaps[0] < gaps[1] < gaps[2]
    assert all(g <= 8 * 1.3 + 3 for g in gaps)
    assert rec_main.restarts >= 1
    assert os.environ["T_CAM_PASS"] not in (tmp_path / "storage").joinpath("events.db").read_bytes().decode("latin1")

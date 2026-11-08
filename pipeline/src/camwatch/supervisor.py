"""Supervisor: one worker process per camera, two recorders per camera,
go2rtc, the event service and the dashboard, with a heartbeat watchdog.

* Worker processes send heartbeats every 5 s. A worker that exits or goes
  silent for `stall_s` is killed and restarted with exponential backoff plus
  jitter; the backoff resets after `stable_s` of healthy running.
* Recorders (ffmpeg) are restarted the same way when they exit or stop writing.
* A camera without frames for `offline_s` raises one "offline" alert; it is
  cleared, with one "back online" message, when frames return.
* RTSP is always TCP (see source.rtsp_input_args).
"""

from __future__ import annotations

import logging
import multiprocessing as mp
import queue
import random
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from .config import AppConfig, load_config
from .recorder import SegmentWriter
from .redact import install_logging
from .service import EventService

log = logging.getLogger(__name__)


@dataclass
class Backoff:
    base_s: float = 1.0
    max_s: float = 60.0
    jitter: float = 0.3
    stable_s: float = 60.0
    failures: int = 0
    next_start: float = 0.0
    rng: random.Random = field(default_factory=random.Random)

    def failed(self, now: float) -> float:
        d = min(self.max_s, self.base_s * 2 ** self.failures) * (1 + self.rng.uniform(-self.jitter, self.jitter))
        self.failures += 1
        self.next_start = now + d
        return d

    def healthy_since(self, started: float, now: float) -> None:
        if self.failures and now - started >= self.stable_s:
            self.failures = 0


def _worker_main(config_path: str, cam_name: str, q) -> None:  # runs in the child process
    """Runs until the source fails (exit -> supervisor restarts it) or the
    supervisor terminates it. No shared multiprocessing.Event: terminating a
    process blocked in Event.wait() leaves the Event's condition in a state
    where the parent's Event.set() hangs (seen in the M6 test)."""
    install_logging()
    from .worker import CameraWorker

    cfg = load_config(config_path)
    cam = next(c for c in cfg.cameras if c.name == cam_name)
    CameraWorker(cam, cfg, q.put).run(threading.Event())


@dataclass
class Managed:
    name: str
    start: Callable[[], object]
    alive: Callable[[object], bool]
    last_beat: Callable[[object], float]
    stop: Callable[[object], None]
    stall_s: float
    handle: object = None
    started_at: float = 0.0
    restarts: int = 0
    backoff: Backoff = field(default_factory=Backoff)
    restart_times: list = field(default_factory=list)


class Supervisor:
    def __init__(self, cfg: AppConfig, config_path: str | Path, notifier=None, service: EventService | None = None,
                 worker_target=_worker_main, stall_s: float = 30.0, offline_s: float = 60.0,
                 backoff_base_s: float = 1.0, backoff_max_s: float = 60.0, record: bool = True,
                 clock: Callable[[], float] = time.time):
        self.cfg = cfg
        self.config_path = str(config_path)
        self.notifier = notifier
        self.service = service or EventService(cfg, notifier=notifier)
        self.clock = clock
        self.ctx = mp.get_context("spawn")
        # One queue per worker process, replaced on every restart: terminating a
        # process while it writes to a shared Queue can leave the queue's writer
        # lock held and block every other writer (multiprocessing docs).
        self.queues: dict[str, object] = {}
        self.offline_s = offline_s
        self.last_frame: dict[str, float] = {}
        self.offline: set[str] = set()
        self.units: list[Managed] = []
        self._stopping = threading.Event()
        self._running = threading.Event()
        started = clock()
        for cam in cfg.cameras:
            self.last_frame[cam.name] = started
            self.units.append(Managed(
                f"worker:{cam.name}",
                start=lambda c=cam: self._start_worker(c.name, worker_target),
                alive=lambda p: p.is_alive(),
                last_beat=lambda p, c=cam: self.last_frame.get(c.name, 0.0),
                stop=self._stop_proc, stall_s=stall_s,
                backoff=Backoff(backoff_base_s, backoff_max_s)))
            if record:
                lay = self.service.layout
                for which, url, out in (("main", cam.main_url, lay.ring(cam.name)),
                                        ("sub", cam.sub_url, lay.idle(cam.name))):
                    self.units.append(Managed(
                        f"recorder:{cam.name}:{which}",
                        start=lambda n=f"{cam.name}:{which}", u=url, o=out: self._start_recorder(n, u, o),
                        alive=lambda w: w.alive(), last_beat=lambda w: w.last_write(), stop=lambda w: w.stop(),
                        stall_s=max(stall_s, 3 * cfg.record.segment_seconds),
                        backoff=Backoff(backoff_base_s, backoff_max_s)))

    # -- process helpers ------------------------------------------------------
    def _start_worker(self, name: str, target):
        old = self.queues.pop(name, None)
        if old is not None:
            self._drain_queue(old)
            old.close()
            old.cancel_join_thread()
        q = self.ctx.Queue()
        self.queues[name] = q
        p = self.ctx.Process(target=target, args=(self.config_path, name, q),
                             name=f"camwatch-{name}", daemon=True)
        p.start()  # last_frame is NOT reset here: only real frames count, or offline never fires
        return p

    @staticmethod
    def _stop_proc(p) -> None:
        if p.is_alive():
            p.terminate()
            p.join(5)
            if p.is_alive():
                p.kill()
                p.join(5)

    def _start_recorder(self, name: str, url, out: Path):
        w = SegmentWriter(name, url.get_secret_value(), out, self.cfg.record.segment_seconds)
        w.start()
        return w

    # -- loop -------------------------------------------------------------
    def check_units(self) -> None:
        now = self.clock()
        for u in self.units:
            if u.handle is None:
                if now >= u.backoff.next_start:
                    u.handle = u.start()
                    u.started_at = now
                    u.restart_times.append(now)
                continue
            ok = u.alive(u.handle) and now - max(u.last_beat(u.handle), u.started_at) < u.stall_s
            if ok:
                u.backoff.healthy_since(u.started_at, now)
                continue
            u.stop(u.handle)
            u.handle = None
            u.restarts += 1
            delay = u.backoff.failed(now)
            log.warning("%s unhealthy; restart %d in %.1f s", u.name, u.restarts, delay)
            if u.name.startswith("worker:"):
                cam = u.name.split(":", 1)[1]
                self.service.store.set_health(f"camera.{cam}.restarts", str(u.restarts))

    def check_alerts(self) -> None:
        now = self.clock()
        for cam, last in self.last_frame.items():
            if now - last >= self.offline_s and cam not in self.offline:
                self.offline.add(cam)
                log.error("camera %s offline", cam)
                if self.notifier:
                    self.notifier.health_alert(f"camera.{cam}.offline", f"Camera {cam} is offline (no frames for "
                                                                        f"{now - last:.0f} s)")
            elif now - last < self.offline_s and cam in self.offline:
                self.offline.discard(cam)
                log.info("camera %s back online", cam)
                if self.notifier and hasattr(self.notifier, "health_clear"):
                    self.notifier.health_clear(f"camera.{cam}.offline", f"Camera {cam} is back online")
        j = self.service.janitor
        try:
            low = j.disk_free(j.layout.root) < j.required_free()
        except OSError:
            low = False
        if self.notifier:
            if low:
                self.notifier.health_alert("disk.low", "Disk space is low; oldest recordings are being deleted")
            elif hasattr(self.notifier, "health_clear"):
                self.notifier.health_clear("disk.low")

    def _handle(self, msg: dict) -> None:
        if msg.get("kind") == "heartbeat":
            self.last_frame[msg["camera"]] = self.clock()
        self.service.handle(msg)

    def _drain_queue(self, q) -> int:
        n = 0
        while True:
            try:
                msg = q.get_nowait()
            except (queue.Empty, OSError, EOFError, ValueError):
                return n
            self._handle(msg)
            n += 1

    def drain(self, timeout: float = 0.5) -> None:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if not sum(self._drain_queue(q) for q in list(self.queues.values())):
                time.sleep(0.05)

    def step(self) -> None:
        self.check_units()
        self.drain()
        self.service.tick()
        self.check_alerts()
        self.service.store.set_health("service.heartbeat", f"{self.clock():.0f}")

    def run(self) -> None:
        self._running.set()
        try:
            while not self._stopping.is_set():
                self.step()
        finally:
            self._running.clear()

    def shutdown(self) -> None:
        self._stopping.set()
        deadline = time.monotonic() + 15
        while self._running.is_set() and time.monotonic() < deadline:  # let the loop finish its step
            time.sleep(0.1)
        for u in self.units:
            if u.handle is not None:
                try:
                    u.stop(u.handle)
                except Exception:  # pragma: no cover
                    log.exception("stopping %s", u.name)
                u.handle = None

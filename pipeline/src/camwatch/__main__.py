"""camwatch command line.

    python -m camwatch run -c config.yaml        start everything
    python -m camwatch hash-password              print an argon2 hash for ADMIN_PASSWORD_HASH
    python -m camwatch gen-key                    print a random LINK_SIGNING_KEY
    python -m camwatch zalo-chat-id -c config.yaml  read chat ids after you message the bot once
    python -m camwatch zalo-test -c config.yaml     send one test message
"""

from __future__ import annotations

import argparse
import getpass
import logging
import os
import secrets
import signal
import sys
import threading
from pathlib import Path

from .redact import install_logging

log = logging.getLogger("camwatch")


def _notifier(cfg, store):
    z = cfg.notify.zalo
    if not (z.bot_token and z.chat_id and z.bot_token.get_secret_value() and z.chat_id.get_secret_value()):
        log.warning("Zalo not configured; notifications disabled")
        return None
    from .notify import ZaloNotifier
    from .notify.zalo import ZaloClient

    client = ZaloClient(z.bot_token.get_secret_value(), z.api_base)

    def nonce_for(event_id):
        ev = store.get(event_id)
        return ev.link_nonce if ev else None

    def on_sent(event_id, ts):
        store.update(event_id, notified_at=ts)
        store.set_health("notify.last", f"{event_id}")

    n = ZaloNotifier(cfg, client, z.chat_id.get_secret_value(), nonce_for, on_sent)
    n.start()
    return n


def cmd_run(args) -> int:
    import uvicorn

    from .config import load_config
    from .events import EventStore, Layout
    from .service import EventService
    from .supervisor import Supervisor
    from .web.app import create_app
    from .config import load_dotenv
    from .web.live import Go2rtc

    # go2rtc expands ${CAM_USER} etc. from ITS environment, so values that live only in
    # the untracked .env must be exported to child processes (existing env wins).
    env = dict(os.environ)
    load_dotenv(Path(args.config).resolve().parent / ".env", env)
    os.environ.update({k: v for k, v in env.items() if k not in os.environ})
    cfg = load_config(args.config)
    from .config_check import warnings as config_warnings

    for w in config_warnings(cfg):
        log.warning("config: %s", w)
    layout = Layout(Path(cfg.storage.root))
    layout.root.mkdir(parents=True, exist_ok=True)
    store = EventStore(layout.db())
    notifier = _notifier(cfg, store)
    service = EventService(cfg, store=store, notifier=notifier)
    sup = Supervisor(cfg, args.config, notifier=notifier, service=service)

    go2rtc = None
    if not args.no_live:
        go2rtc = Go2rtc(cfg.live.go2rtc.binary, Path(args.config), layout.root / "runtime", cfg.live.go2rtc.api_port)
        go2rtc.start()

    app = create_app(cfg)
    server = uvicorn.Server(uvicorn.Config(app, host=cfg.web.host, port=cfg.web.port, log_config=None,
                                           access_log=True, proxy_headers=False))
    web = threading.Thread(target=server.run, daemon=True, name="web")
    web.start()
    log.info("dashboard on http://%s", cfg.web.bind)

    def stop(*_):
        sup._stopping.set()

    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    try:
        sup.run()
    finally:
        sup.shutdown()
        server.should_exit = True
        if go2rtc:
            go2rtc.stop()
        if notifier:
            notifier.stop()
    return 0


def cmd_check(args) -> int:
    from .config import load_config
    from .config_check import warnings as config_warnings

    cfg = load_config(args.config)
    ws = config_warnings(cfg)
    for w in ws:
        print(f"warning: {w}")
    print(f"config ok, {len(ws)} warning(s)")
    return 0


def cmd_hash_password(args) -> int:
    from .web.auth import hash_password

    pw = os.environ.get("CAMWATCH_NEW_PASSWORD") or getpass.getpass("New dashboard password (12+ chars): ")
    print(hash_password(pw))
    return 0


def cmd_gen_key(args) -> int:
    print(secrets.token_urlsafe(48))
    return 0


def _zalo_client(args):
    from .config import load_config
    from .notify.zalo import ZaloClient

    cfg = load_config(args.config)
    z = cfg.notify.zalo
    if not z.bot_token:
        sys.exit("set ZALO_BOT_TOKEN first")
    return cfg, ZaloClient(z.bot_token.get_secret_value(), z.api_base)


def cmd_zalo_chat_id(args) -> int:
    _, client = _zalo_client(args)
    for u in client.get_updates():
        chat = (u.get("message") or {}).get("chat") or {}
        sender = (u.get("message") or {}).get("from") or {}
        print(f"chat_id={chat.get('id')}  from={sender.get('display_name')}  text={(u.get('message') or {}).get('text')!r}")
    return 0


def cmd_zalo_test(args) -> int:
    cfg, client = _zalo_client(args)
    chat = cfg.notify.zalo.chat_id
    if not chat:
        sys.exit("set ZALO_CHAT_ID first")
    print(client.send_message(chat.get_secret_value(), "camwatch test message"))
    return 0


def main(argv: list[str] | None = None) -> int:
    install_logging()
    ap = argparse.ArgumentParser(prog="camwatch", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("-c", "--config", default="config.yaml")
    r.add_argument("--no-live", action="store_true", help="do not start go2rtc")
    sub.add_parser("hash-password")
    sub.add_parser("gen-key")
    for name in ("zalo-chat-id", "zalo-test", "check"):
        p = sub.add_parser(name)
        p.add_argument("-c", "--config", default="config.yaml")
    args = ap.parse_args(argv)
    return {"run": cmd_run, "hash-password": cmd_hash_password, "gen-key": cmd_gen_key, "check": cmd_check,
            "zalo-chat-id": cmd_zalo_chat_id, "zalo-test": cmd_zalo_test}[args.cmd](args)


if __name__ == "__main__":
    raise SystemExit(main())

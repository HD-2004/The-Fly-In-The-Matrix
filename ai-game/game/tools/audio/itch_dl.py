"""Download free (pay-what-you-want, $0) itch.io packs through the official
"No thanks, just take me to the downloads" flow. No login, no payment.

usage:
  python itch_dl.py list <page_url>
  python itch_dl.py get  <page_url> <out_dir> [name_substring ...]
"""
import json
import os
import re
import sys

import requests

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36"}


def session_for(page):
    s = requests.Session()
    s.headers.update(UA)
    r = s.get(page, timeout=30)
    r.raise_for_status()
    m = re.search(r'name="csrf_token" value="([^"]+)"', r.text)
    if not m:
        raise SystemExit("no csrf token on page")
    return s, m.group(1), r.text


def uploads(page):
    s, csrf, html = session_for(page)
    base = page.rstrip("/")
    r = s.post(base + "/download_url", data={"csrf_token": csrf}, timeout=30)
    r.raise_for_status()
    dl = r.json().get("url")
    if not dl:
        raise SystemExit("no download_url: " + r.text[:300])
    r = s.get(dl, timeout=30)
    r.raise_for_status()
    from urllib.parse import unquote
    key = unquote(dl.split("?")[0].rstrip("/").split("/")[-1])  # requests re-encodes params
    if os.environ.get("ITCH_DEBUG"):
        print("download page:", dl)
    m = re.search(r'name="csrf_token" value="([^"]+)"', r.text)
    csrf = m.group(1) if m else csrf
    items = []
    for um in re.finditer(r'data-upload_id="(\d+)"(.{0,1500}?)</div>\s*</div>', r.text, re.S):
        uid, blob = um.group(1), um.group(2)
        name = re.search(r'class="name"[^>]*title="([^"]+)"', blob) or re.search(r'class="name"[^>]*>([^<]+)<', blob)
        size = re.search(r'class="file_size"[^>]*><span>([^<]+)<', blob)
        items.append({"id": uid, "name": name.group(1) if name else "?", "size": size.group(1) if size else "?"})
    return s, csrf, base, key, items


def main():
    cmd, page = sys.argv[1], sys.argv[2]
    s, csrf, base, key, items = uploads(page)
    if cmd == "list":
        print(json.dumps(items, indent=1))
        return
    out = sys.argv[3]
    want = [w.lower() for w in sys.argv[4:]]
    os.makedirs(out, exist_ok=True)
    for it in items:
        if want and not any(w in it["name"].lower() for w in want):
            continue
        # the download page sets a session cookie; the official button posts with these params (traced 2026-12-02)
        r = s.post(f"{base}/file/{it['id']}", params={"source": "game_download", "after_download_lightbox": 1, "as_props": 1}, data={"csrf_token": csrf}, timeout=30)
        r.raise_for_status()
        url = r.json().get("url")
        if not url:
            print("no file url for", it["name"], r.text[:400])
            continue
        path = os.path.join(out, it["name"])
        with s.get(url, stream=True, timeout=120) as d:
            d.raise_for_status()
            with open(path, "wb") as f:
                for chunk in d.iter_content(1 << 20):
                    f.write(chunk)
        print("saved", path, os.path.getsize(path))


if __name__ == "__main__":
    main()

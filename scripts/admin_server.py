"""Local look-setting tool for the Disc to Brain walkthrough.  (SPDX-License-Identifier: Apache-2.0)

Serves walkthrough/ (read only) and walkthrough-admin/ on 127.0.0.1 only, and has ONE write endpoint:
POST /api/look  {"files": {"look.css": "...", "look.json": "..."}}  ->  writes walkthrough/look.css and look.json,
and copies the font files that look uses into walkthrough/vendor/fontdant/fonts (removing unused extras).
Nothing else can be written. Own port (default 47631). No shell is ever used.

  python scripts/admin_server.py [--root DIR] [--port N]     (port 0 = pick a free one; prints "PORT n")
"""
import argparse
import json
import re
import shutil
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DEFAULT_PORT = 47631
ALLOWED = ("look.css", "look.json")
MAX_BODY = 1_000_000
SERVED = ("walkthrough", "walkthrough-admin")           # nothing else in the repo is reachable
FONT_URL = re.compile(r"url\(\s*[\"']?vendor/fontdant/fonts/([a-z0-9-]+)/([A-Za-z0-9._-]+)[\"']?\s*\)")
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
         ".png": "image/png"}
ADMIN_CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
             "font-src 'self' data:; connect-src 'self'; frame-src 'self'")


def check_css(css):
    """The published stylesheet may reference only font files in vendor/fontdant/fonts/; no @import, no markup."""
    if "@import" in css or "<" in css:
        raise ValueError("look.css may not contain @import or markup")
    found = set()
    for m in re.finditer(r"url\(([^)]*)\)", css, re.I):
        f = FONT_URL.fullmatch("url(" + m.group(1).strip() + ")")
        if not f:
            raise ValueError("look.css may only point at vendor/fontdant/fonts/")
        found.add(f.groups())
    return sorted(found)


def write_look(root, files):
    """Validate and write. Returns the font folders now shipped. Raises ValueError on anything off."""
    if not isinstance(files, dict) or not files or set(files) - set(ALLOWED):
        raise ValueError("only look.css and look.json can be written")
    if not all(isinstance(v, str) for v in files.values()):
        raise ValueError("file contents must be text")
    if "look.json" in files:
        json.loads(files["look.json"])
    used = check_css(files["look.css"]) if "look.css" in files else None
    wt = Path(root) / "walkthrough"
    src = Path(root) / "walkthrough-admin" / "vendor" / "fontdant" / "fonts"
    dst = wt / "vendor" / "fontdant" / "fonts"
    for i, f in used or ():
        if not (src / i / f).is_file():
            raise ValueError(f"font file not in the library: {i}/{f}")
    for name, text in files.items():
        tmp = wt / (name + ".tmp")
        tmp.write_text(text, encoding="utf-8", newline="\n")
        tmp.replace(wt / name)
    if used is None:
        return None
    keep = {i for i, _ in used}
    if not keep:                                           # default look: the faces the base stylesheet uses
        base = (wt / "vendor" / "fontdant" / "dist" / "fontdant-fonts.css").read_text(encoding="utf-8")
        keep = {m.group(1) for m in re.finditer(r"\.\./fonts/([a-z0-9-]+)/", base)}
        for i in keep:
            if not (dst / i).is_dir():
                shutil.copytree(src / i, dst / i)
    for i, f in used:
        (dst / i).mkdir(parents=True, exist_ok=True)
        shutil.copy2(src / i / f, dst / i / f)
        shutil.copy2(src / i / "LICENSE.txt", dst / i / "LICENSE.txt")
    for d in list(dst.iterdir()):
        if d.is_dir() and d.name not in keep:
            shutil.rmtree(d)
    return sorted(keep)


def make_handler(root, port_getter):
    root = Path(root).resolve()

    class H(BaseHTTPRequestHandler):
        server_version = "dtb-admin"

        def log_message(self, *a):
            pass

        def _send(self, code, body=b"", ctype="text/plain; charset=utf-8", extra=()):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            for k, v in extra:
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def _local_host(self):
            return self.headers.get("Host", "") in (f"127.0.0.1:{port_getter()}",)

        def do_GET(self):
            if not self._local_host():
                return self._send(403, b"local only")
            path = self.path.split("?", 1)[0]
            if path == "/":
                return self._send(302, b"", extra=(("Location", "/walkthrough-admin/"),))
            rel = path.lstrip("/")
            if rel.endswith("/"):
                rel += "index.html"
            parts = Path(rel).parts
            f = (root / rel).resolve()
            if not parts or parts[0] not in SERVED or ".." in parts or root not in f.parents or not f.is_file():
                return self._send(404, b"not found")
            extra = (("Content-Security-Policy", ADMIN_CSP),) if parts[0] == "walkthrough-admin" else ()
            self._send(200, f.read_bytes(), TYPES.get(f.suffix.lower(), "application/octet-stream"), extra)

        def do_POST(self):
            if self.path != "/api/look":
                return self._send(404, b"not found")
            if self.headers.get("Origin") != f"http://127.0.0.1:{port_getter()}" or not self._local_host():
                return self._send(403, b"local origin only")
            try:
                n = int(self.headers.get("Content-Length", "0"))
                if not 0 < n <= MAX_BODY:
                    raise ValueError("body size")
                data = json.loads(self.rfile.read(n).decode("utf-8"))
                fonts = write_look(root, data.get("files") if isinstance(data, dict) else None)
            except (ValueError, UnicodeDecodeError) as e:
                return self._send(400, json.dumps({"ok": False, "error": str(e)}).encode(), "application/json")
            self._send(200, json.dumps({"ok": True, "fonts": fonts}).encode(), "application/json")

    return H


def serve(root, port=DEFAULT_PORT):
    holder = {}
    srv = ThreadingHTTPServer(("127.0.0.1", port), make_handler(root, lambda: holder["srv"].server_address[1]))
    holder["srv"] = srv
    return srv


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent))
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--pidfile", help="write this process id here, so the stop script can end it")
    a = ap.parse_args()
    s = serve(a.root, a.port)
    if a.pidfile:
        import os
        Path(a.pidfile).parent.mkdir(parents=True, exist_ok=True)
        Path(a.pidfile).write_text(str(os.getpid()), encoding="ascii")
    if sys.stdout:
        print(f"PORT {s.server_address[1]}", flush=True)
    try:
        s.serve_forever()
    except KeyboardInterrupt:
        pass

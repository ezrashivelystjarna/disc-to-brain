"""Look-setting: the deploy folder stays free of admin files, the public page is script-free and links look.css,
the local admin server refuses anything but look.css/look.json from a local origin, Publish writes look.css,
and the admin page works in headless Chrome.  (SPDX-License-Identifier: Apache-2.0)"""
import json
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import pytest
from conftest import ROOT

sys.path.insert(0, str(ROOT / "scripts"))
import admin_server  # noqa: E402

W = ROOT / "walkthrough"
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
NODE = shutil.which("node")


# ---------- the deploy folder ----------
def test_deploy_folder_holds_no_admin_or_panel_files():
    names = {p.name for p in W.rglob("*") if p.is_file()}
    panel = {"steps.js", "shell.js", "apply.js", "panel.js", "fd-panel.js", "passview.js", "sprinkles.js", "metrics.js",
             "admin.js", "admin.css", "admin_server.py", "panel.css", "shell.css"}
    assert not (names & panel), names & panel
    assert not (W / "vendor" / "panel").exists()
    assert not list(W.rglob("*.js")), "no script of any kind under walkthrough/"
    assert not any("admin" in str(p.relative_to(W)).lower() for p in W.rglob("*")), "nothing named admin"
    assert (ROOT / "walkthrough-admin" / "index.html").is_file()           # the admin page lives outside the deploy folder
    assert not (ROOT / "walkthrough-admin").is_relative_to(W)


def test_public_page_has_no_button_no_script_and_links_look_css():
    html = (W / "index.html").read_text(encoding="utf-8")
    assert not re.search(r"<script|<button|<iframe", html, re.I)
    links = re.findall(r'<link rel="stylesheet" href="([^"]+)"', html)
    assert "look.css" in links
    assert links.index("look.css") > links.index("vendor/fontdant/dist/fontdant-fonts.css")   # after the Fournee base styles
    assert (W / "look.css").is_file() and (W / "look.json").is_file()
    assert "default-src 'self'; connect-src 'self'" in (W / "_headers").read_text(encoding="utf-8")   # CSP unchanged


def test_public_folder_ships_only_fonts_the_look_uses():
    css = (W / "look.css").read_text(encoding="utf-8")
    used = {m.group(1) for m in re.finditer(r"vendor/fontdant/fonts/([a-z0-9-]+)/", css)}
    shipped = {p.name for p in (W / "vendor" / "fontdant" / "fonts").iterdir() if p.is_dir()}
    if used:
        assert shipped == used
    else:                                                                  # default look: the base stylesheet's faces
        assert shipped == {"inter", "jetbrains-mono"}
    for d in shipped:
        assert (W / "vendor" / "fontdant" / "fonts" / d / "LICENSE.txt").is_file()


def test_admin_panel_loads_fournees_own_file_list():
    # Fournee owns the list (delivery/panel-files.json); the copy carries it as panel-files.json and load-panel.js loads it
    js = (ROOT / "walkthrough-admin" / "admin.js").read_text(encoding="utf-8")
    assert "FourneePanel.load(BASE)" in js and "load-panel.js" in js and "var SCRIPTS" not in js
    panel = ROOT / "walkthrough-admin" / "vendor" / "panel"
    files = json.loads((panel / "panel-files.json").read_text(encoding="utf-8"))
    assert files["scripts"][-1] == "steps.js" and "point.js" in files["scripts"] and "picker.js" in files["scripts"]
    for n in files["scripts"] + files["styles"] + files["extras"]:
        assert (panel / n).is_file(), n
    assert "apply.js" in files["extras"] and "addScript(BASE + 'apply.js')" in js
    stamp = (panel / "FOURNEE_VERSION").read_text(encoding="utf-8").strip()
    assert re.fullmatch(r"\d+\.\d+\.\d+ [0-9a-f]{7}", stamp), stamp
    assert files["fournee"] == stamp
    assert vendor_stamp(ROOT / "walkthrough-admin" / "vendor") == tuple(stamp.split(" "))


def vendor_stamp(folder):
    txt = (folder / "FOURNEE-VERSION.txt").read_text(encoding="utf-8")
    m = re.match(r"fournee (\d+\.\d+\.\d+) commit ([0-9a-f]{7}) \(full: [0-9a-f]{40}\)", txt)
    assert m, folder
    return m.group(1), m.group(2)


def test_notice_and_legal_cover_the_fonts():
    notice = (ROOT / "NOTICE").read_text(encoding="utf-8")
    assert "SIL Open Font License" in notice and "inter:" in notice and "jetbrains-mono:" in notice
    assert "Fournee" in (ROOT / "LEGAL.md").read_text(encoding="utf-8") and "NOTICE" in (ROOT / "LEGAL.md").read_text(encoding="utf-8")


def test_fournee_version_recorded_for_page_and_walkthrough_and_admin():
    stamps = {vendor_stamp(p) for p in (ROOT / "page" / "vendor", W / "vendor", ROOT / "walkthrough-admin" / "vendor")}
    assert len(stamps) == 1, stamps   # all three copies from the same Fournee


def test_look_css_and_admin_css_use_fournee_only_and_nothing_under_12px():
    # look.css is the generated recipe (role values are its job); the hand-written admin.css must name roles only
    css = (W / "look.css").read_text(encoding="utf-8")
    for m in re.finditer(r"font-size:\s*(\d+(?:\.\d+)?)px", css):
        assert float(m.group(1)) >= 12
    admin = (ROOT / "walkthrough-admin" / "admin.css").read_text(encoding="utf-8")
    assert not re.search(r"#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(", admin)
    assert not re.search(r"font-family:(?!\s*var\(--fd-)", admin)
    for m in re.finditer(r"font-size:\s*(\d+(?:\.\d+)?)px", admin):
        assert float(m.group(1)) >= 12


# ---------- the local admin server ----------
@pytest.fixture()
def server(tmp_path):
    root = tmp_path / "repo"
    shutil.copytree(W, root / "walkthrough")
    shutil.copytree(ROOT / "walkthrough-admin", root / "walkthrough-admin")
    (root / "secret.txt").write_text("private", encoding="utf-8")
    srv = admin_server.serve(root, 0)
    import threading
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]
    yield root, port
    srv.shutdown()
    srv.server_close()


def post(port, body, origin="auto", path="/api/look", host=None):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    if origin == "auto":
        origin = f"http://127.0.0.1:{port}"
    if origin:
        req.add_header("Origin", origin)
    if host:
        req.add_header("Host", host)
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def test_server_binds_to_loopback_only(server):
    _, port = server
    assert admin_server.serve.__defaults__ == (admin_server.DEFAULT_PORT,)
    assert admin_server.DEFAULT_PORT not in (3000, 4173, 5173, 8000, 8080, 8765, 9333)


def test_server_serves_only_the_two_folders(server):
    root, port = server
    get = lambda p: urllib.request.urlopen(f"http://127.0.0.1:{port}{p}")
    assert get("/walkthrough/index.html").status == 200
    for bad in ("/secret.txt", "/walkthrough/../secret.txt", "/%2e%2e/secret.txt"):
        with pytest.raises(urllib.error.HTTPError) as e:
            get(bad)
        assert e.value.code == 404


def test_server_rejects_other_names(server):
    root, port = server
    before = (root / "walkthrough" / "index.html").read_text(encoding="utf-8")
    for files in ({"index.html": "x"}, {"look.css": "", "evil.js": "x"}, {"../x.css": "x"}, {}, "look.css", {"look.css": 5}):
        code, _ = post(port, {"files": files})
        assert code == 400, files
    assert (root / "walkthrough" / "index.html").read_text(encoding="utf-8") == before
    assert post(port, {"files": {"look.css": "@import url(x);"}})[0] == 400
    assert post(port, {"files": {"look.css": "a{background:url(https://evil.example/x.png)}"}})[0] == 400
    assert post(port, {"files": {"look.css": "", "look.json": "not json"}})[0] == 400
    assert post(port, {"files": {"look.css": "a{src:url(vendor/fontdant/fonts/inter/nope.woff2)}"}})[0] == 400
    assert post(port, {"files": {"look.css": ""}}, path="/api/other")[0] == 404


def test_server_rejects_non_local_origins(server):
    root, port = server
    body = {"files": {"look.css": "/* x */"}}
    for origin in ("http://evil.example", f"http://localhost:{port}", "http://127.0.0.1:1", None, "null"):
        assert post(port, body, origin=origin)[0] == 403, origin
    assert post(port, body, host="evil.example")[0] == 403
    assert "x */" not in (root / "walkthrough" / "look.css").read_text(encoding="utf-8")


def test_publish_writes_look_css_and_only_the_fonts_it_uses(server):
    root, port = server
    css = ":root:root:root {\n  --fr-accent: #123456;\n}\n@font-face { font-family: \"Lora fd-text\"; src: url(\"vendor/fontdant/fonts/lora/lora-latin-wght.woff2\") format(\"woff2\"); }\n"
    lib = root / "walkthrough-admin" / "vendor" / "fontdant" / "fonts" / "lora"
    fname = next(p.name for p in lib.glob("*.woff2"))
    css = css.replace("lora-latin-wght.woff2", fname)
    code, res = post(port, {"files": {"look.css": css, "look.json": json.dumps({"name": "t"})}})
    assert code == 200 and res["ok"] and res["fonts"] == ["lora"]
    assert (root / "walkthrough" / "look.css").read_text(encoding="utf-8") == css
    assert json.loads((root / "walkthrough" / "look.json").read_text(encoding="utf-8")) == {"name": "t"}
    fonts = root / "walkthrough" / "vendor" / "fontdant" / "fonts"
    assert {p.name for p in fonts.iterdir()} == {"lora"}
    assert (fonts / "lora" / fname).is_file() and (fonts / "lora" / "LICENSE.txt").is_file()
    # back to the default look restores the base stylesheet's faces
    assert post(port, {"files": {"look.css": "/* empty */\n"}})[1]["fonts"] == ["inter", "jetbrains-mono"]
    assert {p.name for p in fonts.iterdir()} == {"inter", "jetbrains-mono"}


# ---------- the admin page in headless Chrome ----------
@pytest.mark.skipif(not (NODE and CHROME.is_file() and (ROOT / "page" / "node_modules" / "playwright-core").is_dir()),
                    reason="needs node, Chrome and page/node_modules/playwright-core")
def test_admin_page_in_headless_chrome(server, tmp_path):
    root, port = server
    shot = tmp_path / "drawer.png"
    r = subprocess.run([NODE, str(ROOT / "tests" / "e2e_admin.mjs"), f"http://127.0.0.1:{port}", str(shot)],
                       capture_output=True, text=True, timeout=180, creationflags=0x08000000)
    print(r.stdout, r.stderr)
    assert r.returncode == 0, r.stdout + r.stderr
    assert shot.is_file()
    assert "--fr-accent:" in (root / "walkthrough" / "look.css").read_text(encoding="utf-8")

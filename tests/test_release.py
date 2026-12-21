# SPDX-License-Identifier: Apache-2.0
import importlib.util
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("mr", ROOT / "scripts" / "make_release.py")
mr = importlib.util.module_from_spec(spec); spec.loader.exec_module(mr)


def test_release_zip_contents(tmp_path):
    z = zipfile.ZipFile(mr.build("9.9.9", tmp_path / "r.zip"))
    names = z.namelist()
    for must in ("READ ME FIRST.txt", "Start Here (Windows).cmd", "launcher/dtb-start.ps1",
                 "launcher/image.cfg", "walkthrough/index.html", "LICENSE.txt", "NOTICE.txt"):
        assert must in names, must
    bad = [n for n in names if any(s in n.lower() for s in
           ("admin", "weights", "testdata", ".nii", "dicom", ".pth", "placeholders.md", "tmp/"))]
    assert not bad, bad
    first = z.read("READ ME FIRST.txt").decode()
    assert mr.NOT_FOR_DIAGNOSIS in first and "9.9.9" in first
    assert "talk to your doctor" in first


def test_site_has_page_download_and_no_admin(tmp_path):
    spec2 = importlib.util.spec_from_file_location("ms", ROOT / "scripts" / "make_site.py")
    ms = importlib.util.module_from_spec(spec2); spec2.loader.exec_module(ms)
    site = ms.build("9.9.9", tmp_path / "site")
    assert (site / "index.html").is_file() and (site / "_headers").is_file()
    assert (site / "download" / "disc-to-brain-windows.zip").is_file()
    names = [p.relative_to(site).as_posix() for p in site.rglob("*")]
    assert not [n for n in names if "admin" in n or n.endswith("PLACEHOLDERS.md")]
    assert 'href="download/disc-to-brain-windows.zip"' in (site / "index.html").read_text(encoding="utf-8")


def test_site_ships_whole_font_library(tmp_path):
    spec2 = importlib.util.spec_from_file_location("ms2", ROOT / "scripts" / "make_site.py")
    ms = importlib.util.module_from_spec(spec2); spec2.loader.exec_module(ms)
    site = ms.build("9.9.9", tmp_path / "site")
    lib = ROOT / "walkthrough-admin" / "vendor" / "fontdant" / "fonts"
    want = {p.name for p in lib.iterdir() if p.is_dir()}
    have = {p.name for p in (site / "vendor" / "fontdant" / "fonts").iterdir() if p.is_dir()}
    assert want <= have


def test_edge_look_serve_matches_tools_admin():
    other = ROOT.parent / "tools-admin" / "edge" / "look-serve.js"
    if other.is_file():
        assert (ROOT / "edge" / "look-serve.js").read_bytes() == other.read_bytes()

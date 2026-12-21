"""Walkthrough page: exact lines, strict CSP, nothing off-origin, anchors the launcher opens.
(SPDX-License-Identifier: Apache-2.0)"""
import re

from conftest import ROOT

from pipeline import NOT_FOR_DIAGNOSIS

W = ROOT / "walkthrough"
WORRY = ("Odd shapes usually mean the software struggled with your scan, not that something is wrong. "
         "If you are worried about your health, talk to your doctor.")
BANNED = re.compile(r"lesion|abnormal|atrophy|normal range|percentile", re.I)


def page():
    return (W / "index.html").read_text(encoding="utf-8")


def test_exact_lines_on_page():
    html = page()
    assert NOT_FOR_DIAGNOSIS in html
    assert WORRY in html
    assert not BANNED.search(html)


def test_headers_file_has_the_strict_csp():
    h = (W / "_headers").read_text(encoding="utf-8")
    assert "Content-Security-Policy: default-src 'self'; connect-src 'self'" in h


def test_page_is_csp_clean_and_stays_on_origin():
    html = page()
    assert not re.search(r"<script", html, re.I)          # no script at all
    assert not re.search(r"<style|\sstyle=|\son\w+=", html, re.I)  # no inline style or handlers
    assert not re.search(r"src=\"(https?:)?//", html)    # nothing off-origin loaded
    # plain links may go only to Ezra's own sites: the tool hosts or his main site (a link is not a request)
    for m in re.finditer(r"href=\"((?:https?:)?//[^\"]*)\"", html):
        assert re.match(r"https://([a-z0-9-]+\.tools\.)?ezrashively\.com(/|$)", m.group(1)), m.group(1)
    assert not re.search(r"<link[^>]+href=\"(https?:)?//", html)    # no off-origin stylesheets
    css = (W / "walkthrough.css").read_text(encoding="utf-8")
    assert "http" not in css.replace("http-equiv", "")


def test_fournee_only_no_hard_coded_colours_or_tiny_type():
    css = (W / "walkthrough.css").read_text(encoding="utf-8")
    assert not re.search(r"#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(", css)
    assert not re.search(r"font-family:(?!\s*var\(--fd-)", css)
    for m in re.finditer(r"font-size:\s*(\d+(?:\.\d+)?)px", css):
        assert float(m.group(1)) >= 12
    assert (W / "vendor" / "frosting" / "dist" / "frosting.css").is_file()


def test_launcher_steps_exist_as_anchors():
    html = page()
    ps = (ROOT / "launcher" / "dtb-start.ps1").read_text(encoding="utf-8")
    steps = set(re.findall(r"'(install-docker|start-docker|more-memory|no-dicom|no-3d-t1|disk-space)'", ps))
    assert steps >= {"install-docker", "start-docker", "more-memory", "no-dicom", "no-3d-t1", "disk-space"}
    for s in steps:
        assert f'id="{s}"' in html


def test_required_topics_covered():
    html = page().lower()
    for word in ("usb", "wsl", "restart", "virtualization", "more info", "run anyway", "not enough memory",
                 "2d", "docker desktop 4."):
        assert word in html, word


def test_every_image_is_a_marked_placeholder_or_real():
    html = page()
    imgs = re.findall(r'<img[^>]*src="([^"]+)"[^>]*alt="([^"]*)"', html)
    assert imgs
    for src, alt in imgs:
        assert alt.strip()
        assert (W / src).is_file()
        if "placeholder" in src:
            assert "PLACEHOLDER" in (W / src).read_text(encoding="utf-8")

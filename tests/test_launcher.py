"""Launcher logic against a stubbed docker. (SPDX-License-Identifier: Apache-2.0)

Hosted CI cannot run the real container, so these tests drive the real launcher script with a fake
`docker` (tests/stub/stub_docker.py) and a bypassed folder picker.
"""
import os
import re
import subprocess
import sys

import pytest
from conftest import ROOT

from pipeline import NOT_FOR_DIAGNOSIS

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="the launcher is Windows only")
LAUNCHER = ROOT / "Start Here (Windows).cmd"
NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
TRACE = re.compile(r"Traceback|File \".*\", line|Exception|at System\.|CategoryInfo", re.I)


def make_disc(tmp_path):
    d = tmp_path / "My MRI disc"
    (d / "PT000000").mkdir(parents=True, exist_ok=True)
    (d / "PT000000" / "IM0001").write_bytes(b"x" * 1000)
    (d / "DICOMDIR").write_bytes(b"y" * 100)
    return d


def run(tmp_path, scenario="ok", disc=True, out_root=None, home=None, docker="stub", extra=None, tail_ok=True):
    stub = tmp_path / "stubbin"
    stub.mkdir(exist_ok=True)
    (stub / "docker.cmd").write_text(f'@"{sys.executable}" "{ROOT / "tests" / "stub" / "stub_docker.py"}" %*\r\n')
    log = tmp_path / "stub.log"
    log.write_text("")
    env = dict(os.environ)
    env.update({
        "DTB_STUB_SCENARIO": scenario, "DTB_STUB_LOG": str(log), "DTB_NO_OPEN": "1", "DTB_NO_PAUSE": "1",
        "DTB_DOCKER": str(stub / "docker.cmd") if docker == "stub" else str(tmp_path / "no-such-docker.exe"),
        "DTB_OUT_ROOT": str(out_root or tmp_path / "Disc to Brain"),
        "DTB_WEIGHTS_DIR": str(tmp_path / "weights"),
        "LOCALAPPDATA": str(tmp_path / "localappdata"),
    })
    if disc:
        env["DTB_DISC"] = str(make_disc(tmp_path))
    if home:
        env["DTB_HOME"] = str(home)
        env.pop("DTB_OUT_ROOT")
    env.update(extra or {})
    r = subprocess.run([str(LAUNCHER)], env=env, capture_output=True, text=True, creationflags=NOWIN,
                       stdin=subprocess.DEVNULL, timeout=120)
    return r.returncode, r.stdout + r.stderr, log.read_text()


def test_happy_path(tmp_path):
    rc, out, log = run(tmp_path)
    assert rc == 0, out
    assert NOT_FOR_DIAGNOSIS in out
    m = re.search(r"OPEN: (.+)", out)
    assert m, out
    folder = m.group(1).strip()
    assert (tmp_path / "Disc to Brain") in __import__("pathlib").Path(folder).parents
    names = {p.name for p in __import__("pathlib").Path(folder).iterdir()}
    assert {"labels.nii.gz", "README.txt", "report.txt", "disc"} <= names
    assert (__import__("pathlib").Path(folder) / "disc" / "DICOMDIR").is_file()  # disc copied alongside
    assert not TRACE.search(out)


def test_processing_has_no_network_and_weights_step_never_sees_the_scan(tmp_path):
    rc, out, log = run(tmp_path)
    assert rc == 0, out
    runs = [l for l in log.splitlines() if l.startswith("run ")]
    fetch = [l for l in runs if " fetch" in l][0]
    proc = [l for l in runs if " process" in l][0]
    assert "--network none" in proc and "--memory=6g" in proc and ":/in:ro" in proc
    assert ":/in" not in fetch and "My MRI disc" not in fetch and "Disc to Brain" not in fetch


def test_weights_fetched_only_once(tmp_path):
    run(tmp_path)
    _, out, log = run(tmp_path)  # second run: weights already there
    assert " fetch" not in log


@pytest.mark.parametrize("scenario,msg_id", [
    ("stopped", "E02"), ("lowmem", "E05"), ("nodicom", "E03"), ("not1", "E04"),
    ("diskfull", "E06"), ("oom", "E05"), ("memstop", "E05"), ("nonet", "E07"), ("crash", "E09"),
])
def test_error_paths_have_ids_and_no_traceback(tmp_path, scenario, msg_id):
    rc, out, log = run(tmp_path, scenario)
    assert rc != 0
    assert f"[{msg_id}]" in out, out
    assert not TRACE.search(out), out
    assert NOT_FOR_DIAGNOSIS in out


def test_docker_missing(tmp_path):
    rc, out, _ = run(tmp_path, docker="none")
    assert rc != 0 and "[E01]" in out and not TRACE.search(out)
    assert re.search(r"OPEN: .*walkthrough.*#install-docker", out)


def test_docker_stopped_opens_walkthrough_at_the_right_step(tmp_path):
    rc, out, _ = run(tmp_path, "stopped")
    assert re.search(r"OPEN: .*walkthrough.*#start-docker", out)


def test_no_folder_chosen_is_not_an_error_trace(tmp_path):
    rc, out, _ = run(tmp_path, disc=False, extra={"DTB_PICK_CANCEL": "1"})
    assert "[I01]" in out and not TRACE.search(out)


def test_missing_image_goes_through_the_build_hook(tmp_path):
    rc, out, log = run(tmp_path, "noimage")
    assert rc == 0, out
    assert any(l.startswith("build ") for l in log.splitlines())
    # with a registry set, the download is tried first and its failure falls back to the build
    assert any(l.startswith("pull ") for l in log.splitlines())


def test_missing_image_is_downloaded_from_the_registry(tmp_path):
    rc, out, log = run(tmp_path, "pullok")
    assert rc == 0, out
    lines = log.splitlines()
    assert any(l.startswith("pull -q ghcr.io/ezrashivelystjarna/disc-to-brain:") for l in lines)
    assert not any(l.startswith("build ") for l in lines)


@pytest.mark.parametrize("folder", ["OneDrive", "OneDrive - Contoso", "iCloudDrive", "iCloud Drive"])
def test_synced_output_folder_warns(tmp_path, folder):
    rc, out, _ = run(tmp_path, out_root=tmp_path / folder / "Disc to Brain")
    assert rc == 0, out
    assert "[W01]" in out


def test_plain_folder_does_not_warn(tmp_path):
    rc, out, _ = run(tmp_path)
    assert "[W01]" not in out


def test_default_folder_in_a_synced_home_is_redirected(tmp_path):
    rc, out, _ = run(tmp_path, home=tmp_path / "OneDrive - Contoso")
    assert rc == 0, out
    assert "[W01]" in out
    folder = re.search(r"OPEN: (.+)", out).group(1).strip()
    assert "OneDrive" not in folder and str(tmp_path / "localappdata") in folder


def test_disk_too_small_is_caught_before_copying(tmp_path):
    rc, out, _ = run(tmp_path, extra={"DTB_FAKE_FREE_BYTES": "1000"})
    assert rc != 0 and "[E06]" in out and not TRACE.search(out)


def test_launcher_text_is_plain_and_carries_the_line():
    src = (ROOT / "launcher" / "dtb-start.ps1").read_text(encoding="utf-8") + LAUNCHER.read_text(encoding="utf-8")
    assert NOT_FOR_DIAGNOSIS in src
    assert not re.search(r"lesion|abnormal|atrophy|normal range|percentile", src, re.I)

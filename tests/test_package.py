"""Output package: three files, no identifiers, plain exit codes. (SPDX-License-Identifier: Apache-2.0)"""
import gzip
import re

import nibabel as nib
import numpy as np
import pytest
from conftest import ROOT

from pipeline import NOT_FOR_DIAGNOSIS, __main__ as cli, package

WORRY = ("Odd shapes usually mean the software struggled with your scan, not that something is wrong. "
         "If you are worried about your health, talk to your doctor.")
BANNED = re.compile(r"lesion|abnormal|atrophy|normal range|percentile", re.I)
INFO = {"source": "dicom", "series_number": 2, "series_description": "T1_MPRAGE_SAG_PRE", "images": 176}
REP = {"widened": 0, "brain_touches_scan_edge": False}


def make(out, touches=False):
    labels = np.zeros((6, 6, 6), dtype=np.int16)
    labels[2:4, 2:4, 2:4] = 2
    rep = dict(REP, brain_touches_scan_edge=touches)
    package.write_outputs(out, labels, np.eye(4), INFO, rep, {"total_s": 1.0}, {"maxrss_mb": 1}, 4, json_report=False)


def test_exactly_three_files_no_sidecars(tmp_path):
    make(tmp_path)
    assert sorted(p.name for p in tmp_path.iterdir()) == ["README.txt", "labels.nii.gz", "report.txt"]


def test_header_text_fields_are_empty(tmp_path):
    make(tmp_path)
    h = nib.load(str(tmp_path / "labels.nii.gz")).header
    assert bytes(h["descrip"]).strip(b"\0") == b""
    assert bytes(h["aux_file"]).strip(b"\0") == b""
    assert bytes(h["db_name"]).strip(b"\0") == b""
    assert h.extensions == [] or len(h.extensions) == 0


def test_text_files_carry_lines_and_no_banned_words(tmp_path):
    make(tmp_path)
    for name in ("README.txt", "report.txt"):
        t = (tmp_path / name).read_text(encoding="utf-8")
        assert NOT_FOR_DIAGNOSIS in t and WORRY in t
        assert not BANNED.search(t)
    assert "T1_MPRAGE_SAG_PRE" in (tmp_path / "report.txt").read_text(encoding="utf-8")


def test_report_warns_when_brain_touches_edge(tmp_path):
    make(tmp_path, touches=True)
    assert "cut off" in (tmp_path / "report.txt").read_text(encoding="utf-8").lower()


def test_json_report_only_when_asked(tmp_path):
    labels = np.zeros((4, 4, 4), dtype=np.int16)
    package.write_outputs(tmp_path, labels, np.eye(4), INFO, REP, {}, {}, 4, json_report=True)
    assert (tmp_path / "report.json").is_file()


def run_cli(tmp_path, monkeypatch, capsys, found=None):
    w = tmp_path / "w"
    w.mkdir()
    (w / cli.WEIGHTS_NAME).write_bytes(b"x")
    monkeypatch.setattr(cli, "weights_ok", lambda p: True)
    disc = tmp_path / "disc"
    disc.mkdir()
    if found is not None:
        from pipeline import series
        monkeypatch.setattr(series, "scan_series", lambda folder: found)
    rc = cli.main(["process", "--input", str(disc), "--weights", str(w), "--out", str(tmp_path / "o")])
    return rc, capsys.readouterr()


def test_no_dicom_exit_code(tmp_path, monkeypatch, capsys):
    rc, cap = run_cli(tmp_path, monkeypatch, capsys)
    assert rc == 4
    assert "Traceback" not in cap.out + cap.err
    assert not (tmp_path / "o" / "labels.nii.gz").exists()


def test_no_3d_t1_exit_code(tmp_path, monkeypatch, capsys):
    found = {"u": {"number": 1, "description": "T2_AXIAL", "files": ["a"], "is3d": False}}
    rc, cap = run_cli(tmp_path, monkeypatch, capsys, found)
    assert rc == 5
    assert "T2_AXIAL" in cap.out and "Traceback" not in cap.out + cap.err


def test_disk_full_exit_code(tmp_path, monkeypatch, capsys):
    def boom(*a, **k):
        raise OSError(28, "No space left on device")
    monkeypatch.setattr(package, "write_outputs", boom)
    monkeypatch.setattr(cli, "find_input", lambda a: (nib.Nifti1Image(np.ones((4, 4, 4), np.float32), np.eye(4)), INFO, {}))
    from pipeline import locate, segment
    monkeypatch.setattr(segment, "load_net", lambda *a: None)
    monkeypatch.setattr(locate, "segment_scan", lambda *a, **k: (np.zeros((4, 4, 4), np.int16), {}, dict(REP)))
    rc, cap = run_cli(tmp_path, monkeypatch, capsys)
    assert rc == 6
    assert "Traceback" not in cap.out + cap.err


def test_memory_stop_has_its_own_code():
    from pipeline import locate
    assert issubclass(locate.MemoryStop, locate.StopRun)

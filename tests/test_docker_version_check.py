# SPDX-License-Identifier: Apache-2.0
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("cdd", Path(__file__).resolve().parent.parent / "scripts" / "check_docker_desktop.py")
cdd = importlib.util.module_from_spec(spec); spec.loader.exec_module(cdd)


def test_reads_page_version():
    assert cdd.tested_version(cdd.PAGE.read_text(encoding="utf-8"))[0] == 4


def test_feed_parse_takes_highest():
    assert cdd.latest_version('shortVersionString="4.70.1" x shortVersionString="4.71.0"') == (4, 71)


def test_gap_rule():
    assert cdd.behind((4, 72), (4, 73)) == 1
    assert cdd.behind((4, 72), (4, 74)) == 2
    assert cdd.behind((4, 72), (5, 0)) == 99

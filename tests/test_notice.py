# SPDX-License-Identifier: Apache-2.0
"""The exact not-for-diagnosis line must appear wherever the project prints or states a notice."""
from conftest import ROOT

from pipeline import NOT_FOR_DIAGNOSIS

LINE = "For education and display only. Not a medical device. Not for diagnosis or treatment."


def test_constant_is_exact():
    assert NOT_FOR_DIAGNOSIS == LINE


def test_readme_carries_line_and_credits():
    text = (ROOT / "README.md").read_text(encoding="utf-8")
    assert LINE in text
    assert "not a clinical tool" in text.lower()
    assert "Chris Rorden" in text


def test_runner_prints_line():
    src = (ROOT / "scripts" / "run_testdiscs.py").read_text(encoding="utf-8")
    assert "NOT_FOR_DIAGNOSIS" in src and "print(NOT_FOR_DIAGNOSIS" in src

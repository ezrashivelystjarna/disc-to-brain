# SPDX-License-Identifier: Apache-2.0
"""The series finder picks the 3D T1 on both test discs and rejects the localizer."""
import pytest
from conftest import ROOT

from pipeline import series

DISCS = [ROOT / "testdata" / "dicom" / d for d in ("uncompressed", "jpeg2000")]


@pytest.mark.parametrize("disc", DISCS, ids=lambda p: p.name)
def test_picks_t1(disc):
    if not disc.exists():
        pytest.skip("test discs not built (python testdata/make_dicom.py)")
    found = series.scan_series(disc)
    assert len(found) == 2
    pick = series.pick_t1(found)
    assert pick["number"] == 2
    assert pick["description"] == "T1_MPRAGE_SAG_PRE"


def test_rules():
    s = lambda d, is3d=True: {"description": d, "is3d": is3d, "files": [], "number": 1}
    assert series.is_candidate(s("T1_MPRAGE_SAG_PRE"))
    assert series.is_candidate(s("3D SAG SPGR"))
    assert not series.is_candidate(s("T1 MPRAGE POST GAD"))
    assert not series.is_candidate(s("LOCALIZER"))
    assert not series.is_candidate(s("T1 FLAIR"))
    assert not series.is_candidate(s("T1_MPRAGE", is3d=False))
    assert series.pick_t1({}) is None

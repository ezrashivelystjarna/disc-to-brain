# SPDX-License-Identifier: Apache-2.0
"""Tests for the synthetic DICOM discs. Run: python -m pytest testdata/test_dicom.py

Builds the discs (one command, make_dicom.main) if they are missing.
"""
import re
import sys
from pathlib import Path

import nibabel as nib
import numpy as np
import pydicom
import pytest
from pydicom.fileset import FileSet
from pydicom.uid import ExplicitVRLittleEndian, JPEG2000Lossless

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_dicom as md  # noqa: E402

# Copied from C:\dev\GitHub\Proteus\scripts\synthseg_pipeline.py
T1_WORDS = re.compile(r"MP-?RAGE|SPGR|FSPGR|T1", re.I)
NOT_PRE = re.compile(r"\+C|POST|GAD|MPR$|\bMPR\b|NQ|LOC", re.I)

DISCS = {"uncompressed": ExplicitVRLittleEndian, "jpeg2000": JPEG2000Lossless}


@pytest.fixture(scope="session", autouse=True)
def built():
    if not all((md.DISC_ROOT / n / "DICOMDIR").exists() for n in DISCS) or not md.DERIVED.exists():
        assert md.main() == 0


@pytest.fixture(scope="session")
def source():
    return nib.load(str(md.DERIVED))


def series_of(disc):
    """{series_number: (description, [datasets sorted by file id], is_3d)} read via DICOMDIR."""
    fs = FileSet(md.DISC_ROOT / disc / "DICOMDIR")
    out = {}
    for inst in fs:
        ds = inst.load()
        num = int(ds.SeriesNumber)
        d = out.setdefault(num, [ds.SeriesDescription, [], ds.MRAcquisitionType == "3D"])
        d[1].append(ds)
    return out


def pick_t1(series):
    """Same selection rule as the ported series finder."""
    cands = [(n, s) for n, s in series.items()
             if T1_WORDS.search(s[0]) and not NOT_PRE.search(s[0]) and s[2] and "FLAIR" not in s[0].upper()]
    return max(cands, key=lambda c: len(c[1][1]))[0] if cands else None


def stack(slices):
    """Order slices by position along the slice normal; return (volume, affine)."""
    ds0 = slices[0]
    row = np.array(ds0.ImageOrientationPatient[:3], float)
    col = np.array(ds0.ImageOrientationPatient[3:], float)
    normal = np.cross(row, col)
    slices = sorted(slices, key=lambda d: float(np.dot(normal, d.ImagePositionPatient)))
    vol = np.stack([d.pixel_array.T for d in slices])  # vol[i, col, row]
    pos = np.array([d.ImagePositionPatient for d in slices], float)
    step = (pos[1] - pos[0])
    lps_affine = np.eye(4)
    lps_affine[:3, 0] = step
    lps_affine[:3, 1] = row * float(ds0.PixelSpacing[1])
    lps_affine[:3, 2] = col * float(ds0.PixelSpacing[0])
    lps_affine[:3, 3] = pos[0]
    return vol, np.diag([-1, -1, 1, 1]) @ lps_affine  # to RAS


@pytest.mark.parametrize("disc", DISCS)
def test_layout_and_series(disc):
    root = md.DISC_ROOT / disc
    assert (root / "DICOMDIR").is_file()
    series = series_of(disc)
    assert sorted(series) == [md.DECOY_SERIES_NUMBER, md.T1_SERIES_NUMBER]
    assert series[md.T1_SERIES_NUMBER][0] == md.T1_DESCRIPTION
    assert len(series[md.DECOY_SERIES_NUMBER][1]) == md.DECOY_SLICES
    # nested like a clinical disc: patient/study/series/image
    assert all(len(p.relative_to(root).parts) == 4 for p in root.rglob("IM*"))


@pytest.mark.parametrize("disc", DISCS)
def test_finder_picks_t1_and_rejects_decoy(disc):
    series = series_of(disc)
    assert pick_t1(series) == md.T1_SERIES_NUMBER
    decoy = series[md.DECOY_SERIES_NUMBER]
    assert not (T1_WORDS.search(decoy[0]) and not NOT_PRE.search(decoy[0]) and decoy[2])


@pytest.mark.parametrize("disc,ts", DISCS.items())
def test_transfer_syntax(disc, ts):
    for ds in sum((s[1] for s in series_of(disc).values()), []):
        assert ds.file_meta.TransferSyntaxUID == ts


@pytest.mark.parametrize("disc", DISCS)
def test_matches_derived_source(disc, source):
    vol, affine = stack(series_of(disc)[md.T1_SERIES_NUMBER][1])
    src = np.asarray(source.dataobj)
    assert vol.shape == source.shape == (146, 256, 256)
    assert np.allclose(np.linalg.norm(affine[:3, :3], axis=0), [1.2, 1.0, 1.0], atol=1e-4)
    assert np.allclose(affine, source.affine, atol=1e-3)
    assert nib.aff2axcodes(affine) == nib.aff2axcodes(source.affine) == ("R", "A", "S")
    assert np.array_equal(vol, src)


def test_derived_differs_from_cubic_source(source):
    orig = nib.load(str(md.SRC))
    assert tuple(np.round(orig.header.get_zooms()[:3], 4)) == (1.0, 1.0, 1.0)
    assert tuple(np.round(source.header.get_zooms()[:3], 4)) == (1.2, 1.0, 1.0)
    assert np.issubdtype(source.get_data_dtype(), np.integer)


def test_both_discs_identical_pixels():
    a, _ = stack(series_of("uncompressed")[md.T1_SERIES_NUMBER][1])
    b, _ = stack(series_of("jpeg2000")[md.T1_SERIES_NUMBER][1])
    assert np.array_equal(a, b)


@pytest.mark.parametrize("disc", DISCS)
def test_fake_identity_only(disc):
    want = {
        "PatientName": md.FAKE_PATIENT_NAME, "PatientBirthDate": md.FAKE_BIRTH_DATE,
        "PatientID": md.FAKE_PATIENT_ID, "InstitutionName": md.FAKE_INSTITUTION,
    }
    for ds in sum((s[1] for s in series_of(disc).values()), []):
        for k, v in want.items():
            assert str(ds[k].value) == v
        assert str(ds.ReferringPhysicianName) == "" and ds.AccessionNumber == ""


def test_no_dicom_tracked_by_git():
    import subprocess
    out = subprocess.run(["git", "ls-files", "testdata"], capture_output=True, text=True,
                         cwd=Path(__file__).resolve().parents[1], check=True).stdout.split()
    assert not [f for f in out if "dicom" in f.lower().split("/")[1:2] or f.endswith((".dcm", "DICOMDIR"))]
    assert "testdata/t1-disc-source.nii.gz" not in out

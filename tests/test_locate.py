"""Box arithmetic of the brain locator (no model needed)."""
import numpy as np
from conftest import ROOT  # noqa: F401

from pipeline import locate


def test_touched_faces_ignores_scan_edge():
    lab = np.zeros((10, 10, 10), int)
    lab[0, 5, 5] = 1  # on the low-x face
    lab[5, 5, 9] = 1  # on the high-z face
    shape = (50, 50, 50)
    # box starts inside the scan in x, and ends at the scan edge in z
    faces = locate.touched_faces(lab, np.array([5, 5, 40]), np.array([15, 15, 50]), shape)
    assert faces == [(0, 0)]


def test_world_box_roundtrip_anisotropic():
    aff = np.diag([1.2, 1.0, 1.0, 1.0])
    aff[:3, 3] = [-80, -120, -100]
    shape = (146, 256, 256)
    lo, hi = locate.world_to_voxel_box(np.array([-50.0, -60, -40]), np.array([40.0, 70, 60]), shape, aff)
    assert lo.tolist() == [25, 60, 60]
    assert hi.tolist() == [101, 191, 161]
    lo, hi = locate.world_to_voxel_box(np.array([-500.0] * 3), np.array([500.0] * 3), shape, aff)
    assert lo.tolist() == [0, 0, 0] and hi.tolist() == list(shape)


def test_estimate_grows_with_box():
    aff = np.eye(4)
    small = locate.estimate_mb((150, 190, 155), aff)
    big = locate.estimate_mb((176, 256, 256), aff)
    assert 700 < small < big
    assert round(small) == round(700 + 560 * 160 * 192 * 160 / 1e6)


def test_head_box_finds_bright_block():
    vol = np.random.default_rng(0).normal(5, 1, (60, 60, 60)).astype(np.float32)
    vol[20:40, 15:45, 10:30] += 200
    lo, hi = locate.head_box(vol, pad=0)
    assert lo.tolist() == [20, 15, 10] and hi.tolist() == [40, 45, 30]


def test_resample_world_keeps_extent():
    aff = np.diag([1.2, 1.0, 1.0, 1.0])
    vol, origin = locate.resample_world(np.ones((50, 60, 70), np.float32), aff, 2.0)
    assert np.allclose(origin, 0)
    assert vol.shape == (31, 31, 36)

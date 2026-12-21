# SPDX-License-Identifier: Apache-2.0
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


def test_band_width_follows_spacing():
    assert locate.band_voxels((1.0, 1.2, 3.0)) == [3, 3, 1]
    assert locate.band_voxels((0.5, 5.0, 1.0))[0] == 6 and locate.band_voxels((0.5, 5.0, 1.0))[1] == 1


def test_scan_edge_label_one_voxel_short_is_caught():
    # the QA case: labels stop one voxel before the last slice
    lab = np.zeros((20, 20, 20), int)
    lab[5:10, 5:10, 18] = 1
    assert locate.scan_edge_faces(lab, (1.0, 1.0, 1.0)) == [(2, 1)]
    # same labels, but 5 mm voxels: band is one voxel, last slice only, so no hit at index 18
    assert locate.scan_edge_faces(lab, (5.0, 5.0, 5.0)) == []


def test_scan_edge_clear_brain_gives_no_warning():
    lab = np.zeros((30, 30, 30), int)
    lab[10:20, 10:20, 10:20] = 1  # well away from every edge
    assert locate.scan_edge_faces(lab, (1.0, 1.0, 1.0)) == []


def test_box_face_band_and_scan_edge_exclusion():
    lab = np.zeros((20, 20, 20), int)
    lab[10, 10, 18] = 1  # 1 voxel from the high-z face of the box
    shape = (100, 100, 100)
    assert locate.touched_faces(lab, np.array([5, 5, 5]), np.array([25, 25, 25]), shape) == [(2, 1)]
    # the box face is the scan edge: not a widening case
    assert locate.touched_faces(lab, np.array([5, 5, 5]), np.array([25, 25, 20]), (50, 50, 20)) == []
    # 1.5 mm voxels: band is 2 voxels, still caught
    assert locate.touched_faces(lab, np.array([5, 5, 5]), np.array([25, 25, 25]), shape, (1.5, 1.5, 1.5)) == [(2, 1)]

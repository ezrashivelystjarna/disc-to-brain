# SPDX-License-Identifier: Apache-2.0
"""Find the brain from the scan alone, then segment only a box around it.

1. Coarse pass: resample the scan to a world-aligned 2 mm grid, crop to the head (Otsu
   threshold), and run the same model on it as if it were 1 mm. This is cheap and puts
   the brain within a few voxels of the right place.
2. Box: the coarse labels' bounds in world space, plus a 20 mm margin, mapped back to
   voxels of the input scan.
3. Fine pass: the low-memory predict on that box only, at full resolution.
4. Edge check: if any labelled voxel touches a box face that is not the edge of the scan,
   that face is widened by 16 mm and the fine pass runs again (at most 4 times). If it
   still touches, the run stops with a plain message. A clipped brain is never returned.

Before each fine pass the memory it needs is estimated; if that is over 92% of the
container's limit the run stops with a plain message instead of being killed.
"""
import numpy as np
from scipy.ndimage import affine_transform

from . import segment

COARSE_MM = 2.0
MARGIN_MM = 20.0
WIDEN_MM = 16.0
MAX_WIDEN = 4
MEM_BASE_MB = 700.0
MEM_PER_VOXEL_B = 560.0
MEM_FRACTION = 0.92
BAND_MM = 3.0  # how close to a scan edge or box face a label counts as touching it


class StopRun(Exception):
    """A plain-language reason the run cannot go on."""


class MemoryStop(StopRun):
    """The scan needs more memory than this run may use."""


def cgroup_limit_bytes():
    for path in ("/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"):
        try:
            v = open(path).read().strip()
        except OSError:
            continue
        if v == "max":
            return None
        v = int(v)
        return None if v >= 1 << 60 else v
    return None


def corners(shape):
    s = np.array(shape, dtype=float) - 1
    return np.array([[x, y, z] for x in (0, s[0]) for y in (0, s[1]) for z in (0, s[2])])


def world_bounds(shape, affine):
    c = corners(shape) @ affine[:3, :3].T + affine[:3, 3]
    return c.min(0), c.max(0)


def resample_world(data, affine, mm):
    """Resample onto a world-aligned grid of `mm` voxels covering the scan. Returns (vol, origin)."""
    lo, hi = world_bounds(data.shape, affine)
    shape = tuple(int(n) for n in np.ceil((hi - lo) / mm) + 1)
    inv = np.linalg.inv(affine)
    matrix = inv[:3, :3] @ np.diag([mm] * 3)
    offset = inv[:3, 3] + inv[:3, :3] @ lo
    vol = affine_transform(data, matrix, offset=offset, output_shape=shape, order=1, mode="constant", cval=0.0)
    return vol.astype(np.float32), lo


def otsu(values, bins=256):
    hist, edges = np.histogram(values, bins=bins)
    mids = (edges[:-1] + edges[1:]) / 2
    w0 = np.cumsum(hist)
    w1 = w0[-1] - w0
    m0 = np.cumsum(hist * mids) / np.maximum(w0, 1)
    m1 = (np.sum(hist * mids) - np.cumsum(hist * mids)) / np.maximum(w1, 1)
    between = w0 * w1 * (m0 - m1) ** 2
    best = np.flatnonzero(between >= between.max() * (1 - 1e-9))
    return (mids[best[0]] + mids[best[-1]]) / 2  # middle of the flat top, not its low edge


def head_box(vol, pad=3):
    """Voxel box of everything brighter than the Otsu threshold, with a small pad."""
    hi = np.percentile(vol, 99.5)
    v = np.clip(vol, 0, hi)
    t = otsu(v[v > 0]) if np.any(v > 0) else 0
    idx = np.argwhere(v > t)
    if len(idx) == 0:
        raise StopRun("The scan looks empty: nothing brighter than the background was found.")
    lo = np.maximum(idx.min(0) - pad, 0)
    hi = np.minimum(idx.max(0) + pad + 1, vol.shape)
    return lo, hi


def coarse_box_world(net, data, affine):
    """World-space (lo, hi) of the brain from the coarse pass."""
    vol, origin = resample_world(data, affine, COARSE_MM)
    lo, hi = head_box(vol)
    sub = np.ascontiguousarray(vol[lo[0]:hi[0], lo[1]:hi[1], lo[2]:hi[2]])
    del vol
    fake = np.eye(4)  # treat the 2 mm grid as 1 mm, so the model sees the brain at half size
    labels, _ = segment.predict(net, sub, fake)
    idx = np.argwhere(labels > 0)
    if len(idx) == 0:
        raise StopRun("No brain was found in this scan. Is it a head MRI (a 3D T1)?")
    vlo = idx.min(0) + lo
    vhi = idx.max(0) + lo
    return origin + vlo * COARSE_MM, origin + vhi * COARSE_MM


def world_to_voxel_box(wlo, whi, shape, affine):
    """Smallest voxel box [lo, hi) of the scan that covers the world box."""
    inv = np.linalg.inv(affine)
    c = np.array([[x, y, z] for x in (wlo[0], whi[0]) for y in (wlo[1], whi[1]) for z in (wlo[2], whi[2])])
    v = c @ inv[:3, :3].T + inv[:3, 3]
    lo = np.maximum(np.floor(v.min(0)).astype(int), 0)
    hi = np.minimum(np.ceil(v.max(0)).astype(int) + 1, shape)
    return lo, hi


def box_affine(affine, lo):
    shift = np.eye(4)
    shift[:3, 3] = lo
    return affine @ shift


def estimate_mb(shape, affine):
    """Memory the fine pass needs, from the size of its padded 1 mm grid."""
    lo, hi = world_bounds(shape, affine)
    n = np.round(hi - lo + 1).astype(int)
    padded = np.ceil(n / 32) * 32
    return MEM_BASE_MB + MEM_PER_VOXEL_B * float(np.prod(padded)) / 1e6


def band_voxels(voxsize):
    """Width of the edge band in voxels along each axis, about BAND_MM, at least 1."""
    return [max(1, int(np.ceil(BAND_MM / v))) for v in voxsize]


def band_has_labels(labels, ax, side, width):
    """True if any label lies in the `width` voxels at the low (0) or high (1) end of `ax`."""
    n = labels.shape[ax]
    idx = range(0, min(width, n)) if side == 0 else range(max(n - width, 0), n)
    return bool(np.any(np.take(labels, list(idx), axis=ax) > 0))


def touched_faces(labels, lo, hi, shape, voxsize=(1.0, 1.0, 1.0)):
    """Faces of the box with a label within BAND_MM of them that are not also the scan's edge.

    SynthSeg's labels can stop a voxel or two short of the cut, so the exact last slice is
    not enough: a band of about 3 mm is tested instead, whatever the voxel spacing.
    """
    width = band_voxels(voxsize)
    out = []
    for ax in range(3):
        if lo[ax] > 0 and band_has_labels(labels, ax, 0, width[ax]):
            out.append((ax, 0))
        if hi[ax] < shape[ax] and band_has_labels(labels, ax, 1, width[ax]):
            out.append((ax, 1))
    return out


def scan_edge_faces(labels, voxsize):
    """Scan edges (axis, side) with a label within BAND_MM of them: the scan itself cuts the brain."""
    width = band_voxels(voxsize)
    return [(ax, side) for ax in range(3) for side in (0, 1)
            if band_has_labels(labels, ax, side, width[ax])]


def segment_scan(net, data, affine, log=print):
    """Labels on the input grid (int32), the label dict, and a report of what was done."""
    data = np.asarray(data, dtype=np.float32)
    affine = np.asarray(affine, dtype=float)
    shape = data.shape
    voxsize = np.sqrt((affine[:3, :3] ** 2).sum(0))
    limit = cgroup_limit_bytes()
    report = {"limit_mb": round(limit / 1048576) if limit else None, "attempts": []}

    wlo, whi = coarse_box_world(net, data, affine)
    report["coarse_world_box_mm"] = [wlo.round(1).tolist(), whi.round(1).tolist()]
    lo, hi = world_to_voxel_box(wlo - MARGIN_MM, whi + MARGIN_MM, shape, affine)
    log(f"  brain found; box {(hi - lo).tolist()} voxels of {list(shape)}")

    for attempt in range(MAX_WIDEN + 1):
        sub_shape = tuple(int(n) for n in hi - lo)
        sub_aff = box_affine(affine, lo)
        need = estimate_mb(sub_shape, sub_aff)
        report["attempts"].append({"lo": lo.tolist(), "hi": hi.tolist(), "estimate_mb": round(need)})
        if limit and need > MEM_FRACTION * limit / 1048576:
            raise MemoryStop(
                f"This scan needs about {need / 1024:.1f} GB of memory, more than the "
                f"{limit / 1073741824:.1f} GB this run may use. Give it more memory and try again.")
        sub = np.ascontiguousarray(data[lo[0]:hi[0], lo[1]:hi[1], lo[2]:hi[2]])
        labels, label_dict = segment.predict(net, sub, sub_aff)
        del sub
        faces = touched_faces(labels, lo, hi, shape, voxsize)
        if not faces:
            full = np.zeros(shape, dtype=np.int32)
            full[lo[0]:hi[0], lo[1]:hi[1], lo[2]:hi[2]] = labels
            report["box"] = {"lo": lo.tolist(), "hi": hi.tolist()}
            report["widened"] = attempt
            edge = scan_edge_faces(full, voxsize)
            report["brain_touches_scan_edge"] = bool(edge)
            if edge:
                names = ["left/right", "front/back", "top/bottom"]
                log("  WARNING: the scan itself cuts through the brain (within "
                    f"{BAND_MM:.0f} mm of the scan edge, {', '.join(sorted({names[a] for a, _ in edge}))}). "
                    "Part of the brain is outside the scan, so the result is incomplete.")
            return full, label_dict, report
        if attempt == MAX_WIDEN:
            break
        log(f"  brain touches the box on {len(faces)} side(s); widening by {WIDEN_MM:.0f} mm and trying again")
        for ax, side in faces:
            step = int(np.ceil(WIDEN_MM / voxsize[ax]))
            if side == 0:
                lo[ax] = max(0, lo[ax] - step)
            else:
                hi[ax] = min(shape[ax], hi[ax] + step)
    raise StopRun("Could not fit a box around the whole brain after widening it 4 times. "
                  "Nothing was saved, so you never get a brain with a piece cut off.")

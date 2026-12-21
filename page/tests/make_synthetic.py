# SPDX-License-Identifier: Apache-2.0
"""Small synthetic labels file: 1.2 mm slices, axes stored in a different order, mirrored (negative determinant).
Voxel axes: i -> world +z (1.2 mm), j -> world -x (1.0 mm), k -> world +y (0.9 mm).
A lump on one side only makes a left/right mirror visible. Writes the file plus <file>.expect.json
(centroid and bounding box of the wanted voxels, in mm, computed with nibabel's affine).
usage: make_synthetic.py OUT.nii.gz
"""
import json, sys
import numpy as np
import nibabel as nib

out = sys.argv[1]
shape = (34, 36, 44)
aff = np.array([
    [0.0, -1.0, 0.0, 20.0],
    [0.0, 0.0, 0.9, -15.0],
    [1.2, 0.0, 0.0, -30.0],
    [0.0, 0.0, 0.0, 1.0],
])
ii, jj, kk = np.meshgrid(*[np.arange(n) for n in shape], indexing="ij")
vox = np.stack([ii, jj, kk, np.ones_like(ii)], -1).astype(float)
w = vox @ aff.T  # world mm of every voxel centre
x, y, z = w[..., 0], w[..., 1], w[..., 2]
lab = np.zeros(shape, np.int16)
cx, cy, cz = -2.0, 4.0, -10.0
r = ((x - cx) / 8) ** 2 + ((y - cy) / 10) ** 2 + ((z - cz) / 10) ** 2
lab[r < 1.35] = 24                      # outer fluid shell: not meshed
lab[r < 1.0] = 3                        # left cortex
lab[(x - cx) < -2] = np.where(r < 1.0, 42, 0)[(x - cx) < -2]  # right side
lab[r < 0.12] = 4                       # ventricle, inside: meshed, not brain volume
lump = ((x - (cx + 9.5)) / 4.5) ** 2 + ((y - (cy + 2)) / 3) ** 2 + ((z - (cz + 3)) / 3) ** 2 < 1
lab[lump] = 2                           # lump on the +x side only
lab[(np.abs(x - (cx - 11.5)) < 0.9) & (np.abs(y - cy) < 1.5) & (np.abs(z - cz) < 1.5)] = 7  # stray speck, separate piece
nib.save(nib.Nifti1Image(lab, aff), out)

# what the page should mesh: every label but 0 and 24, filled, largest piece only (speck dropped)
from scipy import ndimage
wanted = (lab != 0) & (lab != 24)
wanted = ndimage.binary_fill_holes(wanted)
cl, n = ndimage.label(wanted)
sizes = ndimage.sum(wanted, cl, range(1, n + 1))
keep = cl == (np.argmax(sizes) + 1)
pts = w[keep][:, :3]
edge = np.abs(aff[:3, :3]) @ np.array([0.5, 0.5, 0.5])
exp = {
    "centroid_mm": pts.mean(0).tolist(),
    "bbox_min_mm": (pts.min(0) - edge).tolist(),
    "bbox_max_mm": (pts.max(0) + edge).tolist(),
    "voxel_volume_mm3": float(keep.sum() * abs(np.linalg.det(aff))),
    "pieces_dropped": int(n - 1),
}
json.dump(exp, open(out + ".expect.json", "w"), indent=1)
print(json.dumps(exp))

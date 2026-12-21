# SPDX-License-Identifier: Apache-2.0
"""Check an STL against a labels file. Prints one JSON line.
usage: check_stl.py STL LABELS.nii.gz LABELS.json
Meshed set = labels.json mesh:true (all but 0 and 24, ventricles included).
Brain volume = labels.json brain_volume_labels (ventricles NOT included).
"""
import json, sys
import numpy as np
import nibabel as nib
import trimesh

stl, nii, lj = sys.argv[1:4]
L = json.load(open(lj))
meshed = [l["id"] for l in L["labels"] if l["mesh"]]
brain = L["brain_volume_labels"]
img = nib.load(nii)
data = np.asarray(img.dataobj)
vv = float(abs(np.linalg.det(img.affine[:3, :3])))
m = trimesh.load(stl, force="mesh")
meshed_vox = float(np.isin(data, meshed).sum() * vv)
brain_vox = float(np.isin(data, brain).sum() * vv)
res = {
    "watertight": bool(m.is_watertight),
    "winding_consistent": bool(m.is_winding_consistent),
    "triangles": int(len(m.faces)),
    "stl_volume_mm3": float(m.volume),
    "meshed_voxel_volume_mm3": meshed_vox,
    "brain_voxel_volume_mm3": brain_vox,
    "diff_vs_meshed_pct": 100.0 * (float(m.volume) - meshed_vox) / meshed_vox,
    "diff_vs_brain_pct": 100.0 * (float(m.volume) - brain_vox) / brain_vox,
    "centroid_mm": m.vertices.mean(0).tolist() if False else m.center_mass.tolist(),
    "bbox_min_mm": m.bounds[0].tolist(),
    "bbox_max_mm": m.bounds[1].tolist(),
}
print(json.dumps(res))

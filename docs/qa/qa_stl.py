# SPDX-License-Identifier: Apache-2.0
"""QA's own STL check. usage: qa_stl.py brain.stl labels.nii.gz labels.json"""
import json, sys, numpy as np, nibabel as nib, trimesh
stl, nii, lj = sys.argv[1:4]
spec = json.load(open(lj)); img = nib.load(nii); L = np.asarray(img.dataobj).astype(int)
m = trimesh.load(stl, force="mesh")
vv = abs(np.linalg.det(img.affine[:3,:3]))
noncsf = [l["id"] for l in spec["labels"] if l["id"] not in (0, 24)]   # every brain label except background and CSF 24
nonvent = spec.get("brain_volume_labels")
mask = np.isin(L, noncsf)
print("watertight", m.is_watertight, "winding_consistent", m.is_winding_consistent, "volume>0", m.volume > 0, "bodies", len(m.split(only_watertight=False)))
print("stl cm3", round(m.volume/1000,1), "| non-CSF labelled voxels cm3", round(mask.sum()*vv/1000,1), "diff %", round(100*(m.volume-mask.sum()*vv)/(mask.sum()*vv),2))
if nonvent:
    mv = np.isin(L, nonvent); print("excluding ventricles cm3", round(mv.sum()*vv/1000,1), "diff %", round(100*(m.volume-mv.sum()*vv)/(mv.sum()*vv),2))
# placement: mesh bounds vs world bounds of labelled voxels (voxel edges +-half voxel)
idx = np.argwhere(mask); w = nib.affines.apply_affine(img.affine, idx)
print("mesh bounds", m.bounds.round(1).tolist()); print("label centre bounds", [w.min(0).round(1).tolist(), w.max(0).round(1).tolist()])
print("centroid mesh", m.center_mass.round(1).tolist(), "centroid labels", w.mean(0).round(1).tolist())
ok = m.is_watertight and abs(100*(m.volume-mask.sum()*vv)/(mask.sum()*vv)) < 10 and np.abs(m.bounds - np.array([w.min(0),w.max(0)])).max() < 3
print("OVERALL", "PASS" if ok else "FAIL"); sys.exit(0 if ok else 1)

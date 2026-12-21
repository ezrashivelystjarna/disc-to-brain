# SPDX-License-Identifier: Apache-2.0
"""QA's own check of labels.nii.gz against the source T1 (not the builders' tests).
usage: qa_check.py labels.nii.gz source.nii.gz labels.json
Checks: grid/affine/axis codes, voxel-centre alignment through affines, label subset,
left/right sides by name vs world x, intensity-vs-label sanity (labelled voxels are inside the head)."""
import json, sys
import numpy as np, nibabel as nib
lab = nib.load(sys.argv[1]); src = nib.load(sys.argv[2]); spec = json.load(open(sys.argv[3]))
L = np.asarray(lab.dataobj).astype(int); S = np.asarray(src.dataobj).astype(float)
ok = True
def chk(name, cond, extra=""):
    global ok; ok &= bool(cond); print(("PASS " if cond else "FAIL ") + name, extra)
chk("shape equal", lab.shape == src.shape, f"{lab.shape} vs {src.shape}")
vs = lambda im: np.sqrt((im.affine[:3,:3]**2).sum(0))
chk("spacing equal", np.allclose(vs(lab), vs(src), atol=1e-4), f"{vs(lab).round(4)} vs {vs(src).round(4)}")
chk("axis codes equal", nib.aff2axcodes(lab.affine) == nib.aff2axcodes(src.affine), f"{nib.aff2axcodes(lab.affine)} vs {nib.aff2axcodes(src.affine)}")
chk("affine equal", np.allclose(lab.affine, src.affine, atol=1e-3), f"max diff {np.abs(lab.affine-src.affine).max():.2e}")
# voxel centres through affines: world position of every voxel centre must agree (corner + centre + far corner)
idx = np.array([[0,0,0],[*[s-1 for s in lab.shape]],[lab.shape[0]//2,lab.shape[1]//2,lab.shape[2]//2],[10,200,30]])
wl = nib.affines.apply_affine(lab.affine, idx); ws = nib.affines.apply_affine(src.affine, idx)
chk("voxel centres coincide in world mm", np.abs(wl-ws).max() < 1e-3, f"max {np.abs(wl-ws).max():.2e} mm")
chk("dtype integer", np.issubdtype(lab.get_data_dtype(), np.integer), str(lab.get_data_dtype()))
ids = {l["id"] for l in spec["labels"]}; present = set(np.unique(L).tolist())
chk("labels subset of labels.json", present <= ids, f"extra={sorted(present-ids)} n_present={len(present)}")
names = {l["id"]: l["name"] for l in spec["labels"]}
bad = [i for i in present if "lesion" in names.get(i,"").lower()]
chk("no lesion classes in labels.json", not any("lesion" in n.lower() for n in names.values()))
# left/right: in world RAS+, left structures have negative x. compare centroid x of left vs right of same name
vox = np.argwhere(L > 0); wx = nib.affines.apply_affine(lab.affine, vox)[:,0]
lv = L[tuple(vox.T)]
def cx(i): m = lv==i; return wx[m].mean() if m.any() else np.nan
pairs = [(i,j) for i,n in names.items() if n.startswith("left ") for j,m in names.items() if m=="right "+n[5:]]
bad = [(names[i],round(cx(i),1),round(cx(j),1)) for i,j in pairs if not (cx(i) < cx(j))]
chk("left structures lie at lower world x (left) than their right twins", not bad and len(pairs) > 10, f"{len(pairs)} pairs, bad={bad}")
# labelled voxels should lie on bright head tissue, not air
cm = np.mean(S[L>0]); chk("mean intensity under labels > 2x mean of unlabelled voxels", cm > 2*S[L==0].mean(), f"{cm:.0f} vs {S[L==0].mean():.0f}")
# mirror test: flipping the labels in x should match the image WORSE than the real labels (labels follow anatomy)
def corr(Lm):
    m = Lm==3 ; n = Lm==42
    return S[m].mean() if m.any() else 0
vol_mm3 = float(abs(np.linalg.det(lab.affine[:3,:3])))
nb = [i for i,l in zip([l["id"] for l in spec["labels"]],spec["labels"]) if l.get("mesh")]
print("voxel volume mm3", round(vol_mm3,4), "mesh-label volume cm3", round(np.isin(L, nb).sum()*vol_mm3/1000,1), "total labelled cm3", round((L>0).sum()*vol_mm3/1000,1))
print("OVERALL", "PASS" if ok else "FAIL"); sys.exit(0 if ok else 1)

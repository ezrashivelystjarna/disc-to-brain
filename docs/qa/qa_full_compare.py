# SPDX-License-Identifier: Apache-2.0
"""QA: DIPY stock predict on the whole scan (no box, no limit) vs the pipeline's labels. Own Dice code.
Runs in the image: --entrypoint python. Mounts: /w weights, /s this folder, /src source nii, /pipe labels, /out."""
import sys, json, resource, time
import numpy as np, nibabel as nib
sys.path.insert(0, "/app")
from pipeline import segment
img = nib.load("/src/t1-disc-source.nii.gz"); data = np.asarray(img.dataobj, dtype=np.float32)
net = segment.load_net("/w/synthseg_model_weights.pth", 4)
t = time.time(); full, _ = segment.predict_stock(net, data, img.affine); full = np.asarray(full).astype(int); took = time.time() - t
pipe = np.asarray(nib.load("/pipe/labels.nii.gz").dataobj).astype(int)
assert pipe.shape == full.shape
d = {}
for l in sorted(set(np.unique(full)) | set(np.unique(pipe))):
    if l == 0: continue
    a, b = full == l, pipe == l; d[int(l)] = round(2 * (a & b).sum() / max(1, a.sum() + b.sum()), 4)
res = {"seconds": round(took, 1), "mean_dice": round(float(np.mean(list(d.values()))), 4), "min_dice": min(d.values()),
       "below_0_95": {k: v for k, v in d.items() if v < 0.95}, "n_labels": len(d), "voxels_differ": int((full != pipe).sum()),
       "brain_voxels": int((full > 0).sum()), "maxrss_mb": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024),
       "cgroup_peak_mb": round(int(open("/sys/fs/cgroup/memory.peak").read()) / 1048576)}
json.dump(res, open("/out/qa_full_compare.json", "w"), indent=1); print(json.dumps(res))

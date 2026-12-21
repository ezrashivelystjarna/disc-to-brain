# SPDX-License-Identifier: Apache-2.0
"""QA: force the box-edge check. Margin 0 makes the first box too tight; the pipeline must widen or stop, never return a clipped brain."""
import sys, numpy as np, nibabel as nib
sys.path.insert(0, "/app")
from pipeline import locate, segment
locate.MARGIN_MM = 0.0
img = nib.load("/src/t1-disc-source.nii.gz"); data = np.asarray(img.dataobj, dtype=np.float32)
net = segment.load_net("/w/synthseg_model_weights.pth", 4)
labels, _, rep = locate.segment_scan(net, data, img.affine, log=print)
print("widened", rep["widened"], "attempts", [(a["lo"], a["hi"]) for a in rep["attempts"]])
ref = np.asarray(nib.load("/pipe/labels.nii.gz").dataobj)
print("brain voxels", int((labels > 0).sum()), "reference", int((ref > 0).sum()))

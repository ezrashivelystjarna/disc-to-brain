# SPDX-License-Identifier: Apache-2.0
"""Segment one NIfTI with the DIPY PyTorch SynthSeg port. Usage: run_dipy.py IN OUT_LABELS WEIGHTS THREADS"""
import json, sys
import nibabel as nib
import numpy as np
import torch

inp, out, weights, threads = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
# optional: 6 ints x0 x1 y0 y1 z0 z1 = crop box (voxels) around the brain; labels are pasted back into the full grid
box = [int(v) for v in sys.argv[5:11]] if len(sys.argv) >= 11 else None
torch.set_num_threads(threads)
torch.set_num_interop_threads(1)

import dipy.data.fetcher as fetcher
from dipy.nn.torch.synthseg import SynthSeg

# Weights come from a read-only mount; no network is available here.
fetcher.get_fnames = lambda name=None, **k: weights  # not used by load below
net = SynthSeg.__new__(SynthSeg)
SynthSeg.fetch_default_weights = lambda self: self.load_model_weights(weights)
net = SynthSeg(verbose=False, use_cuda=False)

img = nib.load(inp)
data = np.asarray(img.dataobj, dtype=np.float32)
if box:
    x0, x1, y0, y1, z0, z1 = box
    sub = data[x0:x1, y0:y1, z0:z1]
    shift = np.eye(4); shift[:3, 3] = [x0, y0, z0]
    sub_pred, label_dict, mask = net.predict(sub, img.affine @ shift)
    pred = np.zeros(data.shape, dtype=np.int16)
    pred[x0:x1, y0:y1, z0:z1] = sub_pred
else:
    pred, label_dict, mask = net.predict(data, img.affine)
pred = np.asarray(pred).astype(np.int16)
hdr = img.header.copy(); hdr.set_data_dtype(np.int16)
nib.save(nib.Nifti1Image(pred, img.affine, hdr), out)
json.dump({str(k): v for k, v in label_dict.items()}, open(out + ".labeldict.json", "w"), indent=1)
print("labels", sorted(np.unique(pred).tolist()), "shape", pred.shape)

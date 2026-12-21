# SPDX-License-Identifier: Apache-2.0
"""Overlay image of a label volume on the T1 (three planes). usage: overlay.py T1 LABELS OUT.webp"""
import sys
import nibabel as nib, numpy as np, matplotlib
matplotlib.use('Agg'); import matplotlib.pyplot as plt
from PIL import Image
t = np.asarray(nib.load(sys.argv[1]).dataobj)
l = np.asarray(nib.load(sys.argv[2]).dataobj).astype(int)
rng = np.random.default_rng(1)
pal = {u: rng.random(3) for u in np.unique(l) if u}
fig, ax = plt.subplots(2, 3, figsize=(10, 7))
for j, (n, (axn, i)) in enumerate({'axial': (2, 120), 'coronal': (1, 150), 'sagittal': (0, 88)}.items()):
    ts = np.take(t, i, axis=axn); ls = np.take(l, i, axis=axn)
    rgb = np.zeros(ls.shape + (3,))
    for u, c in pal.items(): rgb[ls == u] = c
    for r, a in enumerate((0, 0.55)):
        ax[r, j].imshow(ts.T, cmap='gray', origin='lower')
        if a: ax[r, j].imshow(np.dstack([rgb, (ls > 0) * a]).transpose(1, 0, 2), origin='lower')
        ax[r, j].axis('off'); ax[r, j].set_title(n)
fig.savefig(sys.argv[3] + '.png', dpi=55)
Image.open(sys.argv[3] + '.png').convert('RGB').save(sys.argv[3], quality=60)

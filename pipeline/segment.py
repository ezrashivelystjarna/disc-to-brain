# SPDX-License-Identifier: Apache-2.0
"""Memory-lean version of DIPY's SynthSeg `predict` (single image, same numbers).

DIPY's `SynthSeg.predict` keeps many full-size 33-channel float32 copies alive at once
(about 1.2 KB per voxel at peak). This file repeats the same steps in the same order
(resample to 1 mm, normalise, network, light blur, left/right flip pass, average,
cleanup, argmax, back to the input grid with nearest neighbour) but works in place,
so the peak is much lower. It uses DIPY's own model, helpers and weights.

Needs torch and dipy, so it is imported only when a segmentation really runs.
"""
import warnings

import numpy as np
from scipy.ndimage import gaussian_filter


def load_net(weights_path, threads):
    """Build DIPY's SynthSeg network and load weights from a local file (no network)."""
    import torch

    torch.set_num_threads(threads)
    try:
        torch.set_num_interop_threads(1)
    except RuntimeError:
        pass
    from dipy.nn.torch.synthseg import SynthSeg

    SynthSeg.fetch_default_weights = lambda self: self.load_model_weights(str(weights_path))
    return SynthSeg(verbose=False, use_cuda=False)


def _blur_inplace(arr, slab=16):
    """Same as gaussian_filter(arr, (0, .5, .5, .5, 0)) on (1, C, X, Y, Z), done slab by slab over X.

    The port blurs over classes, X and Y (axes 1-3), not Z; that is kept as is so the
    numbers match DIPY. Slabs carry a 2-voxel halo so the result is identical.
    """
    x_len = arr.shape[2]
    halo = 2
    for x0 in range(0, x_len, slab):
        x1 = min(x_len, x0 + slab)
        lo, hi = max(0, x0 - halo), min(x_len, x1 + halo)
        part = gaussian_filter(arr[:, :, lo:hi], (0, 0.5, 0.5, 0.5, 0))
        arr[:, :, x0:x1] = part[:, :, x0 - lo:x0 - lo + (x1 - x0)]
        del part


def _forward(net, vol, slab=16):
    """Network output (1, 33, X, Y, Z) for the whole volume, with a lower memory peak than DIPY's.

    The network is run block by block as DIPY does it, except the last full-resolution block
    (upsample, join with the skip, two convolutions, class layer, softmax), which would otherwise
    need about 3 GB for a brain-sized box. That block is run in slabs of `slab` voxels along X with a
    2-voxel margin (two 3x3x3 convolutions), which gives the same numbers up to float rounding.
    """
    import torch

    m = net.model
    n = m.n_levels
    with torch.inference_mode():
        x = torch.from_numpy(np.ascontiguousarray(vol[None, None]))
        skips = []
        for block in m.block_list[: n - 1]:
            x, skip = block(x, None)
            skips.append(skip)
        x = m.block_list[n - 1](x, None)
        ups = list(m.block_list[n:])
        for i, block in enumerate(ups[:-1]):
            x = block(x, skips[-(i + 1)])
            skips[-(i + 1)] = None
        last, passed = ups[-1], skips[0]
        size_x = passed.shape[2]
        out = np.empty((1, 33) + tuple(passed.shape[2:]), dtype=np.float32)
        for x0 in range(0, size_x, slab):
            x1 = min(size_x, x0 + slab)
            lo, hi = max(0, x0 - 2), min(size_x, x1 + 2)
            h = last.layer_list[0](x[:, :, lo // 2:hi // 2])
            h = torch.cat([passed[:, :, lo:hi], h], dim=1)
            for layer in list(last.layer_list)[1:]:
                h = layer(h)
            h = m.softmax(m.conv_pred(h))
            out[:, :, x0:x1] = h[:, :, x0 - lo:x0 - lo + (x1 - x0)].numpy()
            del h
        return out


def predict(net, data, affine):
    """Return (labels on the input grid as int32, label_dict). Matches `SynthSeg.predict` on one 3-D image."""
    from dipy.nn.utils import get_padded_shape, normalize, pad_crop, recover_img, transform_img
    from dipy.segment.utils import remove_holes_and_islands

    affine = np.asarray(affine, dtype=float)
    t_img, params = transform_img(data, affine, target_voxsize=(1.0, 1.0, 1.0), order=3)
    model_shape = get_padded_shape(t_img.shape, multiple=32)
    t_img, pad_vs, crop_vs = pad_crop(t_img, model_shape)
    params["pad_value"], params["crop_value"] = pad_vs, crop_vs
    lo, hi = np.percentile(t_img, (0.5, 99.5))
    vol = np.asarray(normalize(t_img, min_v=lo, max_v=hi, new_min=0, new_max=1), dtype=np.float32)
    del t_img

    # pass 1 and the flipped pass 2, averaged, into one channel-last array
    pred = np.empty(model_shape + (33,), dtype=np.float32)
    out = _forward(net, vol)
    _blur_inplace(out)
    pred[...] = np.moveaxis(out[0], 0, -1)
    del out
    out = _forward(net, np.ascontiguousarray(np.flip(vol, axis=0)))
    del vol
    _blur_inplace(out)
    out = np.flip(out, axis=2)
    flip = net.flip_indices
    for i in range(33):
        pred[..., i] += out[0, flip[i]]
    del out
    pred /= 2

    # cleanup exactly as DIPY does it, but in place
    seg = pred[..., 1:].sum(axis=-1) > 0.25
    seg = remove_holes_and_islands(seg, remove_holes=False).astype(bool)
    pred[..., 1:] *= seg[..., None]
    del seg
    present = pred > 0.25
    for tc in np.unique(net.topological_classes)[1:]:
        idx = np.where(net.topological_classes == tc)[0]
        mask = np.any(present[..., idx], axis=-1)
        mask = remove_holes_and_islands(mask, remove_holes=False).astype(bool)
        for i in idx:
            pred[..., i] *= mask
    del present
    pred /= pred.sum(axis=-1)[..., None]
    labels = net.labels_segmentation[pred.argmax(-1).astype("int32")].astype("int32")
    del pred
    labels = recover_img(labels, params, order=0)
    return np.round(labels).astype(np.int32), net.label_dict


def predict_stock(net, data, affine):
    """DIPY's own predict, unchanged. Used for the unrestricted comparison run."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        labels, label_dict, _ = net.predict(data, affine)
    return labels, label_dict

# SPDX-License-Identifier: Apache-2.0
"""Dev check: compare the pipeline's labels with DIPY's own predict on the whole scan (no box, no limit).

Runs inside the pipeline image:
  docker run --rm --network none -v <disc>:/in:ro -v <weights>:/weights:ro -v <pipeline out>:/pipe:ro
     -v <out>:/out -v <repo>/scripts:/s:ro dtb-p0-pipeline python /s/compare_full.py
(entrypoint overridden with --entrypoint python). Writes /out/compare.json. Also usable with
--nifti A --ref B to compare two label maps only (the off-centre test).
For education and display only. Not a medical device. Not for diagnosis or treatment.
"""
import argparse
import json
import sys
import tempfile
import time

import nibabel as nib
import numpy as np

sys.path.insert(0, "/app")
from pipeline import NOT_FOR_DIAGNOSIS  # noqa: E402


def dice_per_label(a, b):
    out = {}
    for lab in sorted(set(np.unique(a).tolist()) | set(np.unique(b).tolist())):
        if lab == 0:
            continue
        x, y = a == lab, b == lab
        s = int(x.sum()) + int(y.sum())
        out[int(lab)] = round(2 * int((x & y).sum()) / s, 4) if s else 1.0
    return out


def summary(d):
    low = {k: v for k, v in d.items() if v < 0.95}
    return {"dice": d, "min": min(d.values()), "mean": round(float(np.mean(list(d.values()))), 4),
            "below_0_95": low}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--threads", type=int, default=4)
    args = ap.parse_args()
    print(NOT_FOR_DIAGNOSIS, flush=True)
    from pipeline import convert, segment, series
    pick = series.pick_t1(series.scan_series("/in"))
    img = convert.convert_series(pick["files"], tempfile.mkdtemp())
    data = np.asarray(img.dataobj, dtype=np.float32)
    net = segment.load_net("/weights/synthseg_model_weights.pth", args.threads)
    t = time.time()
    full, _ = segment.predict_stock(net, data, img.affine)
    full = np.asarray(full).astype(np.int32)
    took = round(time.time() - t, 1)
    pipe = np.asarray(nib.load("/pipe/labels.nii.gz").dataobj).astype(np.int32)
    assert pipe.shape == full.shape, (pipe.shape, full.shape)
    res = summary(dice_per_label(pipe, full))
    res["stock_full_scan_s"] = took
    res["voxels_differ"] = int((pipe != full).sum())
    res["brain_voxels_stock"] = int((full > 0).sum())
    import resource
    res["maxrss_mb"] = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)
    try:
        res["cgroup_peak_mb"] = round(int(open("/sys/fs/cgroup/memory.peak").read()) / 1048576)
    except OSError:
        pass
    json.dump(res, open("/out/compare.json", "w"), indent=1)
    print(json.dumps({k: v for k, v in res.items() if k != "dice"}))


if __name__ == "__main__":
    main()

"""disc-to-brain: a DICOM disc folder in, labels.nii.gz out.

Two modes:
  fetch     download the model weights into /weights (network on, no scan mounted), hash checked
  process   find the T1 on the disc in /in, convert it, label it, write /out/labels.nii.gz
            (meant to run with --network none; /in and /weights read-only)

Run `python -m pipeline --help` for the options.
"""
import argparse
import hashlib
import json
import os
import resource
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from . import NOT_FOR_DIAGNOSIS

WEIGHTS_NAME = "synthseg_model_weights.pth"
WEIGHTS_URL = "https://ndownloader.figshare.com/files/60274412"
WEIGHTS_MD5 = "83d54a150410bdc1f04d70a84ff8f1ee"
WEIGHTS_SHA256 = "3023c046e3996796b1e87badeb337cc7edd2da4c79794a0214afc76b63c701fe"


def say(msg=""):
    print(msg, flush=True)


def sha256_md5(path):
    h, m = hashlib.sha256(), hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
            m.update(chunk)
    return h.hexdigest(), m.hexdigest()


def weights_ok(path):
    if not path.is_file():
        return False
    sha, md5 = sha256_md5(path)
    return sha == WEIGHTS_SHA256 and md5 == WEIGHTS_MD5


def memory_report():
    rss = max(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
              resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss)
    peak = None
    try:
        peak = int(open("/sys/fs/cgroup/memory.peak").read())
    except (OSError, ValueError):
        pass
    return {"maxrss_mb": round(rss / 1024), "cgroup_peak_mb": round(peak / 1048576) if peak else None}


def cmd_fetch(args):
    t0 = time.time()
    dest = Path(args.weights) / WEIGHTS_NAME
    if weights_ok(dest):
        say(f"Weights already here and checked: {dest}")
    else:
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(".part")
        say("Downloading the model weights (about 53 MB)...")
        with urllib.request.urlopen(WEIGHTS_URL, timeout=120) as r, open(tmp, "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
        sha, md5 = sha256_md5(tmp)
        if sha != WEIGHTS_SHA256 or md5 != WEIGHTS_MD5:
            tmp.unlink()
            say("The downloaded weights do not match the expected fingerprint, so they were thrown away.")
            return 1
        os.replace(tmp, dest)
        say(f"Weights saved and checked: {dest}")
    say("TIMING " + json.dumps({"weights_fetch_s": round(time.time() - t0, 2)}))
    return 0


def find_input(args):
    """Return (image, series info) from a DICOM folder, or from a NIfTI file (testing only)."""
    from . import convert, series

    timings = {}
    if args.nifti:
        import nibabel as nib
        img = nib.load(args.nifti)
        img = nib.Nifti1Image(img.get_fdata(dtype="float32"), img.affine, img.header)
        return img, {"source": "nifti"}, timings
    t = time.time()
    found = series.scan_series(args.input)
    pick = series.pick_t1(found)
    timings["series_s"] = round(time.time() - t, 2)
    if pick is None:
        listing = "\n".join(f"    series {s['number']}: {s['description'] or '(no name)'} ({len(s['files'])} images)"
                            for s in sorted(found.values(), key=lambda s: s["number"]))
        raise SystemExit("No pre-contrast 3D T1 scan was found on this disc.\n"
                         + ("  What is on it:\n" + listing if listing else "  No DICOM images were found at all."))
    say(f"  chose series {pick['number']}: {pick['description']} ({len(pick['files'])} images)")
    t = time.time()
    work = Path(tempfile.mkdtemp(prefix="dtb-"))
    img = convert.convert_series(pick["files"], work)
    timings["convert_s"] = round(time.time() - t, 2)
    info = {"source": "dicom", "series_number": pick["number"], "series_description": pick["description"],
            "images": len(pick["files"])}
    return img, info, timings


def cmd_process(args):
    import nibabel as nib
    import numpy as np

    weights = Path(args.weights) / WEIGHTS_NAME
    if not weights.is_file():
        say("The model weights are missing, so nothing was processed.")
        say("Fetch them first with the 'fetch' mode (see README.md), then run this again.")
        return 2
    if not weights_ok(weights):
        say("The model weights do not match the expected fingerprint, so nothing was processed.")
        say("Delete them and fetch them again.")
        return 2

    t_all = time.time()
    say("Finding the T1 scan on the disc...")
    img, info, timings = find_input(args)
    data = np.asarray(img.dataobj, dtype=np.float32)
    if data.ndim == 4:
        data = data[..., 0]
    say(f"  scan is {list(data.shape)} voxels")

    say("Labelling the brain (this takes a minute or two)...")
    t = time.time()
    from . import locate, segment
    net = segment.load_net(weights, args.threads)
    try:
        labels, label_dict, rep = locate.segment_scan(net, data, img.affine, log=say)
    except locate.StopRun as e:
        say(str(e))
        return 3
    timings["segment_s"] = round(time.time() - t, 2)
    del data

    t = time.time()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    hdr = nib.Nifti1Header()
    hdr.set_data_dtype(np.int16)
    lab = nib.Nifti1Image(labels.astype(np.int16), img.affine, hdr)
    lab.set_qform(img.affine, code=1)
    lab.set_sform(img.affine, code=1)
    nib.save(lab, str(out / "labels.nii.gz"))
    timings["write_s"] = round(time.time() - t, 2)
    timings["total_s"] = round(time.time() - t_all, 2)

    report = {"notice": NOT_FOR_DIAGNOSIS, "input": info, "shape": list(labels.shape),
              "labels_present": sorted(int(v) for v in np.unique(labels)), "locate": rep,
              "brain_touches_scan_edge": rep["brain_touches_scan_edge"],
              "threads": args.threads, "timings": timings, "memory": memory_report()}
    (out / "report.json").write_text(json.dumps(report, indent=1))
    say(f"Done: {out / 'labels.nii.gz'}")
    say("TIMING " + json.dumps(timings))
    say("MEASURE " + json.dumps(report["memory"]))
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(prog="disc-to-brain", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="mode", required=True)
    f = sub.add_parser("fetch", help="download the model weights (network needed)")
    f.add_argument("--weights", default="/weights")
    r = sub.add_parser("process", help="label the T1 on a disc (no network needed)")
    r.add_argument("--input", default="/in", help="folder holding the disc")
    r.add_argument("--nifti", help="testing only: a NIfTI file instead of a disc")
    r.add_argument("--weights", default="/weights")
    r.add_argument("--out", default="/out")
    r.add_argument("--threads", type=int, default=4)
    sub.add_parser("version", help="print versions")
    args = p.parse_args(argv)

    say(NOT_FOR_DIAGNOSIS)
    if args.mode == "fetch":
        return cmd_fetch(args)
    if args.mode == "process":
        return cmd_process(args)
    from . import convert
    say(convert.dcm2niix_version())
    return 0


if __name__ == "__main__":
    sys.exit(main())

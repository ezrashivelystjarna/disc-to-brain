# SPDX-License-Identifier: Apache-2.0
"""Convert one DICOM series to NIfTI with dcm2niix, writing no sidecar (`-b n`)."""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import nibabel as nib

NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def dcm2niix_bin():
    return os.environ.get("DCM2NIIX", shutil.which("dcm2niix") or "dcm2niix")


def dcm2niix_version():
    r = subprocess.run([dcm2niix_bin(), "--version"], capture_output=True, text=True, creationflags=NOWIN)
    return (r.stdout + r.stderr).strip()


def convert_series(files, work):
    """Link the series' files into a fresh folder, run dcm2niix on it, return the loaded NIfTI image."""
    work = Path(work)
    src = Path(tempfile.mkdtemp(prefix="series-", dir=work))
    dst = Path(tempfile.mkdtemp(prefix="nifti-", dir=work))
    for i, f in enumerate(sorted(files)):
        link = src / f"{i:06d}.dcm"
        try:
            os.symlink(f, link)
        except OSError:
            shutil.copyfile(f, link)
    cmd = [dcm2niix_bin(), "-b", "n", "-z", "n", "-f", "t1", "-o", str(dst), str(src)]
    r = subprocess.run(cmd, capture_output=True, text=True, creationflags=NOWIN)
    outs = sorted(dst.glob("*.nii"))
    if r.returncode != 0 or not outs:
        raise RuntimeError("Could not convert the T1 series (dcm2niix exit %d).\n%s" % (r.returncode, r.stdout[-2000:] + r.stderr[-2000:]))
    if len(outs) > 1:
        # dcm2niix splits a series it judges inconsistent; take the largest volume.
        outs.sort(key=lambda p: p.stat().st_size, reverse=True)
    img = nib.load(str(outs[0]))
    img = nib.Nifti1Image(img.get_fdata(dtype="float32"), img.affine, img.header)
    shutil.rmtree(src, ignore_errors=True)
    shutil.rmtree(dst, ignore_errors=True)
    return img

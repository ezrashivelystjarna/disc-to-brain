# SPDX-License-Identifier: Apache-2.0
"""Run the pipeline container on both test discs and check the results.

Each disc goes through a fresh container (`--network none`, disc and weights read-only,
`--memory=6g --memory-swap=6g`, CPUs 0..threads-1 pinned with --cpuset-cpus (default 4, 0-3) as the stand-in for the
4-core runner), with no box or other hint. Checks, per disc: the right series was chosen,
shape/spacing/orientation match testdata/t1-disc-source.nii.gz (compared through the
affines), labels are a subset of labels.json. Then: the two label maps are identical.

Usage: python scripts/run_testdiscs.py [--image dtb-p0-pipeline] [--mem 6g] [--threads 4]
Exit 0 only if every check passes.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

import nibabel as nib
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from pipeline import NOT_FOR_DIAGNOSIS  # noqa: E402

NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
DISCS = {"uncompressed": ROOT / "testdata" / "dicom" / "uncompressed",
         "jpeg2000": ROOT / "testdata" / "dicom" / "jpeg2000"}
SOURCE = ROOT / "testdata" / "t1-disc-source.nii.gz"
WEIGHTS = ROOT / "weights" / "dipy"
OUT = ROOT / "out" / "testdiscs"


def docker_process(image, disc, out, mem, threads, extra=()):
    out.mkdir(parents=True, exist_ok=True)
    cmd = ["docker", "run", "--rm", "--network", "none", f"--cpuset-cpus=0-{threads - 1}",
           f"--memory={mem}", f"--memory-swap={mem}",
           "-v", f"{disc}:/in:ro", "-v", f"{WEIGHTS}:/weights:ro", "-v", f"{out}:/out",
           *extra, image, "process", "--json-report", "--threads", str(threads)]
    r = subprocess.run(cmd, capture_output=True, text=True, creationflags=NOWIN)
    return r.returncode, r.stdout + r.stderr


def check_disc(name, out, labels_ok):
    problems = []
    lab = nib.load(str(out / "labels.nii.gz"))
    src = nib.load(str(SOURCE))
    a, b = nib.as_closest_canonical(lab), nib.as_closest_canonical(src)
    if a.shape != b.shape:
        problems.append(f"shape {a.shape} != source {b.shape}")
    if not np.allclose(a.header.get_zooms()[:3], b.header.get_zooms()[:3], atol=1e-3):
        problems.append(f"spacing {a.header.get_zooms()[:3]} != source {b.header.get_zooms()[:3]}")
    if not np.allclose(a.affine, b.affine, atol=1e-2):
        problems.append("affine differs from source")
    rep = json.loads((out / "report.json").read_text())
    if rep["input"].get("series_description") != "T1_MPRAGE_SAG_PRE" or rep["input"].get("series_number") != 2:
        problems.append(f"wrong series chosen: {rep['input']}")
    present = set(rep["labels_present"])
    if not present <= labels_ok:
        problems.append(f"labels not in labels.json: {sorted(present - labels_ok)}")
    if len(present) < 20:
        problems.append(f"only {len(present)} labels present")
    return problems, rep


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--image", default="dtb-p0-pipeline")
    ap.add_argument("--mem", default="6g")
    ap.add_argument("--threads", type=int, default=4)
    args = ap.parse_args()

    print(NOT_FOR_DIAGNOSIS, flush=True)
    labels_ok = {e["id"] for e in json.loads((ROOT / "labels.json").read_text())["labels"]}
    failed = False
    maps = {}
    for name, disc in DISCS.items():
        print(f"\n== disc: {name} (memory {args.mem}, fresh container, no hints)", flush=True)
        out = OUT / name
        rc, log = docker_process(args.image, disc, out, args.mem, args.threads)
        (out / "run.log").write_text(log)
        print(log.strip().splitlines()[-4:] if log.strip() else "(no output)", flush=True)
        if rc != 0:
            print(f"FAIL {name}: container exited {rc}")
            failed = True
            continue
        problems, rep = check_disc(name, out, labels_ok)
        mem = rep["memory"]
        print(f"   peak memory: cgroup {mem['cgroup_peak_mb']} MB, max RSS {mem['maxrss_mb']} MB; "
              f"box widened {rep['locate']['widened']}x; total {rep['timings']['total_s']} s")
        for p in problems:
            print(f"FAIL {name}: {p}")
        failed |= bool(problems)
        maps[name] = np.asarray(nib.load(str(out / "labels.nii.gz")).dataobj)

    if len(maps) == 2:
        same = np.array_equal(maps["uncompressed"], maps["jpeg2000"])
        print(f"\nlabel maps identical across the two discs: {same}")
        failed |= not same
    print("\n" + ("FAILED" if failed else "ALL CHECKS PASSED"))
    print(NOT_FOR_DIAGNOSIS)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

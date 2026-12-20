# SPDX-License-Identifier: Apache-2.0
"""Real end-to-end run of the launcher (test mode: folder picker bypassed) on both test discs.

Needs Docker Desktop running. Checks per disc: exit 0, three output files plus the disc copy, no
traceback, labels match Phase 0's (identical, or Dice >= 0.98 per label), and a byte search of every
output file (also after un-gzipping) finds none of the fake identities that the test DICOMs carry.
For education and display only. Not a medical device. Not for diagnosis or treatment.
"""
import gzip
import os
import re
import subprocess
import sys
import time
from pathlib import Path

import nibabel as nib
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from pipeline import NOT_FOR_DIAGNOSIS  # noqa: E402

NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
FAKE = [b"Testperson", b"Fakey", b"19000101", b"FAKE-0000", b"Nowhere Test Hospital"]
BASE = ROOT / "out" / "p3-launcher"
PHASE0 = ROOT / "out" / "testdiscs"


def dice_each(a, b):
    worst = 1.0
    for v in np.union1d(np.unique(a), np.unique(b)):
        if v == 0:
            continue
        x, y = a == v, b == v
        d = 2 * np.logical_and(x, y).sum() / max(1, x.sum() + y.sum())
        worst = min(worst, d)
    return worst


def main():
    print(NOT_FOR_DIAGNOSIS, flush=True)
    failed = False
    maps = {}
    for name in ("uncompressed", "jpeg2000"):
        out_root = BASE / name
        env = dict(os.environ, DTB_DISC=str(ROOT / "testdata" / "dicom" / name), DTB_OUT_ROOT=str(out_root),
                   DTB_WEIGHTS_DIR=str(ROOT / "weights" / "dipy"), DTB_NO_OPEN="1", DTB_NO_PAUSE="1")
        t = time.time()
        r = subprocess.run([str(ROOT / "Start Here (Windows).cmd")], env=env, capture_output=True, text=True,
                           stdin=subprocess.DEVNULL, creationflags=NOWIN, timeout=3600)
        secs = round(time.time() - t)
        text = r.stdout + r.stderr
        (BASE / f"{name}.launcher.log").parent.mkdir(parents=True, exist_ok=True)
        (BASE / f"{name}.launcher.log").write_text(text, encoding="utf-8")
        print(f"\n== {name}: exit {r.returncode}, {secs} s")
        problems = []
        if r.returncode != 0:
            problems.append("launcher exit code not 0")
        if re.search(r"Traceback|File \".*\", line", text):
            problems.append("traceback shown")
        if NOT_FOR_DIAGNOSIS not in text:
            problems.append("notice line missing from launcher output")
        m = re.search(r"Done\. Your results are in: (.+)", text)
        if not m:
            problems.append("no results folder reported")
        else:
            folder = Path(m.group(1).strip())
            top = sorted(p.name for p in folder.iterdir())
            if top != ["README.txt", "disc", "labels.nii.gz", "report.txt"]:
                problems.append(f"unexpected files: {top}")
            for f in ("labels.nii.gz", "README.txt", "report.txt"):
                raw = (folder / f).read_bytes()
                blobs = [raw] + ([gzip.decompress(raw)] if f.endswith(".gz") else [])
                for blob in blobs:
                    for needle in FAKE:
                        if needle in blob or needle.lower() in blob.lower():
                            problems.append(f"{needle!r} found in {f}")
            lab = np.asarray(nib.load(str(folder / "labels.nii.gz")).dataobj)
            maps[name] = lab
            ref = PHASE0 / name / "labels.nii.gz"
            ident = None
            if ref.is_file():
                p0 = np.asarray(nib.load(str(ref)).dataobj)
                ident = p0.shape == lab.shape and np.array_equal(p0, lab)
                d = 1.0 if ident else dice_each(p0, lab)
                print(f"   vs Phase 0: identical={ident}, worst per-label Dice={d:.4f}")
                if not ident and d < 0.98:
                    problems.append("labels differ from Phase 0")
            else:
                problems.append("no Phase 0 labels to compare")
            print(f"   folder: {folder}; labels present: {len(np.unique(lab))}")
        for p in problems:
            print("FAIL", p)
        failed |= bool(problems)
    if len(maps) == 2:
        same = np.array_equal(maps["uncompressed"], maps["jpeg2000"])
        print(f"\nlabel maps identical across the two discs: {same}")
        failed |= not same
    print("\n" + ("FAILED" if failed else "ALL CHECKS PASSED"))
    print(NOT_FOR_DIAGNOSIS)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

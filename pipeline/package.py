# SPDX-License-Identifier: Apache-2.0
"""Write the three files the user gets: labels.nii.gz, README.txt, report.txt.

No patient name, birth date, ID or hospital goes in: the label file gets a fresh header (every text
field empty) and no sidecar files are written.
"""
import json
from pathlib import Path

import nibabel as nib
import numpy as np

from . import NOT_FOR_DIAGNOSIS

WORRY_LINE = ("Odd shapes usually mean the software struggled with your scan, not that something is wrong. "
              "If you are worried about your health, talk to your doctor.")
EXPLORER_NAME = "the Brain Explorer (https://brain.tools.ezrashively.com)"

README = f"""Your brain file
===============

{NOT_FOR_DIAGNOSIS}

What is here
  labels.nii.gz   Your brain, split into named parts. This is the one file you need.
  report.txt      Which scan on your disc was used, and how the run went.
  disc            A copy of your disc, kept here so you can delete the original if you want.

What to do next
  Open {EXPLORER_NAME} in your web browser and drop labels.nii.gz onto the page.
  Everything happens on your own computer. Nothing is uploaded.
  (The page address is at the top of the walkthrough that came with this program.)

{WORRY_LINE}
"""


def report_text(info, rep, timings):
    lines = ["Run report", "==========", "", NOT_FOR_DIAGNOSIS, ""]
    if info.get("source") == "dicom":
        lines.append(f"Scan used: series {info['series_number']}, {info['series_description'] or '(no name)'}, "
                     f"{info['images']} images.")
    else:
        lines.append("Scan used: a test image file.")
    lines.append(f"Time taken: {round(timings.get('total_s', 0))} seconds.")
    if rep.get("brain_touches_scan_edge"):
        lines += ["", "Heads up: the scan itself cuts off part of the brain, so some parts of the result may be "
                      "missing or cut off. That comes from the scan, not from this program."]
    lines += ["", WORRY_LINE, ""]
    return "\n".join(lines)


def write_outputs(out, labels, affine, info, rep, timings, mem, threads, json_report=False):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    hdr = nib.Nifti1Header()  # fresh header: descrip, aux_file, db_name and extensions all empty
    hdr.set_data_dtype(np.int16)
    lab = nib.Nifti1Image(np.asarray(labels).astype(np.int16), affine, hdr)
    lab.set_qform(affine, code=1)
    lab.set_sform(affine, code=1)
    nib.save(lab, str(out / "labels.nii.gz"))
    (out / "README.txt").write_text(README, encoding="utf-8")
    (out / "report.txt").write_text(report_text(info, rep, timings), encoding="utf-8")
    if json_report:  # development only (scripts/run_testdiscs.py)
        full = {"notice": NOT_FOR_DIAGNOSIS, "input": info, "shape": list(np.shape(labels)),
                "labels_present": sorted(int(v) for v in np.unique(labels)), "locate": rep,
                "brain_touches_scan_edge": rep["brain_touches_scan_edge"],
                "threads": threads, "timings": timings, "memory": mem}
        (out / "report.json").write_text(json.dumps(full, indent=1))

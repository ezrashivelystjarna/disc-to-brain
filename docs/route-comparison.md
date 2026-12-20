# SynthSeg route comparison (Phase 0, issue proteus-750677.1.3)

For education and display only. Not a medical device. Not for diagnosis or treatment.

**Chosen: the DIPY PyTorch port.** Both routes produce anatomically sensible labels and both fit in 6 GB only after the input is cropped to a box around the brain. DIPY wins on the tie-break order: it has arm64 prospects (standalone does not), a cleaner licence picture, and one more label (CSF). It loses on image size (428 MB against 318 MB), which ranks below arm64.

Test input: OpenNeuro ds000030 sub-10159 T1w, 176 x 256 x 256, 1 mm (`testdata/SOURCE.md`). Host: 24 logical CPUs, 31 GB RAM for Docker; runs pinned with `--cpuset-cpus=0-3`, `--network none`, weights and input mounted read-only.

## Versions

| | Standalone | DIPY port |
|---|---|---|
| Code | BBillot/SynthSeg commit `2a2aa3bbfccb83f8253a51ca8b329b9938a2646d` (tarball sha256 `9f9e3d3b...a608742`) | dipy/dipy commit `e602708dabfa30ba154ec176d862b6f1b50f3055` (1.13.0.dev0, tarball sha256 `0a82a5a5...fa5c6ff`); the port is not in a DIPY release (latest on PyPI 1.12.1) |
| Runtime | Python 3.8, tensorflow-cpu 2.2.0 (README pins, GPU build swapped for CPU), Keras 2.3.1, numpy 1.23.5 | Python 3.12.16, torch 2.16.0+cpu (PyTorch CPU index), numpy 2.3.5, scipy 1.16.3, nibabel 5.3.3 |
| Image | `dtb-p0-trial-standalone`, python:3.8-slim-bookworm, linux/amd64 | `dtb-p0-trial-dipy`, python:3.12-slim-bookworm, linux/amd64 (multi-stage; compiler left in build stage) |
| Weights | `synthseg_1.0.h5` (`--v1`) | `synthseg_model_weights.pth` |

## Must-pass list (applied first)

| Test | Standalone | DIPY port |
|---|---|---|
| Code licence allows it (LEGAL.md) | Not clean. Repo says Apache-2.0 (authors' statement), but `ext/neuron/{layers,models,utils}.py` carry a "License: GPLv3" header and the route ships and imports those files. If the header is right, GPLv3 reaches anything combined with them. Unresolved. | Yes. DIPY is BSD-style; the port's docstring says Apache-2.0 as SynthSeg. The port does not use `ext/neuron`. |
| Weights by script, no sign-in | Only 1.0: GitHub raw file, no hash published by the authors. The 2.0/robust/parc weights sit behind the SharePoint link; a scripted request on 2026-12-20 returned HTTP 404 (not worked around, per the brief). | Yes. figshare file 60274412, MD5 `83d54a150410bdc1f04d70a84ff8f1ee` matches DIPY's own fetcher. |
| Weights terms | No authors' statement on any weights (LEGAL.md). Same for both. | Only DIPY's docstring and an empty figshare licence field; no statement from the SynthSeg authors. Same gap, stated plainly. |
| Exit 0 within 6 GB | Unmodified full scan: killed (exit -9) at 6 GB; 12.2 GB peak without a limit. With the input cropped to a 152 x 189 x 156 box and `--crop 160 192 160`: exit 0 at 6 GB, peak 5.1 GB. | Unmodified full scan: killed (exit -9) at 6 GB; 14.6 GB peak without a limit. With the same crop box: exit 0 at 6 GB, cgroup peak 6008 MB of 6144 MB (tight). |
| Labels look right on an overlay | Yes (axial, coronal, sagittal checked by eye). | Yes. |

Result: neither passes the 6 GB test on a raw scan, both pass it with a crop box. The box here was chosen from a first uncropped pass over the same scan; a real pipeline needs a cheap brain locator. A fixed centre crop is not safe: `--crop 128` on the standalone route cut the brain off (brain is 136 x 172 x 134 voxels).

## Six-point comparison (measured, 4 CPUs pinned, all with crop box unless noted)

| # | Point | Standalone (v1 weights) | DIPY port |
|---|---|---|---|
| 1 | Label set | 31 structures + background (no CSF; v1 does not produce 24) | 32 structures + background, adds label 24 (CSF) |
| 2 | Peak memory, 4 threads (max RSS / cgroup peak) | 5252 / 5126 MB; full scan 12219 / 12110 MB | 6370 / 6269 MB; full scan 14580 / 14495 MB |
| 2b | Same at `--memory=6g --memory-swap=6g` | exit 0, 5211 / 5086 MB | exit 0, 6110 / 6008 MB; the 6 GB run passed because Linux dropped cache |
| 3 | Time, 1 thread / 4 threads | 104.6 s / 34.3 s (full scan, 4 threads: 82.1 s) | 59.8 s / 28.7 s (full scan, 4 threads: 78.6 s) |
| 4 | Compressed image size (`docker save` gzip) | 318 MB (319.6 MB reported by Docker) | 428 MB (431.2 MB reported by Docker) |
| 5 | linux/arm64 prospects | Poor. TensorFlow 2.2.0 has no aarch64 wheel; Python 3.8 is end-of-life. Newer TensorFlow would mean re-validating the old Keras 2.3.1 code. | Good. torch 2.16.0+cpu has a manylinux aarch64 wheel on the same CPU index; the other pins were not checked for aarch64 wheels. Not built or run on arm64 here (unproven). |
| 6 | Scripted weights download | Yes for 1.0 only; SharePoint 2.0/robust/parc: HTTP 404 | Yes, with MD5 check |

Peak memory is the highest of the process maximum RSS and the container's `memory.peak`; they agree within about 1%.

Agreement between the two routes on the public scan (same box): non-background Dice 0.887; same label on 72% of the DIPY brain voxels, largely because DIPY adds 320,000 CSF voxels that v1 does not label.

## What the user gives up with DIPY

- No cortical parcellation (named cortical regions) and no `--robust` mode: the port outputs the 33-class model only. The standalone route would have the same loss unless the SharePoint weights returned.
- No QC scores or volumes CSV, and no posterior output files unless requested through code.
- A port, not the authors' code: its output is similar but not identical to the original (Dice 0.887 against 1.0 weights, with a different weights generation).
- DIPY is not in a release; the pin is a git commit, built from source (needs a compiler at build time only).
- Memory is close to 6 GB even when cropped; keep the crop box tight or give the container more.

## Environment during the measured runs

Measured runs ran one at a time, with no build or download running, after proteus-750677.1.2 showed closed. Other containers (sift-test-immich-server-1, immich_ml_worker, open-webui, weyld-analyzer-heavy) stayed up; sampled with `docker stats` every 5 s during each run: open-webui at most 3.4% of a core, immich_ml_worker at most 36% of a core (during the standalone full-scan runs only), the other two at 0.0-0.2%. Raw samples: `out/trials/measure/*.others.txt` (git-ignored). Numbers are not provisional.

## Routes that could not run

- Standalone with 2.0 / robust / parc weights: SharePoint link answered HTTP 404 on 2026-12-20 by script; recorded, not worked around.
- Standalone, default settings on the raw scan, 6 GB: OOM-killed (exit -9, `MEASURE rc -9`).
- DIPY, default settings on the raw scan, 6 GB: OOM-killed (exit -9).
- Repair work: DIPY needed one extra pin (`threadpoolctl`, a DIPY dependency missing from my first requirement list) and a rebuild; about 20 minutes in all.

## Method

Scripts: `trials/fetch_weights.py`, `trials/run_measured.sh`, `trials/measure.py` (wall time, `RUSAGE_CHILDREN` max RSS, cgroup `memory.peak`), `trials/dipy/run_dipy.py` (box crop and paste-back), `trials/overlay.py`. Standalone input for the box runs is a cropped copy of the scan (`out/trials/t1_box.nii.gz`, voxel box x 12-164, y 45-234, z 47-203); its labels were pasted back into the full grid for the overlay and the agreement figure.

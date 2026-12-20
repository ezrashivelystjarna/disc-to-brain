# disc-to-brain

For education and display only. Not a medical device. Not for diagnosis or treatment.

This is not a clinical tool. It turns the T1 MRI on a DICOM disc into a label map of brain
parts (`labels.nii.gz`) that can be made into a 3D model. Its output must never be used to
make decisions about anyone's health.

Phase 0 build. Local only: no repository, no registry.

## What is in the image (`dtb-p0-pipeline`)

- dcm2niix v1.0.20261029 (built from source with OpenJPEG and CharLS), which reads the disc.
- DIPY's PyTorch port of SynthSeg (dipy commit `e602708dabfa30ba154ec176d862b6f1b50f3055`),
  run with a lower-memory version of its `predict` (`pipeline/segment.py`).
- No model weights. They are fetched once into a folder you keep, and checked by hash.

## Run it

Build (from this folder):

    docker build -t dtb-p0-pipeline .

Fetch the weights once (network on, no scan mounted):

    docker run --rm -v <weights folder>:/weights dtb-p0-pipeline fetch

Process a disc (no network; disc and weights read-only):

    docker run --rm --network none --memory=6g --memory-swap=6g \
      -v <disc folder>:/in:ro -v <weights folder>:/weights:ro -v <output folder>:/out \
      dtb-p0-pipeline process --threads 4

It writes `labels.nii.gz` (same grid as the T1 on the disc) and `report.json` (which series
was used, the box around the brain, times and peak memory). If the weights are missing it
stops and says so. It never returns a brain with part of it cut off: if it cannot fit a box
round the whole brain, or the scan needs more memory than the run may use, it stops with a
plain message.

## Credits

- dcm2niix by Chris Rorden and contributors (https://github.com/rordenlab/dcm2niix). Its
  licence is in the image at `/usr/share/doc/dcm2niix/license.txt`. Li X, Morgan PS, Ashburner J,
  Smith J, Rorden C (2016) The first step for neuroimaging data analysis: DICOM to NIfTI
  conversion. J Neurosci Methods 264:47-56.
- SynthSeg by Benjamin Billot et al. (Billot B et al. 2023, Medical Image Analysis 86:102789),
  through the DIPY PyTorch port (https://dipy.org). See LEGAL.md for the licence picture.
- Test scan: OpenNeuro ds000030, CC0 (see testdata/SOURCE.md).

## Phase 3: the launcher (local build)

`Start Here (Windows).cmd` is the double-click entry point for people with no terminal skills
(logic in `launcher/dtb-start.ps1`; image settings and the future registry hook in `launcher/image.cfg`).
It checks Docker, asks for the disc folder, copies the disc to a local folder that is not cloud-synced
(`%USERPROFILE%\Disc to Brain\<date>`), labels it with no network and a 6 GB limit, and opens the results:
`labels.nii.gz`, `README.txt`, `report.txt`. The step-by-step page is in `walkthrough/`
(screenshots still to come: `walkthrough/PLACEHOLDERS.md`). Windows only for v1.

Tests: `python -m pytest tests` (launcher logic against a fake docker, output files, walkthrough page).
Real run on this PC: `python scripts/run_launcher_testdiscs.py` (needs Docker Desktop).

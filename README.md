# Disc to Brain

For education and display only. Not a medical device. Not for diagnosis or treatment.

Hospitals hand you your MRI on a disc, and then it sits in a drawer. Disc to Brain turns the 3D T1 scan on that disc into `labels.nii.gz`, a map of your brain with every part named. Drop that file into the [Brain Explorer](https://brain.tools.ezrashively.com) and you can turn your own brain around on screen, or download it ready for a 3D printer.

All of it happens on your own computer. Your scan is never uploaded, and the labelling runs with the internet switched off. This is not a clinical tool. It's for curiosity and display, never for decisions about anyone's health.

**Start here:** [the step-by-step walkthrough](https://disc.tools.ezrashively.com). It covers everything from copying the disc to the finished brain, with a picture for each step. You never type a command. Windows only for now.

**Download:** [latest release](https://github.com/ezrashivelystjarna/disc-to-brain/releases/latest)

## How it works

`Start Here (Windows).cmd` is the file you double-click. Its logic lives in `launcher/dtb-start.ps1`, and the image it runs is set in `launcher/image.cfg`. It checks that Docker Desktop is running, asks for your disc folder and copies the disc to `%USERPROFILE%\Disc to Brain\<date>` (or somewhere else if that folder syncs to OneDrive or iCloud). Then it labels the scan in a container with no network and a 6 GB memory cap, and opens the results folder: `labels.nii.gz`, `README.txt` and `report.txt`.

The container image is `ghcr.io/ezrashivelystjarna/disc-to-brain`. Inside it:

- dcm2niix v1.0.20261029 (built from source with OpenJPEG and CharLS) reads the disc.
- SynthSeg labels the brain, through DIPY's PyTorch port (commit `e602708dabfa30ba154ec176d862b6f1b50f3055`) with a lower-memory version of its `predict` (`pipeline/segment.py`).
- There are no model weights in the image. They download once into a folder you keep, in a step that never sees your scan, and are checked against a known hash.

If the weights are missing, it stops and says so. It also refuses to hand back a brain with part of it cut off. If it can't fit a box around the whole brain, or the scan needs more memory than the run is allowed, it stops with a plain message instead.

## Running the container by hand

Build it from this folder:

    docker build -t dtb-p0-pipeline .

Fetch the weights once (network on, no scan mounted):

    docker run --rm -v <weights folder>:/weights dtb-p0-pipeline fetch

Process a disc (no network, disc and weights read-only):

    docker run --rm --network none --memory=6g --memory-swap=6g \
      -v <disc folder>:/in:ro -v <weights folder>:/weights:ro -v <output folder>:/out \
      dtb-p0-pipeline process --threads 4

This writes `labels.nii.gz` (on the same grid as the T1 from the disc) and `report.json` (which series was used, the box around the brain, times and peak memory).

## Tests

`python -m pytest tests` runs the launcher against a fake Docker and checks the output files and the walkthrough page. `python scripts/run_launcher_testdiscs.py` does a real run on the public test discs and needs Docker Desktop.

## Credits

- dcm2niix by Chris Rorden and contributors (https://github.com/rordenlab/dcm2niix). Its licence is in the image at `/usr/share/doc/dcm2niix/license.txt`. Li X, Morgan PS, Ashburner J, Smith J, Rorden C (2016) The first step for neuroimaging data analysis: DICOM to NIfTI conversion. J Neurosci Methods 264:47-56.
- SynthSeg by Benjamin Billot et al. (Billot B et al. 2023, Medical Image Analysis 86:102789), through the DIPY PyTorch port (https://dipy.org). See LEGAL.md for the licence picture.
- Test scan: OpenNeuro ds000030, CC0 (see testdata/SOURCE.md).

Found a problem? [Open an issue](https://github.com/ezrashivelystjarna/disc-to-brain/issues).

## Updating Fournee

This app carries a copy of Fournee (colour, type and the settings panel) in `page/vendor/`, `walkthrough/vendor/`, `walkthrough-admin/vendor/`. Never edit those files: change Fournee, then update.

- **Update:** `node scripts/vendor_admin.mjs` (named in `fournee.json`).
- **Test after updating:** `npm --prefix page ci --no-audit --no-fund && python -m pytest tests -q`.
- **Easiest:** from the Fournee checkout run `node scripts/upgrade-apps.mjs` and pick this app. It updates on a new branch in a temp worktree, runs the tests and commits; it never pushes.

Keep these true, or the next upgrade breaks (they all broke once on 2026-12-24):

1. The update script reads Fournee from `FOURNEE_DIR` first, and only falls back to the `fournee` folder beside this repo.
2. Updating leaves `FOURNEE_VERSION` (or `FOURNEE-VERSION.txt`) and `panel-files.json` in place. A build step that empties the panel folder must copy the panel in again.
3. The test command passes in a fresh checkout after installing dependencies; it builds anything else it needs itself.
4. If you change the build or test scripts, update the commands above and in `fournee.json`.

Full rules: `docs/app-reference.md` in the Fournee repo.


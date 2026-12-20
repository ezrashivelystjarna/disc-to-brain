# Phase 0 QA (issue proteus-750677.1.6)

For education and display only. Not a medical device. Not for diagnosis or treatment.

Checked 2026-12-20 by QA from scratch on this PC, with the builders' own tests used only as a cross-check.
All commands are run from `C:\dev\GitHub\disc-to-brain`; evidence is in `docs/qa/evidence/`; QA's own checks are
`docs/qa/qa_check.py`, `qa_stl.py`, `qa_page.mjs`, `qa_full_compare.py`, `qa_force_widen.py`.

**Sign-off: NO, for one reason: bug proteus-750677.1.8 (P2).** A scan that itself cuts through the brain comes back
with exit 0 and no warning, so the lead's "never a clipped brain silently" is not met for that case. Everything else
below passes or cannot be proved here. This is a QA sign-off, not a go decision on the architecture.

## Results

Image tested: `dtb-p0-qa-pipeline`, built with `docker build` from the committed Dockerfile (layers cached, so the
download steps were not repeated). Weights fetched fresh with `fetch` into an empty folder (hash checked, 4.2 s, nothing else mounted).

### Deliverables

| # | Deliverable | Result | Command / evidence |
|---|---|---|---|
| D1 | Legal L1, L3, L6, L2 in LEGAL.md | pass | Read against its links on the day: OpenNeuro `dataset_description.json` says CC0; SynthSeg LICENSE.txt and README say Apache-2.0 for "this code"; DIPY docstring says "Apache 2.0 license as of January 2026"; figshare article 30853586 licence field is empty; `ext/neuron/layers.py` header says GPLv3; dcm2niix license.txt has "not a clinical tool", public-domain, MIT parts; image carries `/usr/share/doc/dcm2niix/license.txt`. Every claim matched. Weights terms remain unconfirmed by the authors (stated in LEGAL.md). |
| D2 | Test volume, SOURCE.md, fetch script, hash | pass | `testdata/SOURCE.md`, `testdata/fetch_t1.py`; no scan in git (`git ls-files`, `git log --all --name-only` show no .nii/.dcm/.pth/.stl). |
| D3 | Test DICOMs, both syntaxes, DICOMDIR tree, fake identity | pass | `pytest tests testdata/test_dicom.py`: 24 passed. Fake strings found in both discs by grep; DICOMDIR present. Containers read both discs. |
| D4 | One route, one label set, LABELS.md | pass | DIPY port, 33 values; `labels.json` and LABELS.md list the same 33 ids; no lesion classes. |
| D5 | Minimal CPU container, OpenJPEG and CharLS | pass | `docker run --rm dtb-p0-qa-pipeline version` prints `(JP2:OpenJPEG) (JP-LS:CharLS)`; JPEG 2000 disc converts and gives byte-identical labels to the uncompressed disc. |
| D6 | Weights fetched apart; processing `--network none` | pass | `evidence/fetch.log` (only the weights folder mounted); every process run used `--network none`, disc and weights `:ro`. Image holds no scan or weights (search for .nii/.pth/.h5/.dcm and files over 20 MB found only libraries). |
| D7 | Bare HTML page, L5 licences | pass | `page/THIRD-PARTY.md`: three (MIT), Fournee, fonts OFL; no CDN, 0 outside requests in every run. |

### Acceptance criteria

| # | Criterion | Result | Command / evidence |
|---|---|---|---|
| A1 | Script runs container on both syntaxes, exit 0; shape/spacing match; labels in LABELS.md | pass | `evidence/run-uncompressed.log`, `run-jpeg2000.log` (exit 0 both); `evidence/qa_check-*.txt` (qa_check.py): shape 146x256x256, spacing 1.2/1.0/1.0, axes RAS, affines equal (3e-6), voxel centres coincide (4.5e-4 mm), int16, 33 labels all in labels.json, left structures at lower world x than right twins (14 pairs, none swapped), labelled voxels sit on bright tissue. Checked against `testdata/t1-disc-source.nii.gz` (1.2 mm slices). |
| A2 | Runs natively on linux/arm64, or dropped and recorded | **cannot be proved here** | No arm64 hardware. `docs/arm64.md` records a QEMU build and import check only; QA did not rerun it. Left for Ezra: run `scripts/run_testdiscs.py` on a real arm64 machine, or drop arm64 from v1. |
| A3 | Playwright: page loads, canvas not blank, STL downloads, watertight, volume within 10% | pass | `evidence/page-*.txt` (qa_page.mjs, container's own labels.nii.gz, both discs): disclaimer exact, variance 2769, brain.stl downloaded, 0 outside requests. `evidence/stl-*.txt` (qa_stl.py, own trimesh code): watertight, winding consistent, 1 body, STL 1158.9 cm3 vs non-CSF voxels 1151.4 cm3 (+0.65%); excluding ventricles +2.05%; mesh bounds within 0.7 mm of labelled-voxel bounds. Builders' `npm test` also ALL PASSED. |
| A4 | Every step timed on a 4-core runner, thread effect | pass, **local equivalent** | No 4-core runner exists here. `--cpuset-cpus=0-3` on this 24-thread PC stands in; numbers on a real 4-core machine will differ. Table below. |
| A5 | Peak memory, fits `--memory=6g` | pass | From a raw disc, fresh container, `--memory=6g --memory-swap=6g`, no box or hint: cgroup peak 4536 MB, headroom 1608 MB (26%). Box is computed by `pipeline/locate.py` from the scan alone. |
| A6 | Compressed image size vs budget | pass | `docker save dtb-p0-qa-pipeline \| gzip -c \| wc -c` = 428,105,387 bytes (428 MB) against 3 GB; Docker shows 1.97 GB unpacked. |
| A7 | Not-for-diagnosis line on page and README, test checks it | pass | Page line exact in every Playwright run; README and every CLI run print it; `tests/test_notice.py` and `page/tests/e2e.mjs` check it. |

### Lead additions (locator checks)

| Check | Result | Evidence |
|---|---|---|
| Raw disc, fresh container, 6 GB, both discs | pass | exit 0; peaks 4536 / 4529 MB; box 146x221x177 found by the pipeline; widened 0 times |
| Box edge checked and widened | pass | `evidence/force-widen.txt`: with margin forced to 0 the pipeline said "brain touches the box on 1 side(s); widening", ran again, result complete (1,223,807 voxels vs 1,229,246 reference) |
| Compared with unrestricted full-scan run | pass (listed) | `evidence/full-compare.txt`: mean Dice 0.9725, lowest 0.927; below 0.95: 24 CSF (0.927), 26 left accumbens (0.948). That run peaked at 14,523 MB |
| Off-centre and padded copy | pass, with a note | Shifted +57/+3/+90 and +11/+101/+0 voxels (214x360x346): exit 0, peak 4575 MB, nothing labelled outside the original field. Also a 346x456x456 copy: exit 0, peak 4659 MB. Dice against the unmoved DICOM run (`evidence/offcentre-dice.txt`): mean 0.941 and 0.943, lowest 0.873; 16 labels below 0.95 in each (3, 4, 5, 7, 13, 14, 15, 24, 26, 42, 43, 44, 46, 50, 58, plus 60 or 52). Lower than the builders' 0.959; the model reacts to where the box lies, not to clipping. |
| Scan that cuts the brain | **FAIL** | bug proteus-750677.1.8 |

### Final numbers (this PC, `--cpuset-cpus=0-3`, 6 GB limit, uncompressed disc)

Other containers up at the time: sift-test-immich-server-1, immich_ml_worker, open-webui, weyld-analyzer-heavy, at 0 to 0.9% CPU and about 1.1 GB of memory together (`evidence/other-containers-load.txt`); one `docker stats` sample showed immich_ml_worker at 37% right after the JPEG 2000 run. Not heavy; numbers are final, not provisional.

| Threads | Series | Convert | Segment (locator + fine) | Write | Total | Max RSS | cgroup peak |
|---|---|---|---|---|---|---|---|
| 1 | 0.58 s | 2.11 s | 136.9 s | 0.10 s | 139.7 s | 4784 MB | 4668 MB |
| 2 | 0.84 s | 2.96 s | 89.8 s | 0.08 s | 93.6 s | 4662 MB | 4547 MB |
| 4 | 0.44 s | 1.98 s | 56.5 s | 0.09 s | 59.0 s | 4651 MB | 4536 MB |

Four threads are 2.4x faster than one. Labels are byte-identical at 1, 2 and 4 threads. JPEG 2000 disc at 4 threads: 60.8 s, peak 4529 MB. Weights fetch 4.2 s for 53 MB. Page, headless Chrome with software WebGL: 4-core (affinity 0xF) load 34 ms, mesh 1.1 s, first frame 128 ms, STL export 74 ms (`evidence/page-timings-*.json`). Compressed image 428 MB.

### Privacy

- `--network none` for processing: pass. Weights fetch had only the weights folder mounted: pass.
- Scan or weights in git or in the image: none (above).
- Fake name `Testperson^Fakey`, birth date `19000101`, ID `FAKE-0000`, `Nowhere Test Hospital`: not in `labels.nii.gz` (also searched decompressed), `report.json` or either STL; positive control found them in the discs.

### Not checked or not proved

arm64 (above); a real 4-core runner; the image was not rebuilt with cold caches (so the Dockerfile's downloads were not repeated, see bug proteus-750677.1.9, P3, OpenJPEG and zlib-ng are pinned by tag but not hash-checked); only one public scan; the page was only run in headless Chrome.

### Bugs

- proteus-750677.1.8 (P2): scan that cuts the brain returns exit 0 with no warning; blocks hand-back proteus-750677.1.7.
- proteus-750677.1.9 (P3): two build downloads pinned by tag, not hash; does not block.

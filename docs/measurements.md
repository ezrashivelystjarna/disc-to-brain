# Pipeline measurements (Phase 0, issue proteus-750677.1.4)

For education and display only. Not a medical device. Not for diagnosis or treatment.

**Provisional.** Taken 2026-12-20 on this PC while four other containers stayed up
(sift-test-immich-server-1, immich_ml_worker, open-webui, weyld-analyzer-heavy). The QA task
takes the final numbers. Every run uses `--cpuset-cpus=0-3` on this PC as the local stand-in
for the 4-core runner; numbers on a real 4-core machine will differ.

Image `dtb-p0-pipeline`, linux/amd64. Input: the synthetic test discs (`testdata/dicom/`,
built from `testdata/t1-disc-source.nii.gz`, 146 x 256 x 256 at 1.2 x 1.0 x 1.0 mm).

## Results at a glance

| Check | Result |
|---|---|
| Both discs, fresh container, `--network none`, `--memory=6g --memory-swap=6g`, no box or hint | exit 0 on both; series 2 `T1_MPRAGE_SAG_PRE` chosen, localizer rejected; shape, spacing and orientation match the source T1 through the affines; labels a subset of labels.json |
| Label maps, uncompressed disc vs JPEG 2000 disc | identical |
| Fits in 6 GB | **fits**: cgroup peak 4568 / 4550 MB (uncompressed / JPEG 2000) of 6144 MB, about 1.6 GB (26%) headroom |
| Box widened | 0 times on both discs; brain does not touch the box or the scan edge |
| Against DIPY's own predict on the whole scan, no box, no limit | mean Dice 0.9725, lowest 0.927; below 0.95: label 24 CSF outside the ventricles (0.927), label 26 left nucleus accumbens (0.948). 60,011 of 1,221,383 brain voxels differ. That run peaked at 14,676 MB and took 76 s |
| Off-centre scan (padded to 186 x 336 x 326: +40 slices one side in x, +70/+10 in y, +5/+65 in z) | exit 0 at 6 GB, cgroup peak 4516 MB; box found round the moved brain, not widened, nothing clipped, no label outside the original field of view |
| Off-centre vs the same scan unmoved (both through `process --nifti`) | mean Dice 0.959, lowest 0.905; below 0.95: 24 CSF (0.905), 44 right inferior lateral ventricle (0.926), 58 right accumbens (0.936), 42 right cortex (0.938), 3 left cortex (0.939), 5 left inferior lateral ventricle (0.940), 26 left accumbens (0.941), 46 right cerebellar white matter (0.944), 7 left cerebellar white matter (0.943) |
| Compressed image size | 428,103,236 bytes (428 MB, 408 MiB) against the 3 GB budget; method `docker save dtb-p0-pipeline \| gzip -c \| wc -c`; Docker reports 1.97 GB unpacked |

The off-centre differences come from the model, not from clipping: the box sits a few voxels
differently round the moved brain, so the padding to a multiple of 32 and the intensity scaling
differ slightly, and SynthSeg's output shifts a little with them. Thin and small structures (CSF,
the narrow horns of the ventricles, the accumbens) move most. The same kind of difference shows
against the full-scan run.

## Time per stage and peak memory (uncompressed disc, `--memory=6g --memory-swap=6g`)

| Threads | Series finding | Conversion | Segmentation (locator + fine pass) | Writing | Total | Max RSS | cgroup memory.peak |
|---|---|---|---|---|---|---|---|
| 1 | 0.45 s | 2.06 s | 129.98 s | 0.07 s | 132.6 s | 4604 MB | 4489 MB |
| 2 | 0.50 s | 3.00 s | 93.42 s | 0.10 s | 97.0 s | 4727 MB | 4612 MB |
| 4 | 0.53 s | 2.50 s | 57.01 s | 0.10 s | 60.1 s | 4653 MB | 4537 MB |

Weights fetch (fetch mode, fresh empty folder, network on, no scan mounted): 4.0 s for 53 MB,
hash checked (MD5 and SHA-256). Times exclude container start (about 1 to 2 s).

Peak memory now comes from the coarse 2 mm locator pass plus the fine pass on the box. Without
the locator, DIPY's own predict on the whole scan needs about 14.7 GB.

## Network and weights modes

- Process mode ran with `--network none` in every run above, disc and weights mounted read-only.
- Fetch mode ran with only a weights folder mounted (`out/proof/fetch.log`): download, hash check, saved.
- Process mode with an empty weights folder exits 2 with: "The model weights are missing, so
  nothing was processed. Fetch them first with the 'fetch' mode (see README.md), then run this again."

## dcm2niix in the image

`docker run --rm --network none dtb-p0-pipeline version`:

    Chris Rorden's dcm2niiX version v1.0.20261029  (JP2:OpenJPEG) (JP-LS:CharLS) GCC12.2.0 x86-64 (64-bit Linux)

So OpenJPEG (JPEG 2000) and CharLS (JPEG-LS) support are both built in. Built from the release
tarball (sha256 checked) with OpenJPEG v2.5.3 and zlib-ng 2.3.3 at the tags dcm2niix's own
build pins (fetched by git tag at build time, not hash-checked). Its licence is at
`/usr/share/doc/dcm2niix/license.txt` in the image.

## Method

- `scripts/run_testdiscs.py`: both discs, checks, identical-map check.
- `scripts/measure.py`: fetch timing and the 1/2/4-thread runs; stage times are reported by the
  pipeline itself (`report.json`, `TIMING` line); max RSS is the larger of the process's and its
  children's `ru_maxrss`; cgroup peak is `/sys/fs/cgroup/memory.peak` read at the end of the run.
- `scripts/compare_full.py`: DIPY's stock predict on the whole converted disc T1 inside the same
  image with no memory limit, Dice per label against the pipeline's output.
- Off-centre input and comparison: padded copy of `t1-disc-source.nii.gz` with the affine moved so
  world positions stay the same; labels cropped back to the original grid and compared by Dice.
  Files in `out/offcentre/` (git-ignored).

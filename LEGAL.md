# LEGAL.md: licence findings for disc-to-brain

All entries checked 2026-12-20. "Unclear" means I could not find a written statement. Nobody was contacted.
For education and display only. Not a medical device. Not for diagnosis or treatment.

## L1. SynthSeg code, weights and the DIPY port

### Code bases (2)

| # | Code | Licence | Source | What it is |
|---|---|---|---|---|
| 1 | BBillot/SynthSeg (TensorFlow/Keras, standalone) | Apache-2.0, added by the authors on 2021-11-02 ("added Apache 2.0 license"); README: "This code is under Apache 2.0 licensing." | https://github.com/BBillot/SynthSeg/blob/master/LICENSE.txt , https://github.com/BBillot/SynthSeg#citationcontact | Authors' statement, covers "this code". |
| 2 | DIPY PyTorch port, `dipy/nn/torch/synthseg.py` (outputs 33 channels, no `--parc`/`--robust`) | DIPY is BSD-3-Clause style ("Copyright (c) 2008-2026, dipy developers", LICENSE file). The port's docstring says it "remains licensed as the rest of SynthSeg (Apache 2.0 license as of January 2026)". | https://github.com/dipy/dipy/blob/master/dipy/nn/torch/synthseg.py , https://github.com/dipy/dipy/blob/master/LICENSE | DIPY's claim, not the SynthSeg authors'. Plain code licence is fine either way (both permissive). |

Unclear: `ext/neuron/{layers,models,utils}.py` inside the SynthSeg repo carry the header "License: GPLv3" (author A. Dalca), while the repo as a whole says Apache-2.0 and the upstream adalca/neuron repo shows an Apache-2.0 LICENSE. The standalone route would ship those files. GPLv3 would apply to anything combined with them if the header is right. The DIPY route does not use them.

### Weights (3 sources)

| # | File | Where | Licence statement found | Who says it |
|---|---|---|---|---|
| 1 | `synthseg_1.0.h5` (53,079,056 bytes) | Inside the GitHub repo, `models/`. https://github.com/BBillot/SynthSeg/tree/master/models | None specific to weights. Repo-wide Apache-2.0 LICENSE.txt sits alongside; the README's sentence says "this code". | Authors, but silent on weights. Unclear. |
| 2 | 2.0 / robust / parc models | Behind the README's SharePoint link (UCL): https://liveuclac-my.sharepoint.com/:f:/g/personal/rmappmb_ucl_ac_uk/EtlNnulBSUtAvOP6S99KcAIBYzze7jTPsmFk2_iHqKDjEw?e=rBP0RO . README step: "download the missing models". | None found. Not opened or downloaded (a SharePoint share link, not scriptable). | Nothing. Unclear. |
| 3 | `synthseg_model_weights.pth` (53,002,209 bytes, MD5 83d54a15...) | DIPY's figshare file 60274412, article https://figshare.com/articles/dataset/DIPY_synthseg_data/30853586 (DOI 10.6084/m9.figshare.30853586.v2, by Jong Sung Park, 2025-12-23). | Figshare metadata licence field is empty. Only the DIPY code docstring says "All weights and model architecture are original from the SynthSeg project ... Apache 2.0". | DIPY only. Not the SynthSeg authors. |

FreeSurfer also redistributes SynthSeg models in its own package (7.3.2+); those fall under FreeSurfer's licence, not covered here (see L2).

### Verdict on "weights downloaded on first run, never shipped in the image"

Confirmed possible, and it is the cautious choice. Reason: no authors' statement grants redistribution of weights (they are only "distributed here" via repo/SharePoint), so not baking them into a published image avoids relying on an unconfirmed grant. Downloading from source 1 (GitHub raw) or 3 (figshare, stable direct URL with MD5) works technically. This does not settle whether use is permitted; it only avoids redistribution by us. Not ruled out, not confirmed. Written confirmation from the authors (B. Billot, UCL / MGH) would settle it; I did not contact anyone. Route 2/3 weights from SharePoint are the hardest to script.

Design meaning: fetch weights in a separate step from a pinned URL with a hash, never copy them into any published layer, and show the Apache-2.0 notice plus "weights terms not confirmed" in README credits.

## L2 (container part). FreeSurfer

Standalone SynthSeg (TensorFlow) and the DIPY port (PyTorch) are plain Python; neither needs a FreeSurfer install, the `freesurfer/freesurfer` image, or a FreeSurfer licence file. SynthSeg README line: SynthSeg is "now available on the dev version of FreeSurfer", as an extra route, not a requirement. Source: https://github.com/BBillot/SynthSeg#readme , https://surfer.nmr.mgh.harvard.edu/fswiki/SynthSeg .
Design meaning: do not base on `freesurfer/freesurfer`; no FreeSurfer licence is needed on this route. (I did not read FreeSurfer's own licence text; only that it is not needed.)

## L3. dcm2niix

- Licence: BSD 2-clause-style text for the bulk; `nifti*.*` and `miniz.c` public domain; `ujpeg.*` MIT; optional OpenJPEG (BSD), CharLS (BSD), zlib (zlib licence), Jasper (own licence). Source: https://github.com/rordenlab/dcm2niix/blob/master/license.txt (latest release v1.0.20261029), README "License" section.
- Binary notice: condition 2 requires binary redistributions to reproduce the copyright notice, the conditions and the disclaimer in documentation/other materials. So the image must carry `license.txt` (e.g. /usr/share/doc/dcm2niix/) and the README credits must name Chris Rorden.
- Clinical statement: the file opens "The Software has been developed for research purposes only and is not a clinical tool". It is a disclaimer, consistent with our "not a medical device" line; it does not prohibit our use.
- Build note: JPEG 2000 and JPEG-LS are optional; README warns a minimal build "will not be able to extract DICOM images compressed with ... JPEG2000 or JPEG-LS". Build with `-DUSE_OPENJPEG=GitHub -DUSE_JPEGLS=ON` and confirm.
Design meaning: BSD, safe to bundle with notice. Fine.

## L6. Test scan

OpenNeuro ds000030 sub-10159 T1w, CC0, defaced with mri_deface. Full record in `testdata/SOURCE.md`. Source: https://openneuro.org/datasets/ds000030 , https://s3.amazonaws.com/openneuro.org/ds000030/dataset_description.json (checked 2026-12-20).
Design meaning: public domain, no attribution legally required (citation requested by the dataset); safe in tests, but the scan itself is not committed.

## Fournee colour and type system, and its fonts

- Code: Fournee (frosting, fontdant, kitchen), Apache License 2.0 from Fournee 1.7.0 (earlier copies were MIT), copied unmodified into `page/vendor`, `walkthrough/vendor` and `walkthrough-admin/vendor` by `scripts/vendor_admin.mjs`; licence and notice in `walkthrough/vendor/FOURNEE-LICENSE.txt` and `FOURNEE-NOTICE.txt`. The Fournee version and commit are recorded in each `vendor/FOURNEE-VERSION.txt` (all the same) and in `walkthrough-admin/vendor/panel/FOURNEE_VERSION`. Fournee's `scripts/upgrade-apps.mjs` updates them through `fournee.json`.
- Fonts: the Fournee font library, self-hosted, unmodified. Each family is under the SIL Open Font License 1.1, except Permanent Marker (Apache License 2.0); the exact licence text sits beside the font files (`LICENSE.txt` in each family folder). Both licences allow bundling and redistribution with software; the OFL forbids selling a font on its own and requires the licence text to travel with it, which it does. Reserved Font Names are kept because nothing is renamed.
- What is deployed: the public walkthrough ships only the families its published look uses (by default Inter and JetBrains Mono). The whole library (about 7 MB, 63 families) lives in `walkthrough-admin/`, a private tool that is never deployed.
- The per-family list, with copyright lines, is in `NOTICE` (generated by `scripts/vendor_admin.mjs`).

## Unclear items / what written confirmation would settle

1. Terms for all SynthSeg weights (repo file, SharePoint files, DIPY figshare copy). Ask the authors.
2. GPLv3 headers on vendored `ext/neuron` files in the SynthSeg repo versus repo-level Apache-2.0.
3. Whether DIPY's figshare copy is licensed by anyone with authority over the weights (figshare licence field is empty).

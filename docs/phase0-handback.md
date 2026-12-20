# Phase 0 hand-back: can a raw scan disc become a brain model on an ordinary laptop?

For education and display only. Not a medical device. Not for diagnosis or treatment.

## What this is

Phase 0 built the thinnest working version of "disc to brain": a container that turns a raw DICOM disc into labelled brain parts, offline, plus a bare web page that turns those labels into a watertight, printable STL. This report gives you what you need to say **go** or **no-go** on that design before Phase 1 starts.

## Takeaways

- **The design works end to end on test data.** A raw disc goes in, the brain comes out labelled in about 1 minute on 4 cores, using 4.5 GB of a 6 GB memory limit, with no network. The page makes a watertight STL within 1% of the labelled volume.
- **Mac (Apple Silicon) is not proven.** The image builds for ARM, but nothing has run on a real ARM machine. You decide: test it on one, or drop Mac from version 1.
- **Permission to use the model's weights is unconfirmed.** Nobody has written terms for them. Downloading them on first run means we never redistribute them, but it doesn't grant permission. I recommend asking the SynthSeg authors before anything is published.
- **The label set has no named cortical regions.** It has 32 structures (whole cortex per side, deep grey, cerebellum, brainstem, ventricles), not regions like "precentral gyrus". You decide whether that is enough for version 1.
- **Everything rests on one public scan of one healthy-looking head.** Nothing was published and nothing was pushed. The "4-core" numbers come from 4 cores of this PC, standing in for a real 4-core laptop.

## The story

1. **Legal first.** The test scan (OpenNeuro ds000030, CC0, defaced), dcm2niix (BSD, notice carried in the image) and the code all check out. The open item is the SynthSeg weights: no statement from the authors covers them ([LEGAL.md](../LEGAL.md) L1).
2. **Picking a route.** Two ways to run SynthSeg were trialled. The **DIPY PyTorch port** won over the authors' original TensorFlow code because it has a path to ARM (old TensorFlow has none), a cleaner licence picture (the original ships files marked GPLv3), and one extra label. It costs 110 MB more image ([route-comparison.md](route-comparison.md)).
3. **Fitting in 6 GB.** Neither route fits a whole scan into 6 GB (DIPY peaks at 14.6 GB). The fix is a cheap brain locator that finds a box around the brain from the scan alone, then runs the fine pass inside it. On a raw disc with no hints it peaks at **4,536 MB**, leaving 26% headroom. Against an unboxed full run the labels agree closely: mean Dice 0.97, lowest 0.93 (outer fluid). Note: the route trial's 6 GB pass used a box taken from a full 14.6 GB run, so the numbers to trust are the container's and QA's, quoted here.
4. **Speed.** From the disc on 4 cores: **59 s** in total (1 core: 140 s, 2 cores: 94 s). The labels are byte-identical at every thread count, and the compressed and uncompressed discs give identical results.
5. **Size.** The compressed image is **428 MB** against a 3 GB budget.
6. **The page.** It runs fully offline (0 outside requests), shows the not-for-diagnosis line, and saves one watertight body of 1,158.9 cm³ against 1,151.4 cm³ of labelled tissue (+0.65%).
7. **Safety checks.** A scan pushed off-centre or padded still works. A scan whose field of view cuts through the brain used to pass silently. That is fixed: it now warns and flags it in the report (bug .8, closed and re-checked).
8. **QA.** An independent check from scratch passed every deliverable and criterion, except ARM, which can't be proved on this PC ([phase0-qa.md](qa/phase0-qa.md)).

## Decisions for you

### 1. Go or no-go on the architecture (blocking) · one-way door

- **Ask:** build Phases 1 to 3 on this design (DIPY port, brain locator, weights fetched on first run, offline container, browser-side mesh)?
- **Why it matters:** Phases 2 and 3 are built against this route and its 33-value label list. Changing route later means redoing both.
- **Recommendation:** none given here. That's your call. The evidence above is what QA could prove.
- **Long-term option:** the same design, with a second test scan (ideally a clinical one with thicker slices) added to the test set in Phase 3.
- **Drawbacks:** the DIPY port is pinned to an unreleased development commit, not a release. It is a port, not the authors' code (Dice 0.89 against their 1.0 weights). There is one test scan.

### 2. Mac scope (blocking for Phase 3 planning) · two-way door

- **Ask:** test the ARM image on a real ARM machine (an Apple Silicon Mac or a cloud ARM server), or drop Mac from version 1?
- **Why it matters:** the spec promises a Mac launcher. Today we only know the image builds and imports under emulation. Speed, memory and matching labels on real ARM are unknown.
- **Recommendation:** drop Mac from version 1. Your target user is on Windows, and Mac can come back later with one test run.
- **Long-term option:** one native run of `scripts/run_testdiscs.py` on an ARM machine, then ship a multi-arch image.
- **Drawbacks:** Mac users wait. Labels on ARM may differ slightly by rounding.

### 3. Label set · one-way door once Phase 2 builds on it

- **Ask:** is 32 structures, with no named cortical regions, enough for version 1?
- **Why it matters:** the DIPY port only offers this set. Named regions would need the authors' parcellation weights, and their download link returned "not found" on 2026-12-20.
- **Recommendation:** accept it for version 1. Revisit if the authors' parcellation weights become reachable.
- **Long-term option:** add named regions as an optional extra layer later, without changing the base contract.
- **Drawbacks:** the explorer can't name lobes or gyri from this model alone.

### 4. Ask the SynthSeg authors about the weights · two-way door

- **Ask:** should someone write to the SynthSeg authors (B. Billot, UCL / MGH) for written terms on the weights?
- **Why it matters:** downloading on first run avoids redistributing the weights, but it doesn't settle whether we may use them in a public tool.
- **Recommendation:** yes, before anything is published. I can draft the email; you send it.
- **Long-term option:** same as recommendation.
- **Drawbacks:** a reply may be slow or never come.

### 5. Commit name and email before any push · two-way door until pushed

- **Ask:** the local commits are authored "chromaglow", the GitHub name you're retiring. What name and email should the history carry?
- **Why it matters:** once pushed, the author name is public and hard to change.
- **Recommendation:** pick them now. I'll rewrite the local history before the first push.
- **Drawbacks:** none while nothing is pushed.

## Drawbacks and alternatives

- **Memory headroom is real but not huge** (1.6 GB). A larger field of view still came in under 4.7 GB, but an odd clinical scan could push it higher.
- **Off-centre scans agree less** with the centred run (mean Dice 0.94, lowest 0.87). The model reacts to where the box sits, not to clipping. That's fine for display, and worth knowing.
- **The STL is heavy:** 1.58 M triangles, 79 MB unsmoothed. That's fine for Phase 0, but it's over the 1.5 M limit Phase 2 sets for `brain-print.stl`, so Phase 2 needs simplifying and smoothing. The page uses marching tetrahedra, because surface nets left 1,802 non-manifold edges.
- **Alternative route:** the authors' TensorFlow code (smaller image, 318 MB). It has no ARM path, ships GPLv3-marked files, and has one label fewer.

## Is there an easier way?

Yes, in one direction: FreeSurfer already bundles SynthSeg, so a user who installs FreeSurfer can get labels without our container. It's a heavy install with its own licence, which is the opposite of the "double-click on a laptop" goal. For that goal, this is the normal way.

## Open bugs

- **proteus-750677.1.9 (P3):** two build downloads (OpenJPEG, zlib-ng) are pinned by tag but not hash-checked. Doesn't block.
- None other. Bug .8 (scan that cuts the brain) is fixed in b4abe7f and closed.

## What could not be proved here

- Native ARM (build and import under emulation only, [arm64.md](arm64.md)).
- A real 4-core laptop: every timing used 4 cores of this 24-thread PC (`--cpuset-cpus=0-3`).
- A cold-cache rebuild of the image.
- Any scan other than the one public test scan, and any browser other than headless Chrome.

**Nothing was published:** no GitHub repo, no push, no registry image. All work is in local git on branch `phase-0`.

---

**Your call: go or no-go on this architecture?**

<details>
<summary>Detail: where every number comes from</summary>

| Number | Value | Source |
|---|---|---|
| Total time, 1 / 2 / 4 cores | 139.7 / 93.6 / 59.0 s | docs/qa/phase0-qa.md, final numbers table (the builder measured 60.1 s at 4 cores; QA's figure is used) |
| Peak memory, raw disc, 6 GB limit | 4,536 MB (cgroup), 26% headroom | docs/qa/phase0-qa.md A5 (the builder measured 4,568 MB) |
| Full-scan peak without a box | 14,523 MB (QA), 14.6 GB (route trial) | docs/qa/evidence/full-compare.txt, docs/route-comparison.md |
| Dice vs unboxed run | mean 0.9725, lowest 0.927 | docs/qa/evidence/full-compare.txt |
| Off-centre Dice | mean 0.941 / 0.943, lowest 0.873 | docs/qa/evidence/offcentre-dice.txt (the builder measured 0.959; QA's figure is used) |
| Image size, compressed | 428,105,387 bytes | docs/qa/phase0-qa.md A6 |
| STL volume vs labels | 1,158.9 vs 1,151.4 cm³ (+0.65%) | docs/qa/evidence/stl-*.txt |
| JPEG 2000 disc, 4 cores | 60.8 s, 4,529 MB | docs/qa/phase0-qa.md |
| Weights fetch | 4.2 s, 53 MB | docs/qa/evidence/fetch.log |
| DIPY vs original route | Dice 0.887; images 428 vs 318 MB | docs/route-comparison.md |
| ARM build | 16 min under QEMU, 378.6 MB | docs/arm64.md |
| STL triangles | 1.58 M, 79 MB | lead's check of the page task (tally note on proteus-750677.1.7) |

Route and labels: DIPY port at dipy commit e602708 ([route-comparison.md](route-comparison.md)), 33 values ([LABELS.md](../LABELS.md), labels.json). Test scan: [testdata/SOURCE.md](../testdata/SOURCE.md). Page licences: [page/THIRD-PARTY.md](../page/THIRD-PARTY.md).
</details>

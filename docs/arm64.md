# linux/arm64 (Phase 0, issue proteus-750677.1.4)

For education and display only. Not a medical device. Not for diagnosis or treatment.

Tried 2026-12-20 on this x86-64 PC under QEMU emulation (Docker Desktop), with a builder made
only for this (`docker buildx create --name dtb-p0 --driver docker-container`, not the default,
removed afterwards). Same Dockerfile as amd64, no changes.

## What built

    docker buildx build --builder dtb-p0 --platform linux/arm64 -t dtb-p0-pipeline-arm64 --load .

- Exit 0 after 16 minutes (13:33 to 13:49), well inside the 60-minute cap.
- Every pin resolved for aarch64: torch 2.16.0+cpu from the PyTorch CPU index has an aarch64
  wheel, and so did numpy, scipy, nibabel, pydicom, h5py and the rest; DIPY compiled from its
  pinned commit; dcm2niix with OpenJPEG, CharLS and zlib-ng compiled from source.
- Image 378,600,346 bytes as reported by Docker (arm64).

## What ran (under emulation)

- `version`: `Chris Rorden's dcm2niiX version v1.0.20261029  (JP2:OpenJPEG) (JP-LS:CharLS) GCC12.2.0 ARM (64-bit Linux)`
- Import check: `import torch, numpy, scipy, nibabel, pydicom; from dipy.nn.torch.synthseg import SynthSeg; import pipeline.locate`
  printed `import ok aarch64 2.16.0+cpu`. torch's oneDNN printed one harmless line,
  "Can't open MIDR_EL1 sysfs entry": QEMU does not expose the CPU id register it reads to pick
  tuned kernels.

## What stays unproven

- No segmentation was run on arm64. Under emulation it would take far too long to mean
  anything, and emulation would not prove the native criterion anyway.
- Speed, peak memory, and whether the labels match amd64 on a real arm64 machine (Apple
  Silicon, Graviton or similar). On native hardware oneDNN picks different kernels, so
  labels may differ by float rounding; the Phase 0 QA or a later phase should run
  `scripts/run_testdiscs.py` on a native arm64 host.
- A multi-arch manifest: the two images were built and tagged separately; nothing was pushed
  to a registry.

The arm64 image was removed after the checks (rebuild with the command above).

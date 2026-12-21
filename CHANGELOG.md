# Changelog

For education and display only. Not a medical device. Not for diagnosis or treatment.

All notable changes to Disc to Brain. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-20 (not yet published)

### Added
- Program image: dcm2niix (OpenJPEG and zlib-ng pinned to commit hashes) plus the DIPY PyTorch port of SynthSeg, with a brain locator so a run fits in 6 GB of memory.
- Weights are downloaded in a separate first-run step that never sees the scan; processing runs with no network.
- Finds DICOM files anywhere in the chosen folder, picks the best pre-contrast 3D T1 series, and writes three files: `labels.nii.gz`, `README.txt` and `report.txt`. No name, birth date, ID or hospital in any output.
- `Start Here (Windows).cmd`: checks Docker, picks a folder, warns on OneDrive paths, shows plain-English progress and errors, and opens the output folder.
- Step-by-step walkthrough page (Fournee look, strict CSP) pointing to the Brain Explorer at https://brain.tools.ezrashively.com.

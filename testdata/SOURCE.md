# Test scan source (L6)

Checked 2026-12-20. For education and display only. Not a medical device. Not for diagnosis or treatment.

| Field | Value |
|---|---|
| Dataset | OpenNeuro ds000030, "UCLA Consortium for Neuropsychiatric Phenomics LA5c Study" |
| Dataset page | https://openneuro.org/datasets/ds000030 |
| Version | 1.0.0 (only named release; the file is read from the dataset's S3 mirror) |
| DOI | 10.18112/openneuro.ds000030.v1.0.0 |
| Subject / file | sub-10159, `sub-10159/anat/sub-10159_T1w.nii.gz` (sidecar JSON: MPRAGE - BWM) |
| Licence wording | `"License": "CC0"` in the dataset's dataset_description.json and in OpenNeuro's metadata API (CC0 = public domain dedication) |
| Defacing | The dataset README, "T1w Anatomical": "Defacing was performed using freesurfer mri_deface" (Bischoff-Grethe et al. 2007). Confirmed by eye on 2026-12-20: sagittal slice has the face cut away. |
| Sequence | 3D MPRAGE, Siemens TrioTim 3 T, TR 2.53 s, TE 3.31 ms, TI 1.1 s, flip 7 deg |
| Shape | 176 x 256 x 256 (float32, RAS+) |
| Voxel size | 1.0 x 1.0 x 1.0 mm (cubic; shape is not cubic) |
| File size | 11,637,742 bytes |
| SHA-256 | `0cb8a28928917b452b516e4e4694b3b79eb96b4c558f47ac63603035d0072e8b` |
| Citation | Poldrack et al. 2016, Sci Data 3:160110 (https://www.nature.com/articles/sdata2016110), as the dataset asks |

Fetch: `python testdata/fetch_t1.py` (downloads to `testdata/t1.nii.gz`, git-ignored; exit 0 if present and hash matches; exit 1 on a wrong hash).

Caveat: the brief preferred non-cubic voxels. Every ds000030 scan checked is 1 mm cubic. Candidates with non-cubic voxels (ds002345: 0.859 x 0.859 x 0.9 mm; ds003826: 1.1 x 1 x 1 mm; ds004169: 0.94 x 0.9 x 0.94 mm; all CC0) have no defacing statement on their dataset pages, so they were not chosen. Phase 0 tests should resample or crop this volume to get anisotropic spacing if they need it.

## Derived copy for the DICOM discs

`python testdata/make_dicom.py` writes `testdata/t1-disc-source.nii.gz` (git-ignored) from `t1.nii.gz`: slice axis (axis 0, sagittal) resampled by linear interpolation to 1.2 mm, in-plane spacing kept at 1.0 mm, affine updated, stored as uint16. Shape 146 x 256 x 256, orientation RAS. Both synthetic discs under `testdata/dicom/` are built from this file, so spacing and shape checks cannot pass by accident on a cubic volume. All patient and hospital values on the discs are invented (listed in `make_dicom.py`).

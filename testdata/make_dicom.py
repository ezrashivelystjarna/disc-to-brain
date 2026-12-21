# SPDX-License-Identifier: Apache-2.0
"""Build two synthetic DICOM discs from the public T1 (see testdata/SOURCE.md).

One command: python testdata/make_dicom.py
Writes (all git-ignored):
  testdata/t1-disc-source.nii.gz   derived copy: 1.2 mm slice spacing, 1.0 mm in-plane, uint16
  testdata/dicom/uncompressed/     Explicit VR Little Endian disc with DICOMDIR
  testdata/dicom/jpeg2000/         JPEG 2000 Lossless disc with DICOMDIR (same pixels)

Each disc holds one pre-contrast 3D T1 series (sagittal slices) and one small decoy
localizer series that the series finder must reject. All identity values below are
invented. For education and display only. Not a medical device. Not for diagnosis or treatment.
"""
import shutil
import sys
from pathlib import Path

import nibabel as nib
import numpy as np
from pydicom.dataset import Dataset, FileMetaDataset
from pydicom.fileset import FileSet
from pydicom.uid import (
    ExplicitVRLittleEndian,
    JPEG2000Lossless,
    MRImageStorage,
    PYDICOM_IMPLEMENTATION_UID,
    generate_uid,
)

HERE = Path(__file__).resolve().parent
SRC = HERE / "t1.nii.gz"
DERIVED = HERE / "t1-disc-source.nii.gz"
DISC_ROOT = HERE / "dicom"

# Four obviously invented identity details (checked by the Phase 3 metadata test).
FAKE_PATIENT_NAME = "Testperson^Fakey"
FAKE_BIRTH_DATE = "19000101"
FAKE_PATIENT_ID = "FAKE-0000"
FAKE_INSTITUTION = "Nowhere Test Hospital"

SLICE_SPACING = 1.2  # mm, along the slice axis (axis 0, sagittal)
T1_SERIES_NUMBER = 2
T1_DESCRIPTION = "T1_MPRAGE_SAG_PRE"
DECOY_SERIES_NUMBER = 1
DECOY_DESCRIPTION = "LOCALIZER"
DECOY_SLICES = 3
DECOY_SIZE = 64
ORG_UID_ROOT = "1.2.826.0.1.3680043.8.498."  # pydicom's public example root


def make_derived(src: Path = SRC, dest: Path = DERIVED) -> nib.Nifti1Image:
    """Resample axis 0 to 1.2 mm (linear), keep 1.0 mm in plane, store as uint16."""
    from scipy.ndimage import affine_transform

    img = nib.load(str(src))
    data = np.asarray(img.dataobj, dtype=np.float32)
    n_new = int(np.floor((data.shape[0] - 1) / SLICE_SPACING)) + 1
    out = affine_transform(
        data, np.diag([SLICE_SPACING, 1.0, 1.0]), order=1,
        output_shape=(n_new,) + data.shape[1:], mode="nearest",
    )
    out = np.clip(np.rint(out), 0, 65535).astype(np.uint16)
    affine = img.affine.copy()
    affine[:3, 0] *= SLICE_SPACING  # new voxel step along axis 0; origin unchanged
    new = nib.Nifti1Image(out, affine)
    new.set_data_dtype(np.uint16)
    new.header.set_xyzt_units("mm")
    nib.save(new, str(dest))
    return nib.load(str(dest))


def _base(study_uid, frame_uid, series_uid, number, desc, acq_type, date_time):
    ds = Dataset()
    ds.SOPClassUID = MRImageStorage
    ds.Modality = "MR"
    ds.PatientName = FAKE_PATIENT_NAME
    ds.PatientBirthDate = FAKE_BIRTH_DATE
    ds.PatientID = FAKE_PATIENT_ID
    ds.PatientSex = "O"
    ds.InstitutionName = FAKE_INSTITUTION
    ds.StudyInstanceUID = study_uid
    ds.StudyID = "1"
    ds.StudyDate, ds.StudyTime = date_time
    ds.AccessionNumber = ""
    ds.ReferringPhysicianName = ""
    ds.SeriesInstanceUID = series_uid
    ds.SeriesNumber = number
    ds.SeriesDescription = desc
    ds.FrameOfReferenceUID = frame_uid
    ds.MRAcquisitionType = acq_type
    ds.Manufacturer = "Synthetic"
    ds.SamplesPerPixel = 1
    ds.PhotometricInterpretation = "MONOCHROME2"
    ds.BitsAllocated = 16
    ds.BitsStored = 16
    ds.HighBit = 15
    ds.PixelRepresentation = 0
    return ds


def _finish(ds, pixels, instance_number, ts_uid):
    ds.Rows, ds.Columns = pixels.shape
    ds.InstanceNumber = instance_number
    ds.SOPInstanceUID = generate_uid(prefix=ORG_UID_ROOT)
    ds.PixelData = np.ascontiguousarray(pixels, dtype="<u2").tobytes()
    meta = FileMetaDataset()
    meta.MediaStorageSOPClassUID = MRImageStorage
    meta.MediaStorageSOPInstanceUID = ds.SOPInstanceUID
    meta.TransferSyntaxUID = ExplicitVRLittleEndian
    meta.ImplementationClassUID = PYDICOM_IMPLEMENTATION_UID
    ds.file_meta = meta
    ds.is_little_endian = True
    ds.is_implicit_VR = False
    if ts_uid != ExplicitVRLittleEndian:
        ds.compress(ts_uid)
    return ds


def build_instances(img: nib.Nifti1Image, ts_uid, uids):
    """Yield (series_dataset) for T1 slices then decoy slices."""
    data = np.asarray(img.dataobj)
    A = img.affine
    zooms = img.header.get_zooms()[:3]
    lps = np.diag([-1.0, -1.0, 1.0])
    row_dir = lps @ (A[:3, 1] / zooms[1])  # direction of increasing column index
    col_dir = lps @ (A[:3, 2] / zooms[2])  # direction of increasing row index
    iop = [float(v) for v in np.concatenate([row_dir, col_dir])]
    study_uid, frame_uid = uids["study"], uids["frame"]
    date_time = ("20200101", "120000")

    t1_uid = uids["t1"]
    out = []
    for i in range(data.shape[0]):
        ds = _base(study_uid, frame_uid, t1_uid, T1_SERIES_NUMBER, T1_DESCRIPTION, "3D", date_time)
        ds.ImageType = ["ORIGINAL", "PRIMARY", "M", "NORM"]
        ds.ProtocolName = T1_DESCRIPTION
        ds.SliceThickness = float(zooms[0])
        ds.SpacingBetweenSlices = float(zooms[0])
        ds.PixelSpacing = [float(zooms[2]), float(zooms[1])]  # [row spacing, column spacing]
        ds.ImageOrientationPatient = iop
        ds.ImagePositionPatient = [float(v) for v in lps @ (A @ [i, 0, 0, 1])[:3]]
        out.append(_finish(ds, data[i].T, i + 1, ts_uid))  # pixel [row, col] = vol[i, col, row]

    # Decoy: small 2D localizer, three orthogonal-ish planes of noise-free ramps.
    ramp = np.tile(np.arange(DECOY_SIZE, dtype=np.uint16) * 4, (DECOY_SIZE, 1))
    for k in range(DECOY_SLICES):
        ds = _base(study_uid, frame_uid, uids["decoy"], DECOY_SERIES_NUMBER, DECOY_DESCRIPTION, "2D", date_time)
        ds.ImageType = ["ORIGINAL", "PRIMARY", "M", "LOCALIZER"]
        ds.SliceThickness = 8.0
        ds.PixelSpacing = [4.0, 4.0]
        ds.ImageOrientationPatient = iop
        ds.ImagePositionPatient = [float(v) for v in lps @ (A @ [k * 40, 0, 0, 1])[:3]]
        out.append(_finish(ds, ramp, k + 1, ts_uid))
    return out


def build_disc(img, dest: Path, ts_uid) -> None:
    if dest.exists():
        shutil.rmtree(dest)
    uids = {k: generate_uid(prefix=ORG_UID_ROOT) for k in ("study", "frame", "t1", "decoy")}
    fs = FileSet()
    for ds in build_instances(img, ts_uid, uids):
        fs.add(ds)
    fs.write(dest)


def main() -> int:
    if not SRC.exists():
        print(f"FAIL: {SRC} missing; run python testdata/fetch_t1.py first", file=sys.stderr)
        return 1
    img = make_derived()
    print(f"derived: {DERIVED.name} shape {img.shape} zooms {img.header.get_zooms()[:3]}")
    for name, ts in (("uncompressed", ExplicitVRLittleEndian), ("jpeg2000", JPEG2000Lossless)):
        build_disc(img, DISC_ROOT / name, ts)
        print(f"disc: {DISC_ROOT / name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

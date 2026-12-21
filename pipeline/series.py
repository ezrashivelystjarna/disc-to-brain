# SPDX-License-Identifier: Apache-2.0
"""Find the pre-contrast 3D T1 series on a DICOM disc (headers only, pixels never read)."""
import os
import re

import pydicom

T1_WORDS = re.compile(r"MP-?RAGE|SPGR|FSPGR|T1", re.I)
NOT_PRE = re.compile(r"\+C|POST|GAD|MPR$|\bMPR\b|NQ|LOC", re.I)
_TAGS = ["SeriesNumber", "SeriesDescription", "MRAcquisitionType", "SeriesInstanceUID"]


def scan_series(folder):
    """Return {series_uid: {"number", "description", "files", "is3d"}} for every DICOM image under folder."""
    series = {}
    for dp, _, files in os.walk(folder):
        for f in files:
            if f.upper() == "DICOMDIR":
                continue
            p = os.path.join(dp, f)
            try:
                d = pydicom.dcmread(p, stop_before_pixels=True, specific_tags=_TAGS)
            except Exception:
                continue
            if "SeriesInstanceUID" not in d:
                continue
            uid = str(d.SeriesInstanceUID)
            e = series.setdefault(uid, {
                "number": int(d.get("SeriesNumber", 0) or 0),
                "description": str(d.get("SeriesDescription", "")),
                "files": [],
                "is3d": False,
            })
            e["files"].append(p)
            if str(d.get("MRAcquisitionType", "")).upper() == "3D":
                e["is3d"] = True
    return series


def is_candidate(s):
    desc = s["description"]
    return bool(T1_WORDS.search(desc)) and not NOT_PRE.search(desc) and s["is3d"] and "FLAIR" not in desc.upper()


def pick_t1(series):
    """Pick the pre-contrast 3D T1 series; most images wins. Returns the series dict, or None."""
    cands = [s for s in series.values() if is_candidate(s)]
    if not cands:
        return None
    return max(cands, key=lambda s: len(s["files"]))

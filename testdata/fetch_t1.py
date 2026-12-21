# SPDX-License-Identifier: Apache-2.0
"""Fetch the public T1 test scan (OpenNeuro ds000030, CC0) and verify its SHA-256.

Exit 0: file present and hash matches (downloads only if missing).
Exit 1: download failed or hash mismatch (a bad download is deleted).
Standard library only. See testdata/SOURCE.md.
"""
import argparse
import hashlib
import sys
import urllib.request
from pathlib import Path

URL = "https://s3.amazonaws.com/openneuro.org/ds000030/sub-10159/anat/sub-10159_T1w.nii.gz"
SHA256 = "0cb8a28928917b452b516e4e4694b3b79eb96b4c558f47ac63603035d0072e8b"
DEST = Path(__file__).resolve().parent / "t1.nii.gz"


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sha256", default=SHA256, help="expected hash (override for testing)")
    ap.add_argument("--dest", type=Path, default=DEST)
    a = ap.parse_args()
    want = a.sha256.lower()
    dest: Path = a.dest

    if dest.exists():
        got = sha256_of(dest)
        if got == want:
            print(f"ok: {dest} already present, hash matches")
            return 0
        print(f"FAIL: {dest} exists but hash is {got}, expected {want}", file=sys.stderr)
        return 1

    tmp = dest.with_name(dest.name + ".part")
    try:
        with urllib.request.urlopen(URL, timeout=60) as r, open(tmp, "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
    except Exception as e:  # network or HTTP error
        tmp.unlink(missing_ok=True)
        print(f"FAIL: download error: {e}", file=sys.stderr)
        return 1
    got = sha256_of(tmp)
    if got != want:
        tmp.unlink(missing_ok=True)
        print(f"FAIL: downloaded hash {got}, expected {want}; file removed", file=sys.stderr)
        return 1
    tmp.replace(dest)
    print(f"ok: downloaded {dest} ({dest.stat().st_size} bytes), hash matches")
    return 0


if __name__ == "__main__":
    sys.exit(main())

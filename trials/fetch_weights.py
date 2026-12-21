# SPDX-License-Identifier: Apache-2.0
"""Fetch trial weights into weights/ (git-ignored). Never touches a scan. Hash-checked before use."""
import hashlib, pathlib, sys, urllib.request

SYNTHSEG_SHA = "2a2aa3bbfccb83f8253a51ca8b329b9938a2646d"
FILES = [
    # (folder, name, url, md5 or None)
    ("standalone", "synthseg_1.0.h5",
     f"https://raw.githubusercontent.com/BBillot/SynthSeg/{SYNTHSEG_SHA}/models/synthseg_1.0.h5", None),
    ("dipy", "synthseg_model_weights.pth",
     "https://ndownloader.figshare.com/files/60274412", "83d54a150410bdc1f04d70a84ff8f1ee"),
]
root = pathlib.Path(__file__).resolve().parent.parent / "weights"
for folder, name, url, md5 in FILES:
    dest = root / folder / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    data = urllib.request.urlopen(url).read()
    if md5 and hashlib.md5(data).hexdigest() != md5:
        sys.exit(f"MD5 mismatch for {name}")
    dest.write_bytes(data)
    print(name, len(data), "md5", hashlib.md5(data).hexdigest(), "sha256", hashlib.sha256(data).hexdigest())

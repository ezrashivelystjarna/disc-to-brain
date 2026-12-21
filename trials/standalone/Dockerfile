# SPDX-License-Identifier: Apache-2.0
# Throwaway trial image: standalone SynthSeg (TensorFlow 2.2 CPU, Python 3.8). Weights are NOT baked in.
FROM --platform=linux/amd64 python:3.8-slim-bookworm
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 PYTHONDONTWRITEBYTECODE=1
COPY requirements.txt /tmp/requirements.txt
RUN pip install -r /tmp/requirements.txt && rm /tmp/requirements.txt
# SynthSeg code at a pinned commit; the models/ folder (weights) is dropped so none ends up in the image.
RUN python - <<'PY'
import hashlib, io, tarfile, urllib.request
sha = "2a2aa3bbfccb83f8253a51ca8b329b9938a2646d"
want = "9f9e3d3b4b1b3b4b422bb31b59bb91012143218dab6dce7c2cefab001a608742"
data = urllib.request.urlopen("https://github.com/BBillot/SynthSeg/archive/%s.tar.gz" % sha).read()
assert hashlib.sha256(data).hexdigest() == want, "hash mismatch"
t = tarfile.open(fileobj=io.BytesIO(data))
members = []
for m in t.getmembers():
    m.name = m.name.split("/", 1)[1] if "/" in m.name else ""
    if m.name and not m.name.startswith("models/") and not m.name.startswith("/") and ".." not in m.name:
        members.append(m)
t.extractall("/opt/synthseg", members=members)
PY
RUN mkdir -p /opt/synthseg/models
ENV PYTHONPATH=/opt/synthseg
WORKDIR /opt/synthseg

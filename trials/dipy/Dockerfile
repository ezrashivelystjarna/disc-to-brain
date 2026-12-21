# SPDX-License-Identifier: Apache-2.0
# Throwaway trial image: DIPY PyTorch SynthSeg port (CPU-only torch). Weights are NOT baked in.
FROM --platform=linux/amd64 python:3.12-slim-bookworm AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN apt-get update && apt-get install -y --no-install-recommends build-essential && rm -rf /var/lib/apt/lists/*
RUN python -m venv /venv
ENV PATH=/venv/bin:$PATH
COPY requirements.txt /tmp/requirements.txt
RUN pip install --extra-index-url https://download.pytorch.org/whl/cpu -r /tmp/requirements.txt
RUN python - <<'PY'
import hashlib, urllib.request
sha = "e602708dabfa30ba154ec176d862b6f1b50f3055"
data = urllib.request.urlopen("https://github.com/dipy/dipy/archive/%s.tar.gz" % sha).read()
assert hashlib.sha256(data).hexdigest() == "0a82a5a58d04e7e54b1974a12216a3154799118c17d24e3d21b8a1505fa5c6ff"
open("/tmp/dipy.tar.gz", "wb").write(data)
PY
RUN pip install --no-build-isolation --no-deps /tmp/dipy.tar.gz || pip install --no-deps /tmp/dipy.tar.gz

FROM --platform=linux/amd64 python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PATH=/venv/bin:$PATH
COPY --from=build /venv /venv

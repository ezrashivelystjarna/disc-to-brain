# SPDX-License-Identifier: Apache-2.0
# disc-to-brain pipeline image: dcm2niix + DIPY's PyTorch SynthSeg port. No weights inside.
# For education and display only. Not a medical device. Not for diagnosis or treatment.
ARG BASE=python:3.12-slim-bookworm@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2

# ---- dcm2niix v1.0.20261029 from source, with OpenJPEG (v2.5.3) and CharLS, zlib-ng 2.3.3
FROM ${BASE} AS dcm2niix
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential=12.9 cmake=3.25.1-1 git=1:2.39.5-0+deb12u3 \
    && rm -rf /var/lib/apt/lists/*
RUN python - <<'PY'
import hashlib, urllib.request
url = "https://github.com/rordenlab/dcm2niix/archive/refs/tags/v1.0.20261029.tar.gz"
data = urllib.request.urlopen(url).read()
assert hashlib.sha256(data).hexdigest() == "be5d1a54604672110ec090fdb3a47904f8e742bbf0dbe193ccff85d33af3c5b7", "dcm2niix hash"
open("/tmp/dcm2niix.tar.gz", "wb").write(data)
PY
# OpenJPEG v2.5.3 and zlib-ng 2.3.3 are fetched by git; pin them to full commit hashes (not tags)
# so a moved tag cannot change the build. grep -q fails the build if the substitution misses.
RUN mkdir /src && tar xzf /tmp/dcm2niix.tar.gz -C /src --strip-components=1 \
    && sed -i 's/^set(OPENJPEG_TAG  v2.5.3)/set(OPENJPEG_TAG  210a8a5690d0da66f02d49420d7176a21ef409dc)/' /src/SuperBuild/External-OPENJPEG.cmake \
    && sed -i 's/^set(ZLIBNG_TAG 2.3.3)/set(ZLIBNG_TAG 12731092979c6d07f42da27da673a9f6c7b13586)/' /src/SuperBuild/External-ZLIBNG.cmake \
    && grep -q 210a8a5690d0da66f02d49420d7176a21ef409dc /src/SuperBuild/External-OPENJPEG.cmake \
    && grep -q 12731092979c6d07f42da27da673a9f6c7b13586 /src/SuperBuild/External-ZLIBNG.cmake \
    && cmake -S /src -B /build -DCMAKE_BUILD_TYPE=Release \
         -DZLIB_IMPLEMENTATION=zlib-ng -DUSE_JPEGLS=ON -DUSE_OPENJPEG=GitHub \
    && cmake --build /build -j4 \
    && install -D /build/bin/dcm2niix /out/usr/local/bin/dcm2niix \
    && install -D -m 644 /src/license.txt /out/usr/share/doc/dcm2niix/license.txt

# ---- Python environment with DIPY built from a pinned commit
FROM ${BASE} AS python
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN apt-get update && apt-get install -y --no-install-recommends build-essential=12.9 \
    && rm -rf /var/lib/apt/lists/*
RUN python -m venv /venv
ENV PATH=/venv/bin:$PATH
COPY requirements.txt requirements-build.txt /tmp/
RUN pip install --extra-index-url https://download.pytorch.org/whl/cpu -r /tmp/requirements.txt -r /tmp/requirements-build.txt
RUN python - <<'PY'
import hashlib, urllib.request
sha = "e602708dabfa30ba154ec176d862b6f1b50f3055"
data = urllib.request.urlopen("https://github.com/dipy/dipy/archive/%s.tar.gz" % sha).read()
assert hashlib.sha256(data).hexdigest() == "0a82a5a58d04e7e54b1974a12216a3154799118c17d24e3d21b8a1505fa5c6ff", "dipy hash"
open("/tmp/dipy.tar.gz", "wb").write(data)
PY
RUN pip install --no-build-isolation --no-deps /tmp/dipy.tar.gz \
    && pip uninstall -y meson-python Cython ninja spin wheel

# ---- final image
FROM ${BASE}
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1=12.2.0-14+deb12u1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=dcm2niix /out/ /
COPY --from=python /venv /venv
ENV PATH=/venv/bin:$PATH PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOME=/tmp
WORKDIR /app
COPY pipeline/ /app/pipeline/
COPY labels.json README.md /app/
RUN useradd --uid 1000 --no-create-home dtb
USER dtb
ENTRYPOINT ["python", "-m", "pipeline"]
CMD ["--help"]

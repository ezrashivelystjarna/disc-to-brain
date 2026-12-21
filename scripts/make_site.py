# SPDX-License-Identifier: Apache-2.0
"""Build the public walkthrough site into dist/site: the walkthrough page (never the
look-setting admin) plus the Windows download at download/disc-to-brain-windows.zip.
Deploy: npx wrangler pages deploy dist/site --project-name disc-to-brain
Usage: python scripts/make_site.py [--version 0.1.0]"""
import argparse
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import make_release  # noqa: E402

SITE = ROOT / "dist" / "site"


def build(version: str, site: Path = SITE) -> Path:
    if site.exists():
        shutil.rmtree(site)
    shutil.copytree(ROOT / "walkthrough", site, ignore=shutil.ignore_patterns("PLACEHOLDERS.md", "__pycache__"))
    # the whole font library, so a face picked in the online tools admin can load (about 7 MB)
    lib = ROOT / "walkthrough-admin" / "vendor" / "fontdant" / "fonts"
    if lib.is_dir():
        shutil.copytree(lib, site / "vendor" / "fontdant" / "fonts", dirs_exist_ok=True)
    make_release.build(version, site / "download" / "disc-to-brain-windows.zip")
    return site


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", default="0.1.0")
    print(build(ap.parse_args().version))

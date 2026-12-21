# SPDX-License-Identifier: Apache-2.0
"""Build the Windows download: dist/disc-to-brain-windows.zip.
Holds only what a user needs: the launcher, the walkthrough page (public files only, never the
look-setting admin), LICENSE, NOTICE and a short read-me. No scans, weights or test data.
Usage: python scripts/make_release.py [--version 0.1.1]"""
import argparse
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NOT_FOR_DIAGNOSIS = "For education and display only. Not a medical device. Not for diagnosis or treatment."
README_FIRST = f"""Disc to Brain {{version}}

{NOT_FOR_DIAGNOSIS}

1. Install Docker Desktop (free) and start it. The step-by-step guide is in the walkthrough folder
   and online at https://disc.tools.ezrashively.com
2. Double-click "Start Here (Windows)". If Windows asks whether to run it, click Run.
   (If it's a blue "protected your PC" box instead, click More info, then Run anyway.)
3. Pick the folder you copied your disc into, then wait. Your scan never leaves your computer.
4. Drag labels.nii.gz onto the Brain Explorer at https://brain.tools.ezrashively.com

Odd shapes usually mean the software struggled with your scan, not that something is wrong.
If you are worried about your health, talk to your doctor.

Source code and licence: https://github.com/ezrashivelystjarna/disc-to-brain (Apache-2.0)
"""
SKIP_PARTS = {"__pycache__", "node_modules"}


def files() -> list[tuple[Path, str]]:
    out = [(ROOT / "Start Here (Windows).cmd", "Start Here (Windows).cmd"),
           (ROOT / "LICENSE", "LICENSE.txt"), (ROOT / "NOTICE", "NOTICE.txt")]
    for p in sorted((ROOT / "launcher").rglob("*")):
        if p.is_file() and not SKIP_PARTS & set(p.parts):
            out.append((p, "launcher/" + p.relative_to(ROOT / "launcher").as_posix()))
    for p in sorted((ROOT / "walkthrough").rglob("*")):
        rel = p.relative_to(ROOT / "walkthrough").as_posix()
        if p.is_file() and rel not in ("PLACEHOLDERS.md", "_headers") and not SKIP_PARTS & set(p.parts):
            out.append((p, "walkthrough/" + rel))
    return out


def build(version: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("READ ME FIRST.txt", README_FIRST.format(version=version).replace("\n", "\r\n"))
        for src, name in files():
            z.write(src, name)
    return dest


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", default="0.1.1")
    a = ap.parse_args()
    print(build(a.version, ROOT / "dist" / "disc-to-brain-windows.zip"))

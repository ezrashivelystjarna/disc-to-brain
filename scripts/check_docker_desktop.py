# SPDX-License-Identifier: Apache-2.0
"""Fail if the Docker Desktop version named on the walkthrough page is more than one minor
version behind the latest Windows release (read from Docker's own update feed).
Usage: python scripts/check_docker_desktop.py   Exit 0 = page is current enough."""
import re
import sys
import urllib.request
from pathlib import Path

FEED = "https://desktop.docker.com/win/main/amd64/appcast.xml"
PAGE = Path(__file__).resolve().parent.parent / "walkthrough" / "index.html"


def tested_version(html: str) -> tuple[int, int]:
    m = re.search(r"Tested with Docker Desktop (\d+)\.(\d+)", html)
    if not m:
        raise SystemExit("walkthrough page does not name a tested Docker Desktop version")
    return int(m.group(1)), int(m.group(2))


def latest_version(feed: str) -> tuple[int, int]:
    vs = [(int(a), int(b)) for a, b in re.findall(r'shortVersionString="(\d+)\.(\d+)', feed)]
    if not vs:
        raise SystemExit("no version found in Docker's update feed")
    return max(vs)


def behind(tested: tuple[int, int], latest: tuple[int, int]) -> int:
    if latest[0] != tested[0]:
        return 99
    return latest[1] - tested[1]


def main() -> int:
    t = tested_version(PAGE.read_text(encoding="utf-8"))
    with urllib.request.urlopen(FEED, timeout=30) as r:
        latest = latest_version(r.read().decode("utf-8", "replace"))
    gap = behind(t, latest)
    print(f"page says {t[0]}.{t[1]}, latest is {latest[0]}.{latest[1]}, {gap} minor versions behind")
    return 0 if gap <= 1 else 1


if __name__ == "__main__":
    sys.exit(main())

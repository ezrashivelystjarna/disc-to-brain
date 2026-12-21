# SPDX-License-Identifier: Apache-2.0
"""Time each stage and record peak memory, at 1, 2 and 4 threads, all under --memory=6g --memory-swap=6g.

Stages: weights fetch (fetch mode, fresh folder, network on), series finding, conversion,
segmentation (locator + fine pass), writing. Memory: the process's max RSS and the
container's cgroup memory.peak. --cpuset-cpus=0-3 stands in for the 4-core runner.
Other running containers are listed so the numbers can be marked provisional.

Usage: python scripts/measure.py [--disc uncompressed] [--image dtb-p0-pipeline]
Writes out/measure/results.json. For education and display only. Not a medical device.
Not for diagnosis or treatment.
"""
import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from pipeline import NOT_FOR_DIAGNOSIS  # noqa: E402

NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
OUT = ROOT / "out" / "measure"


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, creationflags=NOWIN)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--disc", default="uncompressed")
    ap.add_argument("--image", default="dtb-p0-pipeline")
    ap.add_argument("--mem", default="6g")
    args = ap.parse_args()
    print(NOT_FOR_DIAGNOSIS, flush=True)
    OUT.mkdir(parents=True, exist_ok=True)
    others = run(["docker", "ps", "--format", "{{.Names}}"]).stdout.split()
    res = {"memory_limit": args.mem, "cpuset": "0-3", "other_containers": [o for o in others if not o.startswith("dtb-p0")]}

    wdir = OUT / "weights-fresh"
    shutil.rmtree(wdir, ignore_errors=True)
    wdir.mkdir()
    r = run(["docker", "run", "--rm", "--cpuset-cpus=0-3", "-v", f"{wdir}:/weights", args.image, "fetch"])
    line = [l for l in r.stdout.splitlines() if l.startswith("TIMING ")]
    res["weights_fetch"] = {"rc": r.returncode, **(json.loads(line[0][7:]) if line else {})}
    print("fetch", res["weights_fetch"], flush=True)

    disc = ROOT / "testdata" / "dicom" / args.disc
    res["runs"] = []
    for threads in (1, 2, 4):
        out = OUT / f"t{threads}"
        shutil.rmtree(out, ignore_errors=True)
        out.mkdir()
        r = run(["docker", "run", "--rm", "--network", "none", "--cpuset-cpus=0-3",
                 f"--memory={args.mem}", f"--memory-swap={args.mem}",
                 "-v", f"{disc}:/in:ro", "-v", f"{wdir}:/weights:ro", "-v", f"{out}:/out",
                 args.image, "process", "--threads", str(threads)])
        row = {"threads": threads, "rc": r.returncode}
        if r.returncode == 0:
            rep = json.loads((out / "report.json").read_text())
            row.update(rep["timings"])
            row.update(rep["memory"])
        res["runs"].append(row)
        print(row, flush=True)
    (OUT / "results.json").write_text(json.dumps(res, indent=1))
    print(NOT_FOR_DIAGNOSIS)


if __name__ == "__main__":
    main()

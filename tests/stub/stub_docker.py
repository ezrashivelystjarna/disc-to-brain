# SPDX-License-Identifier: Apache-2.0
"""Fake `docker` for testing the launcher without Docker. Scenario comes from DTB_STUB_SCENARIO.

Every call is appended to DTB_STUB_LOG (one line per call) so tests can check how the launcher called docker.
"""
import os
import re
import sys
from pathlib import Path

args = sys.argv[1:]
scenario = os.environ.get("DTB_STUB_SCENARIO", "ok")
with open(os.environ["DTB_STUB_LOG"], "a", encoding="utf-8") as f:
    f.write(" ".join(args) + "\n")


def mount(target):
    for a in args:
        m = re.match(r"^(.*):(/in|/out|/weights)(:ro)?$", a)
        if m and m.group(2) == target:
            return Path(m.group(1))
    return None


if args[:1] == ["info"]:
    if scenario == "stopped":
        sys.stderr.write("error during connect: the docker daemon is not running\n")
        sys.exit(1)
    print(4294967296 if scenario == "lowmem" else 8000000000)
elif args[:2] == ["image", "inspect"]:
    log = os.environ["DTB_STUB_LOG"]
    if scenario == "noimage":
        sys.exit(0 if Path(log + ".built").exists() else 1)
    if scenario == "pullok":
        sys.exit(0 if Path(log + ".pulled").exists() else 1)
    sys.exit(0)
elif args[:1] == ["pull"]:
    if scenario == "pullok":
        Path(os.environ["DTB_STUB_LOG"] + ".pulled").write_text("1")
        sys.exit(0)
    sys.stderr.write("error: pull access denied or no network\n")
    sys.exit(1)
elif args[:1] == ["build"]:
    Path(os.environ["DTB_STUB_LOG"] + ".built").write_text("1")
    print("stub build")
elif args[:1] == ["run"]:
    if "fetch" in args:
        if scenario == "nonet":
            print("could not resolve host")
            sys.exit(1)
        w = mount("/weights")
        w.mkdir(parents=True, exist_ok=True)
        (w / "synthseg_model_weights.pth").write_bytes(b"stub")
        print("Weights saved and checked")
    else:
        print("Finding the T1 scan on the disc...")
        codes = {"nodicom": 4, "not1": 5, "diskfull": 6, "oom": 137, "memstop": 7}
        if scenario == "crash":
            print("Traceback (most recent call last):")
            print('  File "x.py", line 1, in <module>')
            print("ValueError: boom")
            sys.exit(1)
        if scenario in codes:
            print("(container message for " + scenario + ")")
            sys.exit(codes[scenario])
        out = mount("/out")
        # the container must see the scan folder and nothing else of the user's
        inn = mount("/in")
        assert inn is not None and "--network" in args and args[args.index("--network") + 1] == "none"
        (out / "labels.nii.gz").write_bytes(b"stub")
        (out / "README.txt").write_text("stub", encoding="utf-8")
        (out / "report.txt").write_text("stub", encoding="utf-8")
        print("TIMING {}")
        print("Done: /out/labels.nii.gz")
else:
    print("stub: unhandled " + " ".join(args))

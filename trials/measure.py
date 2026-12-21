# SPDX-License-Identifier: Apache-2.0
"""Run a command, report wall seconds, max RSS of the process tree, and cgroup memory.peak. Python 3.8+."""
import json, resource, subprocess, sys, time
t0 = time.time()
rc = subprocess.call(sys.argv[1:])
wall = time.time() - t0
rss_kb = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
def cg(name):
    try:
        return int(open("/sys/fs/cgroup/" + name).read())
    except Exception:
        return None
print("MEASURE " + json.dumps({"rc": rc, "wall_s": round(wall, 1), "maxrss_mb": round(rss_kb / 1024), "cgroup_peak_mb": round(cg("memory.peak") / 1048576) if cg("memory.peak") else None}))
sys.exit(rc)

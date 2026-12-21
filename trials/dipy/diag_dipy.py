# SPDX-License-Identifier: Apache-2.0
"""Diagnostic only: print RSS at stages of the DIPY port to see where memory peaks."""
import sys, threading, time
import nibabel as nib, numpy as np, torch
torch.set_num_threads(4)
import dipy.nn.torch.synthseg as S
def rss():
    for l in open("/proc/self/status"):
        if l.startswith("VmHWM"): return int(l.split()[1])//1024
peak = [0]
def sampler():
    while True:
        for l in open("/proc/self/status"):
            if l.startswith("VmRSS"): peak[0] = max(peak[0], int(l.split()[1])//1024)
        time.sleep(0.2)
threading.Thread(target=sampler, daemon=True).start()
orig = S.run_torch_model
def wrapped(m, x):
    print("before forward hwm", rss(), "mb"); t=time.time()
    r = orig(m, x); print("after forward hwm", rss(), "mb", round(time.time()-t,1),"s shape", r.shape); return r
S.run_torch_model = wrapped
S.SynthSeg.fetch_default_weights = lambda self: self.load_model_weights(sys.argv[2])
net = S.SynthSeg(verbose=False, use_cuda=False)
img = nib.load(sys.argv[1]); d = np.asarray(img.dataobj, dtype=np.float32)
pred, ld, m = net.predict(d, img.affine)
print("final hwm", rss())

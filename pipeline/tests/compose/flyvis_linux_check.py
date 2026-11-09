"""W10 check: does flyvis 1.2.0 build its connectome cache and simulate on Linux
WITHOUT the Windows datamate patch? Run inside python:3.12-slim (see FINDINGS.md)."""
import os
import time

import numpy as np
import torch

import flyvis
from flyvis.datasets.rendering import BoxEye

t0 = time.time()
net = flyvis.NetworkView(flyvis.results_dir / "flow/0000/000").init_network()
eye = BoxEye()
x = eye(torch.rand(1, 50, 391, 391))
st = net.fade_in_state(1.0, 0.01, x[:, 0])
t1 = time.perf_counter()
y = net.simulate(x.repeat_interleave(4, 1), 0.01, initial_state=st)
dt = time.perf_counter() - t1
print(f"LINUX_OK cells={y.shape[-1]} device={flyvis.device} threads={torch.get_num_threads()} "
      f"ms_per_frame={1000 * dt / 50:.1f} total_s={time.time() - t0:.0f}")

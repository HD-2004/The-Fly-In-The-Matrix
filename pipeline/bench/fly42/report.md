### 42 pain-point cases: best fly vs best classic, fixed settings

| # | case | kind | fly best | classic best | fly: event F1 / FA/h / frame F1 | classic | Δ event F1 [95 %] | Δ FA/h [95 %] | Δ frame F1 [95 %] | verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| 0 | control: plain walkers (added after the run) | syn | reichardt | running_avg | 0.98 / 0.0 / 0.95 | 0.83 / 0.0 / 0.43 | +0.149 [-0.022, +0.412] | +0.0 [+0.0, +0.0] | +0.525 [+0.277, +0.817] | **fly** |
| 1 | headlight sweep | syn | fly_coherent | running_avg_local | 1.00 / 0.0 / 0.76 | 1.00 / 0.0 / 0.72 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.037 [+0.007, +0.070] | **fly** |
| 2 | tree-shadow dapple | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.95 | 1.00 / 0.0 / 0.95 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.002 [-0.002, +0.011] | **tie** |
| 3 | sun glints | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.95 | 1.00 / 0.0 / 0.95 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.000 [+0.000, +0.000] | **tie** |
| 4 | TV screen | real | fly_coherent | running_avg | 1.00 / 0.0 / 0.88 | 1.00 / 0.0 / 0.87 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.014 [-0.069, +0.151] | **tie** |
| 5 | lamp bands | real | reichardt_ego | running_avg_local | 1.00 / 0.0 / 0.92 | 1.00 / 0.0 / 0.92 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.001 [-0.065, +0.105] | **tie** |
| 6 | lightning | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.95 | 1.00 / 0.0 / 0.95 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.001 [-0.009, +0.013] | **tie** |
| 7 | street light on/off | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.92 | 1.00 / 0.0 / 0.92 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.001 [-0.005, +0.005] | **tie** |
| 8 | flashlight walker | syn | fly_coherent | mog2 | 1.00 / 0.0 / 0.97 | 1.00 / 0.0 / 0.95 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.016 [-0.005, +0.037] | **tie** |
| 9 | day/night IR switch | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.90 | 1.00 / 0.0 / 0.90 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.002 [-0.008, +0.004] | **tie** |
| 10 | drifting window light | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.94 | 1.00 / 0.0 / 0.94 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.003 [-0.008, +0.021] | **tie** |
| 11 | raindrops on lens | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.95 | 1.00 / 0.0 / 0.95 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.000 [-0.009, +0.011] | **tie** |
| 12 | fog drifting | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.92 | 1.00 / 0.0 / 0.92 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.003 [-0.007, +0.001] | **tie** |
| 13 | insects near lens | syn | fly_coherent | running_avg_local | 1.00 / 0.0 / 0.72 | 1.00 / 0.0 / 0.65 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.072 [+0.055, +0.088] | **fly** |
| 14 | spider web | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.95 | 1.00 / 0.0 / 0.95 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.002 [-0.004, +0.011] | **tie** |
| 15 | small shake | las | fly_coherent | mog2 | 1.00 / 0.0 / 0.95 | 1.00 / 0.0 / 0.96 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.010 [-0.023, +0.001] | **tie** |
| 16 | strong shake | las | fly_coherent | mog2 | 1.00 / 0.0 / 0.91 | 1.00 / 0.0 / 0.91 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.000 [-0.024, +0.021] | **tie** |
| 17 | slow pan | las | reichardt_ego | mog2 | 1.00 / 0.0 / 0.95 | 1.00 / 0.0 / 0.95 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.004 [-0.004, +0.014] | **tie** |
| 18 | handheld | las | reichardt_ego | mog2 | 1.00 / 0.0 / 0.64 | 1.00 / 0.0 / 0.71 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.062 [-0.127, -0.033] | **classic** |
| 19 | autofocus pulses | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.95 | 1.00 / 0.0 / 0.95 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.003 [-0.009, +0.007] | **tie** |
| 20 | glare and dirt | real | reichardt | running_avg | 1.00 / 0.0 / 0.62 | 1.00 / 0.0 / 0.75 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.139 [-0.222, -0.024] | **classic** |
| 21 | ceiling fan | syn | reichardt_ego | running_avg_local | 1.00 / 0.0 / 0.71 | 1.00 / 0.0 / 0.52 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.183 [+0.142, +0.226] | **fly** |
| 22 | flapping flag | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.94 | 1.00 / 0.0 / 0.94 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.003 [-0.004, +0.014] | **tie** |
| 23 | branch at tripwire | wire | reichardt (coherent) | farneback | direction 0.717 | 0.867 | Δ direction -0.150 [-0.250, -0.067] | | | **classic** |
| 24 | busy road | syn | reichardt | running_avg_local | 1.00 / 0.0 / 0.66 | 1.00 / 0.0 / 0.56 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.105 [+0.077, +0.133] | **fly** |
| 25 | moving clouds | syn | reichardt | running_avg | 0.96 / 0.0 / 0.92 | 0.96 / 0.0 / 0.44 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.481 [+0.292, +0.688] | **fly** |
| 26 | walking toward | syn | reichardt | running_avg | 1.00 / 0.0 / 0.04 | 0.83 / 0.0 / 0.41 | +0.171 [+0.021, +0.455] | +0.0 [+0.0, +0.0] | -0.364 [-0.598, -0.113] | **mixed** |
| 27 | walking away | syn | reichardt | running_avg | 1.00 / 0.0 / 0.17 | 0.83 / 0.0 / 0.37 | +0.171 [+0.043, +0.412] | +0.0 [+0.0, +0.0] | -0.200 [-0.469, +0.032] | **fly** |
| 28 | approach vs pass | loom | LGMD | area growth | AUC 0.576 | 0.597 | Δ AUC -0.021 [-0.141, +0.111] | | | **tie** |
| 29 | creeping | syn | reichardt | mog2 | 0.00 / 0.0 / 0.00 | 0.67 / 0.0 / 0.45 | -0.667 [-0.909, -0.286] | +0.0 [+0.0, +0.0] | -0.449 [-0.746, -0.122] | **classic** |
| 30 | behind fence | syn | reichardt | running_avg_local | 1.00 / 0.0 / 0.97 | 0.96 / 0.0 / 0.25 | +0.043 [+0.000, +0.091] | +0.0 [+0.0, +0.0] | +0.724 [+0.601, +0.852] | **fly** |
| 31 | crowd in lane | wire | reichardt (coherent) | farneback | direction 0.561 | 0.617 | Δ direction -0.056 [-0.094, -0.017] | | | **classic** |
| 32 | two people passing | wire | reichardt (coherent) | farneback | direction 0.483 | 0.500 | Δ direction -0.017 [-0.042, +0.000] | | | **tie** |
| 33 | pet | syn | reichardt | running_avg | 0.96 / 10.1 / 0.81 | 0.96 / 0.0 / 0.40 | +0.002 [-0.083, +0.143] | +10.1 [+0.0, +30.4] | +0.411 [+0.262, +0.559] | **fly** |
| 34 | bird | syn | reichardt | running_avg | 0.00 / 0.0 / 0.00 | 0.00 / 0.0 / 0.00 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.000 [+0.000, +0.000] | **tie** |
| 35 | thrown ball | syn | reichardt | running_avg | 0.00 / 0.0 / 0.00 | 0.45 / 0.0 / 0.03 | -0.452 [-0.769, +0.000] | +0.0 [+0.0, +0.0] | -0.025 [-0.057, +0.000] | **tie** |
| 36 | door opens | syn | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.88 | 1.00 / 0.0 / 0.87 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.012 [-0.004, +0.031] | **tie** |
| 37 | car at night | syn | fly_coherent | mog2 | 1.00 / 0.0 / 0.85 | 1.00 / 0.0 / 0.96 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.110 [-0.144, -0.072] | **classic** |
| 38 | dropped frames | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.95 | 1.00 / 0.0 / 0.95 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.003 [-0.007, +0.021] | **tie** |
| 39 | changing fps | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.97 | 1.00 / 0.0 / 0.96 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.012 [-0.015, +0.058] | **tie** |
| 40 | noise-reduction smear | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.94 | 1.00 / 0.0 / 0.95 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | -0.002 [-0.012, +0.016] | **tie** |
| 41 | rolling shutter | real | fly_hybrid | running_avg_local | 1.00 / 0.0 / 0.94 | 1.00 / 0.0 / 0.94 | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] | +0.000 [+0.000, +0.000] | **tie** |
| 42 | fisheye | syn | reichardt | running_avg | 0.98 / 0.0 / 0.72 | 0.96 / 0.0 / 0.43 | +0.022 [-0.043, +0.143] | +0.0 [+0.0, +0.0] | +0.291 [+0.120, +0.487] | **fly** |

Tally: classic 6, fly 10, mixed 1, tie 26 (of 43 cases)
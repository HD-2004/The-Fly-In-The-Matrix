### N7 (all at 200 rows + min area 0.02 %)

| set | coh_mog2_n7 | mog2 | coh_local_n7 | fly_coherent | running_avg_local | A: Δ vs mog2 [95 %] | A: Δ FA/h | B: Δ n7 − fly_coherent [95 %] | B: Δ FA/h |
|---|---|---|---|---|---|---|---|---|---|
| B busy | 0.979 | 0.979 | 0.688 | 0.693 | 0.688 | -0.000 [-0.001, -0.000] | +0.0 | -0.005 [-0.010, +0.001] | +0.0 |
| N synthetic night | 0.585 | 0.584 | 0.703 | 0.765 | 0.681 | +0.001 [+0.000, +0.002] | +0.0 | -0.061 [-0.073, -0.048] | +0.0 |
| C control | 0.962 | 0.963 | 0.925 | 0.926 | 0.926 | -0.000 [-0.001, -0.000] | +0.0 | -0.001 [-0.002, -0.001] | +0.0 |
| R1 held-out CDnet | 0.755 | 0.754 | 0.759 | 0.753 | 0.759 | +0.001 [-0.002, +0.003] | +0.0 | +0.006 [-0.003, +0.015] | +0.0 |
| R2 real night | 0.567 | 0.564 | 0.560 | 0.572 | 0.558 | +0.003 [-0.001, +0.007] | +0.0 | -0.012 [-0.030, -0.001] | +0.0 |
| R3 LASIESTA | 0.927 | 0.927 | 0.926 | 0.906 | 0.934 | +0.001 [-0.001, +0.003] | +0.0 | +0.019 [+0.000, +0.043] | +0.0 |

Cost ms/frame: coh_mog2_n7 2.27, coh_local_n7 1.69, fly_coherent 2.03, mog2 1.55, running_avg_local 1.00
Test A checks failed: N synthetic night; cost over 2 ms → **FAIL**
Test B checks failed: N synthetic night, R2 real night; cost ok → **FAIL**
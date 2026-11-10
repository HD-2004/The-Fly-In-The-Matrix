### Phase 3 test, T = 3e-06

| set | running_avg_local frame F1 | fly_stmd frame F1 | event F1 (ral / stmd) | FA/h (ral / stmd) |
|---|---|---|---|---|
| bird | 0.517 | 0.923 | 0.979 / 1.000 | 0.0 / 0.0 |
| ball | 0.842 | 0.949 | 1.000 / 1.000 | 0.0 / 0.0 |
| control | 0.964 | 0.977 | 0.979 / 1.000 | 0.0 / 0.0 |
| insects | 0.654 | 0.653 | 1.000 / 1.000 | 0.0 / 0.0 |
| cdnet | 0.759 | 0.732 | 0.984 / 1.000 | 1.2 / 0.0 |

(a) bird+ball Δ frame F1 +0.207 [+0.132, +0.294]; (b) control Δ +0.012; (c) insects Δ -0.001; (d) CDnet Δ event F1 +0.016, Δ FA/h -1.2; (e) 2.23 ms → a: ok, b: ok, c: ok, d: ok, e: no → **FAIL**
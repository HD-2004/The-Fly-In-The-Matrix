### Phase 7: night mode with fly_coherent at night (200 rows, camera_gain false)

| set | detector | frame F1 | event F1 | FA/h |
|---|---|---|---|---|
| night | nm_fly | 0.758 | 1.000 | 0.0 |
| night | nm_old | 0.673 | 1.000 | 0.0 |
| night | running_avg_local | 0.688 | 1.000 | 0.0 |
| sunset | nm_fly | 0.691 | 1.000 | 0.0 |
| sunset | nm_old | 0.730 | 1.000 | 0.0 |
| sunset | running_avg_local | 0.712 | 1.000 | 0.0 |
| cdnet | nm_fly | 0.759 | 0.984 | 1.2 |
| cdnet | nm_old | 0.759 | 0.984 | 1.2 |
| cdnet | running_avg_local | 0.759 | 0.984 | 1.2 |

(a) night Δ vs nm_old +0.085 [+0.067, …], vs running_avg_local +0.070 [+0.049, …]; (b) sunset Δ frame F1 -0.021, Δ FA/h +0.0; (c) CDnet Δ event F1 +0.000, Δ FA/h +0.0; (d) 2.19 ms → a: ok, b: no, c: ok, d: no → **FAIL**
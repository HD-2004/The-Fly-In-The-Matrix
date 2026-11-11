### Phase 5: camera shake (200 rows, threshold 45)

Cost ms/frame: running_avg_local 1.02, stab_fly 1.51, stab_phase 2.03

| set | detector | frame F1 | event F1 | FA/h |
|---|---|---|---|---|
| J0 | running_avg_local | 0.930 | 1.000 | 0.0 |
| J0 | stab_fly | 0.901 | 1.000 | 0.0 |
| J0 | stab_phase | 0.915 | 1.000 | 0.0 |
| J2 | running_avg_local | 0.883 | 1.000 | 0.0 |
| J2 | stab_fly | 0.867 | 1.000 | 0.0 |
| J2 | stab_phase | 0.867 | 1.000 | 0.0 |
| J5 | running_avg_local | 0.869 | 1.000 | 0.0 |
| J5 | stab_fly | 0.867 | 1.000 | 0.0 |
| J5 | stab_phase | 0.867 | 1.000 | 0.0 |
| las | running_avg_local | 0.787 | 0.985 | 0.0 |
| las | stab_fly | 0.792 | 1.000 | 0.0 |
| las | stab_phase | 0.783 | 1.000 | 0.0 |

(a) shaken: Δ frame F1 -0.009 [-0.024, -0.001], Δ FA/h +0.0 [+0.0, +0.0] no; (b) J0 Δ frame F1 -0.030 no; (c) 1.51 ms ok → **FAIL**
Edge vs stab_phase on shaken: Δ frame F1 -0.000 [-0.000, +0.000] → **tie, cheaper**
### Phase 1 test (gap 45 s, product merge window 30 s). Calibration alert recall {'1': 0.25, '2': 0.25, '4': 0.25} -> N = 4

| set | detector | alert recall | false opens/h | event F1 | o2o F1 |
|---|---|---|---|---|---|
| insects | running_avg_local | 0.250 | 0.0 | 1.000 | 0.400 |
| insects | mog2 | 0.250 | 0.0 | 1.000 | 0.400 |
| insects | fly_coherent | 0.250 | 0.0 | 1.000 | 0.400 |
| insects | fly_gate4 | 0.250 | 0.0 | 1.000 | 0.400 |
| headlights | running_avg_local | 1.000 | 0.0 | 1.000 | 1.000 |
| headlights | mog2 | 0.833 | 0.0 | 1.000 | 1.000 |
| headlights | fly_coherent | 1.000 | 0.0 | 1.000 | 1.000 |
| headlights | fly_gate4 | 1.000 | 0.0 | 1.000 | 1.000 |
| control | running_avg_local | 0.958 | 0.0 | 0.979 | 0.979 |
| control | mog2 | 1.000 | 0.0 | 1.000 | 1.000 |
| control | fly_coherent | 0.958 | 0.0 | 0.979 | 0.979 |
| control | fly_gate4 | 0.958 | 0.0 | 0.979 | 0.979 |
| fan | running_avg_local | 0.250 | 0.0 | 1.000 | 0.400 |
| fan | mog2 | 1.000 | 0.0 | 1.000 | 1.000 |
| fan | fly_coherent | 0.250 | 0.0 | 1.000 | 0.400 |
| fan | fly_gate4 | 0.250 | 0.0 | 1.000 | 0.400 |
| road | running_avg_local | 0.250 | 0.0 | 1.000 | 0.400 |
| road | mog2 | 1.000 | 0.0 | 1.000 | 1.000 |
| road | fly_coherent | 0.250 | 0.0 | 1.000 | 0.400 |
| road | fly_gate4 | 0.250 | 0.0 | 1.000 | 0.400 |
| cdnet | running_avg_local | 0.051 | 27.9 | 0.984 | 0.465 |
| cdnet | mog2 | 0.071 | 25.6 | 0.984 | 0.477 |
| cdnet | fly_coherent | 0.092 | 26.7 | 0.970 | 0.485 |
| cdnet | fly_gate4 | 0.082 | 26.7 | 0.969 | 0.473 |

Candidate fly_coherent: (a) insects alert recall Δ +0.000 [+0.000, +0.000] no; (b) fails on: none; (c) CDnet event F1 0.970 vs 0.984, FA/h 2.3 vs 1.2 no; (d) 1.87 ms ok → **FAIL**
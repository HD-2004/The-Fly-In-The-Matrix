### N1 MOG2 for busy scenes (fan, road, pet; seeds 5200+)

| set | detector | frame F1 | FA/h |
|---|---|---|---|
| busy (3 cases) | running_avg | 0.767 | 0.0 |
| busy (3 cases) | running_avg_local | 0.738 | 0.0 |
| busy (3 cases) | mog2 | 0.964 | 0.0 |
| fan | running_avg | 0.764 | 0.0 |
| fan | running_avg_local | 0.662 | 0.0 |
| fan | mog2 | 0.968 | 0.0 |
| road | running_avg | 0.735 | 0.0 |
| road | running_avg_local | 0.661 | 0.0 |
| road | mog2 | 0.942 | 0.0 |
| pet | running_avg | 0.809 | 0.0 |
| pet | running_avg_local | 0.964 | 0.0 |
| pet | mog2 | 0.980 | 0.0 |
| control | running_avg | 0.819 | 0.0 |
| control | running_avg_local | 0.940 | 0.0 |
| control | mog2 | 0.951 | 0.0 |

Busy Δ frame F1 (mog2 − running_avg) +0.196 [+0.136, +0.260], Δ FA/h +0.0; control Δ frame F1 +0.132 → **PASS**

### N2 fly filter for night (seeds 5300+; 6 real CDnet night clips)

| set | detector | frame F1 | FA/h |
|---|---|---|---|
| synthetic night | running_avg | 0.000 | 0.0 |
| synthetic night | running_avg_local | 0.683 | 0.0 |
| synthetic night | mog2 | 0.420 | 0.0 |
| synthetic night | fly_coherent | 0.743 | 0.0 |
| real night | running_avg | 0.567 | 0.0 |
| real night | running_avg_local | 0.553 | 0.0 |
| real night | mog2 | 0.548 | 0.0 |
| real night | fly_coherent | 0.564 | 0.0 |

Synthetic: Δ frame F1 vs running_avg_local +0.059 [+0.041, +0.078]. Real: Δ frame F1 vs running_avg -0.003 [-0.023, +0.015], Δ FA/h +0.0 [+0.0, +0.0] → **PASS**

### N3 larger analysis picture (bird+ball seeds 5400+, control 5450+, 28 held-out CDnet runs)

| detector | bird+ball event recall | control frame F1 | held-out event F1 | held-out FA/h | ms/frame |
|---|---|---|---|---|---|
| running_avg | 0.146 | 0.874 | 0.956 | 2.3 | 0.50 |
| running_avg@200 | 0.000 | 0.897 | 0.956 | 2.3 | 0.79 |
| running_avg@200+small | 0.812 | 0.935 | 0.970 | 2.3 | 0.76 |
| mog2@200+small | 0.188 | 0.982 | 0.984 | 1.2 | 2.88 |

Best 200-row variant running_avg@200+small: Δ recall +0.667 [+0.417, +0.875]; control Δ frame F1 +0.061; held-out Δ FA/h +0.0 [+0.0, +0.0]; 0.76 ms → **PASS**

### N4 zoomed person check, w0 = 0.1

| clips | check | GT crossings | allowed alerted [95 %] | spurious alerts / h |
|---|---|---|---|---|
| calibration | none | 34 | 81.2 % [57.0, 93.4] | 71.0 |
| calibration | person ≥ 0.1 | 34 | 68.8 % [44.4, 85.8] | 37.6 |
| R7 test | none | 71 | 97.8 % [88.7, 99.6] | 119.5 |
| R7 test | person ≥ 0.1 | 71 | 93.5 % [82.5, 97.8] | 97.8 |
| LASIESTA | none | 28 | 84.6 % [57.8, 95.7] | 21.0 |
| LASIESTA | person ≥ 0.1 | 28 | 76.9 % [49.7, 91.8] | 10.5 |

Calibration sweep (allowed / spurious per h): 0.1: 68.8 % / 37.6; 0.2: 62.5 % / 29.2; 0.3: 56.2 % / 25.0; 0.4: 43.8 % / 12.5; 0.5: 37.5 % / 8.3

R7 test: spurious 97.8 vs 119.5/h, allowed 93.5 % vs 97.8 %, 911 ms → no
LASIESTA: spurious 10.5 vs 21.0/h, allowed 76.9 % vs 84.6 %, 892 ms → no
→ **FAIL**
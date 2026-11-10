### R7 person check (NanoDet) on coherent-Reichardt crossings; w0 = 0.1 (calibration clips)

| clips | check | GT crossings | allowed alerted [95 %] | wrong-way quiet | spurious alerts / h |
|---|---|---|---|---|---|
| calibration (10) | none | 34 | 81.2 % [57.0, 93.4] | 100.0 % | 71.0 |
| calibration (10) | person ≥ 0.1 | 34 | 62.5 % [38.6, 81.5] | 100.0 % | 41.7 |
| test (10) | none | 71 | 97.8 % [88.7, 99.6] | 80.0 % | 119.5 |
| test (10) | person ≥ 0.1 | 71 | 39.1 % [26.4, 53.5] | 88.0 % | 39.8 |
| non-person (29) | none | 191 | 89.2 % [81.3, 94.1] | 95.9 % | 207.9 |
| non-person (29) | person ≥ 0.1 | 191 | 28.0 % [19.9, 37.8] | 96.9 % | 42.1 |

Calibration sweep (allowed alerted / spurious per h): 0.1: 62.5 % / 41.7; 0.2: 56.2 % / 20.9; 0.3: 56.2 % / 16.7; 0.4: 43.8 % / 16.7; 0.5: 43.8 % / 16.7

Test bars: spurious/h 39.8 vs 119.5 (≤ half) ok; allowed alerted 39.1 % vs 97.8 % (≥ −5 pts) no; check 227 ms per crossing (n = 501) ok → **FAIL**
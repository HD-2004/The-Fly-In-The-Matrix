### R2 tripwire with background-motion map, 13 fresh backgrounds (s = {'centroid': 0.0, 'reichardt': 2.0, 'farneback': 0.5})

| method | set | crossings | direction correct [95 %] | wrong-way quiet [95 %] | allowed alerted | spurious (alerts) |
|---|---|---|---|---|---|---|
| centroid | ALL | 481 | 93.6 % [91.0, 95.4] | 95.8 % [92.5, 97.7] | 94.2 % [90.5, 96.5] | 614 (222) |
| centroid | static | 222 | 97.7 % [94.8, 99.0] | 100.0 % [96.7, 100.0] | 98.2 % [93.6, 99.5] | 0 (0) |
| centroid | dynamic | 259 | 90.0 % [85.7, 93.1] | 92.1 % [86.1, 95.7] | 90.9 % [84.8, 94.7] | 614 (222) |
| reichardt | ALL | 481 | 92.1 % [89.3, 94.2] | 94.6 % [90.9, 96.8] | 95.9 % [92.6, 97.7] | 596 (225) |
| reichardt | static | 222 | 100.0 % [98.3, 100.0] | 100.0 % [96.7, 100.0] | 100.0 % [96.6, 100.0] | 0 (0) |
| reichardt | dynamic | 259 | 85.3 % [80.5, 89.1] | 89.8 % [83.3, 93.9] | 92.4 % [86.6, 95.8] | 596 (225) |
| farneback | ALL | 481 | 93.3 % [90.8, 95.2] | 95.8 % [92.5, 97.7] | 93.4 % [89.5, 95.9] | 614 (271) |
| farneback | static | 222 | 99.1 % [96.8, 99.8] | 100.0 % [96.7, 100.0] | 99.1 % [95.0, 99.8] | 0 (0) |
| farneback | dynamic | 259 | 88.4 % [83.9, 91.8] | 92.1 % [86.1, 95.7] | 88.6 % [82.1, 93.0] | 614 (271) |
| reichardt_r1 | ALL | 481 | 92.5 % [89.8, 94.5] | 95.4 % [91.9, 97.4] | 96.7 % [93.6, 98.3] | 596 (237) |
| reichardt_r1 | static | 222 | 100.0 % [98.3, 100.0] | 100.0 % [96.7, 100.0] | 100.0 % [96.6, 100.0] | 0 (0) |
| reichardt_r1 | dynamic | 259 | 86.1 % [81.4, 89.8] | 91.3 % [85.2, 95.1] | 93.9 % [88.5, 96.9] | 596 (237) |

Bar 1 (reichardt, ALL): direction 92.1 %, wrong-way quiet 94.6 % → **FAIL**
Bar 2: spurious alerts per 100 crossings 46.8 vs R1 49.3 (cut 5 %, need ≥ 30 %) → **FAIL**
Edge vs best classic (centroid): Δ direction -1.5 pts [-4.4, +1.7] → **no**
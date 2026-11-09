### R5 filter at chosen cut-off (tau = {'reichardt': 0.15, 'farneback': 0.1, 'centroid': 0.1}), 25 backgrounds, seeds 9900+

| method | set | wrong-way quiet [95 %] | allowed alerted [95 %] | spurious / 100 | unfiltered allowed | unfiltered spurious / 100 |
|---|---|---|---|---|---|---|
| reichardt | ALL | 97.4 % [95.5, 98.5] | 92.2 % [89.4, 94.3] | 26.9 | 93.1 % | 44.3 |
| reichardt | static | 100.0 % [98.3, 100.0] | 99.1 % [96.7, 99.7] | 0.0 | 99.1 % | 0.0 |
| reichardt | dynamic | 94.9 % [91.3, 97.1] | 86.1 % [81.2, 89.9] | 51.8 | 87.8 % | 85.2 |
| farneback | ALL | 97.0 % [95.0, 98.2] | 92.6 % [89.9, 94.7] | 28.2 | 94.2 % | 57.4 |
| farneback | static | 100.0 % [98.3, 100.0] | 97.7 % [94.7, 99.0] | 0.0 | 98.6 % | 1.1 |
| farneback | dynamic | 94.1 % [90.3, 96.4] | 88.2 % [83.5, 91.6] | 54.3 | 90.2 % | 109.4 |
| centroid | ALL | 96.1 % [93.9, 97.5] | 90.3 % [87.2, 92.6] | 31.0 | 90.5 % | 44.6 |
| centroid | static | 100.0 % [98.3, 100.0] | 98.2 % [95.4, 99.3] | 0.2 | 98.2 % | 0.5 |
| centroid | dynamic | 92.4 % [88.3, 95.1] | 83.3 % [78.1, 87.4] | 59.5 | 83.7 % | 85.4 |

Bars: spurious 26.9 vs 44.3 no; allowed 92.2 % vs 93.1 % ok; wrong-way quiet 97.4 % ok → **FAIL**
Edge, spurious / 100 at matched recall (reichardt − farneback): -2.0 [-9.2, +7.4] → **no**
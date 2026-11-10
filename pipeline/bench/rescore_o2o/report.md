### Rescore with one-to-one matching (report only)

**N2**: gate (old fields identical, 18 rows) → **ok**

| set | detector | event F1 | o2o F1 [95 %] | merged pred | mean IoU |
|---|---|---|---|---|---|
| case 1 | running_avg | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.000 |
| case 1 | running_avg_local | 1.000 | 0.588 [0.400, 0.800] | 5 | 0.233 |
| case 1 | mog2 | 1.000 | 0.980 [0.941, 1.000] | 0 | 0.295 |
| case 1 | fly_coherent | 1.000 | 0.588 [0.400, 0.800] | 5 | 0.235 |
| case 13 | running_avg | 1.000 | 1.000 [1.000, 1.000] | 14 | 0.000 |
| case 13 | running_avg_local | 1.000 | 0.400 [0.400, 0.400] | 6 | 0.110 |
| case 13 | mog2 | 1.000 | 0.500 [0.400, 0.667] | 7 | 0.113 |
| case 13 | fly_coherent | 1.000 | 0.400 [0.400, 0.400] | 6 | 0.111 |
| real | running_avg | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.074 |
| real | running_avg_local | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.074 |
| real | mog2 | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.074 |
| real | fly_coherent | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.074 |

**N3**: gate (old fields identical, 46 rows) → **ok**

| set | detector | event F1 | o2o F1 [95 %] | merged pred | mean IoU |
|---|---|---|---|---|---|
| case 34 | running_avg | 0.000 | nan [nan, nan] | 0 | nan |
| case 34 | running_avg@200 | 0.000 | nan [nan, nan] | 0 | nan |
| case 34 | running_avg@200+small | 0.769 | 0.769 [0.452, 0.957] | 0 | 0.528 |
| case 34 | mog2@200+small | 0.222 | 0.222 [0.080, 0.345] | 0 | 0.000 |
| case 35 | running_avg | 0.452 | 0.452 [0.222, 0.769] | 0 | 0.221 |
| case 35 | running_avg@200 | 0.000 | nan [nan, nan] | 0 | nan |
| case 35 | running_avg@200+small | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.808 |
| case 35 | mog2@200+small | 0.400 | 0.400 [0.400, 0.400] | 0 | 0.000 |
| case 0 | running_avg | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.920 |
| case 0 | running_avg@200 | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.945 |
| case 0 | running_avg@200+small | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.965 |
| case 0 | mog2@200+small | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.979 |
| real | running_avg | 0.956 | 0.496 [0.389, 0.647] | 21 | 0.177 |
| real | running_avg@200 | 0.956 | 0.496 [0.389, 0.647] | 21 | 0.177 |
| real | running_avg@200+small | 0.970 | 0.485 [0.379, 0.638] | 21 | 0.158 |
| real | mog2@200+small | 0.984 | 0.477 [0.370, 0.625] | 21 | 0.150 |

**N5**: gate (old fields identical, 84 rows) → **ok**

| set | detector | event F1 | o2o F1 [95 %] | merged pred | mean IoU |
|---|---|---|---|---|---|
| S1 bird+ball | reichardt@200s | 0.000 | nan [nan, nan] | 0 | nan |
| S1 bird+ball | fly_hybrid@200s | 0.945 | 0.945 [0.843, 1.000] | 0 | 0.639 |
| S1 bird+ball | fly_coherent@200s | 0.909 | 0.909 [0.800, 0.989] | 0 | 0.599 |
| S1 bird+ball | running_avg@200s | 0.857 | 0.857 [0.702, 0.968] | 0 | 0.713 |
| S1 bird+ball | running_avg_local@200s | 0.968 | 0.968 [0.921, 1.000] | 0 | 0.760 |
| S1 bird+ball | mog2@200s | 0.345 | 0.345 [0.255, 0.400] | 0 | 0.000 |
| S1 bird+ball | fly_coherent@100 | 0.000 | nan [nan, nan] | 0 | nan |
| S2 synthetic night | reichardt@200s | 1.000 | 0.476 [0.400, 0.609] | 11 | 0.157 |
| S2 synthetic night | fly_hybrid@200s | 1.000 | 0.545 [0.400, 0.685] | 12 | 0.193 |
| S2 synthetic night | fly_coherent@200s | 1.000 | 0.545 [0.400, 0.685] | 12 | 0.199 |
| S2 synthetic night | running_avg@200s | 1.000 | 1.000 [1.000, 1.000] | 15 | 0.000 |
| S2 synthetic night | running_avg_local@200s | 1.000 | 0.545 [0.400, 0.685] | 12 | 0.193 |
| S2 synthetic night | mog2@200s | 1.000 | 0.734 [0.559, 0.857] | 7 | 0.281 |
| S2 synthetic night | fly_coherent@100 | 1.000 | 0.523 [0.400, 0.685] | 11 | 0.186 |
| S3 control | reichardt@200s | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.981 |
| S3 control | fly_hybrid@200s | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.987 |
| S3 control | fly_coherent@200s | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.987 |
| S3 control | running_avg@200s | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.976 |
| S3 control | running_avg_local@200s | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.987 |
| S3 control | mog2@200s | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.987 |
| S3 control | fly_coherent@100 | 1.000 | 1.000 [1.000, 1.000] | 0 | 0.967 |
| R1 held-out CDnet | reichardt@200s | 0.969 | 0.473 [0.359, 0.638] | 20 | 0.148 |
| R1 held-out CDnet | fly_hybrid@200s | 0.984 | 0.465 [0.350, 0.626] | 20 | 0.142 |
| R1 held-out CDnet | fly_coherent@200s | 0.970 | 0.485 [0.379, 0.638] | 21 | 0.160 |
| R1 held-out CDnet | running_avg@200s | 0.970 | 0.485 [0.379, 0.638] | 21 | 0.158 |
| R1 held-out CDnet | running_avg_local@200s | 0.984 | 0.465 [0.350, 0.626] | 20 | 0.142 |
| R1 held-out CDnet | mog2@200s | 0.984 | 0.477 [0.370, 0.625] | 21 | 0.150 |
| R1 held-out CDnet | fly_coherent@100 | 0.952 | 0.493 [0.381, 0.649] | 21 | 0.178 |
| R2 real night | reichardt@200s | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.074 |
| R2 real night | fly_hybrid@200s | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.073 |
| R2 real night | fly_coherent@200s | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.073 |
| R2 real night | running_avg@200s | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.073 |
| R2 real night | running_avg_local@200s | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.073 |
| R2 real night | mog2@200s | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.073 |
| R2 real night | fly_coherent@100 | 1.000 | 0.429 [0.293, 0.632] | 6 | 0.074 |
| R3 LASIESTA | reichardt@200s | 1.000 | 0.976 [0.930, 1.000] | 1 | 0.741 |
| R3 LASIESTA | fly_hybrid@200s | 1.000 | 0.976 [0.930, 1.000] | 1 | 0.766 |
| R3 LASIESTA | fly_coherent@200s | 1.000 | 0.976 [0.930, 1.000] | 1 | 0.772 |
| R3 LASIESTA | running_avg@200s | 1.000 | 0.976 [0.930, 1.000] | 1 | 0.842 |
| R3 LASIESTA | running_avg_local@200s | 1.000 | 0.976 [0.930, 1.000] | 1 | 0.763 |
| R3 LASIESTA | mog2@200s | 1.000 | 0.976 [0.930, 1.000] | 1 | 0.769 |
| R3 LASIESTA | fly_coherent@100 | 1.000 | 0.976 [0.930, 1.000] | 1 | 0.827 |

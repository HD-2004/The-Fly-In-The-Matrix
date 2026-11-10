### Soak run: 5.7 h, 340 samples

| measure | from hour 1 | end |
|---|---|---|
| processes | 15 | 15 |
| memory, all (MB) | 553.6 | 645.8 |
| memory, largest (MB) | 75.2 | 86.0 |
| handles | 4370 | 4479 |
| storage (MB) | 4772.9 | 12573.3 |
| events | 520 | 1370 |
| fake Zalo messages | 22 | 120 |

Long-lived processes: 15, gone by the end: 0. Events per full hour: min 176, max 180. Memory growth: largest +10.8 MB, all +92.2 MB. Dashboard failures: 0.

- no long-lived process died: **pass**
- largest process memory growth < 50 MB: **pass**
- handles growth < 20 %: **pass**
- events every hour: **pass**
- dashboard always answered: **pass**
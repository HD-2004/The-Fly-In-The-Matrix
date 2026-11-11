### Phase 6: flyvis flow decoder distilled to CPU



Fidelity on 28 held-out runs: median r 0.687 (min 0.248, max 0.913); median per-column flow R² -0.063. Student 0.65 ms/frame.

(a) fidelity gate 0.687 < 0.7 → **FAIL, phase 6 stops**

teacher: threshold 0.109; held-out event F1 0.984, FA/h 0.0, frame F1 0.674, o2o F1 0.492

student: threshold 0.3807; held-out event F1 0.952, FA/h 2.3, frame F1 0.648, o2o F1 0.507
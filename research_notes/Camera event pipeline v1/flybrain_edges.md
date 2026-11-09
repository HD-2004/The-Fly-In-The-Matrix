# Fly-brain edges for camera event detection: research and test results

Research 2026-11-09; tests run the same day on the build machine (RTX 4060 Laptop, i5-12500H).
Raw results: `pipeline/bench/edges/*.json`. Method details: `pipeline/FINDINGS.md`, "Fly-brain edges".

## Board 1: possible edges, the source behind each, and what our test found

| # | Edge | Fly / insect part | Source | Test | Result |
|---|---|---|---|---|---|
| 1 | Moving camera | Lobula plate tangential cells (wide-field flow) | [Franz et al.](https://www.researchgate.net/publication/8238636_Insect-Inspired_Estimation_of_Egomotion), [PMC3031557](https://pmc.ncbi.nlm.nih.gov/articles/PMC3031557/) | CDnet cameraJitter + PTZ, 8 runs | No edge. Every method scored event F1 1.00. Pixel F1 on jitter: flyvis T4/T5 0.91 vs running_avg 0.88; on PTZ all 0.35-0.55 |
| 2 | Small far targets | STMD / ESTMD | [Wiederman 2008](https://pubmed.ncbi.nlm.nih.gov/18665213/), [STMDNet](https://arxiv.org/pdf/2501.13054.pdf) | 3 px and 5 px dark dots in 8 real CDnet scenes | **Edge for 3 px:** ESTMD detects 74 % at 1 % false cells vs frame_diff 57 %, running_avg 38 %. At 5 px it ties frame_diff (56 % vs 58 %). flyvis: 0 % whole-frame, 30-52 % tiled |
| 3 | Approach / looming | LPLC2 (fly), LGMD (locust) | Klapoetke et al. Nature 2017; [arXiv 1904.02074](https://arxiv.org/html/1904.02074v1) | 64 trials: approach vs pass-by vs recede | **Edge without a tracker:** flyvis LPLC2-style readout AUC 0.87 [0.77, 0.95] vs blob-growth 0.66. With the object's location given, blob-growth reaches 1.00. LGMD 0.59 |
| 4 | Direction | T4/T5, Reichardt | [arXiv 1801.06687](https://arxiv.org/pdf/1801.06687v5.pdf) | 64 trials, 8 directions, real backgrounds | No edge. Mean error: classic centroid 15°, Reichardt 21°, flyvis 50° (all ≤ 5° on a clean background) |
| 5 | Fast light changes | Lamina gain control | [Nat Commun 2024](https://www.nature.com/articles/s41467-024-52724-5) | Light-switch runs; bar at 3 light levels | Reichardt (local normalisation) sees 32 % contrast at every light level; running_avg misses it in dim light (30 grey). Event level: flyvis same as others |
| 6 | Noise robustness | Frozen circuit | [arXiv 2609.24565](https://arxiv.org/html/2609.24565) | 6 clips + Gaussian noise σ12 and JPEG q15 | No edge. mog2 best (F1 1.00); flyvis 0.96 = running_avg |
| 7 | Low power | EMD arrays on FPGA | [Biol Cybern 2012](https://link.springer.com/article/10.1007/s00422-012-0478-6) | CPU time only | Not testable here (no FPGA). On CPU, Reichardt costs 6x running_avg |
| 8 | Small backbone | ConnectomeX FlyVision | [arXiv 2610.08418](https://arxiv.org/abs/2610.08418v1) | — | Not tested: needs ImageNet-scale training |
| 9 | Explainability | 64 known cell types | [Nature 2024](https://www.nature.com/articles/s41586-024-07939-3) | Ablations (weak point 5) | Shows which cells matter (below); not a detection gain |
| — | Bad weather (found in testing) | flyvis optic-flow decoder | Nature 2024 decoder | Snow + turbulence, 7 runs | **Edge:** F1 1.00, 0 false alarms/h vs running_avg 0.91 / 6.7, mog2 0.81 / 13.3 (wide intervals) |

## Board 2: weak points, the fix tried, and whether it worked

| # | Weak point | Fix tried (source) | Result |
|---|---|---|---|
| 1 | Low resolution (721 eye points) | Tile the frame into 12 eyes | Small-target detection 0 % → 30 % (3 px), 22 % → 52 % (5 px). Helps; still below ESTMD |
| 2 | Compute (GPU needed) | Cascade: flyvis only where running_avg sees change | Same F1 (0.94). Saves only 24 % of frames on CDnet (busy scenes) |
| 3 | EMD contrast dependence | Pooled divisive normalisation (Ketkar 2024) | Noise F1 0.90 → 0.94; static 0.93 → 0.94; minimum contrast unchanged (32 %) |
| 4 | Trained on movies, not cameras | Linear readout fitted on tuning clips only | 0.94 → 0.95. Small gain |
| 5 | Circuit may add nothing over its retina | Receptors-only and T4/T5-silenced readouts | Receptors 0.93, T4/T5 0.94, all-other-cells 0.95, flow decoder 0.98. T4/T5 are not the useful part; the decoder is |
| 6 | Crude readout | Pretrained flyvis flow decoder | **Static held-out F1 0.98 [0.96, 1.00], 0 false alarms/h** vs running_avg 0.96 / 2.3. Best result of all |
| 7 | Stopped objects fade | Slow background, alone and OR fly | Pixel recall 0.83 → 0.96 with the slow background alone; adding flyvis adds nothing |
| 8 | Rain / snow | Size inhibition (DSTMD) on Reichardt | No change (0.90). The flyvis flow decoder is what helped (Board 1, last row) |
| 9 | Low frame rate | Delay scaled to frame interval; flyvis retimed | Plain Reichardt detects nothing at 0.17-1 fps; scaled: F1 0.56, fewest false alarms (4.3/h). flyvis retimed: no change (0.48) |
| 10 | Linux-only tooling, weights license | Run in Docker; check repo | Runs on Linux with no patch (Windows-only bug). Repo is MIT; the weights zip has no license file. Ask the authors before reuse |

## Verdict against the pre-registered bar

The only fly readout that meets the accuracy part of the bar is the **flyvis flow decoder**. It has fewer false alarms at equal recall on held-out clips: 0 vs 2.3 per hour at recall 0.97, and 0 vs 6.7 in bad weather. It fails the cost part: 3.2 ms/frame on a GPU, about 32 ms on CPU, against 0.5-1 ms for running_avg. Its confidence intervals overlap running_avg's. The niche detectors (ESTMD for tiny targets, LPLC2-style looming without a tracker, Reichardt for low frame rates) each won one narrow test. None replaces running_avg.

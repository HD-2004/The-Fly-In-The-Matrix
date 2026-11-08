# Fruit-fly (Drosophila) brain/visual models for grayscale surveillance event detection: feasibility

Researched 2026-11-09. About 15 tool calls. Several pages fetched only partially, and the Nature paper was paywalled (303 redirect to login). Gaps are listed explicitly.

## (a) flyvis: can it run on arbitrary grayscale video, with what preprocessing, at what speed?

### Takeaway
flyvis can take arbitrary single-channel frames. Frames are first resampled onto a 721-receptor hexagonal lattice with the provided `BoxEye` renderer, then run through a pretrained connectome-constrained network. The result is real T4/T5 activity. However, the pretrained models are research tools trained on short natural-movie optic-flow tasks. I found no published throughput numbers, and the model is not a ready-made event detector.

### Cited Findings
- The Nature paper is Lappalainen et al., "Connectome-constrained networks predict neural activity across the fly visual system", Nature 634:1132-1140 (2024). It uses measured connectivity for 64 cell types, fits unknown neuron and synapse parameters with deep learning on a motion task, and compares predictions with experiments across 26 studies — [search summary of abstract](https://ideas.repec.org/a/nat/nature/v634y2024i8036d10.1038_s41586-024-07939-3.html), [bioRxiv preprint](https://www.biorxiv.org/content/10.1101/2023.03.11.532232v1.full-text), [Tuebingen record](https://tue.ellis.eu/publications/lappalainennature24).
- The preprint reports that the model predicts ON/OFF segregation and T4/T5 direction selectivity — [bioRxiv](https://www.biorxiv.org/content/10.1101/2023.03.11.532232v1.full-text) (as summarized by search; the full text was not fetched).
- The repo `TuragaLab/flyvis` has an MIT license. The README offers "Try pretrained models on your data" and a Custom Stimuli tutorial — [GitHub](https://github.com/TuragaLab/flyvis).
- It is tested on Linux for Python 3.9-3.12. The docs mention no Windows or macOS testing and say nothing about GPU or CUDA — [install docs](https://turagalab.github.io/flyvis/install). A PyPI release exists (v1.2.0 per search snippet) — [PyPI](https://pypi.org/project/flyvis).
- Pretrained models are downloaded with `flyvis download-pretrained` (option `--skip_large_files`). The data directory is set by `FLYVIS_ROOT_DIR` — [install docs](https://turagalab.github.io/flyvis/install), [CLI reference](https://turagalab.github.io/flyvis/reference/flyvis_cli/download_pretrained_models).
- Input format (from the custom-stimuli tutorial, [07_flyvision_providing_custom_stimuli](https://turagalab.github.io/flyvis/examples/07_flyvision_providing_custom_stimuli)):
  - The renderer takes `(samples, frames, H, W)` Cartesian grayscale and outputs `(samples, frames, 1, 721)`.
  - `BoxEye(extent=15, kernel_size=13)` gives 721 hexals. Each receptor value is the greyscale mean of a 13x13-pixel region, so a ~31-column array covers roughly 400 px across.
  - The network integration step is `dt = 1/100` s. The tutorial example uses a 24 fps source, resampled to dt with `get_temporal_sample_indices`, plus 0.5 s grey pre- and post-stimulus periods.
  - The network is initialised from a stationary state via `network.fade_in_state(...)`. Plain `steady_state` does not remove the transient.
  - Inference is `flyvis.NetworkView(results_dir/"flow/0000/000").init_network()`, then `network.simulate(movie[None], dt, initial_state=...)`.
  - A single network has 45,669 cells in its output (`(1, T, 45669)`). Per-type access is e.g. `responses["T4c"]`, shape `(1, T, 721)`. An ensemble has 50 networks.
  - The network has `NumberOfParams(free=734, fixed=2959)` (reported in the tutorial output), i.e. it is small in parameter count. Its cost comes from the 45k-cell recurrent simulation over time steps.
- The renderer uses PyTorch `Conv2d` and "can be executed on GPU and fast", per the tutorial. No numbers are given.

### Inferences (speculation labelled)
- Preprocessing for surveillance video: convert to grayscale, crop or resize so one lattice patch covers the region of interest, render with BoxEye, resample to 100 Hz or choose a sensible dt, and fade in the first frame at each clip start. Camera frame rates of 5-30 fps are mapped onto a 10 ms integration step, so the time constants of the model are tied to biological timescales. Whether that mapping stays meaningful at 5 fps is untested (speculation).
- A 721-receptor lattice is a very low spatial resolution (roughly 26x26-equivalent). Small or distant surveillance targets will be blurred away unless tiled across the frame, which multiplies cost (speculation).
- The network simulates every time step sequentially with ~45k cells, so real-time at multi-camera scale on CPU is unlikely. This is an estimate, not a measurement, and the benchmark below should measure it.
- Training was on natural movies (Sintel optic flow, per the preprint). Fixed-camera surveillance with illumination change, shadows and noise is out of distribution, and nothing in what I read tests that.

### Gaps
- No throughput (fps), latency or memory figures for CPU or GPU were found in the fetched docs. They must be measured.
- Model-weights license is unconfirmed. The repo is MIT, but I did not verify whether the downloaded weights or training data (Sintel) carry separate terms.
- Windows support is untested upstream (the target machine is Windows 11, so WSL or Linux is the safe assumption).
- Nature full text was not accessible, so exact training details and limitations are from the preprint and abstracts only.

## (b) Reichardt / T4-T5 detectors and bio-inspired lightweight motion detection

### Takeaway
The Hassenstein-Reichardt correlator is simple (a few lines of numpy or OpenCV, delay by low-pass filter, correlate with a neighbour pixel, subtract the mirror term). Its known engineering weakness is contrast and texture dependence. I found no quantitative evidence that it beats frame differencing or background subtraction for surveillance.

### Cited Findings
- Model definition: a low-pass-filtered signal from one photoreceptor is correlated with the unfiltered neighbour, then the mirror-symmetric term is subtracted — [PMC3231623](https://pmc.ncbi.nlm.nih.gov/articles/PMC3231623).
- EMD output depends strongly on local pattern contrast, which complicates technical use; a contrast-independent variant is proposed — [PMC3231623](https://pmc.ncbi.nlm.nih.gov/articles/PMC3231623), [MDPI Sensors 11(3):3303](https://mdpi.com/1424-8220/11/3/3303). Analog VLSI Reichardt sensors show the same contrast sensitivity (reported in search snippets, [typeset.io](https://typeset.io/pdf/a-robust-analog-vlsi-reichardt-motion-sensor-5ec2re3fon.pdf)).
- A tutorial/abstract states that the Reichardt detector avoids a size-selection problem since it relies on pixel changes, but may not give accurate motion information as an elementary detector — [SciTePress 2010](https://scitepress.org/PublishedPapers/2010/28288/pdf/index.html) (low-quality secondary context, treat as a lead).
- A Reichardt-grid model has been run on digital natural video to estimate local motion direction and strength — [Adelaide thesis/report](https://web4.library.adelaide.edu.au/dspace/bitstream/2440/90285/2/hdl_90285.pdf) (snippet only).
- Small-target work (Wiederman / O'Carroll): ESTMD models cascade correlation of ON/OFF channels, and variants cascade an ESTMD with an HR-EMD, with a robotics motivation — [SPIE author listing](https://astronomicaltelescopes.spiedigitallibrary.org/profile/David.OCarroll-33779) (snippet only; I did not read the primary papers).
- A comparison of Adelson-Bergen, Hassenstein-Reichardt and Barlow-Levick models exists (2005) — [Higgins lab PDF](https://www.thehigginslab.arizona.edu/pubs/oh05.pdf), not read in full.

### Inferences
- A T4/T5-style detector is direction-selective; plain frame differencing is not. Surveillance event detection that only needs "something changed" does not need direction. Direction could help with directional rules such as tripwire crossing or wrong-way movement (speculation).
- Because EMD output scales with contrast, it is likely to miss low-contrast targets and to respond to texture and illumination flicker (supported by the contrast-dependence citations above, but not demonstrated on surveillance data).

### Gaps
- I did not find a primary review of EMD or bio-inspired motion detection for surveillance or robotics with quantitative results on real surveillance data.
- I did not find published HR-EMD vs. MOG2 or frame-differencing comparisons on CDnet-style data. They may exist behind non-indexed or paywalled venues. Further targeted searches ("ESTMD", "insect-inspired", "neuromorphic motion detection benchmark") are warranted.

## (c) Whole-brain Brian2 LIF model and FlyGym

### Takeaway
Both are irrelevant to video event detection. The brain model is a neural-activation simulator, and FlyGym is a simulated-body environment.

### Cited Findings
- `philshiu/Drosophila_brain_model` is a leaky integrate-and-fire model of the adult Drosophila brain in Python on Brian 2. It activates or silences chosen FlyWire neuron IDs and outputs spike times and rates. It is MIT-licensed, and its page does not mention video or visual stimuli — [GitHub](https://github.com/philshiu/Drosophila_brain_model).
- FlyGym (NeLy-EPFL, NeuroMechFly) simulates a fly body with hexagonal-lattice compound-eye vision. Older releases list MPL-2.0 on PyPI. The 2.x API (March 2026) is not backward compatible, and the legacy line moved to `flygym-gymnasium` — [GitHub](https://github.com/NeLy-EPFL/flygym), [PyPI](https://pypi.org/project/flygym), [vision API](https://nely-epfl.github.io/flygym-gymnasium/api_ref/vision.html). I could not confirm the license of 2.x.

### Inferences
- The Brian2 model requires choosing neurons and injecting Poisson input. Mapping pixels onto retinal neurons in that model would be a research project with no known benefit (speculation).
- FlyGym's vision module could be used as a hex-lattice renderer, but flyvis's BoxEye already does this for the visual-system model.

### Gaps
- Current FlyGym 2.x license not verified.

## (d) Published comparisons of bio-inspired detectors vs. frame differencing / MOG2 / optical flow

### Takeaway
I found no direct published head-to-head. Only the classic positions of the baselines are documented.

### Cited Findings
- Background subtraction is the dominant method for stationary cameras, while optical flow handles moving cameras more naturally — [IEEE Technology Navigator](https://technav.ieee.org/topic/motion-detection/).
- Frame differencing is the simplest baseline, and background subtraction is very sensitive to dynamic scene changes — [arXiv 1804.05459](https://arxiv.org/pdf/1804.05459.pdf) (as summarized by search).
- Most optical-flow methods are computationally heavy for real-time full-frame video without special hardware — same survey class ([arXiv 1804.05459](https://arxiv.org/pdf/1804.05459.pdf)).
- A hardware background-subtraction paper observes that comparisons are rarely covered in the literature — [PMC3279231](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3279231/).

### Inferences
- The absence of evidence is itself a finding: flyvis-class models have no published surveillance benchmark, so any claim of advantage over MOG2 would be hype today.

### Gaps
- No quantitative HR/T4-T5 vs MOG2 or optical-flow results found. An arXiv 2310.06842 "neuromorphic Hybrid Sensitive Motion Detector" was surfaced but only its table of contents was visible, so it is unevaluated.

## Recommendation for v1 and fair benchmark

### Takeaway
Keep v1 on frame differencing (and/or MOG2) as the primary detector. Treat a Reichardt-style detector as an optional, off-by-default experimental plugin. Treat flyvis as an offline research probe only, not a production dependency.

### Cited Findings
- CDnet 2014: 53 videos, 11 categories (Bad Weather, Baseline, Camera Jitter, Dynamic Background, Intermittent Object Motion, Low Framerate, Night, PTZ, Shadow, Thermal, Turbulence), about 70k pixel-annotated frames in the 2014 expansion — [Wang et al., CVPRW 2014](https://openaccess.thecvf.com/content_cvpr_workshops_2014/W12/html/Wang_CDnet_2014_An_2014_CVPR_paper.html), [HAL](https://hal.archives-ouvertes.fr/hal-01018757).
- Ground-truth encoding: 0 static, 50 shadow, 85 non-ROI, 170 unknown, 255 moving. A common protocol treats static and shadow as background, moving as foreground, and ignores non-ROI and unknown pixels. Metrics reported are recall, precision and F-measure — [ZBS, arXiv 2303.14679](https://arxiv.org/pdf/2303.14679).

### Inferences (design proposal, speculation about outcomes)
- Plugin interface: input grayscale frame at N fps, output per-pixel or per-region motion score plus optional direction. Keep the numpy HR-EMD (a few filter operations, no ML dependencies) as the plugin, and leave flyvis out of the dependency set.
- A minimal fair A/B:
  1. Detectors: frame differencing (tuned threshold), OpenCV MOG2 (default and tuned), HR-EMD (tuned: lag tau, spatial offset, contrast normalization), and optionally flyvis T4/T5 aggregated activity.
  2. Data: CDnet 2014 (Baseline, Shadow, Night, Thermal, Low Framerate, Camera Jitter, Dynamic Background, Bad Weather), plus 10-20 of your own clips, grayscale and from your actual cameras, with event-level labels (start and end times).
  3. Parameter fairness: tune each detector on a held-out split (e.g. a few CDnet videos per category and a subset of own clips) and report on the rest. Equal tuning budget per method.
  4. Metrics: pixel-level precision, recall and F-measure (CDnet protocol) for completeness, but primarily event-level metrics, since the product is events: event precision and recall, false alarms per camera-hour, detection latency, plus per-category breakdowns.
  5. Cost: fps and CPU/GPU load per stream at your real resolution and frame rate, plus memory. For flyvis, include the BoxEye rendering and a measurement of the sequential simulation.
  6. Statistics: report variance across clips, with bootstrap confidence intervals, and ablate the preprocessing (blur, contrast normalization) applied equally to every detector.
  7. Pre-registered success bar: the fly-inspired method has to improve event-level F1 or cut false alarms at equal recall by a pre-agreed margin, at tolerable compute, or it stays off.
- Honest framing: fly-inspired motion detectors are scientifically interesting and cheap to prototype (HR-EMD) or expensive and unproven for this task (flyvis). Expect the HR-EMD to be comparable to or worse than frame differencing on contrast-limited scenes, and potentially useful only for direction-specific rules (speculation, to be tested).

### Gaps
- No evidence base to predict the benchmark outcome. Throughput on the target hardware is unmeasured.

# 10-hour improvement plan (agreed 2026-11-11)

Rules for every phase: pass bar written in FINDINGS.md before each run; test only on fresh seeds
(claim them in `bench/used_seeds.json` via `tools/seeds.py`); a default changes only if its test
passes and the user says yes; at most 3 workers, one heavy job at a time; stop a phase early if its
first gate fails; commit after each phase, push only at the end.

| Phase | Focus | Tasks | Status |
|---|---|---|---|
| 0 | Groundwork | 0.1 stream frames / fix OOM; 0.2 cap workers by free RAM; 0.3 detector-output cache; 0.4 o2o + timing in reports; 0.5 rescore N2, N3, N5 with o2o; 0.6 fly_equiv in pytest; 0.7 seed registry | done (0b8d9ed) |
| 1 | Split insect-merged events with fly coherence | 1.1-1.11 | FAIL, stopped after test (aa6c248) |
| 2 | Fly motion detector bake-off (ON/OFF, 2-quadrant, 3-arm, multi-offset, frame-time delay, adaptation) | 2.1-2.13 | no variant, stopped at calibration (35f1221) |
| 3 | Small targets with ESTMD (`fly_stmd`) | 3.1-3.8 | PASS after speed fix; selectable (128a5c8) |
| 4 | Looming, fair retest (LGMD) | 4.1-4.7 | FAIL; tag not built (98fe54e) |
| 5 | Camera shake, fly-style (wide-field estimate) | 5.1-5.7 | FAIL; ties phase correlation, cheaper (d719e84) |
| 6 | Distil flyvis into a CPU model | 6.1-6.9 | FAIL at fidelity gate, stopped (7c67358) |
| 7 | Rework night mode (dark-pixel share; fly_coherent at night) | 7.1-7.6 | 7.3 dropped on evidence; FAIL (2bea188) |
| 8 | Tripwire per segment | 8.1-8.6 | FAIL on spurious bar; 8.5 not run (c91311a) |
| 9 | Product polish (README table, setup hints, health ms/frame, bitrate cap, boot scripts, config warnings) | 9.1-9.7 | done; bitrate cap not built, autostart not installed (d80eeb3) |
| 10 | Wrap-up (tests, FINDINGS summary, ask before defaults, push, overnight soak) | 10.1-10.5 | done: no default change proposed; pushed; 8 h soak started |

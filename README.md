# The Fly in the Matrix

A curated list of open-source resources for studying the *Drosophila melanogaster* (fruit fly) brain: connectome data, analysis libraries, whole-brain and whole-body simulations, and the key papers behind them.

Last verified: 2026-11-04 (all links, repositories and DOIs were checked on this date).

## Contents

1. [Connectome data](docs/01-connectome-data.md) - FlyWire, Codex, neuPrint, Virtual Fly Brain
2. [Analysis libraries](docs/02-analysis-libraries.md) - navis, fafbseg-py, neuprint-python, CAVEclient, natverse
3. [Simulation](docs/03-simulation.md) - brain model, flyvis, FlyGym, flybody
4. [Learning path](docs/04-learning-path.md) - suggested order and quick install
5. [Key papers](docs/05-papers.md)

### Camera event pipeline v1 (design)

A planned self-hosted pipeline for IP cameras: grayscale event detection, adaptive storage, a dashboard and Zalo notifications.

- [Overview](docs/pipeline/00-overview.md)
- [Specification and milestones](docs/pipeline/01-spec.md)
- [Agent prompt for the build machine](docs/pipeline/02-agent-prompt.md)
- [Open risks and checks](docs/pipeline/03-risks-and-checks.md)
- Research: [report](reports/Camera%20event%20pipeline%20v1.md) and [notes](research_notes/)

## Where to start

Open [FlyWire Codex](https://codex.flywire.ai), look up a cell type (for example `MBON` or `Giant Fiber`) and see which neurons it connects to. Then follow the [learning path](docs/04-learning-path.md).

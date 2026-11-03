# Learning path

1. **Explore the data**: go to https://codex.flywire.ai, search a cell type (e.g. `MBON`, `Giant Fiber`) and inspect its partners.
2. **Run a brain simulation**: clone `Drosophila_brain_model`, run the example notebook, activate neurons and observe the response.
3. **Simulate the body**: install `flygym`, make the virtual fly walk, then try attaching a circuit taken from the connectome.
4. **Go deeper**: use `navis` + `fafbseg` to analyse morphology and signal pathways.

## Quick install

```bash
pip install navis fafbseg flygym brian2
```

```bash
git clone https://github.com/philshiu/Drosophila_brain_model.git
```

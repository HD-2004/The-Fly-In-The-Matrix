import json, sys
r = json.load(open(sys.argv[1]))
print(len(r))
for x in r:
    print(f"{x['file'][-44:]:44} {x['duration']:5.0f}s {x['lufs']:6.1f} tp{x['true_peak_db']:5.1f} lra{x['lra']:4.1f} "
          f"sub{x.get('sub_lt60', 0):.2f} hi{x.get('high_gt6k', 0):.3f} fl{x.get('flatness', 0):.3f} fx{x.get('spectral_flux', 0):.2f} "
          f"spk{x.get('loud_spikes', 0)} sil{x.get('frac_near_silent', 0):.2f} lead{x.get('lead_silence_s', 0)} seam{x['seam_level_db']:5.1f}")

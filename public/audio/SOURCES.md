# Sound sources

The recordings come from [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) at commit `440300901dfe9275fd84e0b7763af1f8443ae62e`, by Versilian Studios / Sam Gossner and Ivy Audio / Simon Dalzell ([home page](http://vis.versilstudios.net/vsco-community.html)). Its licence is [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Paths below are inside that repository.

The note in our file name is the measured pitch (A4 = 440 Hz). The source names of the flute, clarinet, trumpet and cello are one octave lower. The violin names agree.

- **Note edits:** mixed to mono, high-pass filter at 70 Hz, silence and noise before the attack cut, tuned to the exact note, resampled to 24 kHz, cut to 760 ms with a 2 ms fade in and a 50 ms fade out, peak set to 0.7, saved as 16-bit.
- **Hit edits:** mixed to mono, silence before the hit cut, resampled to 24 kHz, 0.5 ms fade in and 40 ms fade out, peak set, saved as 16-bit.

The game then changes pitch, length and loudness while it runs (`src/sounds.ts`).

| File | Source | Licence | Edits |
| --- | --- | --- | --- |
| `flute-c4.wav` | Woodwinds/Flute/susNV/LDFlute_susNV_C3_v1_1.wav | CC0 1.0 | Note edits. Starts at 8 ms, tuned by -4.9 cents |
| `flute-e4.wav` | Woodwinds/Flute/susNV/LDFlute_susNV_E3_v1_1.wav | CC0 1.0 | Note edits. Starts at 72 ms, tuned by +0.6 cents |
| `flute-a4.wav` | Woodwinds/Flute/susNV/LDFlute_susNV_A3_v1_1.wav | CC0 1.0 | Note edits. Starts at 49 ms, tuned by +1.6 cents |
| `flute-c5.wav` | Woodwinds/Flute/susNV/LDFlute_susNV_C4_v1_1.wav | CC0 1.0 | Note edits. Starts at 52 ms, tuned by -0.1 cents |
| `flute-e5.wav` | Woodwinds/Flute/susNV/LDFlute_susNV_E4_v1_1.wav | CC0 1.0 | Note edits. Starts at 85 ms, tuned by -0.2 cents |
| `flute-a5.wav` | Woodwinds/Flute/susNV/LDFlute_susNV_A4_v1_1.wav | CC0 1.0 | Note edits. Starts at 99 ms, tuned by +0.1 cents |
| `flute-c6.wav` | Woodwinds/Flute/susNV/LDFlute_susNV_C5_v1_1.wav | CC0 1.0 | Note edits. Starts at 104 ms, tuned by 0.0 cents |
| `clarinet-d4.wav` | Woodwinds/Clarinet/susLong/DCClar_susLong_D3_v2_rr1_sum.wav | CC0 1.0 | Note edits. Starts at 54 ms, tuned by -4.1 cents |
| `clarinet-f4.wav` | Woodwinds/Clarinet/susLong/DCClar_susLong_F3_v2_rr1_sum.wav | CC0 1.0 | Note edits. Starts at 85 ms, tuned by -5.9 cents |
| `clarinet-bb4.wav` | Woodwinds/Clarinet/susLong/DCClar_susLong_A#3_v2_rr1_sum.wav | CC0 1.0 | Note edits. Starts at 86 ms, tuned by -2.9 cents |
| `clarinet-d5.wav` | Woodwinds/Clarinet/susLong/DCClar_susLong_D4_v2_rr1_sum.wav | CC0 1.0 | Note edits. Starts at 34 ms, tuned by -3.5 cents |
| `clarinet-f5.wav` | Woodwinds/Clarinet/susLong/DCClar_susLong_F4_v2_rr1_sum.wav | CC0 1.0 | Note edits. Starts at 197 ms, tuned by -5.6 cents |
| `clarinet-bb5.wav` | Woodwinds/Clarinet/susLong/DCClar_susLong_A#4_v2_rr1_sum.wav | CC0 1.0 | Note edits. Starts at 68 ms, tuned by -3.9 cents |
| `clarinet-d6.wav` | Woodwinds/Clarinet/susLong/DCClar_susLong_D5_v2_rr1_sum.wav | CC0 1.0 | Note edits. Starts at 101 ms, tuned by -5.8 cents |
| `violin-c4.wav` | Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C4_f.wav | CC0 1.0 | Note edits. Starts at 1 ms, tuned by +2.8 cents |
| `violin-e4.wav` | Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_E4_f.wav | CC0 1.0 | Note edits. Starts at 0 ms, tuned by -2.3 cents |
| `violin-g4.wav` | Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_G4_f.wav | CC0 1.0 | Note edits. Starts at 0 ms, tuned by +0.7 cents |
| `violin-a4.wav` | Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_A4_f.wav | CC0 1.0 | Note edits. Starts at 15 ms, tuned by -12.4 cents |
| `violin-c5.wav` | Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C5_f.wav | CC0 1.0 | Note edits. Starts at 4 ms, tuned by +1.0 cents |
| `violin-e5.wav` | Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_E5_f.wav | CC0 1.0 | Note edits. Starts at 0 ms, tuned by -15.5 cents |
| `violin-g5.wav` | Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_G5_f.wav | CC0 1.0 | Note edits. Starts at 4 ms, tuned by -6.8 cents |
| `violin-a5.wav` | Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_A5_f.wav | CC0 1.0 | Note edits. Starts at 4 ms, tuned by -4.6 cents |
| `violin-c6.wav` | Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C6_f.wav | CC0 1.0 | Note edits. Starts at 1 ms, tuned by +2.1 cents |
| `trumpet-c4.wav` | Brass/Trumpet/sus/Sum_SHTrumpet_sus_C3_v3_rr1.wav | CC0 1.0 | Note edits. Starts at 3 ms, tuned by -0.6 cents |
| `trumpet-eb4.wav` | Brass/Trumpet/sus/Sum_SHTrumpet_sus_D#3_v3_rr1.wav | CC0 1.0 | Note edits. Starts at 0 ms, tuned by +0.8 cents |
| `trumpet-g4.wav` | Brass/Trumpet/sus/Sum_SHTrumpet_sus_G3_v3_rr1.wav | CC0 1.0 | Note edits. Starts at 0 ms, tuned by -9.6 cents |
| `trumpet-bb4.wav` | Brass/Trumpet/sus/Sum_SHTrumpet_sus_A#3_v3_rr1.wav | CC0 1.0 | Note edits. Starts at 2 ms, tuned by +1.8 cents |
| `trumpet-d5.wav` | Brass/Trumpet/sus/Sum_SHTrumpet_sus_D4_v3_rr1.wav | CC0 1.0 | Note edits. Starts at 1 ms, tuned by -6.0 cents |
| `trumpet-f5.wav` | Brass/Trumpet/sus/Sum_SHTrumpet_sus_F4_v3_rr1.wav | CC0 1.0 | Note edits. Starts at 10 ms, tuned by +2.0 cents |
| `trumpet-a5.wav` | Brass/Trumpet/sus/Sum_SHTrumpet_sus_A4_v3_rr1.wav | CC0 1.0 | Note edits. Starts at 23 ms, tuned by -6.5 cents |
| `trumpet-c6.wav` | Brass/Trumpet/sus/Sum_SHTrumpet_sus_C5_v3_rr1.wav | CC0 1.0 | Note edits. Starts at 46 ms, tuned by +0.6 cents |
| `cello-d3.wav` | Strings/Cello Section/susvib/susvib_D2_v3_1.wav | CC0 1.0 | Note edits. Starts at 10 ms, tuned by -0.2 cents |
| `cello-f3.wav` | Strings/Cello Section/susvib/susvib_F2_v3_1.wav | CC0 1.0 | Note edits. Starts at 0 ms, tuned by -1.6 cents |
| `cello-a3.wav` | Strings/Cello Section/susvib/susvib_A2_v3_1.wav | CC0 1.0 | Note edits. Starts at 26 ms, tuned by +1.9 cents |
| `maraca.wav` | VSCO 1 Percussion/varWood/maraca5.wav | CC0 1.0 | Hit edits. Starts at 44 ms, 252.5 ms long, peak 0.8 |
| `knock.wav` | VSCO 1 Percussion/varWood/wood_click_ff_2.wav | CC0 1.0 | Hit edits. Starts at 19 ms, 205.3 ms long, peak 0.65 |
| `preview.wav` | Unknown: the history names no source. Added in commit 39a3e1d on 2026-12-24 | Unknown: the history names no licence | None since that commit |
| `click.wav` | Unknown: the history names no source. Added in commit 39a3e1d on 2026-12-24 | Unknown: the history names no licence | None since that commit |
| `step.wav` | Unknown: the history names no source. Added in commit 39a3e1d on 2026-12-24 | Unknown: the history names no licence | None since that commit |

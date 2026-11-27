# Five ATOM accessory models and their boundaries

A149 Atomic Voice Base, A151 Atomic Battery Base 200mAh, A086 Atom Mate, T001 TailBat and T002 Tail485 are accessories without an ESP32 host. A086 is a multi-item adapter/prototype kit, not a host kit. Its laid-out envelope is not advertised as a physical product dimension. These entries provide sourced 3D/knowledge only; no guest route, firmware, power control or hardware operation is implemented.

| SKU | Mechanical basis | Documented electrical boundary |
| --- | --- | --- |
| A149 | Exact official STL assembled parts0/3; displaced print duplicates omitted | ES8311 I²C control and I²S audio, microphone, NS4150B and1W8Ω speaker. This base has no SoC. |
| A151 | Exact official STL assembled parts0/3 |200mAh; ON5V boost up to300mA versus OFF charging. Charging/boosting are mutually exclusive. Voice Base requires cutting right5pins; Atom Voice requires cuttingG33. Modified combinations lose battery ADC and are not silently applied. |
| A086 | Four exact official STLs plus native Altium PCB outline/drills/pads via KiCad9.0.2 | HAT G26/G36/G0 maps to classic ATOM G22/G33/G19. Mount is mechanical; uncut Pin panel and loose headers are not pre-soldered wiring. |
| T001 | Independent drawing and source photos; no exact CAD found in pinned official tree | IP5303; single-click on/double-click off is power control, not GPIO. USB/Grove pass-through; battery charging via Type-C only. Current200mAh text and historical190mAh photo coexist. |
| T002 | Independent drawing and source photos; no exact CAD found in pinned official tree |9–24V external supply is stepped to5V for the host. Classic ATOM G26 TX/G32 RX↔SP485EEN-L RS485. No I²C/hub assumption. |

Official hardware revision: `m5stack/M5_Hardware@18de3bb3087ea617c38642ba3eedd10dc9f17cbf`. Each model retains fixed source URLs, hashes, actual download times, source originals, photo crops/alpha masks, immutable CAD, rigid transforms, explicit estimated geometry, licensing and limitations. Manufacturer CAD is not globally scaled. Geometry is local deterministic gzip; original triangles are preserved. Original product photography remains M5Stack copyright.

A086 native `Atom_Mate_Board.PcbDoc` is retained with its KiCad/STEP conversion. Import warnings include mechanical-layer remapping and substituted fonts. Mechanical outline/holes/pads are retained; imported electrical layer mapping and manufacturing output are not certified. The AtomHAT cut-board/wiring state remains UNKNOWN separately from the known uncut prototype panel.

T001 specification55×22×14 conflicts with its drawing24×54.15×13.8mm. T002 specification54×96×10 conflicts with its drawing24×31×9.7mm. Both use the drawing and preserve the conflict. T002 HT/VH3.96 specification versus PH2.0 marketing artwork is unresolved; no mating or automatic routing is enabled. USB/Grove tail spacing and ATOMIC pin1/hidden insertion depth are not certified. These visuals expose no connected cable anchors or interactive GPIO controls.

Paper/print is separate from recolorable plastic. CAD recessed carrier planes are used for A149/A151 side labels. A149's continuous VOICE paper bridges its CAD central slot with an explicit0.10mm estimated print film; unknown backing is preserved. A086's complete photographed back print spans an opening in the available shell CAD: a separate0.10mm estimated print carrier preserves that visible surface and its cutouts without inventing plastic infill. Its true material/thickness and underlying fixture remain unknown. T001 logo outline and buttons, tail connector cavities, fasteners, unknown board/cell envelopes and connector positions are explicitly estimated. LED windows stay unlit.

## Offline reconstruction and checks

Use Python3.12 with `tools/requirements-accessory-batch9.txt`, plus the project Three.js. Native KiCad9.0.2 and Blender4.3.2 are separate tools. Native KiCad import is not rerun by reconstruction; retained imported STEP is the fixed mechanical input and its conversion receipt preserves warnings.

```sh
python tools/rebuild-accessory-batch9.py --output /tmp/accessory-batch9-rebuild
node tools/verify-accessory-batch9.mjs
node tools/export-accessory-review.mjs --repo "$PWD" --output /tmp/accessory-batch9-scenes --ids m5stack-atomic-voice-base-a149,m5stack-atomic-battery-base-a151,m5stack-atom-mate-a086,m5stack-atom-tailbat-t001,m5stack-atom-tail485-t002
python tools/check-accessory-batch9-paper.py --scenes /tmp/accessory-batch9-scenes --output /tmp/accessory-batch9-paper.json
python tools/render-accessory-review.py --prepare /tmp/accessory-batch9-scenes
blender --background --threads 2 --python tools/render-accessory-review.py -- --input /tmp/accessory-batch9-scenes --output /tmp/accessory-batch9-renders --size 400 --samples 8
```

The actual Three.js loader provides full geometry, derived objects, UVs and world transforms to the independent CPU renderer. The opposite MIC/brand sides were additionally reviewed with `tools/render-accessory-opposite-review.py` (`--views opposite-original,opposite-gold,opposite-purple`). Curated contacts and per-image hashes are in `evidence/m5stack-accessory-batch9/contacts/`.

Numeric checks cover whole assembly dimensions, source hashes, source rigid-transform fidelity, inspection groups/reset, UNKNOWN labels, material invariance and paper support samples. Offline renders are qualitative and use independent lighting/shading/transparency plus a substituted monospace font. Browser GPU, mini/iframe interaction, calibrated1:1 same-view photo overlays, guest operation and real hardware remain unverified. Curated evidence corresponds to the final model hashes; historic renders are not final acceptance.

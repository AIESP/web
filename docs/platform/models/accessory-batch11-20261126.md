# M5Stack Chain batch 011: five source-backed previews

U218 Chain RGB, U217 Chain Mono, U224 Chain Buzzer, U225 Chain PIR and U227 Chain Switch are **visual-only**. No STM32 execution, Chain forwarding/discovery, LED pixels, audio, PIR state, slider input or connected cables are implemented by this batch.

| SKU | Exact hardware | Official envelope (mm) | Distinct source facts |
|---|---|---|---|
| U218 | STM32G031G8U6 /64WS2812E | 24 ×24 ×16 | RGB565,64-pixel buffer,32-character text; table13.46mA standby/127.51mA working white. Schematic LED sum800mA is a separate basis. |
| U217 | STM32G031G8U6 /64white LEDs | 24 ×24 ×16 | GPIO-scanned discrete LED network with47Ω lines, not WS2812.8-byte frame buffer; text length32 in docs vs256 in storefront remains a conflict. |
| U224 | STM32G031G8U6 /MLT-5020 | 23.9 ×23.9 ×16 | PA0 transistor-driven buzzer and PA8/WS2812C indicator;198.3mA specified at50% duty/9.9kHz. |
| U225 | STM32G031G8U6 /AS312 | 23.9 ×23.9 ×22.3 | PB0 PIR input,2-second hold/retrigger restart, query/auto-report modes; drawing height22.25mm retained separately. |
| U227 | STM32G031G8U6 /10k slider | 24 ×24 ×18.5 | PB0 ADC,12-bit0..4095 and threshold switch mode. RGB PA8 in PinMap vs PC6 in20260608 schematic remains unresolved. |

All five use5V power and directional UART115200/8N1. J1 input: white TX1/PB6, yellow RX1/PB7; J2 output: white RX2/PA3, yellow TX2/PA2; black GND and red5V are shared supplies. UART signals connect to the3.3V MCU in each exact schematic;5V power is not5V logic tolerance. RGB/Mono use TPAP7343D, the other three ME6206A33XG. Board revisions are unknown rather than inferred from a family name.

Node OUT to next IN is an active MCU cascade, not two passive parallel Grove outlets. A passive Hub cannot create independent Chain branches, extra GPIO, or I²C addressing. Multiple host UART buses need exact GPIO/power routing. The product pages name Chain DualKey/Captain host examples; this is not a family-wide host approval. Qwiic's3.3V I²C interface needs an active protocol/power/level bridge, not a passive Grove adapter. The [connection record](../research/m5-accessory-batch11-connections-20261126.json) retains per-SKU observations and limits.

The official5exact-SKU internal STM32 firmware folders, READMEs and versioned.bin/.hex paths are recorded at the retained source-tree revision. Images are linked only, not downloaded/mirrored/run or represented as ESP32 host firmware. Product pages also link the exact UIFlow2 classes and M5Chain Arduino driver. No exact accessory XiaoZhi or M5Burner host mapping is claimed.

## CAD, geometry and photographs

The fixed complete M5_Hardware tree `18de3bb3087ea617c38642ba3eedd10dc9f17cbf` contains no exact target directories/CAD/Footprints/PcbDoc/Gerber/board STEP for these five. [The search inventory](../research/m5-accessory-batch11-cad-inventory-20261126.json) preserves paths/tree hash and this negative result.

Only the related U205 lower-shell component0 is reused, under its native rigid translation and unit scale. Original STL/license remain retained; no target circuit/board/firmware identity is inherited. RGB/Mono have additional photo-supported side vent cuts, explicitly generated with manifold3d; original source bytes remain unchanged. Each target upper cap is independently constrained by its own dimensions/photos. The23.9mm related lower is not stretched to the rounded24mm table. Preview tolerances are not manufacturing tolerances.

RGB and Mono use their respective **unlit** diffuser photograph, with independent optical faces and64unlit geometric cell envelopes. Neither the RGB demo gradient nor Mono smiley is used as guest output. Buzzer has two real curved vent openings, an inset circular cover and a shallow lower triangular recess. PIR uses a4.35mm-radius faceted lens envelope with22.25mm drawing height; exact Fresnel grooves/facets and optical response remain unknown. Switch has the6.01 ×11.01mm slot, separate5.69mm knob and original visible red backing print; it has no interactive control ID.

Top/side paper and three underside printed bands are independent original-photo crop/alpha surfaces. The underside bands omit the photographed embossed triangle, socket cavities and holes; their separate meshes follow only existing outward back-visible related-shell flat/bevel triangles with continuous original XY UV. No hidden landing/backing is added. They remain with their actual shell in inspection and stay opaque in gold/purple views. Photos, crop coordinates, alpha polygons and UVs are retained; hidden backing/walls/fit are estimates. Manufacturer-photo copyright is independent of the CAD MIT license.

Bottom photos show the complete two socket cavities and four contacts; drawings show underside Chain Bridge insertion. Mouths face **−Z**, with long axis alongY, estimated X≈±7.4mm and Z≈2.5mm. This differs from a normal side-facing Grove socket. Opposed key notches follow the photos; per-pin3D mirror, exact role-to-side binding and insertion depth remain unverified, so anchors are disabled. The included loose Chain Bridge is not silently installed or included in the body envelope. Only the module is modeled.

The estimated20 ×20 ×1mm board at estimated Z8 is UNKNOWN. No hidden routing or component coordinates are invented from schematics. No external fastener is filled merely because a hole exists. Covers/paper separate while the estimated board and both sockets remain rigid, allowing front/back UNKNOWN inspection; this is a viewing separation, not a validated teardown.

## Validation boundaries and reproduction

Final checks passed:82local artifacts plus all5model.json files match independent offline rebuilds byte-for-byte. Every fetched source hash/byte count passed. Actual Three complete bounds/material separation/no-input/disabled-anchor/inspection reset checks passed. Fifteen underside paper patches have0.015mm vertical offsets against existing outer geometry; projected alpha coverage is99.34–100%at512px sampling, with target bending still uncalibrated.45CPU views were qualitatively reviewed. Hash-bound receipts and curated contact sheets are stored per SKU under `docs/platform/evidence/`. The static loader checks no controls/connected anchors, both readable UNKNOWN faces, paper/optic material isolation, down-facing mouths and exact inspection reset. Full WebGL/workbench/iframe, same-camera numerical photo alignment, firmware behavior and physical hardware remain **not tested**.

```sh
PYTHONPATH=<model-dependency-location> python tools/rebuild-accessory-batch11.py --output /new/scratch
node tools/verify-accessory-batch11.mjs --write
```

The public rebuilder uses committed hash-pinned inputs and a self-hashed recipe, with no private queue/cache or network. Versions are in each model-plan.json: numpy2.3.5, trimesh5.2.0, Pillow13.0.0, cadquery2.7.0, OpenCV4.12.0.88 and manifold3d3.3.2. CPU reviews use actual Three mesh/UV/world transforms rendered by Blender Cycles, not a browser or substituted product mesh. Shading/transparency/font substitution differ from WebGL.

Definitions are handed off in `research/batch11-entries.json`; shared catalog and knowledge index are untouched in this batch. No old002asset is modified by this commit.

The exact upstream Chain-Switch README retains its original trailing blank line/hash. `git diff --check` reports that single source-file EOF blank; authored files pass when that verbatim source is excluded.

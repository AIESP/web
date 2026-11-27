# M5Stack accessory batch13 · 2026-11-26

Five exact-SKU HAT visual/knowledge candidates. All remain `visual-only`: no guest GPIO/I²C/PWM, motor movement, sensor values, STM32 execution, host connection or real-hardware validation is claimed. Shared catalogs/indexes are unchanged for coordinator integration.

| SKU | Complete preview envelope mm | Evidence and scope |
| --- | --- | --- |
| U068-B | 24 × 35 × 13.7 | Official drawing body30mm plus5mm pins; GP8413 dual15bit, default0x59. Separate open4P terminal, actual back-edge wire notches, front/back paper masks. |
| U076-B | 38 × 52 × 25.24 | Drawing body24mm, outer mounting ears38mm, M3 pitch32mm; table25mm depth versus drawing25.24. Empty cradle state, no installed cell. Eight output ports distinct; v1.1 is0x36, total1.3A for all8, not each. |
| U070 | 75 × 55 × 5 | Photo-traced cloud profile, topPCB/acrylic/bottomPCB separate. Actual window/vent apertures and lower YUN floor on independent plane. Layer subdivisions estimated; unlit LEDs, magnets not placed at unknown centers, no host. |
| U075 | 24 × 35 × 22 | ES9251II case, raised servo housing, short static spindle/tab, two back threaded insert mouths. Loose long horns uninstalled. Speed0.09 vs0.12sec/60° conflict retained. |
| U159 | 24 × 24.4 × 13.7 | Drawing plastic body18.6mm and13.7mm thickness. Photo pin extension5.8±0.8mm gives24.4mm overall; product table21mm length/14mm depth conflict retained instead of shortening pins. Motor G26 control, BAT supply verified from schematic. |

## Geometry and source scope

Audited the complete996-entry official M5_Hardware tree at `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`, including product structures, PCB and footprint paths. No exact target SKU CAD was found. U165 Unit8Servos is unrelated and was not substituted for U076-B. Retained inventory tree snapshot and hash are local; original retrieval timestamp was unavailable, so the official tree URL is honestly `linked`. A fresh API retrieval returned403; no new fetch date/hash is fabricated. All other sources carry original successful receipts, exact SKU article checks and local file hashes.

Closed-case walls, visible mechanical parts, contacts and hidden insertion depths are explicit photo/drawing approximations, roughly±0.8–1.5mm, not exact standard-part or manufacturer CAD. Schematic diagrams do not establish PCB component coordinates. Main PCB placeholders retain UNKNOWN on the reverse; closed cases and cradle can be separated in a declared inspection layout. That viewing layout is not a verified disassembly path. PCB, HAT header, servo banks and per-port anchors remain fixed together.

Paper and visible PCB photograph surfaces retain original image hashes, exact crop quadrilaterals/contour samples, homographies, physical bounds, hole masks and UV mapping. They are independent of recolorable case meshes. No source image is stretched over an entire product or used as firmware output. Manufacturer photographs remain copyright M5Stack/original publisher; no open photo license was established, and they are not relabeled MIT.

## Verification

- Knowledge/candidate schema, source references, retained-byte hashes and actual texture-bearing planes checked.
- Actual `createManufacturerModel`/Three.Box3 includes all derived PCB, case, pins, holes and fasteners; nominal-envelope differences ≤0.032mm after0.016mm anti-flicker offsets. This is consistency with the stated reconstruction envelope, not manufacturing-fit validation. U159 estimated total length is explicitly separate from conflicting official nominal table.
- Every photo selects a nonempty front/back texture surface. Triangle winding/normals match. Gold/purple/reset preserve PCB, labels, connectors and motor materials; zero synthetic inputs, no connected wire anchors. Inspection/reset is exact.
- Offline scratch rebuild reproduces all retained/generated files byte-for-byte. Builder and helper hashes are bound in per-SKU receipts. No network or temporary source directory is needed for reconstruction.
- Independent CPU visual review uses geometry, UV and world matrices exported from the actual Three loader. Curated contacts and receipts bind final model hashes. Blender shading/transparency are approximate; browser GPU, same-view1:1 photo overlay and real mating fit remain unverified.

## Reproduce

Install `tools/requirements-model-batch13.txt`, then run:

```sh
python tools/rebuild-m5-accessory-batch13.py all --output /path/to/empty/rebuilt
python tools/check-m5-accessory-batch13.py --entries docs/platform/research/m5-accessory-batch13-candidates.json
node tools/verify-m5-accessory-batch13.mjs
```

Per-SKU `model-plan.json` preserves all input hashes, source and crop decisions, dimensions, unknowns and connector axes. Per-SKU evidence preserves source audit, assembly check, offline determinism and final CPU review. U076-B internal firmware exact-v1.1 source is linked; fixed binary/hash not fetched. U070 internal firmware image was not identified in the inspected document. Other HATs are host-dependent fixed analog/motor peripherals; no independent ESP32/Xiaozhi firmware or flash compatibility is inferred.

## Final model identities

| SKU | model.json SHA-256 |
| --- | --- |
| U068-B | `fc1361c99ebddd8a28bfae60e587ecb2d1f794dd0ca8ef45d8b127d5f34a4a39` |
| U070 | `09ab51211dbfca006e86cc02080f3238f6947eed4f0807c0b6fbdff86ac3c2d9` |
| U075 | `7aaa957f07d715dbebdbe0d505ff56a78881a1dceea4be2ac73644ef12282e1f` |
| U076-B | `a127ab0eaaee7c1b9a60eb928e9957be020adf1aa426cd483ac16f104c4ff0f7` |
| U159 | `ab62bd6cff59de4db68ef1618f4881b7057c761e8c3cceef7d78cdbf9f021db2` |

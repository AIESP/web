# M5Stack Unit batch 006: five exact-SKU I²C previews

U056 Accel, U009 Color, U010 ToF, U088 Mini TVOC/eCO2 and U031-B RFID2 are **visual-only**. No guest I²C state machine, physical cable routing or firmware compatibility is added.

| SKU | Exact IC / 7-bit address | Body (mm) | Electrical evidence / limit |
|---|---|---|---|
| U056 | ADXL345 / 0x53 | 24 × 32 × 8 | 3.3V regulator and MOSFET stages; external SDA/SCL pull-ups to Grove VCC. Chip I/O table is not connector tolerance. |
| U009 | TCS3472 / 0x29 | 24 × 32 × 8 | 3.3V bus pull-ups, no level converter shown; Grove supply remains5V. |
| U010 | VL53L0X / 0x29 | 24 × 32 × 8 | 3.3V regulator, BSS138 stages, external pull-ups to VCC. Correct U010 page replaces mistaken storefront U172 link. |
| U088 | SGP30 / 0x58 | 24 × 24 × 8 | 1.8V internal regulator, BSS138 stages, external pull-ups to+5V. eCO2 is an equivalent estimate. |
| U031-B | WS1850S / 0x28 | 24 × 48 × 8 | Docs/back paper say WS1850S; linked schematic says MFRC522. Current IC logic thresholds remain unknown. |

Each has one exposed HY2.0-4P socket: black GND, red5V, yellow SDA, white SCL. Named wire roles do not establish physical pin1 mirror or insertion depth. Mouth/−Y normal are photo estimates; connected anchors are disabled. Explicit red open-roof housing follows each SKU's photos, but is not exact connector CAD.

A passive Hub cannot resolve U009/U010's0x29 collision. Distinct addresses remain conditional on host GPIO, pull-ups, power and capacitance. One exposed socket provides no physical downstream chain. A true mux must isolate and select its actual channels; MCU expanders are different protocol boundaries. Qwiic uses3.3V power/logic and a different connector: mapping named signals and separated power/translation must be reviewed. U056/U010/U088's external5V pull-ups prevent a direct-compatibility assumption. U009's3.3V bus pull-ups do not prove3.3V module supply support. U031-B has a revision mismatch. Exact host SKU/revision and actual port must be checked; family names do not select GPIO or power rails.

[The structured connection record](../research/m5-accessory-batch6-connections-20261126.json) preserves circuit observations, topology and cross-brand limits. All official SKU pages, photos, dimensions, schematics and datasheets have original/resolved URL, UTC receipt, byte count and SHA-256. Photo copyright remains separate from CAD MIT licensing. Host examples/UIFlow/EasyLoader links are not standalone accessory factory firmware; no binary is mirrored or run.

## Geometry and appearance

Exact manufacturer CAD is pinned to M5_Hardware `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`. The complete996-entry tree contains only shell Structures for these exact directories, without Footprints/PcbDoc/Gerber/board STEP; [the directory inspection record](../research/m5-accessory-batch6-cad-inventory-20261126.json) retains paths and tree hash.

U056/U009 use native assembled components2/0, U0100/3, U0880/3; printing duplicates are omitted. RFID2 uses both exact shell files. Units/triangles are preserved with rigid translation, plus a180°Y rotation for RFID2; no scale fitting.

Independent paper surfaces use fixed original-photo crops or explicit four-corner rectification and alpha. They stay opaque during shell recoloring and avoid holes/screws. U056's continuous photographed paper bridges a narrow native slot; RFID2's continuous front paper bridges its native open frame. Hidden backing is not invented. Color's oval aperture, ToF's small recessed aperture and TVOC's vent slits remain different geometry. Color only approximates photo-visible R1/R2/D2 and U1; the earlier schematic-based inference of two visible LEDs was corrected. Original U1/ToF package-face pixels are placed on separate package tops.

The cavity-constrained PCB outline/thickness/level is explicitly estimated, with readable UNKNOWN on one/both actual board faces. No hidden layout/routing is reconstructed. One visible back screw per exact photo is included; hidden length/thread is unknown. PCB/Grove stay rigid while shells/paper/screw separate for inspection, not a verified teardown sequence.

## Checks and reproduction

Native fidelity and independent shell dimensions passed. Real `createManufacturerModel` / Three Box3 includes all derived geometry: four assemblies are8mm deep, RFID2 is8.025mm including paper, within the declared0.08mm preview tolerance. Controls/connected anchors are absent. Paper/PCB/UNKNOWN/connectors are excluded from shell recolor. Inspection0/50/100% and exact reset passed with PCB/Grove fixed.

Every fetched source byte/hash passed. Five independent offline rebuilds match all assets and model.json byte-for-byte:10/10/10/10/11 files. Nine CPU views were reviewed per item: original front/back/side, gold oblique/back, purple oblique/back, expanded front/back. Curated sheets and receipts bind final model hashes. Initial closed-roof Grove visuals were corrected before final rendering. Center/inset corner/edge samples check paper support, with the two photo-supported paper bridges recorded separately.

Catalog schemas,706 existing knowledge records, five new knowledge records and five new definition schemas passed. Full browser WebGL, workbench/iframe, numerical same-camera photo alignment, guest firmware and physical hardware remain **not tested**. CPU review is not browser acceptance or1:1 manufacturing validation.

```sh
python tools/rebuild-accessory-batch6.py --scratch /new/rebuild-directory
node tools/verify-accessory-batch6.mjs --write
```

Offline reconstruction uses only committed hash-pinned inputs and public model-plan.json, with network disabled. Initial versions: Python3.12.14, numpy2.3.5, trimesh5.2.0, Pillow13.0.0, OpenCV4.12.0.88; Blender4.3.2 CPU, two threads,400px/eight samples for review. CPU font/shading/transparency may differ from WebGL.

U010's old mistaken U172 record is preserved without changing historical audit files in `docs/platform/evidence/m5stack-unit-tof-u010/storefront-document-conflict.json`, alongside the correct U010 receipt. Definitions are handed to the registrar in `research/batch6-entries.json`; shared catalog/index are untouched in this commit.

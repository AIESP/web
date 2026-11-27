# Accessory source batch046 recovery — 2026-11-27

Five host-dependent accessories have new source-backed visual-only models and strict knowledge/candidate records. This is a fresh reconstruction; the lost unpublished046commit/artifact/CPU hashes are not reused. Distribution numbering42onward belongs to the publisher and is independent of this source-batch name. No shared catalog/index changed and no remote push was performed by this lane.

GPS remains a body-limited preview without its included active antenna. A014 represents only the source-visible installed500mAh wrapper, not the hidden full battery. A180 lacks complete installed550mAh battery and yaw/pitch feedback-servo geometry. Each functional gap is first in summary/limitations and has `fullIncludedProductModeled:false`; none is excluded as a consumable.

| SKU | Independent target envelope mm | Declared model files | Exact contact first hits | Scope |
|---|---|---:|---:|---|
| A122 | 54 × 54 × 22.5 | 42 | 50 | visible-body reconstruction / internal UNKNOWN |
| M003-V21 | 54 × 63.6 × 13.1 | 47 | 60 | partial: included functional geometry missing |
| M137 | 54 × 68.5 × 19.7 | 91 | 60 | visible-body reconstruction / internal UNKNOWN |
| A014 | 54 × 54 × 15 | 29 | 38 | partial: included functional geometry missing |
| A180 | 54 × 60.11 × 70.47 | 116 | 38 | partial: included functional geometry missing |

All5models are `visual-only`; electrical/source/compatibility/firmware facts are not implemented guest behavior. No control/encoder/LEDinput, connected anchors or guessed cable connections. Model `UNKNOWN` annotations are independent512×128bold100PNG with existing-board support; A014 uses contrast-dark ink. A180 roof annotation remains on the same estimated touch carrier, moved toY+3 for a readable complete expanded back view.

## Sources and geometry

The freshly fetched official exact-SKU documents, storefront product JSON/photos, linked schematics/drawings/datasheets, official compatibility tables and fixed firmware source are retained with new original URL/final URL/UTC/bytes/SHA receipts. There are302knowledge source references /252uniqueURL+SHA pairs. Product-article/code public derivatives have separate hashes and complete original HTTP identity chains; source HTTP receipts are never rewritten to a derivative hash. Raw HTTP cache is under `research/batch46-inputs`; use validator `--source-cache` with its explicit path when auditing from another checkout. Frozen model rebuilds use only committed retained inputs; raw website footer bytes are not required for model reproduction.

M5_Hardware pinned18de3bb3087ea617c38642ba3eedd10dc9f17cbf complete996entry untruncated tree was checked. A122/GPS/PPS/A014 have no suitable exact target full CAD in that tree; related Bottom3/UnitGPS/kit CAD is not substituted. Official A180 documentation links K151structures:8single-component STL meshes retain every original triangle under explicit proper rigid unit transforms;2unposed ServoArm/BearingFixture files are retained/omitted without guessed pose. Mechanical source is not full electrical assembly CAD.

A122 includes source-photo separate red panel/pads/brass windows, real empty AAA springs/terminals, three separate tray dividers, source-derived PDFM5recess,12P female and side guides. A014 preserves its true own board/window quad, original battery source quad, originalM5GOglyph alpha and observed white PCB coating appearance without adding backing plastic. PPS visible cans/inductor/chips use own source footprints/individual height estimates; four capacitor face photos are projected to actual circular triangles. A180 original side paper keeps full sourceUV, split only by actual27/26.8mm native planes; full effectiveUV union100% each side. Capacitor print follows actual curved outer triangles+.015mm. No guessed plastic paper support added.

Current source conflicts are explicit: AAA21mmraw table vs22.5drawing and old schematic17/18I2C header text vs current table/tool; A014broad all-Core claim vs exact ProductCompare/blacklist; PPS54mmraw body vs68.5fitted projections; StackChan48mmbase table vs54mmhead/drawing. Host templates/used flags/blacklists are preserved per exact SKU; GPIO/voltage is not inferred from connector color or family. Qwiic3.3V/mechanical requirements are independently archived; GroveB/C is not automatically QwiicI2C, and passive fanout creates no GPIO/address translation.

## Verification and retained negatives

- True Draft2020-12 JSONSchema+FormatChecker passed5KB/5candidates. Project Node knowledge validator passed5new records and existing891registered records. Canonical UTCseconds/source aliases/nested references/public derivative chains checked;302original HTTP source identities verified in current cache.
- Independent offline rebuild compared325declared artifacts+5modelJSON=330files byte-for-byte. Native transformed triangle export error<0.05mm, no source scale.
- Actual createManufacturerModel/Three checked complete geometry and246contacts (150male/60female/12AAA/24Grove), exact object identity/target ancestor against all scene meshes,6supported UNKNOWN and exact inspection reset. Eight same-name other-port/independent-full-instance negatives reject wrong targets. Case-only recolor compared actual source snapshots; labels/boards/parts retain material and pose.
- Effective-alpha19×19 planar label support passed; minimum0.9889196675900277 (rounded small package corners). Eleven projected face patches checked against specific actual source triangles at+.015mm. A180 old flat side placement85/361 is retained as rejected, current sourceUV union100%.
- Derived wire triangle winding was corrected outward; paths/radii and all native source triangles unchanged. Independent straight-axis outward normal test and actual polyline radial-sign checks cover springs/coax/windings/pigtail. Bent/spiral nearest-polyline alignment is not manufacturing-angle certification.
- Personally inspected55complete400pxCPU views+6complete800pxUNKNOWN views against own photos, including original/gold/translucent-purple and declared inspection states. Curated `offline-review.jpg`, `unknown-face.png` and A180`unknown-touch-back.png` are committed per SKU. CPU is qualitative: no browserWebGL/1:1photo fit, guest or physical hardware pass.
- Rejected A180coplanar front decal, inward-derived-wire normal and PPSplane-rim support cases remain with parameters/hashes/curated negatives. Current fixed images are newly rendered and bound to final hashes; no fake old-image rebinding.
- platform-config/input/view suites passed. platform-runtime blocked by missing local `web/wasm/fw/esp32s3_rev0_rom.elf` in restored source/sparse tree; it is not a runtime pass. No runtime behavior modified.

## Reproduce and review

Use `PYTHONPATH=/workspace/scratch/a6cf9d03bf82/runtime/model-deps` in this workspace (actual package versions recorded in final-validation.json). Outside this workspace install the recorded NumPy2.3.5/OpenCV4.12/Pillow13/Trimesh5.2/Shapely2.2/CadQuery2.7/OCP7.8/jsonschema4.26 equivalents. Run heavy tools under `taskset -c 1-8`; Blender4.3.2 usesCPU/threads2/denoisingfalse.

```sh
python tools/rebuild-accessory-batch46.py --output /tmp/batch46-independent
node tools/verify-accessory-batch46.mjs --write
python tools/check-accessory-batch46-surfaces.py --write
python tools/validate-accessory-batch46.py --final --source-cache research/batch46-inputs --write /tmp/batch46-final-check.json
node tools/export-accessory-review.mjs --repo "$PWD" --output /tmp/batch46-scenes --ids m5stack-base-aaa-a122,m5stack-module-gps-m003v21,m5stack-module-pps-m137,m5stack-base-m5go-bottom-a014,m5stack-stackchan-body-a180
python tools/render-accessory-review.py --prepare /tmp/batch46-scenes
blender --background --threads 2 --python tools/render-accessory-batch46-review.py -- --input /tmp/batch46-scenes --output /tmp/batch46-renders --size 400 --samples 8
```

Renderer wrapper pins actual restored common renderer SHA5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279; old041wrapper pin is historical and was not silently reused. Unknown views use `--size 800 --views unknown-face,unknown-touch-back` in a separate output. Re-fetch only when needed via `acquire-accessory-batch46.py --mode all` plus `--mode standards`, then re-prepare new acquisition identity; a refetch is not assumed byte-identical to the frozen source checkpoint.

Private candidates: `research/batch46-entries.json`. Final code/model/plan/knowledge/geometry and curated image hashes: `docs/platform/evidence/accessory-batch46-recovery-stage0/final-artifact-manifest.json`; strict/current raw source audit: `final-validation.json`. Per-SKU assembly, surface, offline and CPU receipts bind current model hash. This lane retains056K026-B/M130 only;051belongs inventory_units and A035-C/D/E ownership remains released.

The integration also retains `tools/requirements-model-batch46.txt`, with the exact eleven versions used for the successful empty-output reconstruction. It records the tested direct dependencies for an isolated environment. The tested NumPy/OpenCV pair was restored with `--no-deps`; do not let a resolver silently replace those versions. Install the normal CadQuery/transitive prerequisites first, then restore this exact direct set as documented by the software receipt. Existing model plans, generator identities and original software receipts are unchanged.

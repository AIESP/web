# M5 accessory source proposal056 — true tail of two

K026-B and M130 are the two remaining SKUs owned by this lane. The five source051 SKUs belong to the other lane; no filler SKU or consumable is counted here. Registration remains in `research/batch56-entries.json`; shared catalog/index are untouched. Both entries are **visual-only** with no guest serial, power conversion, switches, analog isolation, RS485 or connectable cables.

| SKU | Source and modeled scope | Required limitation |
|---|---|---|
| K026-B Base26 Proto v1.1 | Own exact-SKU photos/schematic, unscaled related K026 floor/corner STL, four separately photographed removable panels, own white/gold proto-board appearances and visible drill centers. Two installed brass inserts have only photographed endfaces; hidden barrel/thread unknown. Included HY×2, HT4 mate and 20P header displayed detached in same asset. | First-line partial: included functional RS485-to-TTL board is unmodeled. Montage items are independently scaled; board dimensions/thickness/orthographic view are unavailable. It is not a consumable, populated hub or installed circuit. |
| M130 RS232F | Own female DB9 photos and own linked M130/M131 gross drawing. Four upper/five lower hollow female contacts and bottom-wide D-profile, two 5-position DIP banks plus separate cross/normal slide. Target MORNSUN package face retained; linked family datasheet is not installed vendor CAD. Included HT4 mate displayed detached. | PCB engineering, hidden component/contact heights and fit remain estimated/UNKNOWN; no male M131 netmap or gender inherited. |

Manufacturer search uses complete, untruncated 1002-entry M5_Hardware tree `98f478a296bf1cd28f1adf86e13a711c9ebe02fa`, reused with its actual original URL/UTC/hash from earlier acquisition. No exact full K026-B/M130 CAD exists in that tree. Older K026 STL/STP bytes were actually fetched at `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`; their blob IDs are unchanged in the current tree. The STL has only floor and four pillars, not four side panels or target PCB. Its connected mesh remains rigid, unscaled and unedited.

Official K026-B table is 54×54×28 mm; prose says 26 mm excluding header. Related CAD rim Z26/pegs Z27 and own side photograph show a longer complete header projection. Independent complete-height photo estimate is 34.05±2 mm; the estimated actual modeled body is 54×54×32.515 mm, within that broad photo bound. It is not forced to the 28 mm table. M130 own drawing body is 54×63.23×19.7 mm in the chosen axes, while its raw table is 63×54×19.7. Manufacturer/body scope is separate from the calculated detached-resource inspection layout: approximately 84.92×70.27×32.515 mm and 84.935×63.234×19.7 mm respectively. Complete Three Box3 and body-only Box3 are independently checked.

The original source-only assessment called linked photo11 “inside”; the current corrective note identifies it as the underside of the loose mechanical DIN rail clip. Its springs are mounting hardware, not battery contacts. No battery feature/spring geometry was added. Original HTTP receipts remain unchanged.

Exact compatibility records are retained, including controller templates/status/blacklists. K026-B is absent from the official base/module tool and does not inherit K026 approval. M130 retains the K135 blacklist and exact switch/host constraints. Schematic bus numbering differs from current pin tables/tool; physical local pin1 remains uncertified. DC35135 versus DC5521 and HPWR versus regulated BUS5 are separate. Custom Grove sites are user-wired/unpopulated, shared M-Bus does not create new UART/GPIO, and RS232 is not TTL or Qwiic I2C. Cross-brand I2C requires confirmed protocol, pin order, rail/logic levels, addresses, pullups and an appropriate adapter. Thirteen connector reference anchors retain estimated mouth/tip centers and outward normals, all with `allowConnections:false` and unknown physical pin1/fit. No MCU/factory executable is invented for these accessories; official M130 host Arduino/UIFlow links remain reference sources.

## Checks and retained negative results

- Strict Draft2020-12 + FormatChecker for both knowledge/candidates; original HTTP identity/public derivative/source refs: 76 references, 57 unique URL/SHA identities. UTC seconds retained. Existing 891 knowledge records pass Node validation; actual loader directly validates the two new KB records.
- Actual public `createManufacturerModel`: 145 nearest-contact rays across **all** scene meshes (67 K026-B, 78 M130), nine female deep cavities, three wrong-target negatives including same-name foreign instances, zero controls/connectable cables, shell-only recolors, and exact reset. No generic pin-name match or target-port-only filtering.
- Two detached-resource layouts originally blocked other mouth rays. The exact wrong first-hit identity is retained; corrected resource poses are rechecked without filtering the obstructing objects. An oblique elevated inductor face was initially misprojected as PCB footprint; that negative is retained with the corrected bounded placement.
- The earlier 19×19 ≥98.89% surface check was insufficient. All-texel inspection found alpha255 package-corner pixels beyond five rounded/chord cap faces: maximum center overflow 0.063681 mm, nearest physical face distance 0.066748 mm, texel-corner overflow 0.073212 mm. These were not paper bridges. Current deterministic alpha uses the **actual exported float32 cap triangles**, preserves complete original source quad/UV/label size, and changes only local boundary opacity. No backing, global shrink or lowered criterion was used.
- Final eight labels: **1,380,052 nonzero-alpha texels**, with all four clamped texel corners checked; unsupported centers/corners and maximum planar overflow are zero. Maximum normal offset is 0.04000019 mm for the author UNKNOWN annotation; package faces use 0.02 mm and the side paper 0.015 mm. Two UNKNOWN markers and the side paper already had zero overflow. Five previous alpha files are retained under `negative-alpha-inputs`; the negative is independently reproducible against the unchanged current binary geometry/UV.
- Four actual PCB photo-carrier surfaces follow existing outer triangles, not internal walls. Source glyphs stay photograph-derived. Two whole 800px UNKNOWN views and 26 complete 400px CPU views cover original, gold, translucent purple, inspection and both connector ends; six actual source photographs accompany the contact sheets. These are qualitative CPU checks, not browser/GPU or calibrated 1:1/hardware/guest acceptance.
- Independent offline reconstruction compares every declared asset and model JSON byte-for-byte: 37+43 assets, plus two model JSON files = **82 files**. Exact code/source/model/plan/geometry/curated image hashes are bound in final receipts.

## Reproduction

Use the numerical dependencies recorded by `validate-accessory-batch56.py` (NumPy2.3.5, OpenCV4.12, Pillow13, Trimesh5.2, Shapely2.2, jsonschema4.26, CadQuery2.7/OCP7.8.1.1). Current shared installation is supplied through caller `PYTHONPATH`; no private environment path is embedded in tools. Heavy commands are bound to CPUs1–8.

```sh
PYTHONPATH="$MODEL_DEPS" taskset -c 1-8 python tools/rebuild-accessory-batch56.py --output /tmp/tail056-independent
node tools/verify-accessory-batch56.mjs --write
PYTHONPATH="$MODEL_DEPS" taskset -c 1-8 python tools/check-accessory-batch56-surfaces.py --write
PYTHONPATH="$MODEL_DEPS" taskset -c 1-8 python tools/analyze-accessory-batch56-alpha.py --require-perfect --write /tmp/tail056-alpha.json
PYTHONPATH="$MODEL_DEPS" taskset -c 1-8 python tools/analyze-accessory-batch56-alpha.py --baseline-alpha-dir docs/platform/evidence/accessory-batch56-source-stage/negative-alpha-inputs --write /tmp/tail056-negative-alpha.json
PYTHONPATH="$MODEL_DEPS" taskset -c 1-8 python tools/measure-accessory-batch56-seats.py
PYTHONPATH="$MODEL_DEPS" python tools/validate-accessory-batch56.py --final --source-cache "$RAW_SOURCE_CACHE"
```

The source-identity audit takes caller raw source cache; the complete geometry rebuild uses only retained, hash-verified Git assets and no network. To reacquire sources, `acquire-accessory-batch56.py` preserves failed attempts and supports caller `--pinned-tree-file`/`--pinned-tree-receipt` for explicit verified immutable reuse, with original timestamps.

Actual Three CPU export and view generation:

```sh
node tools/export-accessory-review.mjs --repo . --output /tmp/tail056-review/scenes --ids m5stack-base26-proto-k026b,m5stack-module-rs232f-m130
PYTHONPATH="$MODEL_DEPS" python tools/render-accessory-review.py --prepare /tmp/tail056-review/scenes
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-batch56-review.py -- --input /tmp/tail056-review/scenes --output /tmp/tail056-review/renders --size 400 --samples 12
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-batch56-review.py -- --input /tmp/tail056-review/scenes --output /tmp/tail056-review/unknown --size 800 --samples 12 --views unknown-face
PYTHONPATH="$MODEL_DEPS" python tools/contact-sheet-accessory-batch56.py --scenes /tmp/tail056-review/scenes --renders /tmp/tail056-review/renders --output /tmp/tail056-review/sheets
```

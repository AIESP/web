# Fresh original049 reconstruction

Source first: `python tools/accessory-batch49/acquire-official-sources.py --cache /tmp/source49 --only M135`. It requires the adjacent shop-products.json and exact SKU mapping in the script. Raw originals/receipts remain caller-owned; the display asset retains only hash-checked geometry/texture references and structured technical facts.

The current official M5_Hardware tree is pinned to 98f478a296bf1cd28f1adf86e13a711c9ebe02fa. Generic Module_Type_A/B native boards were read with original mm units, all solids/open shells/faces inspected, but are reference only, not target PCB or production geometry. The first M135 checkpoint is source only; no previous model/CPU artifact survived and no old acceptance is inherited.

M135 supplied 1m active GPS/BD antenna is a functional resource with missing body dimensions and will be explicitly unmodeled/partial. Its installed feeder is part of the visible assembly. No physical stack fit, guest route, RF performance or automatically connected cable is accepted.

## M135 complete single-SKU checkpoint

Do not count this as a five-SKU delivery or a full included-kit model. Included1×1m activeGPS/BD antenna body is unmodeled/partial; installed feeder is a separate visible resource. No guest route or physicalstackfit is implemented.

Authoring/rebuild (from repository root):

```
PYTHONPATH=/workspace/scratch/a6cf9d03bf82/runtime/frozen-model-deps python tools/accessory-batch49/retain-source-packet.py --cache CALLER_SOURCE_CACHE --sku M135
PYTHONPATH=/workspace/scratch/a6cf9d03bf82/runtime/frozen-model-deps python tools/accessory-batch49/register-m135.py
PYTHONPATH=/workspace/scratch/a6cf9d03bf82/runtime/frozen-model-deps OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 taskset -c 1-8 python tools/prepare-accessory-batch49.py --only M135 --build
node tools/verify-accessory-batch49.mjs --ids m5stack-module-gnss-m135 --write CALLER_EVIDENCE
node tools/verify-accessory-batch49-object3d.mjs --ids m5stack-module-gnss-m135 --write CALLER_EVIDENCE/whole-object3d.json
node tools/export-accessory-review.mjs --repo . --output CALLER_SCENES --ids m5stack-module-gnss-m135
PYTHONPATH=/workspace/scratch/a6cf9d03bf82/runtime/frozen-model-deps python tools/render-accessory-review.py --prepare CALLER_SCENES
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-batch49-extra.py -- --input CALLER_SCENES --output CALLER_RENDERS --ids m5stack-module-gnss-m135 --size 400 --samples 8
PYTHONPATH=/workspace/scratch/a6cf9d03bf82/runtime/frozen-model-deps python tools/verify-accessory-batch49-photo-frame.py --scenes CALLER_SCENES --output CALLER_EVIDENCE/source-frame
PYTHONPATH=/workspace/scratch/a6cf9d03bf82/runtime/frozen-model-deps OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 taskset -c 1-8 python tools/check-accessory-batch49-surfaces.py --scenes CALLER_SCENES --output CALLER_EVIDENCE/whole-surfaces.json
PYTHONPATH=/workspace/scratch/a6cf9d03bf82/runtime/frozen-model-deps python tools/verify-accessory-batch49-packet.py --entries research/batch49-entries.json --write CALLER_EVIDENCE/packet-check.json
PYTHONPATH=/workspace/scratch/a6cf9d03bf82/runtime/frozen-model-deps OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 taskset -c 1-8 python tools/rebuild-accessory-plans.py m5stack-module-gnss-m135 --output CALLER_REBUILT
PYTHONPATH=/workspace/scratch/a6cf9d03bf82/runtime/frozen-model-deps python tools/verify-accessory-batch49-offline.py --entries research/batch49-entries.json --rebuilt CALLER_REBUILT --write CALLER_EVIDENCE/offline-byte-check.json
```

Use nonoverlapping caller output directories. Heavy tasks use at most two cumulative CPU threads; do not overlap two-thread Blender with another heavy job. Frozen dependencies are external runtime state; paths are command examples, not model dependencies.

The source-plane upper30 contacts measure18.842878mm, versus selected19.05; lower29 usable gold marks measure19.488971mm, versus selected19.5. ±0.8mm display uncertainty, depth and parallax unknown. Rejected20.9/21.6 pose comparisons are independent source negatives. NEO QR/u-blox source landmarks verify actual UV/world orientation; reconstructed wrongRxπ fails by9.76/13.20mm, current0.277/0.159mm. These are source-plane display checks, not physical camera or mechanical fit.

Curated evidence preserves fresh12CPU views, raw-pixel source-crop negatives, a wrong frame-cut negative with original model/plan bytes, complete canonical actualThree render-input gzip, full-world support/opening/UNKNOWN and independent live second-instance occlusion checks. The initial accidental case cut of the board-only STAMP opening is rejected; corrected case crossbar follows own source photos. No previous lost model/CPU byte or hash is reused. Canonical render payload normalization replaces only the exact repository prefix with `$REPO/`, retaining every vertex/UV/world matrix/material/source hash.

## Public source-image privacy correction

Official u-blox PCN UBXDOC-304424225-19841 classifies the old printed label's serial fields2a+2b independently from type/date and2D tracing code. This is a vendor example part serial, not personal identity.48 OpenCV4.12 QR rotations/scales/threshold attempts produced0decoded payloads; the barcode contents remain unknown. The source acquirer fetches the publicPCN to caller-private cache for this classification.

Public M135 photo0(two magnified insets),photo1 andphoto8 use minimum opaque polygons. Original bytes stay only in caller-private cache, never copied by the current retain command. Source facts keep the original URL/time/SHA and distinguish public image SHA; source-id is not forged into a fictitious second network acquisition. `source-inputs.json.publicImageDerivations` and `photoCalibration.publicImageDerivations` record exact raw→safe hashes/polygons/fill, unchanged-outside-mask assertions, and protected visible PN/date pixel hashes. The partial right inset has zero visible date pixels, explicitly not evidence of a visible date. Public files, texture crops, reference images, CPU views and contact sheet use safe pixels only. The ordinary frozen-plan offline rebuild uses safe immutable inputs and never needs private originals.

All12 current CPU views are fresh because actual full-scene texture inputs changed; geometry remains byte-identical to the corrected body. No old raw CPU image is carried as current validation. Historical wrongframe frontview is safe (backpackage opaque from front); retained negative model/plan gz contain metadata/coordinates/hashes, no source-image bytes.

M135 authoring is frozen under `tools/prepare-accessory-m135-v1.py`, `geometry-m135-v1.py`, `register-m135-v1.py`, and `privacy-m135-v1.py`. The generic dispatch can grow for sibling SKUs without editing these bytes. Exact code hashes are in `reproducer-code-receipt.json`; future geometry/privacy changes require a new version, not silent edits to this accepted producer. The generic offline builder/loader/render bytes are also pinned there.

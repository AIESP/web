# Two existing functional-item scope gaps

U079 and U190 now put their missing included functional components first in the knowledge summary, first model/recipe limitation and structured `completeness`. This is **2 reviewed existing targets / 0 new targets / 0 geometry changes**, with candidate catalog text updates for owner integration. Shared catalogs and knowledge index are not edited.

| Target | Modeled exterior | Included functional gap |
|---|---|---|
|U079 JoyC|Body and empty battery holder from existing photo5|One700mAh cell, officially labeled16340/18350; exact supplied format/chemistry/dimensions/fit unresolved|
|U190 GPS SMA|Unit body/SMA projection and38×36×13mm antenna head/local grommet|Fixed1m antenna coax and antenna-end SMA mating plug unmodeled/unmated; not a complete active-antenna assembly|

Fresh real acquisition receipts and sanitized complete product articles accompany the scope review. Current U079 official docs and shop both list the same dual designation, `16340/18350 Battery (700mAh)`. This is an unresolved choice of actual physical supplied cell, rather than evidence that the two designations share dimensions or are interchangeable. No single size, chemistry, rail, charge path or cell fit is guessed. No M5StickC is included in thisSKU. The cell is an included functional component, not a consumable exclusion.

Current U190 docs explicitly include an active external antenna and specify1m length with38×36×13mm head size. Existing head geometry and local grommet do not represent the entire fixed RF assembly. The ordinary20cm Grove connection lead is a separate scope item and does not erase the missing fixed RF coax/endplug. No RF supply/mating, GNSS guest route or electrical validation is inferred.

The metadata overlay preserves every existing geometry/source/texture artifact byte-for-byte, controls, dimensions, anchors and original behavior `model.id/status`. Its offline entry point explicitly rebuilds the **metadata overlay from retained buffers**, rather than pretending to retessellate CAD. Original model/recipe and all prior per-product CPU/source/verification evidence are retained under `partial-scope-overlay/baseline-*`; published old packet files/diffs are not rewritten. U079's original model hashes its recipe as an artifact; the old recipe is retained separately while the current recipe hash updates normally. The source timestamps and original KB source-prefix objects are not normalized away or replaced. Current assembly receipts bind the actual current Three bounds; the U190 cavity wrapper explicitly executes0newrays and retains its original receipt/model hash through the proven geometry-equivalence chain. It is not a new pin1 or cavity test.

Both KBs and the two candidate updates pass actual Draft2020-12 + FormatChecker + Registry with0 errors. Twenty-eight old non-metadata artifacts remain exact (15U079/13U190);40 complete metadata-overlay files (22/18) reproduce with identical filenames/every byte. Actual old/current manufacturer Three objects compare56/34 meshes in original, gold, purple, inspection and reset states: every vertex/normal/UV/index, worldmatrix, material/color/map parameter, control and connector matches. This does not establish physical pin1 or routing compatibility.

Six **new** CPU views (three per model) are rendered at640px/6samples/2threads/CPU1–8 from the current model identities and reviewed for the preserved empty holder/head-only scene and UNKNOWN inspection. They are separate from the retained old allview receipts. No old render is relabeled as a new acceptance. There is no browser/GPU, aligned1:1fit, electrical, cell-fit, antenna-mating, guest or hardware acceptance claim.

```sh
python tools/rebuild-m5-partial-scope-gaps.py all --output web/platform/assets
node tools/verify-m5-partial-scope-gaps.mjs
python tools/check-m5-partial-scope-gaps.py
node tools/export-accessory-review.mjs --repo . --output <scenes> --ids m5stack-joyc-u079,m5stack-unit-gps-sma-u190
python tools/render-accessory-review.py --prepare <scenes>
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-review.py -- --input <scenes> --output <renders> --size 640 --samples 6 --views original-front,original-back,expanded-back
python tools/curate-m5-partial-scope-gaps.py --scenes <scenes> --renders <renders>
```

Official article/photo copyrights remain with M5Stack; no new open-document/photo license or hardware geometry license is invented. Overlay generation uses standard Python3.12.14 only. Self-contained validation/curation pins are in `tools/requirements-metadata-partial-scope.txt`. Strict validation uses jsonschema4.26.0/referencing0.37.0, image curation Pillow13.0.0; renderer Blender4.3.2. No old geometry builder is modified. Current schema hash, artifact hashes and full offline byte receipts are in `docs/platform/evidence/m5-partial-scope-gaps/`; candidate text updates are `docs/platform/research/m5-partial-scope-gap-updates.json`.

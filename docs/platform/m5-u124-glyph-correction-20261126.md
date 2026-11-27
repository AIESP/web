# U124 back-print correction — 2026-11-26

U124's SCL text was genuinely clipped. The previous17.6×4.8mm paper plane extended outside the native16.2×4.2mm recess, so the opaque outer shell hid part of the S. Its source crop ended atY306 while S/C ink continues toY307. The defect was not merely low-resolution rendering.

Only the back paper's source crop, carrier, UV and alpha change. The full source paper quad is now `(254,240) (534,239) (535,313) (254,315)`. A16×4mm carrier lies atX±8/Y5–9/Z0.184 within the independently measured native recess X±8.1/Y4.9–9.1/Z0.2. The0.016mm offset prevents flicker. The0.1mm paper-corner estimate preserves glyph margins; physical paper dimensions remain approximate±0.3mm. The photograph is not squeezed into the whole product, and no glyph is regenerated.

The current native shell0/1, front print and back-head binary segments are byte-identical to packet33's original. PCB/Grove derived definitions and all connector anchors are unchanged. Other four packet33 models, knowledge and CPU assets are untouched.

An independent original-JPEG threshold/connected-component mask finds130 S,125 C and83 L source ink pixels. Their integer pixel centers use OpenCV's source-coordinate convention. The actual complete Three assembly, default FrontSide, nearest visible hit, coplanar paper/photo tie, UV and decoded retained WebP RGBA are checked. Baseline passes66/130 S,120/125 C and83/83 L; corrected passes338/338. The negative model, geometry, texture, original CPU contact/receipt and per-pixel failures remain under `glyph-fix/`. Actual native backing rays confirmZ0.2 behind every accepted glyph pixel.

Five affected U124 views were rendered anew at640px/six samples with Blender4.3.2/Cycles CPU: original back, inspection back, gold back, purple back and a camera-only glyph closeup. Complete scene geometry remains present. Historical front/side images are retained as prior evidence, not relabeled as new rendering. There is no browser/GPU or whole-model1:1 optical/mating/electrical/hardware claim.

The U124-only rebuild wrapper sorts its artifact manifest and refuses unpinned numerical/geometry versions. Empty-output/network-free rebuild reproduces all15 filenames and every byte. The unchanged packet33 base builder remains byte-pinned. `requirements-model-batch33.txt` is now self-contained at the versions actually used by this lane; actual Python3.12.14/NumPy2.3.5/OpenCV4.12.0.88/Pillow13/SciPy1.17.0/Trimesh5.2/NetworkX3.4.2/Shapely2.2/GEOS3.14.1 metadata is retained in `m5-accessory-batch33/software.json`. No packages were upgraded. Other four models retain their earlier receipts.

True Python Draft202012Validator+FormatChecker+Registry passes the new U124 knowledge against a schema byte-identical to current main; exact-case source references also pass. The25 earlier records in packets33/38/43/48/53 passed the same current-main schema and format check, with their original commits and schema commit recorded. This does not widen the schema or erase source data.

```sh
PYTHONPATH=<packet-dependencies> taskset -c 1-8 python tools/rebuild-m5-u124-glyph.py --output <empty-output>
PYTHONPATH=<packet-dependencies> python tools/prepare-m5-u124-glyph.py
node tools/verify-m5-u124-glyph.mjs
node tools/verify-m5-u124-assembly.mjs --write
node tools/export-accessory-review.mjs --repo <checkout> --output <scenes> --ids m5stack-unit-id-u124
python tools/render-accessory-review.py --prepare <scenes>
taskset -c 1-8 blender --background --threads 2 --python tools/render-m5-u124-glyph.py -- --input <scenes> --output <renders> --size 640 --samples 6 --views original-back,expanded-back,gold-back,purple-back,glyph-back
PYTHONPATH=<packet-dependencies> taskset -c 1-8 python tools/finalize-m5-u124-glyph.py --renders <renders>
```

Final `model.json` SHA-256: `960e3cb86ba80441153a4c11fbc93c62bfb4ba0448d0f7efa935a498ccbbfea5`.

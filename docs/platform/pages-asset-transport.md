# Pages asset transport

The source and manufacturer repositories retain their original model descriptors, geometry, photographs, textures, rights and source receipts. `tools/stage-platform-pages.mjs` creates a separate public tree. Its existing geometry packing preserves every decoded vertex byte; the reference-photo transport described here preserves every photograph byte.

During staging, byte-identical files declared by `model.referencePhotos` may share one published copy. Only published `referencePhotos[index].file` values change. The chosen copy stays inside `platform/assets`, and relative URLs continue to resolve from each model descriptor. Geometry, textures, photograph order and every other reference field, including source IDs, hashes, views, rights and uncertainty, remain unchanged. No image conversion, resizing, CDN, symlink or hardlink is used.

Loader dependencies, catalog image targets, literal local image links in public HTML/JS/CSS and retained Markdown/SVG, and the existing legacy review-image folders retain their original paths. Same filenames with different bytes never merge. A SHA-256 group is also compared byte for byte before any duplicate is removed. Existing source-archive exclusions and internal-fixture exclusions remain in force.

The published `platform/assets/reference-photo-transport.json` records `format: "pages-reference-photo-transport"`, `schemaVersion: 1` and a `references` array. Each alias contains:

- `model`: the model descriptor path relative to `platform/assets`.
- `referenceIndex`: the original reference-array index.
- `sourceFile`: the original model-relative filename.
- `publishedFile`: the new model-relative filename.
- `sha256` and `bytes`: the exact original and published image content.

Each rewritten published descriptor adds `referencePhotoTransport`, containing the format/version, its relative map filename and the SHA-256 of the complete map. Source descriptors have no publication marker. Unchanged descriptors receive no marker. The staging receipt reports omitted photograph files/bytes separately from the map's own size.

`fingerprintAsset` hashes the final model descriptor, which binds its new reference URLs and the transport-map digest. Staging rebuilds the published adaptation audit after reference transport, geometry packing and module cache stamping. Source-tree fingerprints and reviews remain distinct from published-tree bindings; transport does not confer an appearance, fit, pin, firmware or hardware acceptance result.

Run `node tools/check-staged-model-assets.mjs <source-web> <published-web> [receipt.json]` to verify offline equivalence. It resolves original references, including existing explicit family-photo fallbacks, compares every published reference byte, validates every alias receipt and map binding, rejects orphan or duplicate map entries, and compares all other model metadata and provenance. Decoded geometry and loader texture bytes must remain identical. Relative paths are clamped to the local asset root; encoded paths, external URLs, traversal outside that root, symlinks and published hardlinks are rejected. The result explicitly reports validated transport changes rather than claiming descriptor bytes are identical.

Focused fixtures are `tools/platform-pages-stage-test.mjs` and `tools/platform-reference-photo-transport-test.mjs`. They cover public binding rebuilds, source immutability, duplicate savings, complete reference retention, different-image isolation, protected paths, byte/provenance/map tampering and path/link rejection.

Binary comparisons use `Buffer.equals` and report only lengths and SHA-256 on failure. They still compare every byte; they do not ask Node to format a large byte-array diff. A macOS arm64 probe under Node 24.22.3 measured about 8.43 GB peak RSS for a mismatching 31,744-byte Buffer assertion. That reproduces a concrete failure-reporting problem; it is not a Linux memory measurement or proof of why GitHub shut down a runner. Negative fixtures use bounded input sizes and require a normal validation exit, short diagnostics and rejection of both changed-length and same-length photograph corruption; a killed or timed-out child is a test failure.

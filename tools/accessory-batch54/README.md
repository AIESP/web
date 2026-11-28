# Five exact module/base reconstruction inputs

`specifications.json` contains explicit draft dimensions, geometry and electrical
boundaries for M125, M013-V11, K012-B-V12, M145 and M128. It is not an acquisition
receipt or final geometric acceptance. Validate it against newly acquired exact
SKU sources before preparing a public model.

The two-command pipeline is complete but deliberately requires the photographs
and reviewed per-SKU registrations. It fails if originals, hashes, visible
details or LAN adapter measurements are missing. It never invents source URLs,
timestamps, photo corners or an interchangeable supplier reference.

```sh
python tools/fetch-accessory-batch54.py --output "$SOURCE_CACHE" --extra-source tools/accessory-batch54/extra-sources.json
python tools/prepare-accessory-batch54.py --sources "$SOURCE_CACHE" --registration "$REGISTRATION" --candidates "$CANDIDATES" --build
```

`--extra-source` on the fetcher accepts a JSON map from exact SKU to reviewed
official links `{id,url,file,kind,title}`. Use it for original manufacturer STEP,
component dimension PDFs or internal source files. Binary firmware is excluded.
The fixed hardware tree is complete but substring paths are only candidates:
inspect exact folders, documentation links and embedded footprints before
recording a bounded no-CAD result. M128 ZWEE production photographs, Neutrik BOM
references and NC3FAH/FAH1 variants remain distinct evidence scopes.

The registration JSON is keyed by exact SKU and has these fields:

- `reviewed: true` after source comparison and `cadReview` describing the bounded
  native investigation, exact source references, variant and missing facts.
- `front` and optional `back`: `{photo,sourceSha256,quadPx,boundsMm,excludeMm}`.
  Four source corners are in image TL/TR/BR/BL order. Bounds are local board mm;
  back uses the explicitly mirrored world-X frame. Exclusions are
  `{kind: "rect",bounds:[x0,y0,x1,y1]}` or
  `{kind: "circle",center:[x,y],radius:r}`. Mask raised parts, holes and the
  generated UNKNOWN strip. Preserve the actual unmodified source image.
- `raisedFaces`: original package/FPC/film pixels with exact source hash, own
  `quadPx`, `sizeMm`, `centerMm`, `rotation`, stable `id` and source `photo`.
  A raised source image may not be projected onto a board plane.
- `solids`: source-reviewed parametric shape records with stable semantic names,
  material, `sourceIds`, method/uncertainty notes. Required fan wire/seat/controller
  and QR DIP/slide/buzzer/supply packages are checked explicitly.
- `caseCuts`: newly reviewed case-only aperture shapes; do not cut official CAD
  or tune holes merely to pass a ray. `papers` are separate physical source paper
  quads with size, position and rotation; Fan requires its original hub label.
- For K012-B-V12, `adapters.rs485` and `adapters.rs232` each specify independent
  `outlineMm`, nine `holesMm`, `inputPadCount:4`, `sidePadCount:5`, source photo5
  `sourceQuadPx`, `sourceRectifiedBoundsMm`, and component size/center/height.
  Derive the board frame from its own2.54mm pads, not the main board44mm scale.

The builder freezes originals/receipts, separate main/adapter parts, source UVs,
PCB UNKNOWN, omitted functional resources and no mating anchors. LAN/DMX full
layout bounds are authoring placeholders until actualThree
`verify-accessory-batch54.mjs --freeze-layout`, followed by reconstruction and
strict validation. Primary bounds are checked independently. No full-kit,
transport, firmware, hardware, optical alignment or GPU claim follows from a
successful build. Use the packet/schema, every-file offline, actualThree,
whole-object/foreign-occluder, UV/alpha support and new CPU inspection checks.

The committed `registrations.json` freezes exact fresh photo SHA identities, own
image coordinates, physical face placements and uncertainty. Acquisition aliases
keep the shop gallery distinct from documentation images. Fan internal source is
pinned, licensed and retained as text only; no firmware binary is mirrored or run.

`capture-review-inputs.py` documents and freezes the complete actual Three input
normalization. Final review contacts are under the evidence `final/` directory;
intermediate first-two receipts remain separately identifiable by their old model
hashes. A strict schema or named support pass alone is insufficient: QR optical
centers and both UNKNOWN faces also need full-scene first-visibility checks.


M-Bus source register correction: `measure-mbus-columns.py` remeasures native
silver/well pixels against each SKU's frozen four-hole reference plane. It does
not accept model coordinates as source observations. Five top grids retain
19.05mm; three lower seats reject the old21.6mm and use own-source visible poses
with explicit estimated relative PCB heights. `check-mbus-source-pose.py` checks
the complete actual export against this independent report and seating
continuity. `verify-mbus-identity.py` proves unchanged31 upper objects for each
changed SKU and complete LAN/DMX payload identity. See
`docs/platform/research/accessory-batch54-mbus-pose-review.md` for quantitative
source coordinates, parallax limits, retained failures and new42/reused33 CPU
view separation. Neither plane fitting nor nominal2.54mm pitch approves physical
stacking; all anchors remain disabled.

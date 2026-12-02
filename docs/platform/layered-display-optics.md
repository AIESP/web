# Source-bound optical display layers

Native manufacturer parts may opt into `opticalLayer`. Unspecified parts retain their current rendering, geometry, UVs and input behavior. Names, product IDs and `role: glass` never opt in.

```json
{
  "opticalLayer": {
    "kind": "transmissive-cover",
    "sourceIds": ["same-sku-photo", "manufacturer-cad"],
    "notes": "Qualitative clear cover; exact transmission unknown. Alpha is an estimated presentation setting.",
    "rendering": {"opacity": 0.08, "basis": "visual-estimate"}
  }
}
```

`kind` is `transmissive-cover`, `opaque` or `unknown`. All declarations require 1–32 unique `sourceIds` registered in `metadata.provenance.sources` and nonblank `notes` of at most 2000 characters. Extra fields are rejected. Only a transmissive cover accepts `rendering`; its opacity must be finite and strictly between 0 and 1, with `basis: visual-estimate`. It is a visual estimate, not a measured optical coefficient. CAD dimensions alone do not establish transparency. Unknown source facts must remain unknown.

The native factory stores the validated declaration on the mesh, uses its nonzero alpha for the cover, and disables depth writes for that alpha blend. All source triangles, positions, normals, physical depth and independent opaque photo/printed surfaces remain. Explicit optical layers are excluded from shell appearance customization. Do not shrink or move an internal AA to match an exterior window: retain the full framebuffer UV mapping and let the real intervening mask cover pixels.

`traceDisplayOpticalPath(raycaster, root, actualTargetMesh)` is a separate finite-ray observation API. It reports the actual sorted intersections, including the target and intersections behind it. Each record retains the mesh reference, part name, distance, point, UV, source IDs, classification and whether it precedes the target. JSON evidence can omit the mesh reference. `status` is:

- `transmitted`: the actual target was intersected, with only declared transmissive covers or existing decoded opaque-alpha cutout holes before it;
- `blocked`: an opaque surface precedes the actual target;
- `unknown`: the target was not reached, an intermediate layer is unknown, declared rendering no longer matches, a surface was hidden, opacity is zero, or the 4096-intersection reporting bound was exceeded.

The query records cover hits; it does not remove or skip their geometry. It uses the renderer's existing alpha-test predicate only for opacity-1 cutouts. A declared cover must still have nonzero alpha blending, no depth writes and no alpha-test disappearance. No physical attenuation, refraction, thickness or measured transmission is computed. In particular, a simplified CAD envelope overlapping the LCD is still a mechanical/source limitation.

`pickVisibleSurface`, port visibility rays and all input routing remain unchanged. A transparent physical cover can remain their first hit. This API grants no connector, touch, firmware, profile or router capability. Registration of an exterior touch contact surface into the complete AA coordinate frame is not implemented here. Products without implemented runtime touch remain unsupported even when their internal screen can be seen.

Tests must preserve opaque/unknown negatives, source byte identity, real printed-window clipping, full-AA UVs, rigid/inspection transforms and appearance isolation. Verify actual GPU pixels as well as ray classifications. Exact triangle-edge ray misses remain conservative unknown; do not widen epsilon to manufacture a target hit. Camera near-plane/depth precision and existing polygon offset can affect raster ordering; record the real camera parameters. This capability is not a mechanical assembly or optical calibration certificate.

An explicit `kind: opaque` source declaration cannot coexist with `part.material.opacity` other than 1. The factory rejects that conflict before material creation. Existing strict native material keys remain unchanged: `transparent` and `transmission` are not accepted metadata keys, even when their supplied values would be false/zero. If a loaded opaque material is subsequently changed to non-1 alpha, transparent rendering, nonzero transmission or disabled depth writes, the optical query reports `unknown / opaque-rendering-mismatch`. It does not change physical picking or silently rewrite the material.

A finite observation ray requires finite origin and direction components, a nonzero unit direction, valid finite near/far and finite calculated near/far endpoints. Direction length must be within `1e-10` of 1 to accommodate normalized floating-point vectors; this is input validation, not an intersection epsilon. The query never normalizes or repairs caller rays. Invalid inputs are rejected before world-matrix updates or any Three intersection call, rather than interpreting NaN-contaminated intersections as an opaque hit.

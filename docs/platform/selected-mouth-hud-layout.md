# Selected physical port and idle hint layout

The page may move its existing idle hint to avoid the selected source-backed physical port. Text, ARIA, controls, model state, source normals, camera navigation and graph links remain unchanged. The normal CSS location is restored when no supported footprint is selected, in 2D, or after changing products.

`createSceneView` optionally emits `onSourcePortProjection` before laying out assembly labels. The projection is read from current carrier matrices and the actual camera. Anchor-only ports require an explicit nondegenerate `mouthViewSamplesMm` polygon envelope. A `connector-visual` instead uses the eight corners of its visible child-mesh bounding box: a conservative visual connector envelope, not a measured opening or insertion clearance. Camera-core visibility samples keep their existing meaning and values. Missing, legacy or unprojectable footprints return `point-only` with no rectangle. No whole-board surface is inferred.

The rectangle uses CSS viewport pixels. An outward integer-pixel envelope plus one pixel guards rasterization at its boundary; this does not move source samples or alter ray tolerances. The page planner preserves the hint size and a stable unshifted CSS baseline, prefers its original location, and searches a bounded set of obstacle edges for an eight-pixel gap. It keeps the existing label/HUD eight-pixel planner and refreshes after servo and inspection updates.

Only the page hint is translated. Static page header and caption remain obstacles. If the viewport cannot accommodate the hint, physical envelope and gap together, the visible hint carries `data-mouth-hud-layout="uncleared"`. This is a layout status, not a claim that the physical port is ray-visible or usable. A port outside the viewport also cannot be marked clear.

The optional callback does nothing for existing callers. `refreshOverlayLayout` schedules a redraw for page-owned text/size changes. The controller observes text, hidden state and size; it does not observe its own translation. It removes only its own CSS properties on disposal.

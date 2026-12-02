# Observation ID to model anchor mapping

A product `displayPorts` entry can declare `modelAnchorId`, `modelAnchorType` and `sourceIds` while retaining an independent observation `id`. The manufacturer factory registers this visual relation separately from its strict electrical-interface aliases.

The relation is a WeakMap reference to the existing source object. No anchor or geometry is copied, renamed or reparented; the target's user data, connector registry and permissions are unchanged. Preview position, normal and source samples come from that exact object and follow its carrier, inspection and servo transforms. These rows remain `displayOnly` and outside `node.ports`, pairing and execution routes.

Without an explicit mapping, existing exact-ID lookup is preserved. A valid explicit mapping resolves to its original source-backed target. An invalid explicit mapping resolves to `null`: it cannot accidentally fall back to a different same-named physical anchor. Missing targets/source evidence, type mismatch, conflicting existing IDs, invalid frames or detached targets remain unknown. Every actual product interface ID, including hidden legacy/internal entries, has precedence over an observation declaration.

Existing source-anchor and electrical-interface alias validation remain strict. Observation mapping does not repair malformed source metadata, invent a normal or add connection authority. Current position-only source semantics are retained without inventing a normal.

Tests include independent observation IDs, real object identity and unchanged targets/geometry/registries, inspection/entity transforms/reset, reserved real IDs, bad exact-ID coincidence, malformed sources/frames, detached targets, pairing rejection and legacy behavior. A separate ordinary U202 workbench fixture uses the fixed source-only RF metadata proposal; it is not complete U202 model or mechanical acceptance and does not run guest firmware.

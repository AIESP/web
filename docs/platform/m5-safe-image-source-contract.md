# Explicit safe-image archives

`tools/verify-accessory-packet.py` retains the original acquisition URL, timestamp,
byte count and SHA. A public image changed for privacy has its own retained-input
`derivationId`, filename, byte count and SHA; it cannot impersonate that original.
Unmarked retained inputs and local knowledge assets still require the original
source's exact bytes. Multiple original source IDs may share one identical file.

The safe-image exception requires the complete `publicImageDerivations` record to
match in the hash-bound `source-inputs.json` and the model plan's photo calibration.
It checks the original identity, explicit opaque masks, zero declared changes
outside them, unchanged protected technical-region hashes, and the classification's
source references. Both the original public filename and the original bytes under
any other filename are rejected. Local assets identify the derivative as a
`privacy-safe-manufacturer-photo` and resolve to that exact declared output.

This offline command verifies public bytes and the declared derivation ledger. It
does not recompute the mask against private raw photographs. The producer's
separate pixel check and its source evidence remain necessary; this tool does not
turn that earlier check into a new rendering or optical acceptance.

Validation includes 12 synthetic archive mutations, the five unchanged published
047 candidates, and the three safe M135 images at source commit
`6d959b569164de067b90301ae9d9bbc423832ac4`. M135 was read from its isolated tree;
this change does not integrate its product or any sibling source checkpoint.
Hashes and scope are recorded in
`docs/platform/evidence/m5-safe-image-source-contract/verification.json`.

The packet provenance comparison also accepts the registrar's existing UTC
receipt canonicalization when the exact original fractional timestamp is kept in
`acquisitionTimestampOriginal`. Restoring those two fields must produce the exact
original source object; no URL, hash, byte count, source identity or other field
may change. Delivery049 retains the original KB snapshots and a portable checker
for this metadata transformation. Model assets and renderer inputs stay unchanged.

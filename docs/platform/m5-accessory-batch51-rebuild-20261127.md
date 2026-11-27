# Five module source51 rebuild

Exact targets: M005-V11, M126, M134, M131 and M138-V11. The fixed restored baseline is `963f95d90e1dab0e3ffa9072690a3c4e97ee628a` (tree `907a0ff255a4dbbe6d5bc46466c0c4ff4b02bf0c`). This checkpoint retains the parameter plan, official source queue and recoverable model/reacquisition/test/camera code before new acquisition. It adds no catalog items or new acceptance claims.

The earlier unpublished working tree and raw/model/CPU files were lost in a cold restart. Historical hashes and measurements in the plan are history only. New inputs need their own actual URL/time/hash/byte receipts and visual identity checks; historical image ordinals/crops are never automatically promoted to current evidence. The generated recipes and all current verification files will be new.

The pre-restart first CPU review exposed a partly hidden UNKNOWN label on M005-V11 and a fully hidden label on M131. The corrected supported reverse positions are [0,-20] and [0,-18] mm. Three presentation body extents were also corrected. The subsequent rerender had started but was not observed complete. The old M126 switch0.3mm overrun and M134 nearzero float-slice negative remain factual historical findings; no original failureimage is fabricated or relabeled as recovered.

First acquire under a caller-selected tmp directory:

```sh
python tools/reacquire-source51.py --parameters docs/platform/research/m5-accessory-batch51-rebuild-plan.json --urls docs/platform/research/m5-accessory-batch51-official-source-queue.json --output /tmp/m5-source51-inputs
```

All five models remain visual-only, with no synthetic input/output, disabled physical anchors and no new guest route. M005 includes its110mm antenna, M131 its detached4P HT3.96 functional plug. M138 includes functional harness/PH resources with explicit one-of-four representative quantity boundaries and an approximate power-format adapter: no full-kit or fixed continuity claim. Ordinary consumables stay excluded under the user scope.

Final review must separately check drawing/photo dimensions, original/gold/purple/inspection and side/opposite views, supported readable UNKNOWN, full-scene exact Object3D ownership including wrong-instance same-name negatives, external FrontSide/positive-volume closed geometry, all-byte offline rebuilding and real Draft2020+FormatChecker+Registry. No shared catalog, knowledge index, runtime or remote branch is modified here.

# M5 accessory knowledge schema correction

Delivery 032 inherited 41 M5 accessory knowledge records with 330 errors against the unchanged `knowledge.schema.json`. The existing Node knowledge checks did not reject these additional properties or require complete dated-release records. The reviewed input manifest pins every original record to delivery commit `3f55492de57074e019a064d4586f344908a9631b`.

Unsupported acquisition metadata, five fact `hex` fields and three redundant top-level metadata objects are retained as exact JSON in allowed notes and the correction receipt. Four source IDs and six fact IDs are normalized with explicit alias maps; active source references follow their aliases, while documented values, URLs, archive names and original HTTP/model-plan identifiers retain their exact values. Twenty-two undated source discrepancies become source-observation facts with their complete original objects. No hardware release date is inferred.

The correction receipt can reconstruct each original JSON object logically. All original hardware values, unknown nulls, legal acquisition receipt fields and review timestamps remain unchanged. Twenty existing knowledge-assets receipts update only the knowledge digest and append a correction pointer; their model, plan, source-audit and CPU fields remain unchanged. This patch changes no model, texture, geometry, runtime, firmware or other manufacturer's record.

Validation: 10 focused losslessness/rejection checks; all 169 current M5 accessory knowledge records pass Draft 2020-12 with format checks; the existing Node suite passes all 846 knowledge records. The initial Node attempt lacked two tracked catalog files in the sparse checkout; restoring their exact baseline files resolved setup without changing assertions. No new HTTP download, CPU render, browser or hardware result is claimed.

To reproduce the transformation, copy the tool and manifest into a checkout with the reviewed baseline record files. The input hashes deliberately reject already-corrected or later edited records; the transformation command is not a post-application test:

```sh
python tools/test-m5-knowledge-normalization.py
python tools/normalize-m5-knowledge-records.py --manifest docs/platform/research/m5-accessory-knowledge-schema-manifest-20261126.json --receipt docs/platform/evidence/m5-accessory-knowledge-schema-correction-20261126.json --write
node tools/platform-knowledge-test.mjs
```

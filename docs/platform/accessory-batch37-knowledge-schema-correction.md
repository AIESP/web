# Batch037 knowledge source schema correction

Strict Draft2020-12 validation found forbidden source acquisition metadata fields in all five records. Moved every original extra value into the permitted `notes` field, keeping the original HTTP/source archive, source IDs, URLs, byte counts, SHA256, times, facts, null unknowns and references unchanged. The original strict errors and every preserved value are recorded in `evidence/m5stack-accessory-batch37/knowledge-schema-correction.json`. No model, plan, geometry, texture or CPU evidence changed. No schema rules were widened.

All five records now pass the full existing JSON schema with format checking. This is a knowledge metadata correction and makes no additional firmware/browser/physical-fit claim.

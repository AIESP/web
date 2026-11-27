# Current inventory additions

The five official collection feeds were fetched again on 2026-11-27. Only the Chain collection changed: it now lists U235 Chain IMU and U236 Chain DLight. Both exact-SKU documents identify host-dependent sensor modules with STM32G031G8U6, 5 V input and external UART 115200 8N1. Sensor-side I²C does not establish an external I²C or Qwiic interface. Their models and connection behavior remain separate work.

| Measure | Retained earlier snapshot | Explicit current result |
| --- | --- | --- |
| Storefront listings | 316 | 318 |
| Unique SKUs | 326 | 328 |
| Functional targets after the M033 DIY correction | 291 | 293 |
| New completed models from this inventory change | 0 | 0 |

The original 292-target scope, M033 adjustment to 291, frozen inventory files and published 001–041 records remain unchanged. The additive JSON preserves the five original HTTP acquisition identities, exact added listing identities and new document receipts. It records no removed listings or changed old SKU sets. Current progress, audit and delivery ledger apply the reviewed delta to copies of the frozen records.

`tools/test-m5-inventory-delta.py` checks the unchanged 326-record prefix, two distinct added targets and zero completion credit. It rejects missing baseline proof, duplicate identities, source substitutions, controller/category changes, internal-I²C promotion, failed collection refreshes and silent denominator changes. Existing M033 scope checks remain independent.

The source051 five-model packet is a separate delivery042 contribution. Its partial model references and new catalog identities do not count these two newly listed Chain modules as modeled or simulated.

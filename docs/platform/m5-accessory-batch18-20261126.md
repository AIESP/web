# M5Stack relay accessory batch18 · 2026-11-26

Five exact-SKU visual/knowledge candidates: U139, U140, U122, U131, U097. All remain `visual-only`. No GPIO/I²C/RS485/Modbus execution, relay switching, zero crossing, protection, LED state, MCU firmware, load wiring or real-hardware validation is claimed. Shared catalog/index untouched.

| SKU | Native CAD selected / omitted | Complete reconstruction envelope mm | Independent source boundary |
| --- | --- | --- | --- |
| U139 | 0/3 assembled control shell/panel;1/2 print duplicates omitted | 45.5 × 79.186 × 31.5 | M5 whole-kit nominal45×80×31. DELIXI component maximum45.5×60.5×31.5 plus unchanged original control coordinates; approximate agreement≤0.814mm, not manufacturing fit. |
| U140 | Same exact-target CAD0/3 selection, originalZ retained | 45.5 × 79.186 × 31.5 | M5 table45×30.7×11.5 is control module/forks, not wholekit. Whole-kit measured envelope unknown; no U139 nominal80mm silently borrowed. |
| U122 | 0/2 assembled enclosure;1/3 print duplicates omitted | 24 × 56 × 10.2 | Official drawing8mm body/10.2mm with HT3.96 terminal; GPIO DIN, notI²C. |
| U131 | 0/2 assembled enclosure;1/3 print duplicates omitted | 24 × 56 × 19 | Official drawing; two NO relays and VH3.96 terminals. YellowRELAY-2/whiteRELAY-1 directGPIO, PortA label does not meanI²C. |
| U097 | 0/4 assembled enclosure;2/3 print duplicates,1/5 zero-thickness edge facets omitted | 24 × 112 × 18.4 | Official drawing versus storefront112×23×18 conflict retained. Native24×112 casing unscaled; I²C0x26. |

## Sources and geometry

Manufacturer CAD is fixed to M5_Hardware `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`, exact per-SKU paths and hashes. All selected native triangles and common rigid transforms are retained. Full print-layout bounds are never treated as product dimensions. U139/U140 files contain only the control enclosure; their originalZ13.6–25.1mm assembly placement is preserved against an independently reconstructed DELIXI CDG1 body. Component maximums are not measured kit dimensions. Fork assembly3mm thickness is an envelope proxy; exact metal/laminate division and clamp fit remain unknown.

The DELIXI primary manufacturer PDF provides60.5/45.5/31.5mm component maximums,48.5mm mount pitch and5mm mount holes. Relay body, white terminal bridges, recessed clamp windows, fastener heads/estimated shafts, heatspreader and fork-entry relief are separate generated geometry. Horizontal terminal windows remain open so presented forks do not run through a solid bounding box. No separate heatsink or energized load is installed. AC1DA and DC1DD labels and voltage ranges remain distinct. M5 versus DELIXI DC minimum voltage and inductive derating differences are retained as source conflicts, not a modeled load specification.

U122 uses HT3.96 end-facing+Y mouths. U131/U097 source VH3.96 mouths face+Z. U139/U140 RS485PWR mouths face±X. Each Grove has its source color and individual-Y anchor; no generic redPortA or Grove/Qwiic voltage rule is applied. Every anchor is non-connectable until exact per-port pin1/mirror/mating and electrical routing are verified.

PCB front2.8mm for smallUnits is an explicit shell/Grove-space estimate, not a claim that U097's unassigned2.8mm facets are PCB CAD. Bare-board photo faces on U131/U097 retain photo-derived outlines, edge relief and known appearance, excluding raised relays, terminals, Grove and MCU package. Reverse UNKNOWN remains readable after case inspection. Hidden copper/layout/component and relay internals remain unknown. The displayed case separation is a viewing layout, not a verified disassembly path.

Paper crops are bounded by actual source paper edges and use separate raised/recessed planes. Native center back floors are0.2mm recessed; SSR control center back13.8mm and outer label floors13.6mm are treated separately. Actual source-confirmed paper bridges over narrow native ventilation/bracket/Grove-back apertures are preserved, without inventing plastic underneath. Independent crop/quad/homography/UV/masks and raw reference hashes are retained. Photographs remain copyright M5Stack/DELIXI; manufacturer CAD MIT is separate, with no invented open photograph license.

## Verification and limits

- Knowledge/accessory schema, source references and all retained/generated artifact hashes pass.
- Actual Three assembly measures all native/derived meshes. Native coordinate export error<0.05mm; complete smallUnit envelope differences≤0.057mm including paper/fastener anti-flicker offsets. These are nominal/transform checks, not physical manufacturing tolerances. U140 wholekit dimensions explicitly remain unverified.
- Real texture-bearing front/back faces, winding/normals, gold/purple/reset material isolation, zero synthetic inputs, zero connectable wires and exact inspection/reset pass.
- Actual ThreeRaycaster probes all49 Grove/terminal centerlines: first physical hits4.45–5.55mm behind mouths, no sealed insertion plane. This is cavity clearance only, not pin1 or mating-fit certification. Initial U097 PCB occlusion diagnostic and its missing intermediate hash binding are preserved honestly in negative-findings.json.
- Independent empty-directory offline rebuild reproduces every input, geometry, texture, plan and metadata file byte-for-byte; receipts bind builder/helper/final asset hashes.
- Final30 CPU images use actual Three mesh/UV/world matrices via Blender4.3.2/CyclesCPU,2threads,4samples,512px, CPUs1–8. Curated contacts bind final model hashes. CPU shading/transparency is approximate; no browser/GPU, aligned1:1 optical comparison, thermal/electrical/firmware or real mating fit pass is claimed.

## Firmware investigation

Official exact-SKU docs and the fixed M5Unit-ACSSR host-library tree `2996144a6d821f0274079cdb11607c650ad87195` were inspected. That tree contains I²C/Modbus host examples/library, not an internal ESP32-C3 factory image. The official M5Burner55-device catalog was fetched; no exact ACSSR/DCSSR/U139/U140/4Relay/U097 mapping was present. This does not prove no unlisted firmware exists. UIFlow host examples and unidentified Xiaozhi mappings are not factory firmware; no binary was mirrored or executed. U122/U131 are fixed GPIO-controlled accessories.

## Offline reproduction

```sh
python -m pip install -r tools/requirements-model-batch18.txt
python tools/rebuild-m5-accessory-batch18.py all --output /path/to/empty/rebuilt
python tools/check-m5-accessory-batch18.py --entries docs/platform/research/m5-accessory-batch18-candidates.json
node tools/verify-m5-accessory-batch18.mjs
node tools/verify-m5-relay-cavities-batch18.mjs
```

Per-SKU source-audit, verification, assembly, cavity, offline and CPU receipts are under docs/platform/evidence; exact source input hashes and transforms are in model-plan.json. Candidate definitions are separate from shared catalogs. All geometry beyond the exact native shell components remains a source-constrained approximation, including rounded corners of generated SSR pieces, screw/thread details, terminal clamps and hidden package heights.

| SKU | Final model.json SHA-256 |
| --- | --- |
| U139 | `a6600630381c6d04cc7b94f9e445ddf0c901c7ab06144f4e002b1b53a369553d` |
| U140 | `da3bbc447c414b992ae7861a7451f7adf73be913dd4359a546397a9aec80b213` |
| U122 | `be57468170f85953103c47eee64ee86d037426cb03642628c13500f3e755f9a7` |
| U131 | `5d4bcbb46a4c304c2c784bc9cc7f88ebe9ab5cc22295a0b3498869764461499c` |
| U097 | `738efc3a7549b94c3968378f96b803be5b878d1fd41dbe56b92b276841b55b5e` |

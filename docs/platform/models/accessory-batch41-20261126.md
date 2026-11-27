# M5Stack accessory increment 041

Five exact SKUs: U232, U184-CN470, M120, M011 and A011-B. This increment provides source-backed static previews, electrical/topology knowledge and implementation boundaries. All catalog models are `visual-only`; no new MCU/AT/SPI/I2C/CAN/UART/battery/sensor/motor guest behavior, controls or connected cables is claimed.

| SKU | Geometry source / nominal display mm | Important boundaries |
| --- | --- | --- |
| U232 | Exact target native STL, rigid/unscaled; case 24 × 31.980 × 8, drawing 32.05 and table 32.1 separately retained | Single G031, side-entry +Y PH2/PH6, not four-channel U233. Original PA11/12 back print conflicts with current PA2/3 schematic/source. Features 5V8A is not a verified board current rating. |
| U184-CN470 | Exact CN470 native STL, rigid/unscaled; 24 × 64 × 8 case, 7.4mm fitted RF projection | Main-unit limited preview: included 195mm functional antenna unmodeled, not a consumable. Actual RAK3172(L), not inherited AS923 matching/BOM/firmware. |
| M120 | Target 2D dimensions and exact photos; 54 × 54 × 13.2 open frame, complete 19.7 height | Source CommonA STEP is only a 50mm reference board outer profile after matching the target notch. Target drilling/layers unknown. Actual front 30 male/back 30 female, wrapped functional pack, fixed plug and visible pigtail retained. |
| M011 | Exact target 2D dimensions/photos; 54 × 54 × 6.6 open frame, complete 13.1 height | Table 54.2 × 54.2 × 13.0 discrepancy preserved. CommonB notches rejected. Two I2C ports, separate CAN/RS485 four-contact ports and TTL five-contact header. Four SMT solder selectors are not removable jumper controls. |
| A011-B | Own target vector drawing/photo reconstruction; 54.5 × 44.8 × 23 | Table 55 × 47 × 23 discrepancy preserved. Local PCB XZ, USB and right-angle eight-pin female mouths +Z; local axis does not assert gravity. Eight-pin BaseBottom interface is not a 30-pin M-Bus connector. Hidden carrier/mounting and fit unknown. |

Manufacturer source fixed at `m5stack/M5_Hardware` commit `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`, complete 996-entry tree. Exact U232/CN470 cases preserve original triangles under right-handed rigid unit transforms. No exact target 3D CAD was found for the other three. The common Module_Type_A/B STEP files are PCB references, not target cases, complete board engineering or interchangeable host approval.

All original acquisition URL/resolved URL/UTC/bytes/SHA receipts remain unchanged. Public C/header/Markdown archives have separately hashed whitespace recipes. U232 public commit metadata omits only public author/committer contact strings; original HTTP SHA/bytes/UTC and raw research receipt remain separate. Knowledge preserves these archive chains and normalizes unsupported source metadata into lossless notes. No source success, release day or purchased firmware identity is fabricated.

## Visible assembly decisions

U232 has its own two-plus-six side-entry contacts and open keyed roofs. Its uninterrupted original back paper crosses a native T aperture as a thin photographed paper bridge; no hidden plastic backing was invented. CN470 barrel passes both exact native windows; socket contact sex/fit and long antenna remain unverified.

M120/M011 have open rings without invented covers or explosion UI. Their four corner bosses and four source-visible mounting tongues join the ring: each exported case frame is one connected component. Nominal 2.54mm M-Bus rows have 30 separate front square pins and 30 back cavities/contact landings. M120 source white PCB coating reuses the actual carrier face; it is not a floating white backing. Pack thickness 10 ± 2mm is a photo estimate, not inferred from the 503048/152P imprint or a guessed cell count. Two fixed battery sockets open −Z; the installed pack plug/pigtail is modeled as functional assembly resource. Original wire pixels are excluded from board artwork to avoid a flat duplicate.

M011 major package bodies, leads and faces use this SKU photographs and exact circuit. Only six personally identified small bodies are raised; dark source lettering was not converted into invented components. CAN has fixed 120Ω termination, RS485 has 4.7k bias but no 120Ω termination. Source Basic UART naming conflicts, K135 exclusion, and Core2/CoreS3 CS/INT/audio/I2C routing differences remain explicit. No hidden audio disable or Basic-pin inheritance is applied.

BTC uses deterministic target PDF visible-edge contours, not a complete object silhouette where other faces occlude. A rejected U-only hull erased the independently photographed continuous sloped backplane. The final case includes that source-visible plane before opening local board windows. Its underside fascia cup pockets retain closed upper arm tips; they are not through-holes in those tips. Hidden wall thickness, cup profile and back-window depth are estimates. The exposed back proto strip is not treated as the complete PCB. Front M5STACK relief follows original target PDF glyph vectors with 17 curve samples and 0.1pt endpoint snapping (about 0.035mm), not generated typography; relief depth is estimated. Fine rear emblem/vent/rib profiles remain simplified. Original colour pin guides are separate printed surfaces; gray plastic is not a recolour-resistant case photograph.

All five carry independent high-contrast `UNKNOWN` textures on supported carrier faces. Photographic appearance does not establish board layers, routing, hidden outline, actual drilling or tolerance. Paper, PCB coatings, package photographs, markers, connectors, metal and pack/wires remain separate from recolourable shells.

## Electrical and topology scope

The per-SKU knowledge and `m5-accessory-batch41-connections-20261126.json` distinguish shared I2C, UART-exclusive TX, differential CAN/RS485, SPI controller selection and battery power. A passive hub cannot resolve duplicate addresses, shorted UART outputs, differential termination, power-source backfeed or a missing controller. Multiple M011 controllers require independent CS/INT routing; battery stacking requires exact host BAT/charger/protection conditions. Official tool exclusions are preserved.

Grove mechanical similarity does not convert UART/CAN/RS485 into Qwiic I2C. Qwiic 3.3V power must not be directly joined to Grove 5V; signal levels, pullups, wiring, source direction and controller pins require exact review. Each uncertain local pin1/keying/mirror/fit remains disabled for connected anchors. BTC P1 schematic has no BAT; its generic host M-Bus table is not a charging path. BTC USB only powers the host; charging BaseBottom battery uses the host USB per official Basic instructions.

## Reproduction and verification

Run from this repository with the plan-declared Python dependencies available:

```sh
PYTHONPATH=<OpenCV dependency directory> taskset -c 1-8 python tools/rebuild-accessory-batch41.py --output <new-scratch>
node tools/verify-accessory-batch41.mjs
node tools/export-accessory-review.mjs --repo <repo> --output <scenes> --ids <five-comma-separated-ids>
python tools/render-accessory-review.py --prepare <scenes>
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-batch41-review.py -- --input <scenes> --output <renders> --size 400 --samples 8
python tools/contact-sheet-accessory-batch41.py --scenes <scenes> --renders <renders> --output <sheets>
```

A second render with `--views unknown-face --size 800 --samples 12` retains the complete assembly; native covers alone may separate for viewing. No parts are hidden or isolated to prove readability. Final source/model/plan/rebuilder/image hashes, source archive checks, offline artifact comparison, actual Three bounds/contact/material/reset checks and curated views are retained per SKU under `docs/platform/evidence/`.

Actual Three verifies 167 contact-centre first hits plus the open BTC USB tongue, separate port normals, supported UNKNOWN markers, correct shell-only recolour, mount clearances, rigid electronics and exact inspection reset. The independent offline build reproduces 145 assets plus five model JSON files byte-for-byte with no network. Effective photographic alpha coverage on surface-following native/PCB patches is at least 99.98%; only photographed paper bridges cross missing native support. Eleven full scenes per SKU (55 total) plus five 800px UNKNOWN views were reviewed. All five knowledge records pass real Draft2020-12 schema validation with format checks and Node reference/UTC validation; catalog entries pass their actual schema.

This is qualitative CPU/actual Three validation. Calibrated same-view 1:1 photo fitting, browser WebGL/workbench/iframe, guest transport/output, physical fit and real hardware validation remain pending. A visible preview is not firmware compatibility.

Source archive whitespace: original vendor STEP, compatibility JSON and legacy firmware HTML retain their HTTP bytes, including existing trailing spaces. Full `git diff --check` therefore reports those source lines. The check passes for edited code/metadata and derived assets after explicitly excluding the 101 retained paths whose SHA equals a fetched original; no source bytes were silently normalized. Privacy checks cover all 219 increment files, including the compressed rejected-scene evidence.

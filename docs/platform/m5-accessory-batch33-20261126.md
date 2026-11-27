# M5Stack accessory packet 33 — 2026-11-26

Five exact functional Unit SKUs receive reproducible visual models, source-backed knowledge and candidate definitions. Shared catalogs/index are untouched. All entries remain `visual-only`: no electrical, GPIO, I²C, UART, optical, fingerprint or security behavior is declared implemented.

| SKU | Native and reconstructed scope | Interface and compatibility boundary |
| --- | --- | --- |
| U058 OP180 | Exact case components 0/3, 24×32×8 mm; separately constrained U-shaped fork gives nominal 24×36×8.8 mm, independently checked 5 mm slot. | ITR9606 opposed emitter/receiver, despite storefront “reflective” wording. White DOUT, yellow NC, red 5 V, black GND. Schematic OUT has 10 kΩ pullup and 20 kΩ pulldown, ideal off ≈3.33 V at 5 V ignoring tolerances; no measured VOH or 3.3 V module-power compatibility inferred. |
| U203 Fingerprint2 | Exact case 4/0 and unpowered lightpipe 2, 24×40×8 mm; separate unpowered sensing disc and source-traced back paper. | STM32G031G8U6/A-K323CP, UART 115200 8N1, 100 prints, seven-color RGB. Separate regulated 3.3 V sensor/MCU rails from Grove 5 V. Not U008's 19200/FPC1020A/150-print protocol. |
| U162 AIN4-20mA | Exact case 0/3, 24×56×8 mm; mounted open four-contact header and three photographed jumpers give nominal 11.3 mm maximum. | STM32G030F6P6, HCNR200-500E, I²C 0x55; typical input 200 Ω. Host 5 V/GND and loop 24 V/GND_ISO/IN+/IN− are separate domains. SDA/SCL 4.7 kΩ pullups at 3.3 V. Address setter unverified. |
| U012-B DAC2 | Exact case 0/3, 24×32×8 mm, current four-contact header gives 10.2 mm maximum; proper rotation distinguishes front DAC2 print/back M5 emboss. | GP8413, dual 15-bit 0–5/0–10 V, I²C 0x58–0x5F/default 0x59. A0=1, A1=A2=0; JP1=0 Ω, JP2/3 NC. SDA/SCL 10 kΩ at regulated 3.3 V. Outputs share host GND; no galvanic isolation. |
| U124 Unit ID | Exact case 0/3, 24×24×8 mm; independent front ink/back Port A strip. | ATECC608B-TNGTLSU-G, official M5 address 0x35, max 1 MHz; HT7533 and 4.7 kΩ SDA/SCL pullups at 3.3 V. Generic 0x60 assumption is not applied. Provisioning/private keys and authentication are not simulated. |

## Sources, geometry and textures

Native STL files and separate MIT licenses are retained at `m5stack/M5_Hardware` commit `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`. Selected component triangles are preserved at scale 1 under proper rigid transforms; print-layout duplicates remain excluded. Matrices, original bounds, source/derived scope, float32 errors, timestamps, resolved URLs, bytes, media and SHA-256 are retained in plans, knowledge and source audits. No exact populated-board or supplier connector geometry was established by the pinned SKU/product/KiCad/STEP/Gerber tree survey. Neutral board placeholders therefore retain supported reverse UNKNOWN.

U012-B's native front/back require the proper rotation `[[-1,0,0,-529.268798828125],[0,1,0,-225.22348022460938],[0,0,-1,8],[0,0,0,1]]`. The other four use common translations recorded in plans. U203 neutral PCB is arched within the actual round case head, rather than a rectangle poking through it. Its photographed back paper genuinely bridges the native keyhole region; no invented plastic fills that opening. Unpowered capacitive surface and lightpipe remain independent of paper and shell tint.

Every photographic surface retains the original-pixel quad, homography, physical bounds, alpha outline and source/texture hashes. U203 paper outline is traced from its exact rear photograph, calibrated independently to the 24×40 mm case, with ±0.5 mm uncertainty. No generic semicircular mask cuts its FINGER2 heading. U058's final crop uses Y238–424 rather than the shifted Y282–468 crop. DAC2's ink carriers sit at Z8.016 after measuring native support at Z8.0; crop and scale are unchanged. U162 paper starts below the photographed jumper at source Y293, keeping the original pixel-to-mm scale. Ink-only alpha retains colored/dark printed cells and excludes photographed gray shell background for DAC2/Unit ID. Publisher photos remain copyrighted; they are not relabeled MIT.

U162 and DAC2 show an unplugged mounted four-contact orange header, as visible in exact side photographs. The detachable mating block is an unmodeled connection resource. Hidden keyed geometry, physical pin 1/mirror and mating fit remain unknown. Lower 14.5 mm header neck fits the measured 15.18/16 mm native opening; a wider roof sits above the case. Four contacts remain visible inside the housing; cavity tests probe above contacts, not through occupied contact centerlines. The U162 three-jumper T arrangement is photo constrained; six concealed support stems are explicitly approximate, not a claim about exact PCB pads or supplier parts. The maximum is 11.3 mm, not a floating cap on an unspecified connector.

## Conflicts and electrical records

DAC2's official model-size illustration depicts the older two-position DAC, while exact current product photos/specification/schematic depict four-position GP8413 DAC2. This conflict is retained. The SKU-matched native case opening independently supports the reconstructed four-contact bank; the old two-pin drawing supplies no current pinout. Logical P1 mapping is pin4 VOUT0, pin3 GND, pin2 VOUT1, pin1 GND. These logical facts do not establish the modeled socket's physical mirror orientation.

U203 official template-size text says 8230 bytes, while its 80×208/2 geometry gives 8320 bytes at four bits/pixel. Both facts and the conflict remain; no unsupported template transport is invented. The retained official UART protocol is separate from a future board-level implementation.

U162 logical P1 pins are 1=24 V, 2=GND_ISO, 3=IN+, 4=IN−. The official schematic's “Active Input” means the unit powers a passive sensor: P2.1–P2.2, P2.3–P2.4, P3.1–P3.2. “Passive Input” means a self-powered active sensor: P2.2–P3.1 and P2.3–P3.2. Different sensor/module perspectives are named rather than silently reversed. The source does not establish an isolation rating, an arbitrary GND/GND_ISO bond, or an I²C address-change command.

Grove shape/color never establishes Qwiic compatibility. These five sources call for 5 V module supply; their regulated signal rails and individual pinmaps are recorded separately. I²C sharing would require confirmed controller SDA/SCL pins, power/current/pullups and nonconflicting addresses; UART and digital OUT need their own routing. No hub, passive split or daisy-chain behavior is implemented by this packet. Every connector/configuration anchor is disabled until physical view/mirror/mating and runtime routes are independently verified. U124's opposite native rectangular slot is a case feature, not a second Grove port.

## Firmware survey

Per-SKU surveys distinguish UIFlow documentation, host Arduino examples and internal MCU source. The shared official M5Burner device snapshot retains its original `2026-11-26T08:24:58Z` receipt and SHA-256 `7ca4d3fddb415ff049f6f6bd86645434e59a1e152ab8948f74431c945f0346e3`. It is a device-catalog survey, not an exhaustive per-project search. No exact accessory Xiaozhi mapping or standalone ESP32 factory target is established.

U203 exact internal source is pinned to `m5stack/M5Unit-Fingerprint2-Internal-FW` commit `d171358a4ac63a7f4c592582cd562f856047385e`. The complete tree discovers the 65536-byte STM32 BIN `firmware/2025-09-22-V1/U203-Unit-Fingerprint2-STM32-FW-TAO-V1-20250922_0x08000000.bin` and its HEX. They are linked only, with upstream Git blob SHA-1 and size; no binary downloaded/mirrored/executed, no SHA-256 invented, no ESP32 image claim, no assertion about installed hardware version.

U162's official doc links `m5stack/M5Module-4-20mA-Internal-FW`, pinned to `e8d381ed15413f2ae1585b3f7c1cadcd9c9f4c1c`. Its complete tree contains no BIN/HEX; the 16-byte README says MODULE4_20MA. Source discovery does not prove an exact ready-to-flash U162 revision. U124 Trust&GO provisioning is a product fact; no private key, certificate, actual UID or successful cryptographic operation is invented.

## Verification and limitations

- Knowledge/catalog schemas, source references, retained SHA-256 and all stored triangle normals passed.
- Actual Three complete native/derived assembly envelopes and independent exact-SKU nominal checks passed within 0.04 mm, with 0.15 mm tolerance. Explicit approximate hidden connector/board scope remains.
- Actual original/gold/purple/reset protects paper, sensing surface, lightpipe, board, jumper, contacts and connectors. Inspection/reset restores exact transforms. Zero synthetic controls or connected anchors.
- Fifteen actual Three rays passed: five Grove mouths, eight terminal housing channels and two optical-slot walls. Grove mouth depth is 4.84 mm; terminal channel first rear wall is about 5.25 mm; opposed wall-distance sum independently confirms the 5 mm optical slot. No wire routing, plug mating or optical operation is claimed.
- Empty-output offline reconstruction reproduces the complete filename set and every byte for all five models (14/21/24/18/15 files).
- Thirty-three independent 640 px Cycles CPU images at six samples, original front/back/side, gold/purple oblique and expanded reverse, plus opposite OP180/terminal edges. Hash-bound contacts and source/texture calibration are retained.
- Negative findings retain failed dimensions/crops/carrier and placeholder-envelope decisions with corrections and final hashes. No browser/GPU, aligned 1:1 optical fit, exact hidden assembly, real guest output or hardware acceptance is claimed.

## Reproduction

```sh
PYTHONPATH=<cv2-and-shapely-install> taskset -c 1-8 python tools/rebuild-m5-accessory-batch33.py all --output <empty-output>
python tools/check-m5-accessory-batch33.py --entries docs/platform/research/m5-accessory-batch33-candidates.json
node tools/verify-m5-accessory-batch33.mjs --write
node tools/verify-m5-functional-cavities-batch33.mjs --write
node tools/export-accessory-review.mjs --repo <checkout> --output <scenes> --ids m5stack-unit-op180-u058,m5stack-unit-fingerprint2-u203,m5stack-unit-ain420ma-u162,m5stack-unit-dac2-u012b,m5stack-unit-id-u124
python tools/render-accessory-review.py --prepare <scenes>
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-review.py -- --input <scenes> --output <renders> --size 640 --samples 6 --views original-front,original-back,original-side,gold-oblique,purple-oblique,expanded-back
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-opposite-review.py -- --input <scenes> --output <opposite> --ids m5stack-unit-op180-u058,m5stack-unit-ain420ma-u162,m5stack-unit-dac2-u012b --size 640 --samples 6 --views opposite-original
python tools/curate-m5-accessory-batch33.py --scenes <scenes> --renders <renders> --opposite <opposite>
```

Candidates: `docs/platform/research/m5-accessory-batch33-candidates.json`; coordination copy `research/batch33-entries.json`. Integration/publication is separate.

## Final model hashes

| ID | SHA256(model.json) |
| --- | --- |
| m5stack-unit-op180-u058 | `0ec3aac2043b085b04a4f1c59ed9dc3ce3755d9fb1e21d39e33af48436f088bc` |
| m5stack-unit-fingerprint2-u203 | `c9e60296cda852213b9fd5ceb20b3b7d4cb9ab38d014d7cf25dddf2b193dd63e` |
| m5stack-unit-ain420ma-u162 | `6df94d3486d4e4da29f7baaea5b78491fa1590b7a7d8f0cb854b94aae829188e` |
| m5stack-unit-dac2-u012b | `68c7bf341a6539ea21ed5b93aa1b4c2988ef1b1762e61f9128d0014d49f4a87e` |
| m5stack-unit-id-u124 | `4fae9533249490ac79f985142d3ae4bb0ee782f4a925bb48647f959c2ae4df83` |

## U124 back-print correction

The earlier U124 back paper overflowed its native CAD recess and its crop clipped the S/C bottom. The independent correction retains the negative and restores all338 SCL source ink pixels in actual Three first-hit/UV/alpha checks. Only U124's back paper geometry/UV/texture changes; native case/front/head/PCB/Grove/anchors and the other four models stay unchanged. Five affected back/material/inspection views replace U124's previous back review; older unaffected front/side frames remain historical. See `m5-u124-glyph-correction-20261126.md` and `evidence/m5stack-unit-id-u124/glyph-fix/`.

The final U124 model SHA-256 is `960e3cb86ba80441153a4c11fbc93c62bfb4ba0448d0f7efa935a498ccbbfea5`. Its15 retained-input files reproduce byte-for-byte with the U124-only sorted-manifest wrapper. Packet33 requirements are now self-contained; actual software metadata and unchanged other-model receipts remain separate.

## Current integration scope

U162 and U012-B now explicitly declare their one included HT3.96-4P detachable terminal mate unmodeled, with primary-unit-only partial completeness in the first visible text and structured metadata. See `accessory-batch33-terminal-preview-scope.md`. Geometry and pixels stay unchanged; original CPU rendered hashes are retained with a separate current-metadata binding. The current complete rebuild command is `tools/rebuild-m5-accessory-batch33-scoped.py all --output <empty-output>`; it includes the dedicated U124 sorted-manifest wrapper and declarative terminal scope.

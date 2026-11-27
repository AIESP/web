# M5Stack accessories · incremental batch016

This batch supplies source-backed visual previews and knowledge for five functional Unit accessories. All remain `visual-only`: no MCU execution, I²C register state, control dispatch, RGB output, factory flashing or verified cable attachment is implemented. Catalog/index integration is a separate incremental step.

| Exact SKU | Accessory | Controller | Default I²C | Ports | Official total mm |
|---|---|---|---|---|---|
| U035-B | CardKB v1.1 | ATMega8A | 0x5F | 1 | 84×54×6.3 |
| U192 | Byte Button8 | STM32G031G8U6 | 0x47 | 2 shared | 88×24×12 |
| U191 | Byte Switch8 | STM32G031G8U6 | 0x46 | 2 shared | 88×24×19.6 |
| U154 | 8Angle | STM32F030F4P6 | 0x43 | 1 | 128×24×23 |
| U153 | 8Encoder | STM32F030C8T6 | 0x41 | 1 | 128×24×25 |

## Sources and geometry

Manufacturer tree is fixed to M5_Hardware `18de3bb3087ea617c38642ba3eedd10dc9f17cbf` (complete996entries). Exact native files:

- `Products/U192_Unit_ByteButton/Structures/Unit_ByteButton.stl`
- `Products/U191_Unit_ByteSwitch/Structures/Unit_ByteSwitch.stl`
- `Products/U154_Unit_8Angle/Structures/Unit_8Angle.stl`
- `Products/U153_Unit_8Encoder/Structures/Unit_8Encoder.stl`

Corresponding Byte cases are identical, as are the two long rotary cases. Each SKU retains its own original/source receipt; circuit and visible controls are independently reviewed. Print-layout duplicates are omitted. Byte components0/3/5/6 and rotary0/3 retain source triangles under scale1 rigid transforms. Export float error is checked at0.05mm tolerance. Selected small Byte inserts are identified as installed native component envelopes, with hidden mechanical/optical functions unverified.

Native rotary case depth is10mm, while both exact official dimension drawings mark8mm. Both facts remain explicit. No source mesh is scaled or silently adjusted; target overall knobs use23/25mm figures, φ10mm and13mm pitch. Hidden shaft fit and detailed flute profile are estimated. Byte tactile buttons, DPDT toggles with hollow visible tips, eight rotary controls, unlit windows and slider are independent photo-derived geometry with no input IDs or LED mapping.

No U035-B manufacturer CAD or board engineering source was found. CardKB uses84×54/R5 substrate and source dimension landmarks,50 separate raised switch packages, φ2.1mm centre contacts, separate visible MCU/leads, RGB package and open Grove socket. Keytop2.75mm and overall6.3mm are drawing constraints. Board thickness1mm, corner holeφ5.2mm and hidden package geometry are photo estimates. The φ2.1 dimension is not misread as the corner mounting hole.

CardKB front/back source quadrilaterals follow substrate edges. Board appearance uses original rectified pixels, with rounded board/hole alpha and50raised controls/MCU/Grove/RGB projections masked. Raised parts are not flattened into board art. Its back photograph is the actual opposite PCB face, not a loose card. Both photographed faces remain appearance evidence; an independent readable author `UNKNOWN` on a white back area discloses unknown engineering layout/layers/thickness. The single soldered board has no invented removable cover/exploded mode.

For the four enclosed boards, `UNKNOWN` placeholders remain explicit estimates. Source photos and case CAD show empty mounting sightlines. Open-edge exclusions in the estimated envelope preserve those voids; their rectangular shape is an author simplification, not claimed PCB notches or drilling. Actual Three rays check centres plus±1.8mm offsets. PCB and soldered sockets stay fixed while native covers and their paper separate; exact reset is checked.

## Printed surfaces

Every texture derives from the exact SKU official photograph inspected during this batch. Fixed source quadrilaterals, homographies, rotations, alpha masks and source hashes are public in `model-plan.json` and metadata. Black front labels and white back tables retain original characters. They remain independent from shell recoloring.

Back labels follow existing outward-visible native faces with0.015mm offset and continuous original XY UV. U153/U154 native rear covers have an irregular programming aperture approximately13.2×11.7mm under a visibly continuous target-photo paper label. A separate thin paper bridge uses the exact native aperture boundary at z0.201 and paper plane z0.185. This is explicitly paper with no plastic support, not an invented hidden landing. Initial face-only clipping lost printed table cells there; final bridge restores full source art. Per-face support and projected alpha coverage are separately checked, with bridge triangles excluded from plastic-support assertions.

Byte front printed strips span native insert/window regions visible in their target photos. No plastic backing was added; exact label material/thickness and aperture microstructure remain unverified.

## Electrical and topology boundary

All five docs specify blackGND/red5V/yellowSDA/whiteSCL. The four STM32 schematics independently show4.7k pullups to3.3V and onboard3.3V regulation. U035-B exact pullup rail and accepted logic levels remain unknown: no legacy328P/hat ISP picture is used as electrical proof.

Byte J1/J2 connect through0Ω links to the same I²C nets: passive continuation, no independent address channel or active Chain relay. A passive hub shares address, capacitance, pullups and power limits. Different default addresses in this batch can coexist subject to those limits. Same-model defaults need individual readdressing using the exact firmware's protocol or mux-channel isolation; a passive hub cannot remove address collisions. Address-setting fields are documented for the four STM32 products; no writes are implemented here.

M5Stack host support requires the selected exact host's enabled I²C SDA/SCL and5V/GND route. Grove analog/UART/GPIO ports and family names are insufficient. HY2.0 Grove and JST-SH Qwiic are mechanically different. The four STM32 signal pullups are3.3V, but the products still require5V power. A correctly mapped adapter plus separate5V supply may permit a compatible3.3V I²C bus after complete checks; Qwiic3.3V power alone is not a replacement. U035-B bus-voltage compatibility is blocked pending exact electrical evidence. Other-brand Grove also requires correct pin roles, rails and protocol.

Per-port mouth axes, open cavities and four contacts are photo-derived. Physical local pin1, mirrors and insertion fit are not independently certified; `allowConnections=false`, no cable anchors exposed as verified.

## Firmware and revision conflicts

Exact internal source repositories/READMEs were investigated for all four STM32 products. GitHub tree API returned403; failed receipts remain preserved, and fetched HTML supplied fixed commit IDs followed by pinned raw README fallback. U153 official image directory contains bothV2 andV3-20260930HEX references, while its linked protocol PDF labelsV2. Images are linked only, not downloaded, run or claimed applicable to the user's revision. These are peripheral STM32 images, not ESP32 host factory firmware.

U191 schematic reserves UART Chain mode viaA0/A1, while the docs/driver describe I²C; no supported UART forwarding capability is inferred. U191 official Arduino link shares the ByteButton library; exact SKU circuit remains independently recorded.

U035-B docs identifyATMega8A but Internal Firmware points to `firmware_328p/CardKeyBoard`, with a legacy HEX and an ISP picture containinghat/mega328 in its URL. The source directory only has `firmware_328p`,Arduino,UIFlow and keyXLSX. Applicability toATMega8A is unknown. Its linked v1.1 user manual contains `CardKB2` page headers; the mismatch is retained without merging CardKB2 hardware identity.

## Checks and reproducibility

- All62local artifacts plus5modelJSON files reproduce byte-for-byte from retained inputs with `tools/rebuild-accessory-batch16.py`, without network/private queues.
- `tools/verify-accessory-batch16.mjs` uses actual Three loader geometry: complete bounds within0.15mm; no controls/outputs/connected anchors; board/port rigidity, native mount sightlines, material separation and reset passed.
- Existing706 knowledge records plus the five new records pass knowledge validation; all five definitions pass catalog accessory schema. Sources retain original UTC-second receipts; updatedAt is later than fetches.
-43independent CPU views were personally inspected: four×nine enclosed views and seven full CardKB views. Curated sheets and hash receipts are per-SKU evidence. `contact-sheet-accessory-batch16.py` marks CardKB's missing exploded state honestly.
- Native back support, source bytes/hashes and evidence privacy checks are recorded separately. Browser/WebGL/workbench/iframe, numerical same-camera photo fit, physical hardware and guest firmware behavior remain pending.

Rebuild dependencies: numpy2.3.5,trimesh5.2.0,Pillow13.0.0,cadquery2.7.0,OpenCV4.12.0.88. Heavy processes use CPUs1–8. Manufacturer STL license is retained; official photos retain manufacturer copyright with no separately verified open redistribution license. Source photographs are not relicensed as projectMIT.

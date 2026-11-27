# M5Stack accessories · batch021

Five functional Unit accessories receive source-backed static models and connection knowledge. All are `visual-only`: no peripheral registers, GPIO/UART timing, display framebuffer, emission state, host firmware execution or verified connected cables are implemented.

| SKU | Unit | Circuit | Grove signals | Official body mm |
|---|---|---|---|---|
| U095 | Mini IMU | MPU6886 | I²C SDA/SCL,0x68 | 24×24×8 |
| U066 | Laser TX | AO3400A / laser | DIN / NC | 24×32×8 |
| U034 | RS485 converter | SP485EEN-LTR in schematic | UART RX/TX | 24×32×10.2 |
| U030 | Weight | HX711 | clock / conversion data | 24×32×10.2 |
| U119 | OLED | SH1107 | I²C SDA/SCL,0x3C | 24×56×8 |

## Exact sources and native geometry

All five exact-SKU STL files were found in complete996entry M5_Hardware tree `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`:

- `Products/U095_Unit_Mini_IMU/Structures/Unit_Mini_IMU.stl`
- `Products/U066_Unit_Laser_TX/Structures/Unit_Laser_TX.stl`
- `Products/U034_Unit_RS485/Structures/Unit_RS485.stl`
- `Products/U030_Unit_Weight/Structures/Unit_Weight.stl`
- `Products/U119_Unit_OLED/Structures/Unit_OLED.stl`

U095/U119 retain assembled front2/back0; the other three retain front0/back3. Separated print-layout duplicates are omitted. Original source triangles remain at millimetre scale under a right-handed rigid matrix. Orthonormality, determinant1 and export float error below0.05mm are recorded. Native case dimensions are not stretched to match photos.

Each target retains official dimension drawings, schematic, source photograph bytes/hashes and manufacturer CAD license. No PCB engineering/native board CAD was found. Source photo rights remain manufacturer copyright; a separate open redistribution license was not verified and photos are not relicensed as projectMIT.

## PCB, optics and connectors

U095 has actual front/back PCB photographs. The back's green substrate/hole is extracted with a fixed HSV threshold and polygon approximation, retaining both source files and the exact extraction recipe. The physical21.4mm envelope and1mm thickness are estimates constrained by the native cavity, not board engineering dimensions. The front is registered separately, with14raised package projections and the Grove housing masked from board art. Package bodies, original package-top images, visible passive terminals and four back solder-joint envelopes remain separate geometry. Unverified heights/footprints and hidden lead bends are expressly estimated.

U095 back carries an11×3mm author `UNKNOWN` on a geometrically supported unpopulated region. Original MPU6886 and M5Stack printing remains visible; the annotation does not pretend to be manufacturer text. The other four use estimated UNKNOWN board envelopes. Side/central exclusions preserve native case mounting paths, not asserted physical PCB notches or drill coordinates.

The laser uses only a dark termination behind the nativeφ3 aperture at4mm height; no emitted beam or invented internal barrel mechanics. OLED glass follows the actual native opening, with an inactive14.7×29.42mm area. The factory photo's1.3arrow artwork is not reused as a guest framebuffer; its physical film status remains unresolved.

Grove mouths follow the exact drawing's10mm width/5.2mm height and photo-derived-Y pose. Open cavities/four contacts are independent geometry. Hidden rear housing/tails are explicitly approximate, and no pin1/mirror/mating-fit certification is claimed.

The two orange4P carriers have four nominal3.96mm contacts, a real common mating cavity and four top inspection windows. Width15.8mm and total height10.2mm come from the exact drawing. Native front apertures begin atY5.8 and end atY16; target photos independently show the orange body filling that10.2mm depth. The final carrier matches that evidence, removing an initial missing-body slit that exposed an internal marker. The detachable screw plug and Grove lead are not silently counted as body geometry or separate completed accessories.

Native covers and their printed surfaces separate for viewing; PCB, packages, soldered sockets and optics stay fixed. A visible recessed screw-head envelope follows the back cover; hidden shafts/threads and actual disassembly order remain unverified. Back viewing offsets24mm/28mm ensure UNKNOWN is observable, rather than claiming physical teardown distances. Actual loader reset is exact.

## Printed surfaces and support

Every printed surface uses exact target-photo pixels with fixed source quadrilateral, homography and alpha. Original characters remain intact; no generated labels or whole-device image substitutes are used. Native outer flats/bevels carry the separate surfaces with0.015mm Z offset. The untextured coordinate carrier is invisible so only the alpha-tested original photo defines the visible paper edge; no opaque rectangle or added plastic backing appears under transparent pixels.

Laser front and OLED back photographs show continuous printed sheets over apertures in their corresponding native CAD. Explicit thin-paper reconstruction bridges those apertures at the measured surrounding plane. This is a photo-supported printed-sheet interpretation, not a claim that hidden plastic exists or that the purchased revision has been physically inspected. Internal ceilings are excluded from outer-paper support. Surface checks distinguish native support from bridge areas and measure coverage against effective photo alpha.

Final effective-alpha coverage is99.742%–100% at768px raster sampling. Approximately7.239% of the Laser front's effective alpha and6.169% of the OLED back's alpha use the separately declared bridge; neither is falsely reported as plastic-supported. The HX711 carrier's label centre/four corners independently sit0.015mm above its actual modelled flat top.

## Electrical compatibility

All five use blackGND/red5V power. Signal semantics and voltage domains differ:

- U095: HT7533 provides3.3V internally. Two BSS138 devices separate internal3.3V pullups from external Grove pullups to5V. Its0x68 address is a collision only on the same resolved bus, not across every internal/external host bus. Passive Qwiic adaptation does not resolve the5V external pullup domain.
- U119:5V feeds3.3V regulation and an8.5–9.5V OLED boost. External and display-side4.7k pullup pairs share the3.3V I²C nets, nominally2.35k perline together. Same-address displays need actual separate buses or mux channels. Qwiic3.3V power alone does not meet the5V power requirement.
- U030: HX711 DOUT and PD_SCK have4.7k pullups toVCC5V. This is clocked digital ADC conversion data, not I²C, UART or analogue output. Multiple DOUT outputs must not be shorted by a passive hub. The load-cell side isE+/E−/A−/A+ on3.96mm terminals; capacity/excitation/sensitivity/calibration depend on the actual bridge.
- U066: DIN drives an AO3400A gate through1k with51k pulldown. The schematic's legacy MOSI/MISO names do not make it SPI. White isNC; independent channels need independent verified digital control routes.
- U034: DI is tiedGND; TX drives an SS8050 that switches joinedRE/DE with a5V pullup. RO reaches GroveRX through1k. A/B have4.7k bias, and no120Ω termination is shown. Multi-drop belongs on the differentialA/B side; a Grove hub is not a safe independent UART splitter. Addressing/Modbus framing belongs to host/remote firmware, not an MCU in this converter.

U034's schematic identifies SP485EEN-LTR and a labelled12V-to5V AOZ1282CI path. The exact storefront back photo instead says MAX485 and12V/24V. Both are preserved as a hardware-revision conflict. The buck output joins Grove5V without shown ORing; two active supplies require explicit power-source/backfeed validation. Neither the old label nor a5V power pin certifies24V operation or3.3V-safe UART receive levels.

Each M5Stack host requires its exact enabled I²C/GPIO/UART and power profile. PortA/B/C names are not universal pin maps. Qwiic uses a different connector/protocol/power convention, and other-brand Grove still requires correct rails, roles and transport. All local pin1 poses remain unverified, so every model disables connected anchors/cables.

Manufacturer host EasyLoader/Arduino/UIFlow references were investigated and retained as links. These direct ASIC/transistor Units do not establish an internal accessory-MCU factory image. No loader image was downloaded/executed, and no ESP32/XiaoZhi/M5Burner target was invented.

## Packet refill and LED-strip evidence

Original packet021 includes A035-C/D/E. Fresh per-variant product JSON confirms500mm72LED,1000mm144LED and2000mm288LED, all10mm wide. Family docs already identify SK6812(3535), bare/non-waterproof strips and whitePCB=input/blackPCB=extension. The earlier table-only extraction omitted the prose direction note; the report now records it from the unchanged original acquisition.

3535 nominal XY is known. Exact package height/full submodel, flex/adhesive stack and end-carrier geometry have not yet received an accepted reconstruction basis. All three variants have `featured_image=null`; the nine photos are shared/mixed lengths. The current geometry blockers are provisional evidence gaps, not consumable exclusions or a permanent rejection of source-backed photo estimates. Root's further photo review may resolve them. They are not counted among the five completed previews.

This packet therefore uses U095/U066 plus U034/U030/U119 from this lane's own packet026. The machine-readable lane repack lists all remaining ordered SKUs and preserves other lanes. Future026 starts with U179/U024-V2/U130/U016/U166 unless later evidence changes that order. Pure wire/screw/bracket consumables are not counted; necessary connector/fastener resources remain permitted.

LED-blocker archives retain original acquisition receipts and research bytes. The family-doc derivative removes unrelated public contact/community footer strings and normalizes line endings/padding, separately recording original/archive SHA/bytes and the exact method. Unrelated storefront HTML remains receipt-only in this commit; its raw acquisition is retained in the input checkpoint. Photos, variant JSON and the fixed CAD tree remain original; sanitized HTML is never presented as raw downloaded bytes.

## Checks and reproduction

All77runtime/source artifacts plus five `model.json` files reproduce byte-for-byte offline through `tools/rebuild-accessory-batch21.py`. Dependencies are numpy2.3.5,trimesh5.2.0,Pillow13.0.0,cadquery2.7.0,OpenCV4.12.0.88 andShapely2.1.2. Actual Three checks include complete bounds within0.15mm, no controls/LED/framebuffer or connected anchors, material separation, mounting-path/terminal-opening rays, rigid board/socket inspection and exact reset.

The existing706 knowledge records plus five new records and five definitions pass their validators. Every fetched source is rehashed against its original receipt. Native paper support/effective-alpha checks and evidence privacy are independent records.

55CPU full-assembly views were personally reviewed: eleven per model, adding opposite oblique/end views for the laser aperture and terminal cavities. Five further800×800 full-assembly expanded-back images prove complete UNKNOWN legibility without hiding covers or isolating the board. The review wrapper extends only the camera list of a hash-pinned common renderer; meshes/UVs/world matrices are actual Three output. Browser/WebGL/workbench/iframe, calibrated numerical photo alignment, physical hardware and guest behavior remain pending.

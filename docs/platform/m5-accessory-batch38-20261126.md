# M5Stack accessory packet 38 — 2026-11-26

Five exact Unit SKUs receive reproducible visual models, individual source-backed knowledge and candidate definitions. Shared catalogs/index remain untouched. These are `visual-only` entries: no sensor, display, audio, RF, I²C, CAN, UART, FOC or motor-load behavior is claimed implemented.

| SKU | Geometry and version scope | Interface and compatibility boundary |
| --- | --- | --- |
| U150 NCIR2 | Native assembled case components 0/3, nominal 24×48×8 mm; actual native maximum thickness 8.55 mm retained. Separate unpowered metal/IR window and original printed regions. | STM32F030F4P6 bridges MLX90614ESF-BAA using NCIR2 I²C protocol at 0x5A. Grove 5 V → SY8089 3.3 V, external SDA/SCL 4.7 kΩ pullups. Address 1–127 configurable; not transparent MLX90614 SMBus. |
| U184-EU868 LoRaWAN | Exact EU868 case 0/2, 24×64×8 mm plus 7.4 mm SMA projection. Included 195 mm antenna is a separate inspection resource. | STM32WLE5/RAK3172, EU868 863–870 MHz, LoRaWAN 1.0.3 A/B/C and P2P, UART 115200/8N1. Grove 5 V regulated to 3.3 V; 22 Ω UART series resistors do not prove 5 V level conversion. |
| U158 Glass | No exact STL/STEP found in the pinned tree. Official 42×53×6 mm multi-view drawing and exact photos constrain two covers, spacer/PCB ears, blank transparent panel and white short-profile Grove. | STM32F030F4P6 bridges SSD1309 using I²C 0x3D. Grove 5 V; regulated 3.3 V MCU and boosted 12.5 V OLED, 10 kΩ bus pullups to 3.3 V. Internal SPI is not exposed as Grove SPI. |
| U181 BLDC Driver | Exact case 0/3, 24×32×8 mm; open four-contact mounted header gives 11.3 mm maximum. Detachable mate remains an unmodeled connection resource. | STM32G030F6P6/DRV11873PWPR, Grove-powered 5 V three-phase sensorless drive, I²C 0x65/configurable 1–127. Manufacturer 5 V@508 mA load figure does not establish arbitrary host startup-current capacity. |
| U188-LITE RollerCAN Lite | Exact case 0/2 and unpowered lightpipe 5. Separately reconstructed motor/front mount follows Ø41 mm and 40 mm total-height drawing. No slip ring/top Grove inherited. | STM32G431CBU6/DRV8311, Grove I²C 0x64/5 V; two stacked XT30(2+2) CAN mouths on one side supply 6–16 V. Separate white 5P debug socket. Neither two independent CAN controllers nor implemented daisy-chain is claimed. |

## Sources, transforms and exterior scope

Four original STL files and their MIT licenses are retained at `m5stack/M5_Hardware` commit `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`. Selected triangles remain unchanged under common proper rigid transforms at scale 1; translated print-layout duplicates are excluded. Original bounds, source component identities, transforms and float32 errors are retained. Exact populated-board/supplier-connector CAD was not established by the pinned SKU/product/KiCad/STEP/Gerber survey. Every neutral PCB therefore has a supported reverse UNKNOWN, rather than fabricated component locations.

U181's native back points +Z, requiring `[[-1,0,0,-529.268798828125],[0,1,0,-225.22348022460938],[0,0,-1,8],[0,0,0,1]]`. RollerCAN Lite requires a common proper Z rotation: `[[-1,0,0,-1.0872135162353516],[0,-1,0,0],[0,0,1,42.25],[0,0,0,1]]`. This preserves both shells and lightpipe together. Final rear A is left, Port A right, CAN label below and lightpipe above, matching exact source photos. In model space the stacked CAN pair is on −Y, Grove on −X and debug on +X. A first unrotated CPU review caught the mistaken CAN label covering the native lightpipe; that failed hash and correction are retained.

NCIR2's native maximum 8.55 mm conflicts with the table/drawing's 8 mm; it is not scaled down. Its front button shape remains native and noninteractive. Only source-visible metal can/rings, unpowered optical/indicator surfaces and static labels are reconstructed; hidden sensor/package/board placement remains unresolved.

LoRaWAN's 71.4 mm table length covers the 64 mm case plus SMA, excluding the included 195 mm antenna. The antenna uses its independently specified length and photo-bounded 10±2 mm diameter/profile, straight and detached at X42/Y−32…163. Complete scene bounds are 59×195×10 mm; those are inspection-layout bounds, not official kit dimensions. A separate actual Three check measures the module at 24×71.4×8 mm and the antenna at 195 mm. Six additional camera views focus on the unchanged complete module scene so labels and SMA remain legible. They do not hide geometry or replace world transforms. No exact supplier hinge/thread/feed or RF link is claimed.

Glass retains panel 42.04×27.22×1.25 mm, active area 35.05×18 mm and cover aperture 37×19 mm separately. The 42.04-versus-42 mm panel/assembly rounding remains explicit. A specific short socket, constrained by the independent 6 mm stack and exact photos, avoids forcing the generic 5.2 mm housing through the PCB. Exact hidden stack/contact/key/mating remains approximate. White print is independently masked from black covers; advertising dates/text are not baked onto the blank translucent panel. Transparency is uncalibrated visual approximation. Original exposed-board photographs remain references; hidden component coordinates are not invented.

RollerCAN Lite's product table says 40×40×40 mm, while both assembly/motor drawings specify Ø41 mm and the native base spans 40.0244×40×15.2 mm. The motor diameter and source case are retained. The 14.8 mm central drum, upper mount, Ø12.6 shaft bore and four Ø20-pattern M3 blind holes follow independent drawings; ring seams/profile are bounded approximations, blind holes are untapped and no rotor/stator/winding CAD is claimed. Brackets/flange/loose cables/fasteners are omitted packing or connection resources under the user's consumable scope; none becomes a standalone completed device.

Every photographic print retains original-pixel quad, homography, physical bounds, alpha outline and source/texture SHA-256. Sensor/motor/glass/lightpipe/port/paper materials remain independent of shell tint. Photos retain publisher copyright; the MIT CAD license does not relicense them. Source timestamps, resolved URLs, byte/media/hash receipts, parsed official tables, schematic/dimension PDFs/images, protocol PDFs and relevant repository trees are retained. Space-containing dimension-image URL failures and successful percent-encoded retries remain in the source audit.

## Electrical and firmware boundaries

NCIR2 has a separate internal PA3/PA4 sensor bus; the external MCU protocol supports alarms, emissivity, button/RGB/buzzer, temperatures, saving and address changes. Glass V4 is a buffered drawing/key/buzzer protocol with 64-byte text and 1024-byte picture buffers; no address setter is established. These are future transport facts, not current guest behavior.

BLDC's logical J2 pins are U/V/W/COM. Physical pin 1 and mirrored socket-view mapping remain unresolved. Its V1 protocol distinguishes open/closed loop, direction changes, PWM 0–2047, RPM/PID and saving/address changes. Setting a target does not create a motor simulation. The MCU rail uses the sourced 3.3 V clamp branch and 3.6 kΩ SDA/SCL pullups; this packet does not invent an LDO or high-voltage motor input.

RollerCAN Lite's 5 V Grove and 6–16 V CAN power domains stay distinct. The schematic shows LGS5124 PVIN conversion, a protected 5 V path and DSS34 branch; simultaneous external-supply/backfeed behavior remains unverified. One SIT1044QTK/3 connects EXT_CANH/L. Dual connector-board per-pin parallel routing, termination and local mirrors lack independent evidence, so the second physical mouth does not establish pass-through simulation. Product text says TLI5012BE1000 while schematic U7 says TLE5012BE1000; the conflict remains. The I²C PDF is V2/2024-10-11, CAN uses extended 29-bit IDs/default 1 Mbps and documents 500/125 kbps. They are not silently merged with a newer firmware tree.

Grove/Qwiic compatibility is never inferred from shape or 3.3 V signal rails. All five sources specify Grove 5 V; controller pins, power/current, pullups, address conflicts, UART levels and every physical pin/mirror still require individual verification. All connector/configuration anchors stay disabled. No arbitrary passive hub, address collision, motor-power merge, RF network or rotating cable is enabled by this packet.

Per-SKU firmware surveys separate host/UIFlow examples, internal source and physical installed versions. NCIR2's exact internal repository commit `4e31245a2b8e75c5e488dbbdcf4d129d63ec40a0` has no BIN/HEX; its README title incorrectly says EXTIO2 while the body links NCIR2. Glass source commit `9404bccafcd3fddd3ff785abed9a880d09118e7c` also has no BIN/HEX. Neither is promoted to an installed factory image.

RollerCAN Lite's official link resolves to family source commit `5410e37b6910eb3a80c7446bdfbdd3ce93893389`. README labels SKU U188/current V3/optional slip ring, but the tree contains U188-named V3 and V4 BIN/HEX. Their Git blob SHA-1/bytes and remote paths remain linked only; no binary is downloaded/mirrored/executed and no SHA-256 invented. Exact Lite factory mapping remains unresolved. The byte-pinned upstream README keeps its two original trailing spaces under a file-scoped whitespace attribute; source content/hash remains unchanged. RAK's official AT manual distinguishes RUI3 and legacy ≤1.0.4; the installed RAK version is unknown. The shared M5Burner device snapshot preserves its original `2026-11-26T08:24:58Z` receipt/hash; it is not an exhaustive firmware-project survey. No exact accessory Xiaozhi mapping, ESP32 factory target or real execution is claimed.

## Independent plate and deterministic-manifest correction

The retained baseline commit `910ac80621a9e166c30ff59c5fbef7edd265024d` contains an actual geometry defect in the private offline `shape==plate` extrusion. Its side walls followed input ring winding, and `fix_normals` on separate unwelded faces did not establish solid orientation. Three Glass plates (rear/front cover and OLED mask) and the Roller motor front cap were affected. Exterior loops now run CCW, hole loops CW; top/bottom faces retain their independent +Z/−Z orientation. Native CAD, all non-plate triangles, source plans, retained inputs and textures are byte-identical. No shared renderer was changed.

All four exported float32 solids, welded only for analysis to six decimal mm, are watertight and winding-consistent. Signed volumes are positive and match independently calculated polygon area times depth. Actual `FrontSide` Three boundary rays test known outside faces and every interior hole: baseline Glass 4/16 and Roller 2/7; corrected 16/16 and 7/7. Old failure measurements, original offline receipt and prior review identities remain in `baseline-910ac806-correction-history.json`, `plate-solids-check.json` and `plate-frontside-check.json`.

A new empty-output check also exposed directory-history-dependent artifact-key order in the original unsorted manifest. The manifest is now sorted by filename; all five model identities were refreshed. The other three model objects are semantically identical and have unchanged complete geometry/source/texture bytes. All five complete empty-output rebuilds now match filename sets and every byte. Full assembly/cavity checks and all 38 CPU views were regenerated against the final identities, rather than leaving inherited current-looking hashes. The private branch is absent from every one of the 25 packet13/18/23/28/33 plans and builders; their shared Three-derived plates are a separate implementation. This is a scoped impact audit, not certification of unrelated geometry.

Additional repeatable checks:

```sh
PYTHONPATH=<cv2-and-shapely-install> taskset -c 1-8 python tools/check-m5-plate-solids-batch38.py
node tools/verify-m5-plate-frontside-batch38.mjs
PYTHONPATH=<cv2-and-shapely-install> taskset -c 1-8 python tools/verify-m5-offline-correction-batch38.py
python tools/finalize-m5-plate-correction-batch38.py
```

## Verification

- Knowledge/catalog schemas, source references, retained artifact SHA-256 and stored triangle normals passed.
- Actual Three complete native/derived assembly dimensions passed their declared reconstruction envelopes. Glass/BLDC independent nominal checks and LoRa module/antenna subset checks passed. NCIR2 8.55-versus-8 mm and RollerCAN Ø41-versus-40 mm source conflicts remain explicit.
- Actual gold/purple/reset preserves every non-shell material; inspection/reset restores exact transforms. Reverse UNKNOWN is on supported board surfaces. Zero synthetic controls or connected anchors.
- Nineteen actual Three rays passed: five Grove mouths, four BLDC header housing channels, two SMA resource mouths, two CAN mouths, one debug mouth, four blind motor mounting holes and one center bore. Blind first hits are 2.55 mm from a 0.05 mm offset, retaining 2.5 mm depth. A no-hit within 10 mm means omitted concealed geometry, not certified mating or a complete through-shaft model.
- Empty-output offline reconstruction reproduces the full filename set and every byte (22/18/21/20/32 files).
- Thirty-eight 640 px, six-sample Cycles CPU images: six baseline views per SKU, opposite BLDC/Roller edges and six focused LoRa module cameras. Hash-bound contacts, source/texture calibration and negative findings retained. No browser/WebGL, aligned 1:1 optical fit, hidden mating, guest/RF/FOC output or hardware acceptance is claimed.

## Reproduction

Use the self-contained `tools/requirements-model-batch38.txt` for this packet, rather than the global model pins from another lane. The actual corrected all-five byte rebuild used NumPy 2.3.5, OpenCV 4.12.0.88, Pillow 13.0.0, SciPy 1.17.0, trimesh 5.2.0, networkx 3.4.2, Shapely 2.2.0/GEOS 3.14.1, jsonschema 4.26.0 and referencing 0.37.0. No global package upgrade or model-identity change is part of this dependency clarification.

```sh
PYTHONPATH=<cv2-and-shapely-install> taskset -c 1-8 python tools/rebuild-m5-accessory-batch38.py all --output <empty-output>
python tools/check-m5-accessory-batch38.py --entries docs/platform/research/m5-accessory-batch38-candidates.json
node tools/verify-m5-accessory-batch38.mjs --write
node tools/verify-m5-functional-cavities-batch38.mjs --write
node tools/export-accessory-review.mjs --repo <checkout> --output <scenes> --ids m5stack-unit-ncir2-u150,m5stack-unit-lorawan-eu868-u184,m5stack-unit-glass-u158,m5stack-unit-bldc-driver-u181,m5stack-unit-rollercan-lite-u188
python tools/render-accessory-review.py --prepare <scenes>
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-review.py -- --input <scenes> --output <renders> --size 640 --samples 6 --views original-front,original-back,original-side,gold-oblique,purple-oblique,expanded-back
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-opposite-review.py -- --input <scenes> --output <opposite> --ids m5stack-unit-bldc-driver-u181,m5stack-unit-rollercan-lite-u188 --size 640 --samples 6 --views opposite-original
taskset -c 1-8 blender --background --threads 2 --python tools/render-m5-lorawan-module-batch38.py -- --input <scenes> --output <focused> --ids m5stack-unit-lorawan-eu868-u184 --size 640 --samples 6 --views module-front,module-back,module-side,module-gold,module-purple,module-opposite
python tools/curate-m5-accessory-batch38.py --scenes <scenes> --renders <renders> --opposite <opposite> --focused <focused>
```

Candidates: `docs/platform/research/m5-accessory-batch38-candidates.json`; coordination copy `research/batch38-entries.json`. Integration/publication is separate.

## Final model hashes

| ID | SHA256(model.json) |
| --- | --- |
| m5stack-unit-ncir2-u150 | `22f4e2d44fb9ce72b5e6fa8ddad20b74ff26c3732dd0d5205a805f455c2c7e9a` |
| m5stack-unit-lorawan-eu868-u184 | `89431f8d81fded733bb1f2dd1fad52c2851122a9b9654f08c8475cd04b60b236` |
| m5stack-unit-glass-u158 | `439779944a7ae886e1ca685a6268040a162098c750d65e5a0c4a336a2bacc632` |
| m5stack-unit-bldc-driver-u181 | `dc5af2718dc48311eb300b9eb60111e99f373517dff4187bcd8a452b554ec350` |
| m5stack-unit-rollercan-lite-u188 | `80608f004b2d2fb441c82713ad07f6b5238659d1c07ea8cfd7196209c69cf9ab` |

## Current scope followup

U181 is explicitly a body-only preview: the original official Includes separately lists one HT3.96-4P terminal mate, which is not modeled and is not a consumable. The first catalog/knowledge text and model completeness/omitted-component metadata disclose this gap. The geometry engine and every original artifact remain unchanged; exact before/after actual Three renderer inputs and texture bytes bind the historical CPU images to the new metadata identity. No rerender is claimed.

The current U181 source plan declares `tools/rebuild-m5-u181-scoped.py --output <empty>` as its scope reproducer. Use the original batch038 builder with explicit IDs for the other four models. The historical `all` recipe alone reconstructs the historical U181 scope and is not the current U181 metadata contract. U188-LITE is likewise a limited main-unit/motor preview; included mechanical mounting resources are outside the rendered kit scope and are not separate completed SKUs.

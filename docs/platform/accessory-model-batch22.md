# Accessory model batch 22: five source-backed Unit previews

Five bounded visual reconstructions and exact-SKU interface records are supplied.
The original packet and replacement order are machine readable in the evidence.
A093/A093-B/A093-C remain geometry blockers and do not count as completed models;
U135/U107/U059 are taken from this lane's packet 027 and must not be repeated there.

| SKU | Source interface | Geometry basis and scope |
| --- | --- | --- |
| U172 ToF4M | VL53L1X, default I2C 0x29; 5 V input, HT7533 3.3 V, 4.7 kΩ bus pullups to 3.3 V | Exact native 24 × 32 × 8 mm shells; visible optical package approximated |
| A045 HEX RGB | 37 SK6812; dedicated IN/OUT serial chain and separate power connector, 5 V | Exact target drawing/photos, visible V1.1 PCB; 36 × 31.2 × 6.95 mm against docs 7.0 mm |
| U135 Encoder | STM32F030F4P6, I2C 0x40; 5 V input, HT7533 3.3 V, 10 kΩ bus pullups | Native shells, separate approximate grip/cap/index and two static RGB packages; overall 24 × 32 × 25.4 mm |
| U107 UHF RFID | JRD-4035, UART 115200 bps, 5 V supply; logic high voltage unverified | Exact native 48 × 56 × 11.5 mm shells; source ink/rear label, unknown internal antenna/board |
| U059 Vibration Motor | Yellow DIN to AO3400A through 1 kΩ, 51 kΩ gate pulldown; white NC, 5 V motor rail | Native 24 × 32 × 12.2 mm plastic plus independently drawn 5 mm brass extension: full 24 × 37 × 12.2 mm |

All remain `visual-only`, without guest peripheral/RF/ranging/LED/motor behavior,
encoder or host input mappings, connected cable anchors or hardware acceptance.
The native manufacturer tree is pinned to
`18de3bb3087ea617c38642ba3eedd10dc9f17cbf`. Each source archive retains URL,
resolved URL, UTC acquisition time, byte count and SHA-256. Native shell triangles
receive only a common rigid translation; no arbitrary scale or print-layout
union is used. Alternate print copies are omitted. STL has no embedded unit
declaration; independent mm drawings constrain the interpretation. U107 retains
its shared internal `UNIT_HF_EFID_ASM` header; that name does not establish internal
PCB population or electronics from another RFID model.

U172's XSHUT/GPIO1 are pulled up to 3.3 V and exposed only as test points in the
source schematic. The default 0x29 conflict remains on a passive shared bus;
independent gating/address programming is not installed. U135's MCU reads
PA6/PA7 quadrature and PA5 button and drives two SK6812 from PA0. Those are internal
MCU signals rather than direct host controls. Its fixed source address conflicts
with another 0x40 device on an unisolated branch.

A045 is a directional regenerated LED chain rather than an I2C hub or parallel
GPIO splitter. The target pin-layout figure marks IN GND/VCC/DATA and reverses
the visible OUT ordering. The fourth IN/OUT contacts and two additional PWR
contacts are unlabelled in that figure and remain unknown. The three connector
geometries are independently placed for the photographed board: rear-view IN
is model +X, OUT is −X, and power is −Y. Their open roofs face the rear (−Z).
These source nets do not establish local 3D pin 1 or powered mating.

No exact A045 PCB/mechanical CAD or embedded footprint was found in the fixed
manufacturer tree or linked docs. The photographed bare black board is not a
shell and does not change to gold or translucent purple. Its 37-package array
uses the drawing's 5 mm horizontal / 4.33 mm row spacing; small edge holes,
1 mm board thickness, 3.5 mm package width and 0.65 mm package height are bounded
photo/drawing estimates. Fine lead/component heights and true PCB stackup/routes
are unknown. Target face photos cover known visible regions, with
package/socket areas masked so they do not become duplicate raised structures.
The rear derivative masks the photographed QR label and displays an explicit
UNKNOWN annotation. Physical chain order is not mapped to live 3D LED indices;
static source pixels are not guest RGB output. The single soldered board assembly
is not separated into individual LEDs for inspection.

U107's schematic J1.RX routes to module TXD and J1.TX to module RXD. The source
PinMap's yellow UART_RX/white UART_TX are host-facing names. EN has a 10 kΩ
pullup to 5 V and is not an extra Grove control pin. Signal levels, hidden
antenna shape, RF behavior and safe aggregate supply current remain unverified.
No board or antenna geometry is invented from that sparse schematic.

U059's documented 5 V, 424.35 mA at 10 kHz / 50% PWM is one operating condition,
not a maximum rating or simulated transfer curve. Its rear OUT label is
host-relative; the device input is DIN in the source PinMap. The docs' 32 × 24 ×
8 mm describes the base scope, while the native raised crown reaches 12.2 mm
and the independent drawing adds 5 mm of external brass beyond the 32 mm body.
The full envelope is retained without scaling the CAD. The 7 mm brass end and
offset hole are visible-shape approximations; hidden N20 internals are unknown.

The four enclosed units keep partial UNKNOWN carriers that preserve the visible
mounting bores; these are not fabricated full board layouts. The U135 bare-board
photo is retained, while its hidden assembled carrier remains explicitly partial.
Its target rear photo shows continuous paper bridging the native printable
inspection aperture. A separate planar source paper preserves that observed
bridge at z=0.185 mm; no plastic landing is added, and physical paper thickness
and attachment remain unknown. The push-on grip/cap/index is removed in the
viewing arrangement before the upper case, avoiding shell/knob intersections;
all soldered board/socket features keep one rigid group.

Paper, U107 white ink, board, red/blue/black/white sockets, optics, brass and knob
materials stay independent under shell-only appearance changes. Source crops,
alpha masks, perspective quadrilateral, UV bounds and derivation scripts are
retained. Photo placement, lighting/color and exact fine connector fit remain
uncalibrated. Official photo derivatives have no verified separate open license
and are not relicensed under the project MIT. Bundled cables are consumables,
while necessary sockets and source-observed assembly screws are retained.

A093/A093-B/A093-C are functional output products, not excluded consumables.
The official shared page/variants establish 0.5/1/2 m, 30/60/120 SK6812 LEDs,
10 mm board width, 5 V and nominal 2 A/m. Their strip wires are red VCC, white
GND and green DATA, with a three-wire end and included Grove conversion cable;
these colors must not be read as a standard four-wire Grove map. The available
unlit overview is a small rolled product with covered ends, while other detailed
photos are lit and rolled. No reliable separated uncoiled cross section, coating
thickness/shape or exact PCB/CAD was established. Another review of the same
current official images supplied no new valid section evidence. No 3535/5050
package height, generic seal thickness, coil radius, cable pose or 1:1 claim is
substituted. Their sources, variant identities and blockers are retained. The blocked-strip HTML archives keep the complete product article while omitting unrelated public navigation/contact/footer; source-audit records original and retained hashes/bytes plus the exact extraction method.

Actual Three tests pass full finite bounds, hashes, zero input/connected anchors,
UNKNOWN surface, shell-only material isolation and reset. A separate test checks
all three A045 port directions/roofs, four contacts at 2 mm pitch, 37 unbound
packages and absence of shell recolor, plus clear native mounting bores and rigid
board/socket movement for the four enclosures. Offline rebuilding reproduces all
five metadata/binary/derived texture sets byte for byte. Isolated candidate
catalog/knowledge validation passes; each source archive hash and byte count is
independently checked.

The five final contact sheets and end-view sheet bind 57 manually reviewed CPU
views: 11 each for U172/U107/U059, 13 for the encoder, and 11 for the single bare
HEX board. HEX has no artificial exploded solder joints. CPU review uses actual
Three geometry/UV/world transforms with independent Blender shading and is not
browser/WebGL, guest, calibrated photo-fit or manufacturing-fit acceptance.
CPU-only photo copies move 0.003 mm to substitute polygonOffset; production
vertices stay unchanged. EXTEND sampling matches Three ClampToEdge.

```sh
taskset -c 1-8 python tools/rebuild-accessory-batch22.py all --output /tmp/batch22
node tools/verify-accessory-assemblies.mjs m5stack-unit-tof4m-u172 m5stack-unit-hex-rgb-a045 m5stack-unit-encoder-u135 m5stack-unit-uhf-rfid-u107 m5stack-unit-vibration-motor-u059
node tools/check-unit-batch22-ports.mjs
```

Rebuilding uses numpy, trimesh, Pillow, cadquery/OCP and the installed
DejaVuSansMono-Bold font for the UNKNOWN annotation, without network. CPU review
uses Blender 4.3.2, two threads on CPUs 1–8, the actual Three exporter,
`prepare-accessory-batch7-review.py`, and the shared renderer with explicit end
views. Source maps and final checks are under `evidence/m5stack-accessory-batch22/`
and each product's evidence directory.

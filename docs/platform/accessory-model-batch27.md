# Accessory model batch 27: five Unit previews and interface audits

Five source-backed, bounded visual models are supplied for U165, U152, U128,
U158-B and U146. The packet preserves its original order and local replacements:
U135/U107/U059 moved to packet 022; this packet takes U128/U158-B/U146 from 032.
Those three must not be repeated in the following packet. All five remain
`visual-only`, with no guest protocol, control input, output, RF/SIM behavior,
connected cable anchor or hardware/physical-fit acceptance.

| SKU | Source interface and power | Model scope |
| --- | --- | --- |
| U165 8Servos | STM32F030F4P6 I2C 0x25; 5 V Grove, 3.3 V / 4.7 kΩ pullups; separate HT3.96 9–24 V / 5 V inputs | Native 24 × 55 × 8 mm shells; four 2×3 headers and fitted 4P power socket; full 11.5 mm pin height |
| U152 FlashLight | AW3641EDNR; yellow EN/LightControl, white NC; internal Flash/Torch SPDT, 5 V input | Native 24 × 32 × 8 mm shells and source-visible unlit LED/board |
| U128 CatM | SIM7080G, UART 115200 8N1, 5 V input; host 3.3 V / module 1.8 V translation network | Native 24 × 64 × 8 mm case, approximately 8 mm fitted SMA extension, documented 72 mm unit envelope |
| U158-B Glass2 | Direct SSD1309 I2C 0x3C, solder bridge 0x3D; two parallel Grove ports; 5 V input, 3.3 V / 4.7 kΩ pullups | Exact target drawing and bounded photo reconstruction; 42.04 mm physical panel width, estimated 47 mm external ear height, 6.35 mm depth |
| U146 DigiClock | STM32F030F4P6 I2C default 0x30, four DIP address inputs; two parallel Grove ports, 5 V input / 3.3 V 10 kΩ pullups | Photo/nominal 50 × 31 × 14 mm bare PCB/display assembly; 34 static unlit lenses |

Each model retains exact target documentation, photographs, schematic, available
independent drawing/CAD, source URLs/resolved URLs, UTC acquisition timestamps,
byte counts and SHA-256. Source code and original licenses are retained where
fetched. The manufacturer hardware tree is pinned to
`18de3bb3087ea617c38642ba3eedd10dc9f17cbf`; native selected shell triangles use
only a common rigid translation, without arbitrary scaling or print-layout union.
Alternate print copies are omitted. U165 retains `UNIT_8SERVO_ASM`, U152 `U152`,
and U128 `TX_00_ASM_ASM_1_` internal STL headers; those labels do not establish
other products' electronics or commercial assembly. STL embeds no unit statement.
Independent mm drawings constrain U165/U152; U128's native 24 mm width / 8 mm
depth and 64 mm case scope are compared with official dimensions/photos rather
than claiming a missing independent mechanical drawing.

U165's HT3.96 P5 is pin 1 VCC_5V, pins 2/3 GND and pin 4 HPWR (9–24 V).
The high input feeds SY8303AAC buck conversion to VCC_5V; Grove BUS_5V separately
feeds HX6306P332MR for 3.3 V. Back-to-back AO3401A Q1/Q3 sit between BUS_5V and
VCC_5V, with their gate network tied to HPWR through 100 kΩ and GND through
200 kΩ. The supplied V1.01 schematic does not show an MCU gate control net.
The documentation's programmable motor release/lock language is retained
separately; it is not turned into an invented guest power disconnect. VCC_5V
feeds the 3 A fuse / 10 mΩ shunt and common VM servo rail, monitored through
INA199A1DCKR. Four distinct 2×3 headers carry eight IO/VM/GND channels. They are
servo outputs, not an I2C hub. Header body/pitch/interblock gap, square pins,
four power cavities and recessed contacts are bounded source approximations,
with local 3D contact numbering/key fit unverified. The source front/rear
labels and power print stay independent from plastic and gold-colored contacts.

U152's internal SPDT selects FLASH/TORCH; EN has a 10 kΩ pulldown. Current
source instructions distinguish flash single-wire intensity/timeout control
from torch PWM dimming. No simple GPIO lamp, optical output or mode-switch
behavior is substituted. Its docs PinMap says PORT.C while the exact rear
photo says PORT.B.I/O; both show yellow LightControl and white NC, and the
schematic routes yellow to EN. A host port label does not make this UART.
The target rear source crop preserves its full FlashLight title and paper
boundary, with sampling on the existing native 0.2 mm plane. The visible
white package/yellow die is unlit and has no LED output binding.

U128's SY8003ADFC supplies the module's 3.3 V VBAT rail, while VDD_EXT is 1.8 V;
SS8050 resistor networks bridge the module UART and host NB_RX/NB_TX 3.3 V
signals. J1.RX routes the module transmit path, and J1.TX the receive path.
NanoSIM and I-PEX antenna paths do not create a microSD device or guest cellular
stack. The fitted SMA bulkhead remains with its case in inspection; the board
socket remains with the partial UNKNOWN carrier. Hidden coax length/routing is
not invented. Two static indicator caps occupy the actual native apertures,
verified by front/rear rays; they do not claim an active network indicator.
The source-observed rear upper fasteners are retained, while lower mounting
bores remain open. The included external SMA antenna is a functional RF
resource, not excluded as a consumable: reliable rod dimensions/pivot/assembled
pose were not established, so its separate geometry remains unavailable. The
72 mm preview envelope is the unit body plus fitted bulkhead, without that
unmodeled external antenna. No complete antenna/RF assembly claim is made.

Glass2's two Grove connectors share all four nets. ME6210A33 produces 3.3 V,
and TPS61040 boosts 5 V to 12.5 V for OLED VCC, not for Grove. SA0 has a 4.7 kΩ
pulldown; the documented solder bridge to 3.3 V selects 0x3D. It has no old
Glass STM32/buttons/buzzer inheritance or isolated bus branch. Repeated
0x3C/0x3D addresses remain conflicts on an unisolated branch.

The Glass2 drawing's 40 mm dimension reaches the main-body edge, and its
44 mm dimension reaches the ear-hole centerline. Neither is a complete external
ear height. A roughly 3 mm outer ear radius, estimated from drawing/photo
ratio, yields approximately 47 mm overall height; that estimate is distinct
from the official 44 mm center datum. A retained enlarged arrow crop makes
the distinction reviewable. The hole radius 1.5 mm and 32 mm horizontal pitch
are independent source dimensions. The current docs say 128×64 / active
35.05×18 mm, but the linked old-U158-path ZJY2856KLBAG01 datasheet says
128×56 / active 35.05×15.32 mm. The target revision/mapping conflict remains
unresolved; old full FPC length is not inherited. Physical glass remains blank
and translucent, without baked example UI/serial or guest pixel mapping.

Glass2's rear PCB/window, removable printed lower plate, observed fasteners,
local visible FPC arch/tail and source-bounded power packages are distinct.
Hidden fold length, layer stack, cover material and fastener fit are unknown.
The glass retains its source 1.25 mm thickness with an estimated 0.02 mm seating
clearance to avoid a coplanar optical/PCB surface, not a new landing or scaled
panel. The front plate's material is not declared to be plastic; it and the
bare PCB stay unchanged under shell presets. Removing the front plate exposes
an actual UNKNOWN annotation. Only source lower-board/plate printing is used;
the display/example image and annotation arrows are masked out.

DigiClock's four DIP inputs are PA4/PA5/PA6/PA7 with 10 kΩ pullups and switches
to GND. Its default 0x30 is verified by docs and the host library at
`19ad37a0bd3ba3940954036898f4ed0f80bf511b`. The host code does not establish the
internal nibble-to-address mapping; no guessed 0x30–0x3F formula or actual user
switch state is assigned. HT7533 powers the MCU; TM1637 VDD is supplied from
5 V through B5819WS, and its CLK/DIO are internal. The two Grove ports are a
passive bus branch, not direct TM1637 host wiring or a hub. The bare PCB,
source-known rear silk/passives, bounded chip/DIP volumes, white display package,
34 gray unlit physical lenses and yellow mounting pads remain one soldered
assembly. No live digits, segment-index mapping, RTC or artificial exploded
solder joints are installed. A narrow vertical UNKNOWN annotation is inspected
in a separate high-resolution CPU rear view.

All concealed PCB layouts remain unknown. Native cases use only partial carriers
that preserve source-visible mounting holes, rather than fabricating full board
outlines. Photos and derived textures retain crop/alpha/UV/warp records and
source pixels; masks exclude duplicated elevated components and unsupported
surfaces. Plastic, source paper/ink, PCB, sockets, glass, FPC, optics, metal and
controls keep independent materials. Fine geometry, colors, camera, seating and
fit remain uncalibrated. Official photos/derivatives have no verified separate
open license and are not relicensed under the project MIT. Bundled pure cables,
hex wrench and loose mating connector consumables are not separate models;
functional resources with missing geometry stay explicitly unknown.

Actual Three passes complete finite bounds, source artifact hashes, zero guest
input/connected anchors, UNKNOWN presence, material isolation and inspection
reset. Additional source-specific tests check all Grove mouths/roofs and four
contacts, clear mounting holes, four open HT power cavities, 24 servo pins,
fitted SMA case grouping, native indicator/LED visibility, a blank transparent
Glass2 window with an opaque surrounding frame, and clock/DIP populations.
Independent offline rebuilding reproduces all five metadata, binary and derived
texture sets byte for byte. Candidate catalog/knowledge validation passes, and
all retained source archive hashes/byte counts are independently checked.

The final sheets bind 63 manually reviewed 384 px CPU views plus one 1536 px
DigiClock rear detail, 64 views total, to final model hashes. Independent Blender
shading/transparency is not browser/WebGL, guest, calibrated photo-fit or
manufacturing-fit acceptance. CPU-only photo-surface copies move 0.003 mm to
substitute Three polygonOffset; production vertices remain unchanged. EXTEND
sampling matches Three ClampToEdge. The helper and per-batch builder hashes,
construction estimates, artifact hashes, limits and reproduction evidence are
retained.

```sh
taskset -c 1-8 python tools/rebuild-accessory-batch27.py all --output /tmp/batch27
node tools/verify-accessory-assemblies.mjs m5stack-unit-8servos-u165 m5stack-unit-flashlight-u152 m5stack-unit-catm-u128 m5stack-unit-glass2-u158-b m5stack-unit-digiclock-u146
node tools/check-unit-batch27-ports.mjs
```

Rebuilding needs numpy, trimesh, Pillow, cadquery/OCP and DejaVuSansMono-Bold,
without network. Review uses the actual Three exporter, CPU-only photo
preprocessor, `render-accessory-batch27-review.py`, and Blender 4.3.2 with two
threads on CPUs 1–8. The giant official Glass2 schematic PNG is retained by hash
but inspected through a small PDF-derived render without decoding its 387 Mpx
raster. Final evidence is under `evidence/m5stack-accessory-batch27/` and each
SKU's evidence directory.

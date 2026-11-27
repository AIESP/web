# Accessory model batch 17: four inertial units and TMOS PIR

Five exact-SKU source-backed visual models and interface records are provided.
They remain `visual-only`: there is no guest I2C/register/sensor/pose simulation,
address-switch input, interrupt output or connected cable anchor. Candidate
catalog and knowledge entries are supplied separately for integration.

| SKU | Populated device and I2C address evidence | Model envelope |
| --- | --- | --- |
| U230 DoF10 | BMI270 0x68/0x69, BMM350 0x14, SPA06-003 0x76 | 24 × 24 × 8 mm |
| U231 BMM350 | BMM350 0x14; shared schematic's BMI270/SPA06 values are NC | 24 × 24 × 8 mm; empty selector slot |
| U228 DoF6 | BMI270 0x68/0x69; other sensor/regulator options NC | 24 × 24 × 8 mm |
| U229 DoF9 | BMI270 0x68/0x69 and BMM350 0x14; SPA06 NC | 24 × 24 × 8 mm |
| U185 TMOS PIR | STHS34PF80 0x5A; source interrupt is not on Grove | 24 × 32 × 8 mm |

Each unit has one HY2.0-4P Grove I2C connector: black GND, red 5 V,
yellow SDA and white SCL. The four inertial units use a 5 V to 3.3 V
regulator and 4.7 kΩ SDA/SCL pullups to 3.3 V. The populated BMM350 core has
a separate 1.8 V regulator, while its VDDIO and bus remain 3.3 V. U185 uses
XC6228D332VR-G for 3.3 V and 2.2 kΩ bus pullups. These are source rail facts;
none establishes a level translator or isolated bus branch.

BMI270's documented switch 0/1 selects 0x68/0x69. Its schematic pulldown
suggests the default, while the actual user's position is unknown. A static
photo-based lever does not change a simulated address. Changing BMI270's
address cannot resolve fixed BMM350 0x14 conflicts among U230/U229/U231.
A passive Grove hub shares those conflicts and pullups. Qwiic requires a
verified mechanical/pin adapter and suitable power rail; its 3.3 V supply is
not the specified 5 V board input. Aggregate pullup/current/capacitance and
powered cross-brand mating have not been established.

All five retain their exact official SKU-path printable STL, documentation,
independent dimension drawing, schematic, source photos, URL/resolved URL,
UTC acquisition time, byte count and SHA-256. The manufacturer repository is
pinned to `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`. The four inertial
housing files are byte-identical and retain their `UNIT_DOF6` internal header;
the U185 file retains `U009`. Shared housing labels establish neither PCB
population nor commercial fit. Duplicate print copies are omitted, while
selected native front/back triangles receive only a common rigid translation.
STL declares no units; the unscaled millimetre interpretation is checked
against independent 24 mm dimension drawings.

U185's storefront says 32 × 24 × 5.2 mm; live documentation, the independent
drawing and native shell give an 8 mm overall height. The drawing's 5.2 mm
marker describes the connector opening. The model preserves the 8 mm native
envelope and records the storefront conflict without asserting its cause.

Exact-SKU photo pixels form independent front/rear labels and inertial axis
marks. Flat-paper support is sampled on existing native planes. The TMOS
front mark reaches the existing rounded crown: its projected source pixels
follow native triangles between 7.7358 and 8 mm. No new flat landing or
physical paper topology is invented. Photo material, lens/camera and printing
placement remain uncalibrated. The source repository license is retained;
o separate open license for official photos or their derivatives is verified,
and they are not relicensed under the project MIT.

The red Grove socket is a source-reviewed open-roof approximation: mouth
faces −Y and roof faces +Z, with four contacts at 2 mm pitch and 5.2 mm
opening height. This is different from bottom-insertion Chain sockets.
Local 3D contact 1, detailed keying and insertion fit are unverified, so
connected anchors are disabled. Three inertial units receive a static selector
approximation; U231's unpopulated slot remains empty. TMOS receives its own
visible optical-package approximation rather than inherited U009 electronics.
Fine connector, screw, selector and optical geometry is not measured CAD.

Only a narrow partial UNKNOWN board carrier is estimated. It deliberately
avoids source-visible empty mounting apertures; there is no fabricated full
PCB outline or invented PCB hole layout. Routing, hidden components, stackup
and solder-tail fit remain unknown. The carrier, labels, connector, screw,
selector and optics keep independent materials and rigid assembly transforms
under shell-only gold/purple and expanded inspection. Bundled cable is omitted
as a consumable; the required unit socket and assembly screw are retained.

The actual Three loader passes finite geometry/full bounds, artifact hashes,
zero input/connected anchors, readable UNKNOWN carrier, shell-only material
isolation and inspection/reset for all five. An additional actual-Three test
checks socket mouth/roof, four contacts/pitch, selector presence/omission and
clear mounting apertures by raycast. Independent offline rebuilding reproduces
metadata, binary and derived textures byte for byte. Isolated candidate catalog
and knowledge validation passes, with every retained source archive checked
against its acquisition hash and byte count.

Five contact sheets and an end-view comparison bind 55 final-hash CPU views:
front/back/side, gold oblique/back, purple oblique/back, Grove and opposite end,
expanded front/back. All were visually reviewed. Blender shading/transparency
is independent of WebGL; this is not browser, firmware, calibrated photo-fit
or manufacturing-fit acceptance. The CPU review separates photo-surface copies
by 0.003 mm to substitute Three polygonOffset, leaving production geometry
unchanged. Blender uses EXTEND sampling to match Three ClampToEdge.

```sh
taskset -c 1-8 python tools/rebuild-accessory-batch17.py all --output /tmp/batch17
node tools/verify-accessory-assemblies.mjs m5stack-unit-dof10-u230 m5stack-unit-bmm350-u231 m5stack-unit-dof6-u228 m5stack-unit-dof9-u229 m5stack-unit-tmos-pir-u185
node tools/check-unit-batch17-ports.mjs
```

Rebuilding requires numpy, trimesh, Pillow and cadquery/OCP, with no network.
Review uses the actual Three exporter, `prepare-accessory-batch7-review.py`,
`render-accessory-batch17-review.py` and Blender 4.3.2 with two threads on
CPUs 1–8. Final evidence and exact source archive maps are under
`evidence/m5stack-accessory-batch17/` and each product's evidence directory.

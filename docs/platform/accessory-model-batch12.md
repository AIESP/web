# Accessory model batch 12: Chain ENV/MIC and three Stick HATs

Five exact-SKU interface records and bounded exterior reconstructions are
provided. All remain `visual-only`; no guest UART/I2C behavior, control input,
RGB output, battery/charging model or connected cable anchor is installed.
Catalog/index integration is supplied separately as candidate entries.

| SKU | Interface evidence | Model basis and retained limits |
| --- | --- | --- |
| U234 Chain ENV | STM32G031G8U6, AHT20 + SPA06-003; UART 115200 8N1, 5 V | Exact printable CAD shell; explicitly reconstructed commercial white sensor-window bezel/floor missing from the larger printable opening |
| U226 Chain MIC | STM32G031G8U6, GMI4015P-2C + SGM321YC5/TR; UART 115200 8N1, 5 V | Related U234 lower shell; target MIC top/panel, 10.11 mm circle, slot and shallow icon reconstructed from target drawing/photos |
| U053-D ENV III HAT | SHT30 0x44 + QMP6988 0x70; 3.3 V I2C, G0 SDA/G26 SCL | Exact native main/rear printable shell and target rear paper; no assumed BMM150 population |
| U156 Mini JoyC HAT | STM32F030F4P6 0x54, SK6812, 200 mAh cell | Photo/drawing reconstruction of hollow cradle, pod, contacts, visible cell and joystick; no exact CAD found |
| U157 Mini EncoderC HAT | STM32F030F4P6 0x42, SK6812, 200 mAh cell | Photo/drawing reconstruction with four 4.8 mm knob holes, central cross and grip relief; no exact CAD found |

Every asset retains original sources, download URL/resolved URL/UTC seconds,
hash, byte count, native STL where applicable, source license and a model plan.
The U234 path STL retains the internal header `CHAIN_TOF`; the authoritative path is U234, while that internal label does not certify commercial assembly or sensor population. The manufacturer tree is pinned to
`18de3bb3087ea617c38642ba3eedd10dc9f17cbf`. STL coordinates have no embedded unit
declaration; their 24 mm body envelopes are checked against independent mm
drawings. Native triangles receive rigid transforms without scale. The Chain
shells use a common 180° Z rotation plus translation; the independent rear
reference/UV is normalized 180° accordingly, with its original also retained.
Official photographs and derivatives have no verified separate open license;
they are reference material and are not relicensed under the project MIT.

U234's source printable aperture differs from the commercial photo. The added
white 12 × 10 mm visible bezel/floor surrounds the 6.8 × 4.8 mm sensor window;
its hidden attachment, exact depth and whether it is a separate manufactured
piece are unknown. U226 does not reuse the ENV upper shell or its electronics.
Native lower-shell reuse is explicit, with target-specific upper reconstruction.

The two Chain sockets face the underside (−Z), with their long side along Y.
They are directional UART ports, not an I2C hub. Their source symbol maps are
J1.IO2=TXD1, J1.IO1=RXD1, J2.IO2=RXD2, J2.IO1=TXD2; these are schematic labels,
not inferred local 3D contact numbers. The side paper is cropped from the
exact target photograph and rests 0.015 mm outside the actual native
−11.75 mm face: 897 opaque-mask sample points verify support within 0.001 mm.
No invented raised landing is added. Bottom paper clips the exposed molded
triangle, sockets and unsupported regions. Unknown board surfaces stay visible
through inspection windows and under expanded/transparent viewing.

U053-D has source-specific reversed P1 numbering: 1 GND, 3 SCL/G26, 5 SDA/G0,
7 3V3; the remaining contacts are NC in that schematic. Its document-linked
diagram also draws BMM150, while the target description lists SHT30/QMP6988.
Actual magnetometer population/revision is unknown. The independent drawing
says 20.1 mm including pins, while docs say 20.0 mm; native thickness is
13.75 mm against nominal 13.7 mm. Source geometry is retained without scaling.

U156/U157 each have P1.1=NC(5VIN), .2=3V3, .3=BAT directly tied to the cell,
.4=SDA, .5=NC(G36), .6=SCL, .7=5V and .8=GND. Their extra Grove shares SDA/SCL
and the 5 V rail, with an open rear-facing roof/channel visible in the source
photo. It is a bus branch, not an isolated hub or direct Qwiic 3.3 V power
equivalent. No autonomous regulator/charger route or safe arbitrary powered
host BAT mating is established. Cell leads and hidden controller layouts are
not reconstructed.

The Mini HATs' 24 mm nominal width describes the cradle. U157 explicitly draws
a 24.6 mm knob; U156's unlabelled joystick skirt is a 26.5 mm photo estimate.
Complete modeled control extents are 26.5 × 82.25 × 36 mm and
24.6 × 81.35 × 29 mm respectively. These differ from nominal 81.1 × 24 mm
body scope; approximate control pose/extent uncertainty is about ±1.5 mm.
Fine rear engraving, small indicator-slot/chassis details, cell leads and exact control grip contours are not reproduced. The independently drawn cradle constraints, model envelope and nominal facts
remain separate. No calibrated 1:1 or manufacturing-fit claim is made.

The actual Three loader passes finite geometry/full Box3, retained artifact
hashes, zero input/connected anchors, readable UNKNOWN carrier existence,
shell-only gold/purple material isolation, rigid assembly inspection and reset
for all five. Source-independent rebuilding reproduces metadata, binary and
derived textures byte for byte. Isolated catalog/knowledge validation passes.
Five final contact sheets bind 45 CPU views to final model hashes: original
front/back/side, gold oblique/back, purple oblique/back, expanded front/back.
Independent Blender shading/transparency is not browser/WebGL acceptance.
CPU-only photo surfaces are separated by 0.003 mm to substitute Three's
polygonOffset; production geometry is unchanged by that preprocessing.

```sh
taskset -c 1-8 python tools/rebuild-accessory-batch12.py all --output /tmp/batch12
node tools/verify-accessory-assemblies.mjs m5stack-chain-env-u234 m5stack-chain-mic-u226 m5stack-hat-env-iii-u053d m5stack-hat-mini-joyc-u156 m5stack-hat-mini-encoder-u157
```

Rebuilding requires numpy, trimesh, Pillow and cadquery/OCP; no network.
Review uses `export-accessory-review.mjs`, the explicit CPU-only
`prepare-accessory-batch7-review.py`, `render-accessory-review.py` and Blender
4.3.2 with two CPU threads constrained to CPUs 1–8. Evidence and exact source
archive maps are under `evidence/m5stack-accessory-batch12/` and each SKU's
evidence directory.

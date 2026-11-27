# Stick HAT accessory model batch 7

Five exact-SKU exterior previews and interface knowledge records are supplied.
All are `visual-only`: no guest peripheral, joystick input, RGB output, ADC or
sensor behavior is installed. The candidate catalog entries are delivered
separately; the shared catalog and knowledge index are unchanged by this commit.

| SKU | Interface evidence | Model envelope (mm) | Exterior basis |
| --- | --- | --- | --- |
| U061 NCIR HAT | MLX90614, I2C 0x5A, 3.3 V, G0 SDA/G26 SCL | 24 × 24.9 × 13.7 | Exact manufacturer printable shell; explicit rear aperture modification, target photos and drawing |
| U062 Thermal Camera HAT | MLX90640, I2C 0x33, 3.3 V, G0 SDA/G26 SCL | 24 × 24.94 × 13.7 | Exact manufacturer printable shell; explicit rear aperture modification, target photos and drawing |
| U118 Heart Rate HAT | MAX30102, I2C 0x57, 3.3 V, G0 SDA/G26 SCL | 24 × 24.9 × 13.7 | Exact manufacturer printable shell; target photos and drawing |
| U069-V11 ADC HAT v1.1 | ADS1110, I2C 0x48, 3.3 V, G0 SDA/G26 SCL | 24 × 24.9 × 13.7 | Related older U069 shell, explicitly reused; exact v1.1 photos, drawing and schematic |
| U079 JoyC, without M5StickC | STM32F030F4P6, I2C 0x38; exact BAT/power direction unknown | 106 × 57 × 49.1 | Drawing/photo reconstruction of two exposed boards, controls and empty holder; no manufacturer CAD found |

Each asset retains the original photo, drawing, schematic/protocol where found,
native STL where used, exact URL/download time/hash/byte count and its model
plan. Manufacturer shell sources are pinned to M5_Hardware commit
`18de3bb3087ea617c38642ba3eedd10dc9f17cbf`; MIT license is retained. Official
photographs and their derived textures are reference material with no verified
separate open license, and are not relicensed under the project MIT license.

Native main-shell triangles are rigidly translated without scale. Alternate
print-layout copies are omitted explicitly. U061/U062 printable rear covers
lack the commercial optical apertures: drawing diameters 9.5/9.0 mm are cut with
Blender's exact boolean, with numerical seam repair recorded. Their front paper
bridges the native scored circle, following the commercial photo. Source face
normals are used for flat triangle projection. Paper alpha has a transparent
border to stop clamp-to-edge pixels from bleeding past the actual paper bounds.

U069-V11 is ADS1110, distinct from older U069/ADS1100. Only its prior printable
shell is reused; no prior circuit, reference voltage or input transfer is
inherited. The exact target schematic and HT3.96-2P terminal fact are retained. Target polarity markings bridge the related printable cutout on a thin source-backed paper surface.
The storefront/documentation mass conflict remains unresolved.

U079's independent drawing says 106 × 57 × 49.1 mm, while storefront/docs say
100 × 55 × 50 mm. The model uses the drawing without rescaling. It contains no
host and an empty holder, matching the official rear photo; the supplied cell is
not reconstructed. PCB outlines, concealed layers, 1.6 mm thickness, standoffs,
gimbals and package heights are disclosed approximations. Separate upper/rear
source photos are rectified and clipped to their board support and holes;
raised components/holder and exterior-edge-connected white photo background
are excluded. Enclosed printed white silkscreen is preserved. The official
protocol's duplicated right-Y register label is recorded as ambiguous.

Unknown board layouts carry readable `UNKNOWN` on actual board placeholders.
PCB, header, pins and electronic features stay together during inspection;
paper stays with its shell/board carrier. Shell-only gold/purple settings leave
paper, optics, boards, headers and controls unchanged. JoyC has no invented
external shell. The exact HAT header-local pin1 pose and insertion fit remain
unverified, so all attachment anchors have `allowConnections:false`. These
models do not authorize a working HAT stack, Grove/Qwiic connection or hub.

Validation uses the actual Three model loader with deterministic image-decode
doubles: geometry/bounds, artifact hashes, zero input/connected anchors,
shell-only material isolation, `UNKNOWN` surfaces, rigid inspection and reset
all pass for the five final models. An independent rebuild reproduces
`model.json`, `geometry.bin` and derived textures byte for byte. The isolated
catalog validator and knowledge test also pass. Receipts are under
`evidence/m5stack-accessory-batch7/` and each product evidence directory.

The five review contact sheets contain official references plus 45 independent
Blender CPU views: original front/back/side, gold oblique/back, purple
oblique/back, expanded front/back. CPU-only preprocessing moves exported
photo-surface copies 0.003 mm along their normals to substitute for Three's
WebGL `polygonOffset`; production assets do not move. Blender shading,
transparency and font rendering are separate approximations. These views
support visual inspection, not browser/WebGL acceptance or independently
aligned 1:1 photographic accuracy. Hidden geometry and camera calibration remain
unverified.

Rebuild and review:

```sh
python tools/rebuild-accessory-batch7.py all --output /tmp/batch7-rebuild
node tools/verify-accessory-assemblies.mjs m5stack-hat-ncir-u061 m5stack-hat-thermal-u062 m5stack-hat-heart-u118 m5stack-hat-adc-v11-u069v11 m5stack-joyc-u079
node tools/export-accessory-review.mjs --repo "$PWD" --output /tmp/batch7-scene --ids m5stack-hat-ncir-u061,m5stack-hat-thermal-u062,m5stack-hat-heart-u118,m5stack-hat-adc-v11-u069v11,m5stack-joyc-u079
python tools/prepare-accessory-batch7-review.py /tmp/batch7-scene
python tools/render-accessory-review.py --prepare /tmp/batch7-scene
blender --background --threads 2 --python tools/render-accessory-review.py -- --input /tmp/batch7-scene --output /tmp/batch7-views --size 384 --samples 6
```

The rebuild needs numpy, trimesh, Pillow, OpenCV, cadquery/OCP and Blender 4.3.2;
no network is needed once the retained source assets are present.

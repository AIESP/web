# U188-LITE visible bearing lip correction

The `b085f700cfeb0053d704ca34636c30dd4b12c2b3` model contains a real visible-geometry defect: its existing `motor-bearing-rim` occupied Z39.65–39.95 mm inside an opaque `motor-front-cap` spanning Z37.5–40 mm. All 24 whole-assembly front rays hit the black cap. The exact official front and oblique photos show a silver lip. This correction changes that local geometry, rather than relabeling the old acceptance.

The cap now consists of a lower annular support Z37.5–39.2 mm and an upper cap/pocket Z39.2–40 mm. A separate 64-segment metallic annulus, ID12.6/OD15.0 mm, sits at Z39.2–39.85 mm. Its top is genuinely recessed 0.15 mm below the black cap, with 0.15 mm radial display clearance. Its footprint rests on the lower support; it does not intersect the upper cap. No image covers its metallic carrier, and no observable black/metal faces share a plane.

Official `dimension-image-3` identifies the nominal Ø12.6 (+0.1/0) shaft bore; it does **not** supply a bearing OD or part number. A fixed exact-SKU front-photo ROI and repeatable Canny/ellipse measurement give matched-axis OD14.607/14.639 mm and a conservative cross-axis range14.421–14.828 mm. Rounded OD15.0±0.5 mm is an explicit visual estimate. Ring depth0.65±0.3 mm, pocket depth0.8±0.4 mm and display clearance are bounded reconstruction choices, not supplier tolerances. The deeper visible shaft/bearing internals, ball/seal type, retention and Ø6 magnet aperture global Z remain unresolved and unmodeled. This is a partial lip/support reconstruction, not a full bearing assembly or fit certification.

The original exact manufacturer case/lightpipe triangles, all source files and textures, and 31 other native/generated parts remain byte-identical. Four existing mounting cavities are retained. The earlier outer-CCW/hole-CW closed-sidewall correction remains active; neither the private batch38 builder nor any shared renderer changes. No catalog, knowledge index, behavior, input, connection permission or motor animation changes.

| Check | Result |
|---|---|
| Whole-assembly front first hit | baseline0/24 → current24/24 metal |
| Real seat / metal inner wall | 8/8 / 4/4 |
| Actual FrontSide outer/inner/top/bottom/M3 boundaries | 18/18 |
| Exported three solids | watertight, consistent winding, positive volume; independent polygon-area×depth matches |
| Native and other part chunks |31 byte-identical |
| Empty-output offline rebuild |32 files, exact file set and every byte |
| Current strict knowledge schema |Draft2020-12 + FormatChecker + Registry,0 errors; all source references exact |
| New CPU review |12 views at640px,12samples,2threads,CPU1–8; source/front/oblique/baseline comparison manually reviewed |

Current model SHA256: `309e7a39d7915faa762df45a9e3b36f4a812f9ab4cec0ad03ffe13f630dbfb96`; geometry: `c8a07c103acb96943eba8ddc21ee40669e427fc6a61439d69b3cec19b4de8c8c`. Source timestamps, URLs, hashes and license receipts are retained unchanged. The previous model/plan/bin, reviews, original inward-wall negative and subsequent buried-ring failure remain under `docs/platform/evidence/m5stack-unit-rollercan-lite-u188/bearing-correction/`.

Reproduce with the self-contained `tools/requirements-model-batch38.txt` environment (Python3.12.14; Shapely2.2.0/GEOS3.14.1). Source edge extraction adds no dependency beyond its pinned cv2/Pillow. Blender4.3.2 is separate. All heavy Python/Blender processes must inherit CPU affinity1–8.

```sh
PYTHONPATH=<pinned-model-environment> taskset -c 1-8 python tools/measure-m5-u188-bearing.py
PYTHONPATH=<pinned-model-environment> taskset -c 1-8 python tools/check-m5-u188-bearing.py
node tools/verify-m5-u188-bearing.mjs
node tools/verify-m5-accessory-batch38.mjs --ids=m5stack-unit-rollercan-lite-u188
node tools/verify-m5-functional-cavities-batch38.mjs --ids=m5stack-unit-rollercan-lite-u188
node tools/export-accessory-review.mjs --repo . --output <scenes> --ids m5stack-unit-rollercan-lite-u188
python tools/render-accessory-review.py --prepare <scenes>
taskset -c 1-8 blender --background --threads 2 --python tools/render-m5-u188-bearing.py -- --input <scenes> --output <renders> --size 640 --samples 12
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-opposite-review.py -- --input <scenes> --output <opposite> --size 640 --samples 12 --views opposite-original
python tools/finalize-m5-u188-bearing.py --scenes <scenes> --renders <renders> --opposite <opposite> --baseline-renders <retained-baseline-render-output> --schemas <current-schemas>
```

For the baseline render, use the retained b085 model, its unchanged source/texture files, and the same actual Three export/camera-only wrapper. The curated baseline images are also retained and hash-bound. Packet38 aggregate rows refresh only U188; other four source and model identities are unchanged. CPU/Three evidence is not browser/WebGL, aligned1:1 optical-fit, electrical, physical rotation or hardware acceptance.

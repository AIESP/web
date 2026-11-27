# M5Stack accessory packet 23 — 2026-11-26

Five exact functional SKUs receive source-backed visual models and knowledge records. Shared catalogs/index are untouched. All candidate entries remain `visual-only`: no guest GPIO/UART/LED/optical/magnetic/GNSS behavior or fabricated wires.

| SKU | Source geometry / extent | Electrical identity and connection boundary |
| --- | --- | --- |
| A093-D | Exact storefront variant **300 LED / 5m**; family unpowered end photo +10mmFPC/5050/60m⁻¹ facts. No exact native CAD; full5000mm and300packages in explicit compact inspection pose. | Red5V / whiteGND / greenDATA;800K/S. Current budget5V@2A/m is separate from host GPIO levels/Grove power. Loose lead/socket internals and adapter mirror unresolved. |
| U065 | Exact native24×32×8mm assembled case, source components0/3;3mm receive aperture separate. | ISO103 RX, whiteDOUT/yellowNC. Receiver output directly joins10kVCCpullup/20kGNDpulldown node; high-Z3.33V at5V is an inference, not guaranteed driven VOH. |
| U084 | Exact native24×32×8mm assembled case, components0/3. | HT7533→3.3V;3×A3144E +74HC08D on3.3V. White active-lowOUT/yellowNC;5VGrove supply does not imply3.3Vwhole-module Qwiic power compatibility. |
| U190 | Exact native24×64×8mm case, components0/2. Separate7.4mmSMA extends module to71.4mm. Included antenna38×36×13mm reconstructed separately. | ATGM336H/AT6668;1152008N1, UnitRXyellow/UnitTXwhite. No legacy9600/AT6558 facts. SMA female thread/socket appearance is approximate and disabled. |
| U144 | Exact native24×40×8mm case, components0/2. Source-profile hollow red cap and blue switch bring total24.3mm. | HT7533→3.3V; whiteKEY_OUT pullup3.3V, yellowSK6812-3535DIN, VDD3.3V andDOunconnected. BackIN/OUT are host directions. |

## Geometry provenance and uncertainty

Native CAD from `m5stack/M5_Hardware` is pinned to `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`; original STL and MIT license remain with each applicable asset. Only assembled components are retained; translated print-layout duplicates are listed as omissions. Every source triangle is preserved with a common proper rigid matrix, no global scale-to-bounds. Matrices, component bounds, source hashes/timestamps/final URLs and float32 errors are in model plans and verification receipts. Manufacturer photographs/drawings retain publisher copyright; no open photo license is invented.

U144 final matrix is `[[-1,0,0,14.1],[0,0,-1,-20],[0,-1,0,3],[0,0,0,1]]`. An earlier thickness mapping sealed the Grove mouth and is retained as a negative finding. Final actual Three ray reaches socket interior after4.84mm.

A093-D uses4950mm analytical Archimedean spiral +30mm raised/twisted transition +20mm flat end =5000mm. The earlier20mm inner straight tail intersected the first turn; it was removed without changing length or LED count. Chosen25mm starting radius/3.6mm radial pitch/15mm lift are inspection-layout parameters, **not official coil dimensions or certified bend radii**. A sampled adjacent-turn centerline gap minus coating thickness is0.774mm; this is not exhaustive collision certification. The actual last20mm of the same FPC carries a neutral reverse UNKNOWN; it adds no second board/length. Only one representative unpowered5050 face is repeated; full hidden traces/resistors/pad layout remain unknown.

Photo-bounded strip coating width10.6±0.6mm, front height3.0±1.0mm, package height1.7±0.4mm are constrained by10mmFPC/5×5mm package references. FPC thickness0.35±0.2mm is an explicit placeholder. Exact coating profile, leads/locking connector internals and real roll radius are unknown. Power-marketing images are shape/context references only and are never baked as lit LED output. Source quad/rectification/alpha proofs are retained.

U190 full91×71.4×13mm displayed bounding box is a side-by-side inspection layout for two functional bodies, not an assembled kit size. The factory1mcoax/plug, strip conversion cable/loose leads/reel are retained as connection/packing resources, excluded from standalone completion under the no-consumables scope. No cable is displayed as a verified connection. SMA ring threads are a visible approximation; antenna corner/wall geometry and both internal PCBs are neutral placeholders.

Case-visible/profile additions are roughly±0.8–1.5mm image reconstructions where no supplier CAD exists; this is not manufacturing tolerance. Internal board outlines/stack/component coordinates are unresolved and reverse UNKNOWN is placed on supported board geometry. Every source paper has a separate original-pixel quad, homography, outline, optional holes, and actual carrier. GPS antenna label is corrected by original edge intersections and a conservative gold-paper silhouette mask, retaining all real print without repainting text or importing surrounding housing/background.

## Checks and retained evidence

- Knowledge + candidate catalog schemas, source IDs, retained-file SHA256, geometry normals and metadata hashes passed.
- Actual Three loader tests include native plus derived PCB/socket/label geometry; complete assembly envelopes passed. The U065/U084/U144 independent nominal checks are within0.04mm; U190 kit layout and flexible strip pose are explicitly separate from independent physical dimensions.
- Actual gold/purple/reset preserves paper/PCB/connector/keycap materials; inspection/reset keeps board/ports fixed and returns exact transforms. Zero synthetic controls and zero connected anchors.
- Actual cavity probes: four Grove centerlines each4.84mm clear; U190 SMA has no hitwithin10mm because concealed RFcontact is unmodeled. Strip lead boundaries have no modeled mating housing and are explicitly not-applicable, rather than vacuous socket success.
- Empty-directory offline rebuild copied all retained sources and reproduced every asset filename and byte identically. See `evidence/m5-accessory-batch23/offline-rebuild.json`.
-31 independent Cycles CPU images from actual exported Three meshes/UV/world matrices; per-SKU source/CPU contact, rectification calibration and hash receipts are retained. Thin vertically wound strip is edge-on in front/back orthographic views; an additional oblique uses studio irradiance normalized to a40mm Unit scale.
- Negative findings preserve former strip self-intersection, U144 sealed port and antenna label crop hashes. No browser/GPU, optical1:1 fit, hardware or guest-operation acceptance is claimed.

## Rebuild and verification

```sh
PYTHONPATH=<cv2-and-shapely-install> taskset -c 1-8 python tools/rebuild-m5-accessory-batch23.py all --output <empty-assets-output>
python tools/check-m5-accessory-batch23.py --entries docs/platform/research/m5-accessory-batch23-candidates.json
node tools/verify-m5-accessory-batch23.mjs --write
node tools/verify-m5-functional-cavities-batch23.mjs --write
node tools/export-accessory-review.mjs --repo <checkout> --output <scenes> --ids m5stack-led-strip-a093d,m5stack-unit-laser-rx-u065,m5stack-unit-hall-u084,m5stack-unit-gps-sma-u190,m5stack-unit-key-u144
python tools/render-accessory-review.py --prepare <scenes>
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-review.py -- --input <scenes> --output <renders> --size 640 --samples 4 --views original-front,original-back,original-side,gold-oblique,purple-oblique,expanded-back
taskset -c 1-8 blender --background --threads 2 --python tools/render-m5-accessory-batch23-strip.py -- --input <scenes> --output <opposite> --ids m5stack-led-strip-a093d --size 640 --samples 24 --views opposite-original
python tools/curate-m5-accessory-batch23.py --scenes <scenes> --renders <renders> --opposite <opposite>
```

Factory/internal firmware investigation is separate: official Arduino/UIFlow host examples are not accessory factory images. No standalone accessory ESP32 identity/image or Xiaozhi mapping was established; external AT6668 firmware version/image remains unknown. No firmware was mirrored or executed.

## Final model hashes

| ID | SHA256(model.json) |
| --- | --- |
| m5stack-led-strip-a093d | `2eccc40f4767f6b0eb460437fdb5780c5b73bb2f6cf75eb54709d4b855630416` |
| m5stack-unit-laser-rx-u065 | `368564cff7773eb12e7efc2e548c29685151a04f461ccc1a953acb22690becbe` |
| m5stack-unit-hall-u084 | `c1eb9f5b14edad3ee4c11a37c5fc8c36fc0f4b9abfb006f603acc761762029b7` |
| m5stack-unit-gps-sma-u190 | `b22ab6000cb60a4ddb32e9b7bf1c4221674b297d041a1093d44bb02a4876021a` |
| m5stack-unit-key-u144 | `d2d0d2d5ab96091d7ee6956048ae1f072efaf3011461891050c9d0bd2fed7d42` |

Candidate definitions: `docs/platform/research/m5-accessory-batch23-candidates.json` (coordination copy `research/batch23-entries.json`). Integration/publishing is a separate step; this packet does not edit catalogs or declare electrical behavior.

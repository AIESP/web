# M5Stick HAT models: batch 4

This batch adds five source-backed HAT exterior candidates and per-SKU electrical knowledge. All five remain `visual-only`; none installs a guest GPIO, PWM/audio or I²C peripheral route. Their 8-pin header is visual geometry with unknown local pin1 orientation and insertion fit, so connected attachments remain disabled.

| SKU | Accessory | Drawing envelope in model axes (mm) | Source geometry |
| --- | --- | --- | --- |
| U054 | PIR HAT, AS312 | 24 × 25 × 20 | Exact manufacturer main/back printable shells; lens, header, fasteners and paper added from target references |
| U055 | Original Speaker HAT, PAM8303 | 24 × 24.94 × 13.7 | Target drawing/photo reconstruction, including 82 separate grille holes; exact SKU CAD not found |
| U072 | ToF HAT, VL53L0X | 24 × 20 × 13.7 nominal | Exact manufacturer printable shells; exported body is about 0.1 mm longer than the independent drawing |
| U073 | Joystick HAT, STM32F030F4P6 | 24 × 34.94 × 16.7 | Target drawing/photo reconstruction; exact SKU CAD not found |
| U134 | Ambient Light HAT, BH1750FVI | 24 × 24.9 × 13.7 | Exact manufacturer main/back printable shells; optical window, header, screws and paper added from target references |

Lengths include the visible header pins. The retained manufacturer CAD revision is `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`. Selected assembled components receive one common translation. Duplicate print-layout copies are omitted. No source mesh is scaled to match the target specification. The official printable shells are not a complete PCB or internal assembly.

U072 has a measured source difference: its CAD body is approximately 15.1 mm, while its independent drawing labels 15.0 mm. With the unshortened 5 mm visible pins, the geometry is approximately 20.1 mm long rather than the drawing's 20.0 mm. The validation receipt keeps this as a failed dimension check with an explicit known-deviation explanation; source triangle fidelity still passes.

Other retained source differences are relevant to correct identity:

- U055 is the original PAM8303 accessory, not U055-B. Its schematic powers amplifier VDD/PVDD from **5VOUT**; 3.3 V supplies the shutdown pull-up. G26 supplies the coupled analog/PWM audio input, and G0 is shutdown. The documentation's abbreviated pin table does not describe the amplifier's full supply circuit. This accessory is not I²S.
- U055 documentation gives nominal dimensions 25 × 24 × 14 mm, while the drawing resolves 24.94 × 24 × 13.7 mm. Storefront weight 5.0 g differs from the exact documentation's 5.5 g.
- U073's storefront specification gives 100 × 55 × 50 mm and 81 g, which conflict with the exact-SKU documentation and dimension PDF: 34.9 × 24 × 16.7 mm and 8.5 g. The drawing resolves total pin-inclusive length to 34.94 mm.
- U134's official Model Size URL has the filename `U118_model_size_page_01.png`. Its 3.3 × 5.6 mm aperture and 24 × 24.9 × 13.7 mm envelope match U134 photos, CAD and specifications. The filename mismatch remains in the source record rather than being silently corrected.

The source packages retain documentation, dimensional drawings, available schematics, exact-SKU reference photographs, available STL and MIT license, and the official HAT/Stick compatibility JSON snapshots. Every actual fetched source has URL, final URL, UTC time, media type, byte count and SHA-256. Software/EasyLoader references discovered in the documentation remain linked references without invented binary hashes or execution claims.

Each model contains one visible row of eight male pins. Schematic P1 numbering and the official compatibility tool use reversed index views for the audited U054/U055 signals. For example, U054 G36 is schematic P1 pin 4 and compatibility index 5; GND is schematic pin 1 and compatibility index 8. These records do not establish the geometry-local header view. Exact host signal roles and 3.3 V logic are recorded independently, with the original U055 dual 5 V / 3.3 V requirements preserved.

All models retain an `UNKNOWN` partial board placeholder rather than invented traces or component layout. Its viewing group includes the header body and all eight pins. Front shell and rear cover are separated along Z for inspection; paper follows its carrier and remains independent of shell recoloring. Two photograph-confirmed rear screw heads are modeled; the hidden fastener lengths and exact standard are unknown. Photo crops exclude screw heads, notches and the joystick's separately modeled shaft. U054's lens omits Fresnel microstructure, and the U055 background disc is not an acoustic model.

Rebuild offline:

```sh
python tools/rebuild-accessory-batch4.py all --output /tmp/stick-hat-rebuild
```

The helper checks retained source hashes and refuses published output paths unless `--publish` is explicit. Five model JSON files, geometry binaries and derived label textures were rebuilt in a separate directory and compared byte for byte. Knowledge/catalog schemas, source references, artifact hashes, guest-input exclusion, disabled unverified attachment and 21 geometry/fidelity checks are recorded under `docs/platform/evidence/m5stack-accessory-batch4/` and each SKU's evidence directory. Twenty geometry checks pass; the U072 nominal-length source deviation remains explicit.

Browser appearance, source-photo alignment, transparent/gold/purple material modes, assembly/expanded UNKNOWN readability and insertion close-ups remain separate validation. No 1:1 manufacturing fit, firmware compatibility or hardware validation follows from these exterior checks.

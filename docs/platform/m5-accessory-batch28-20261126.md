# M5Stack accessory packet 28 — 2026-11-26

Five exact functional accessories receive reproducible visual models, source-backed knowledge and candidate definitions. Shared catalogs/index are untouched. All entries remain `visual-only`: no GPIO, I²C, UART, audio, MIDI, biometric, storage or power behavior is declared implemented.

| SKU | Native geometry / source scope | Interface and compatibility boundary |
| --- | --- | --- |
| U011-B | Case components 0/2, 24×32×10.2 mm; independent open 2×5 header and ten contacts at 2.54 mm pitch. | STM32F030F4P6, configurable I²C address, default 0x45. Grove 5 V; HT7533 and SDA/SCL 10 kΩ pullups at 3.3 V; IO at 3.3 V. Multiple units require distinct addresses, pullup and current checks. This is an MCU expander. |
| U197 | Case 0/2 and unpowered lightpipe 5; 24×48×8 mm. Native TF aperture and separately reconstructed 3.5 mm jack. | N9301, UART 9600 8N1, MP3/WAV, FAT16/FAT32 ≤32 GB. Insert card before power-on. Board SPI belongs to N9301 and is not Grove SPI. UART 470 Ω series resistors do not establish level translation; VDDIO voltage remains unresolved. |
| U187 | Case 2/4 and lightpipe 0; 40×48×25 mm. Two independent DIN-5 sockets, two MIDI TRS jacks and one synthesized stereo TRS jack. | SAM2695, official UART 31250. Fresh storefront still says 31520; conflict retained. Bypass and Separate routing are distinct. Serial logic, MIDI and stereo audio are separate domains. |
| A068 | Only battery-back shell 0; native 24×48×13.3 mm versus official 24×48×12 mm table. Conflict retained without scaling. | 400 mAh pouch, photo 3.7 V/1.48 Wh; red B+/black G. M5Camera/X/F named compatible; TimerCAM explicitly excluded. No Grove 5 V, Qwiic or charger compatibility inferred. |
| U008 | Case 0/3; 24×48×8 mm. Independent 12.9×13.5 mm sensor frame and original unpowered capacitive surface crop. | FPC1020A default 19200 UART; 9600–115200 is a configurable range. Grove 5 V → HT7533 → 3.3 V sensor. Unit RX yellow/TX white; 3.3 V whole-module power compatibility is not established. |

## Geometry and photographs

All original STL files and separate MIT licenses are retained, pinned to `m5stack/M5_Hardware` commit `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`. Selected source triangles are preserved under common proper rigid transforms, scale 1. Source component bounds, matrices, float32 errors and omitted print-layout duplicates are recorded. Native lightpipes remain unpowered and independent of shell tint.

U011-B and U008 native back faces point +Z. Proper rotations keep the actual blank/sensor front and M5-embossed back distinct. U011-B matrix is `[[-1,0,0,-173.26882934570312],[0,1,0,-217.22348022460938],[0,0,-1,8],[0,0,0,1]]`; U008 is `[[-1,0,0,-0.0015888214111328125],[0,1,0,-12.001625061035156],[0,0,-1,-22],[0,0,0,1]]`. U197/U187 use common translations. Every matrix remains in its plan.

A068's STL also contains a 40 mm camera counterpart with lens aperture and ears (components 2/3). That separate camera structure is excluded from the standalone battery; component 1 is a print duplicate. The real 13.3 mm battery-shell span is retained. Its 18.8×32×8 mm cellpack and protective-wrap region are photo estimates (roughly ±1 mm), not supplier CAD inferred from the printed 802030 code. Foil print and covered-circuit/tape appearance use retained exact source photographs on independent carriers. Hidden cell/protection layers remain UNKNOWN; the source does not establish a populated mainboard, so none is invented. Leads/plug are connection resources, not standalone consumables or connected wires.

Other boards use neutral case/port-space constrained placeholders with supported reverse UNKNOWN. Schematics do not establish component coordinates. No exact populated PCB or supplier connector CAD was found in the pinned tree's SKU/product/KiCad/STEP/Gerber search. Header, DIN, TRS and Grove appearances remain explicit approximations; exact keyways, concealed contacts and mating fits are unresolved. All anchors are disabled; logical pinmaps never become proof of physical pin 1 or mirror orientation.

Every photographic surface retains its original-pixel quad, homography, physical carrier, alpha outline and texture hash. Printed fingerprint artwork stays on back paper; the unpowered capacitive sensing surface is independent. U008's initial quad top 144 clipped lettering beginning at pixel Y140; the final actual paper edge at Y125 restores the complete heading. Photo copyright remains with the publisher; it is not relabeled MIT. Surface colors and CPU lighting are not calibrated coating samples.

## Electrical and firmware records

U011-B P2 logical pins 1–8 are IO0–7, 9 is VCC 5 V, 10 is GND. The printed 2×5 order and unverified 3D view are separate. Official v1/v3 protocols are retained. Internal source commit `26239d901fff70211b21f02bf94b6bd21c233911` discovers `Firmwares/U011-B_EXTIO2_STM32_V3_JIE_20250311.hex`: linked only, Git blob SHA-1 available, no invented SHA-256, no mirrored/executed image and no ESP32 factory-image claim. Physical firmware version is unknown; v3 PWM/I²C IAP is not silently assigned to every unit. Protocol repository is pinned to `fcf67c4b16e9b27f9f57ec5ec01ec01efd8e7fec`. Direct API 403 failures and successful connector fallback remain in evidence. The byte-pinned upstream firmware README keeps its three original trailing spaces under a file-scoped whitespace attribute; its content/hash is unchanged.

U187 Separate routes Unit RX (host TX) to SAM2695 and OUTPUT; Unit TX (host RX) is attached to INPUT but documented as floating/no effect. Bypass routes Unit RX only to SAM2695, lets Unit TX receive INPUT, and directly connects INPUT↔OUTPUT. Two TRS jacks carry MIDI; the third carries synthesized stereo audio. Printed DIN/TRS logical pins are not claimed mapped onto reconstructed local socket views.

U197's TF slot is visual and knowledge metadata only. This packet does not claim a guest mount or prepared card. A future runtime/storage entry must prepare or preserve its local 64 MiB FAT32 resource under `tf-cards.md` and implement N9301 transport before exposing storage to the guest. U008 EasyLoader is an M5Core host-test entry, not FPC1020A internal firmware; no EXE was downloaded.

Per-SKU firmware surveys separate official UIFlow documentation, host examples, internal source and unknown chip-ROM versions. The shared official M5Burner device snapshot retains its real `2026-11-26T08:24:58Z` receipt/hash. No exact accessory board target is established; this is a device-catalog survey, not an exhaustive claim over every project. No exact accessory Xiaozhi mapping or real execution is claimed.

## Verification

- Knowledge/catalog schemas, source references, source/artifact SHA-256 and normal winding passed.
- Actual Three complete native and derived assembly envelopes passed. Four independent nominal checks are within 0.04 mm; A068's explicit 13.3-versus-12 mm conflict remains. Its model matches the retained native span.
- Actual gold/purple/reset preserves board, paper, cell, connector, sensor and lightpipe materials. Zero synthetic controls and zero connected anchors. Inspection/reset restores exact transforms.
- Twelve actual Three centerline probes passed: four Grove, IO header, U197 audio/TF, two DIN and three MIDI/audio TRS. TF is a native-aperture-only check (≥0.8 mm); other probes require ≥2 mm. No-hit within 10 mm means hidden contact/cage is unmodeled, not proven mating fit. The battery lead boundary is explicitly not-applicable.
- Final empty-output offline reconstruction reproduces the full filename set and every byte for all five models.
- Thirty-two independent 640 px Cycles CPU images, six samples: original front/back/side, gold/purple oblique, expanded reverse, plus opposite IO/MIDI edges. Per-SKU hash-bound contacts and source/texture calibration are retained. No browser GPU or aligned 1:1 optical-fit acceptance is claimed.
- Negative findings preserve earlier Grove datum, TF-mouth center, MIDI audio Z and U008 title-crop mistakes with failed hashes/numbers and corrections.

## Reproduction

```sh
PYTHONPATH=<cv2-and-shapely-install> taskset -c 1-8 python tools/rebuild-m5-accessory-batch28.py all --output <empty-output>
python tools/check-m5-accessory-batch28.py --entries docs/platform/research/m5-accessory-batch28-candidates.json
node tools/verify-m5-accessory-batch28.mjs --write
node tools/verify-m5-functional-cavities-batch28.mjs --write
node tools/export-accessory-review.mjs --repo <checkout> --output <scenes> --ids m5stack-unit-extio2-u011b,m5stack-unit-audio-player-u197,m5stack-unit-midi-u187,m5stack-camera-battery-a068,m5stack-unit-finger-u008
python tools/render-accessory-review.py --prepare <scenes>
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-review.py -- --input <scenes> --output <renders> --size 640 --samples 6 --views original-front,original-back,original-side,gold-oblique,purple-oblique,expanded-back
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-opposite-review.py -- --input <scenes> --output <opposite> --ids m5stack-unit-extio2-u011b,m5stack-unit-midi-u187 --size 640 --samples 6 --views opposite-original
python tools/curate-m5-accessory-batch28.py --scenes <scenes> --renders <renders> --opposite <opposite>
```

Candidates: `docs/platform/research/m5-accessory-batch28-candidates.json`; coordination copy `research/batch28-entries.json`. Integration/publication remains separate from this packet.


## Final model hashes

| ID | SHA256(model.json) |
| --- | --- |
| m5stack-unit-extio2-u011b | `6788444da660f6c41ae8e58de676d074f70a097c2eda30db31c928b1d6067d62` |
| m5stack-unit-audio-player-u197 | `dcb933f29ef08c3e9fea817094fa82f711fca7ba743a1bd1e9d6eb3668f6b66a` |
| m5stack-unit-midi-u187 | `3535dae727368d4d89f970817c3ed671dfe6ab2b65ab73f0a135f892f6f0249d` |
| m5stack-camera-battery-a068 | `4e077d90c40b997aced0c00f91cd686e35e17c58dab6180d6a619be534e3f937` |
| m5stack-unit-finger-u008 | `850e3057def6ac17a513b93701398611e7a9920d35fc3db426df96b29903aece` |

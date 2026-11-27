# Chain accessory models: U205–U209

These five catalog candidates provide source-backed 3D exterior previews and interface knowledge. Their UART protocol is not connected to guest execution. `model.status` remains `visual-only`; controls, RGB and measurements are not simulated by these model assets.

| SKU | Accessory | Drawing envelope (mm) | Model evidence |
| --- | --- | --- | --- |
| U205 | Chain Joystick | 23.9 × 23.9 × 30.4 | Exact manufacturer upper/lower shell triangles; drawing/photo approximation of the joystick |
| U206 | Chain Mechanical Key | 23.9 × 23.9 × 34.35 | Explicit U205 related lower shell; target drawing/photo approximation of cap, switch and key |
| U207 | Chain Encoder | 23.9 × 23.9 × 29.8 | Explicit U205 related lower shell; target drawing/photo approximation of 16 mm body, shaft and four-hole knob |
| U208 | Chain Angle | 23.9 × 23.9 × 28.2 | Explicit U205 related lower shell; target drawing/photo approximation of 16 mm body and fluted knob |
| U209 | Chain ToF | 23.9 × 23.9 × 16.0 | Explicit U205 related lower shell; target drawing/photo approximation of recessed optical window and upper shell |

U206 documentation rounds height to 34.4 mm; its dimension drawing specifies 34.35 mm. This difference is retained rather than silently changing the drawing or scaling the model.

The manufacturer source is fixed at M5_Hardware commit `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`. Only the assembled lower and upper shell components are used for U205; duplicate print-layout copies are omitted. Other SKUs explicitly reuse the U205 lower shell. The common source triangles receive a rigid translation without scaling. This related geometry has not been independently verified against exact target CAD. Upper shells and visible controls use the exact target drawings and multiple official product photographs, with hidden dimensions recorded as estimates.

The source packages retain exact-SKU documentation, independent dimension PDFs, schematics, frontal/top/underside/oblique photographs, manufacturer STL, original MIT license and source receipts. Front paper is a deterministic crop of the corresponding product photograph, with a rounded alpha mask and its own material. It does not project a complete product photograph onto a shell, connector hole or unknown board. Underside labels and fine key/knob details are incomplete.

All five devices have STM32G031G8U6 leaf controllers and directional IN/OUT Chain UART links over two 5 V HY2.0-4P sockets. Connector shape does not make the devices passive I²C or GPIO expansion units. The two UARTs use distinct MCU pins. The local 3D pin1 orientation and insertion depth remain unverified, so both socket visual declarations disable connected cables. A topology planner must preserve this unknown status and must not infer a live route from these previews.

Each model retains a neutral `UNKNOWN` PCB placeholder. It has no invented traces or component coordinates. In the viewing separation, both sockets move with that board placeholder while the upper shell and visible control stay together. The separation is an inspection aid, with estimated internal dimensions, rather than a verified teardown.

Rebuild all five models without network access:

```sh
python tools/rebuild-accessory-batch2.py all --output /tmp/chain-rebuild
```

The rebuild validates retained source hashes and refuses to overwrite the published asset tree unless `--publish` is explicit. Static checks cover source references, knowledge schema, local artifact hashes, exported source fidelity, independent drawing envelopes, absence of guest control IDs and disabled unverified cable connections. The final model, geometry and texture files were rebuilt in a separate directory and compared byte for byte. Receipts are in `docs/platform/evidence/m5stack-accessory-batch2/` and each model's evidence directory.

Browser appearance, gold/purple material modes, readable UNKNOWN at full assembly and expansion, insertion close-ups and independent photo alignment remain separate checks. Static dimension agreement does not claim manufacturing fit, firmware compatibility or physical hardware validation.

# Chain U205–U209 underside socket correction

The previous five models placed the two Chain sockets on their ±X side walls.
Their exact-SKU underside photographs and dimension drawings instead show open
socket cavities, four contacts and their keying rims facing the underside. The
model builder now places the insertion mouths toward −Z, with the socket's
long side parallel to Y. No cable/Bridge connection is enabled.

| SKU | Retained underside source | Photo normalization | Reviewed world mouth centers (mm) |
| --- | --- | --- | --- |
| U205 Chain Joystick | `reference-photo-7.webp` | 180° | IN (+7.5, 0, 2.5), OUT (−7.5, 0, 2.5) |
| U206 Chain Mechanical Key | `reference-photo-6.webp` | 0° | IN (+7.5, 0, 2.5), OUT (−7.5, 0, 2.5) |
| U207 Chain Encoder | `reference-photo-6.webp` | 0° | IN (+7.5, 0, 2.5), OUT (−7.5, 0, 2.5) |
| U208 Chain Angle | `reference-photo-4.webp` | 0° | IN (+7.5, 0, 2.5), OUT (−7.5, 0, 2.5) |
| U209 Chain ToF | `reference-photo-6.webp` | 0° | IN (+7.5, 0, 2.5), OUT (−7.5, 0, 2.5) |

Each photograph was independently normalized against its previously recorded
23.9 mm body envelope. The annotated source contact sheet overlays the
approximate 5.2 × 10.2 mm rim and its center on all ten visible sockets. Green
rectangles fit the photographed rims with an estimated ±0.4 mm uncertainty.
These are image measurements, without an independently calibrated camera.
The existing IN/OUT paper labels determine the photograph-facing side names;
geometry-local contact pin1 remains unverified.

The socket helper has local mouth normal +Z at z=0. For a socket at sign `s` on
world X, Euler XYZ rotation `[0, π, −s·π/2]` directs the mouth to −Z, aligns the
long side with Y, and directs the visible outer keying relief toward the outer
case edge. Exact molding, insertion depth and hidden solder tails remain
approximate. The helper's rear reaches z=7.6 mm; the estimated UNKNOWN board
carrier is centered at z=8 mm. Sockets and this carrier remain one rigid
inspection group. The neutral 20 × 20 × 1 mm carrier spans the board surfaces
seen behind the rear inspection holes; its concealed outline/layer stack is
unknown, and it is not a PCB reproduction.

All native/generated triangle binaries, original source photographs and paper
textures remain byte-identical. Only derived socket/UNKNOWN carrier placement,
the retained model plan, model metadata and their hashes change. Original
related-CAD and target reconstruction limitations remain in force. There is no
new guest behavior, contact-order mapping, physical mating or browser claim.

Validation checks the actual Three loader's world transforms: both sockets
face −Z, their long axes align with Y, each has four individual contacts, each
mouth lies at z=2.5 mm, and the socket/carrier relative transform stays fixed
through expanded inspection and reset. General assembly/material/hash checks
also pass for all five. A separate offline rebuild reproduces all model,
binary and paper output bytes. The final CPU evidence includes underside,
side, purple underside and expanded underside views for each model, bound to
the final model hashes. CPU shading/transparency is independent of WebGL.

Evidence is in `evidence/m5stack-chain-bottom-socket-correction/`.

```sh
taskset -c 1-8 python tools/rebuild-accessory-batch2.py all --output /tmp/chain-rebuild
node tools/check-chain-bottom-sockets.mjs m5stack-chain-joystick-u205 m5stack-chain-key-u206 m5stack-chain-encoder-u207 m5stack-chain-angle-u208 m5stack-chain-tof-u209
node tools/verify-accessory-assemblies.mjs m5stack-chain-joystick-u205 m5stack-chain-key-u206 m5stack-chain-encoder-u207 m5stack-chain-angle-u208 m5stack-chain-tof-u209
```

# Viewer depth clipping and stable framing

The source baseline is `4d06ac5a34abe6517cc9765301343d1a73c6c901`. Its viewer uses near=2 mm and far≥3000 mm, while the live screen retains polygon offset factor=0, units=−32. At long camera distances, that depth interval can make a small constant depth bias larger than a real foreground gap.

Two original E1004 RenderTarget negatives remain valid:

| Pose / pixel centre | Screen ray distance mm | Opaque white-mat ray distance mm | Foreground gap mm |
| --- | ---: | ---: | ---: |
| front / [94,58] | 783.2129539391788 | 783.1858742792576 | 0.027079659921128 |
| oblique / [207,60] | 838.7844254515193 | 838.7483502244278 | 0.036075227091487 |

The first surface is the white opening's lower vertical wall, local normal [0,1,0], with depthWrite enabled. The screen-colour response was 181 and repeated-frame unstablePixels was 0 in the original 320×284 audit. The model's nominal AA 202.8×270.4 mm and centre [0,6,16.52] mm are unchanged. Small aperture-edge overlap and unknown real layer/assembly depths remain model limitations, not permission to move the screen or alter its AA/material.

The original triangle/camera calculation reproduced all four recorded hit distances exactly. A nominal D24 calculation estimated the old −32 bias as a 0.558567/0.648637 mm camera-depth pull. These depth-unit calculations explain the mechanism; polygon-offset implementation units and actual pixels still require GPU verification. Original capture extraction SHA-256 is `20b64ea5b2b86d3b3359b02bca588bd24c1e41110f8086f8e6dd57d992bf33dd`; geometry/depth recomputation SHA-256 is `d42c9e3d9bc201d9186921bc57ad3e2002a2b3e1bf92e483dfeb2d8d578be216`. The original private capture and images are not duplicated here.

The generic candidate derives near from the current visible assembly's conservative camera-space bounds: half the nearest positive eye-to-assembly gap, bounded to [1e−4,far/2]. Eye-crossing or empty bounds use 2 mm. Framing and port navigation retain their fixed 2 mm guard; adaptive near never feeds back into eye distance. Focus/navigation proxies still choose framing, while the complete actual assembly chooses clipping. The update runs after pan and before each real draw so attachments, visible lines and object transforms participate. Empty framing restores near 2/far 3000 and the original eye.

Camera position/orientation, FOV, aspect, lens zoom, view-offset centring and the existing far formula are preserved. The AA, geometry, screen position, materials and 0/−32 offset are unchanged. Each draw adds a full assembly traversal; a complete frame-and-draw path performs three such updates. Auxiliary ground/flight grids outside the assembly may be clipped by the raised near plane and require visual review.

Run the CPU regressions with:

```sh
node --test tools/platform-viewer-camera-test.mjs tools/platform-port-focus-framing-test.mjs tools/platform-viewer-polar-camera-test.mjs tools/platform-model-focus-test.mjs
```

They check repeated framing without feedback, focused framing with a close attachment, visible lines and transformed parents, and eye-crossing/empty recovery. Near changes necessarily alter depth projection. Machine-rounding differences in x/y projection or unprojected triangle-boundary rays are also possible; these CPU outline checks use numerical tolerances and do not certify unchanged first-hit identities or final pixels. They do not render GPU pixels or execute firmware. This source explanation and its CPU checks are not GPU, hardware, whole-product, browser UI or release acceptance; those results require their own exact-source evidence.

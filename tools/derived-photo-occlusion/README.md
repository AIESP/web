# Finite photo surface occlusion candidate

This is a future shared-renderer candidate on core `7292ecd1bb69dfa9d6878fe43f43c351a7fa19ad`, factory `52862602…`. It does not contain the separate native-shell units −8 candidate. The implementation changes two factor literals in one adjacent hunk:

| Existing semantic class | Candidate rule |
| --- | --- |
| Derived `kind: photo-surface` finite authored source plane | factor 0, existing units −2 |
| Derived `kind: label` opaque cutout plane | factor 0, existing units −4 |
| Native CAD explicit `material.polygonOffset` (including Cu) | unchanged |
| Native projected photos/decal | unchanged |
| Printed marking and live display | unchanged |

The finite source plane remains at its declared pose and retains its geometry, normals, UVs, texture, face culling, depth test/write, alpha rule, shading and input/inspection behavior. This rule uses existing `kind` declarations. It does not infer intent from SKU, name, camera or prose. Neither kind grants permission to appear in front of an actually nearer shell or component. Constant units remain a limited coplanar safeguard; they are not a guarantee of correct ordering for arbitrary near-coincident geometry or every depth range.

## Fixed evidence and interpretation

U235 input is the fixed `9912e119236360d0edccf59979dd684d01bfadcb` packet, model SHA `fa8cb849…`, manifest SHA `5b300005…`. Its source images and geometry are not changed. The private numerical archive SHA is `7f44f3a117fa6c2ba2cc8d29bbcb904ccd6e1cb203eeb2c773f32d33a781e378`. The original packet remains immutable.

Interpret the 115 strict pixels using the separate producer correction `851740b0b49ff70101a4479875f69cefe81f7a80`, correction SHA `5bcf1b0b…`. There are 44 pixels with 16/16 own-plane intersections and 71 with partial intersections: 1,177 existing own intersections and 663 nonintersections across 1,840 subrays. Every existing own intersection lies behind its actual first surface. Among those 1,177, first surfaces are native body 428, native cap 693 and the real derived sensor package 56. A missing own intersection has no own depth to classify. The old all-16/all-native wording is superseded; old numeric files and pictures are not rewritten.

The baseline renderer reproduces all three original diagnostic PNG hashes and all 768 original per-surface contribution counts. Changing only `photo-surface` factors leaves two `label` edge errors; changing both declared classes removes the 115 sampled bleed contributions. Removing one observational source plane is a temporary counterfactual used to measure its contribution. Original manufacturer CAD and physical occluders remain visible. Every removed observation/material setting is restored.

The positive check covers 24 source surfaces × two inspection states × 16 cameras. An occluded view may correctly contribute zero. Each surface must retain a nonzero contribution in at least one camera at each state. The included Bridge is one detached kit object: its front paper, visible metal head and four finite board patches retain their source intent, not a reconstructed full PCB or a physical mating claim.

## Bounded regression and limits

The actual SceneView fixtures cover Plus/TTGO Cu, Bar/Long, K151 and Mosaico together with U235. Controlled checkerboard framebuffer and real SceneView pointer callbacks test the host rendering/input contract. They do not prove guest execution, production servo feedback or calibrated transmission. Different source-paired edge pixels are retained; raw RGB equality is not assumed. Transparent-shell appearance is a qualitative approximation.

These checks do not establish all-model, all-camera or all-browser safety. A future truly coplanar observation needing a stronger overlay rule would require an explicit reviewed support/overlay contract and its own GPU evidence. Do not infer such permission from a part name or blindly restore negative slope bias. Printed markings and display materials are outside this candidate.

## Reproduction in an owned checkout

The preparer reads only fixed Git objects and verifies all packet/archive hashes. It copies only runtime fixture inputs, never fetches or writes the source repositories, and does not assemble or certify the full material workspace.

```sh
python3 tools/derived-photo-occlusion/prepare-inputs.py --core-repo <core-object-repository> --material-tree <checkout-containing-six-pinned-material-repositories> --raw-tar <fixed-archive>
```

Use the tracked Playwright wrapper headlessly with session `derived-photo-occlusion-20261202` and an owned server at `127.0.0.1:18968` serving the checkout root. If the name or port is occupied, choose a new owned pair and update the callers explicitly. Start on the exact baseline factory bytes. Run `capture.py before`, `scene-capture.py before`, `direct-capture.py before`, then `coverage-capture.py before`. Apply only the guarded two-literal candidate. Run `scene-capture.py after`, `direct-capture.py after`, `coverage-capture.py after`, and `capture.py after`. Coverage runs after the direct fixture loads U235. The source-loading callers clear/disable browser cache and inspect the actual material factor. Do not swap factory files in main or a publication checkout.

```sh
node --test tools/platform-derived-photo-depth-test.mjs tools/platform-manufacturer-model-test.mjs tools/platform-display-optics-test.mjs tools/platform-display-contact-test.mjs tools/platform-servo-view-test.mjs tools/platform-mosaico-model-test.mjs
<Pillow-python> tools/derived-photo-occlusion/analyze.py
```

`edge-audit.py` additionally checks selected changed SceneView pixels against per-source contribution and 4×4 CPU rays. Screenshots go to `output/playwright/derived-photo-occlusion`; fixed inputs and numeric receipts go to `target/derived-photo-occlusion`. Preserve failed attempts separately. Close only the owned wrapper session, verify it is closed, and stop the owned server in cleanup even on failure.

No source assets, catalogs, knowledge, material repositories, publication configuration, core lock or release state are adopted by this experiment. Root must apply the guarded hunk to the actual future composition, select/register new test or harness paths with `--add-core`, refresh the lock against complete actual materials, and rerun the combined GPU checks. Never replace a whole newer factory or copy an old core lock from this fixture.

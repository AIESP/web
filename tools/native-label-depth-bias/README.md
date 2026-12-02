# Native shell decal depth candidate

This future candidate changes one native-photo material expression. Existing shell classification plus `mode: decal` selects units −8; other native photos retain −4. Factor remains zero. CPU geometry, normals, UVs, source metadata and poses do not change. Explicit per-part copper bias, optical covers, derived labels and the live display keep their existing material rules.

The U234 diagnostic uses fixed corrected geometry from `e97614d85db50263613fd826b03d9bf95d6396b6` and coherent core `7292ecd1bb69dfa9d6878fe43f43c351a7fa19ad` (factory `52862602…`). It does not reuse old pictures as new evidence. `target:oracle` disables depth testing only as a diagnostic reference inside the ENV ink region; it is never a candidate. Near/far changes and exact producer camera replay are diagnostic controls, not camera changes in the product.

The bounded fixtures cover U234, U224, LilyGO Plus/TTGO copper, Bar/Long board photos, K151, U202, and Mosaico screen/contact optics. Controlled checkerboard framebuffer and actual SceneView pointer callbacks verify the host rendering/input contract; they do not represent guest firmware, production servo feedback, calibrated optics, physical fit, all models or all GPUs. Current default perspective views may already be clean. Only measured camera pairs are evidence.

## Reproduce in an owned checkout

Do not run baseline/candidate swaps in main or an integration tree. All source repositories are read through fixed Git objects. Supply a material checkout whose six repositories contain the pinned objects; the preparer never fetches.

```sh
python3 tools/native-label-depth-bias/prepare-inputs.py --core-repo /path/to/core --material-tree /path/to/material-checkout
```

The capture tools use the tracked Playwright wrapper session `native-label-bias-20261202`, headless, and a server at `127.0.0.1:18967` serving the checkout root. Start/stop only your own server and session. If the name/port is already owned by another task, use an isolated copy and update both fixture drivers explicitly. The scene and candidate capture drivers clear the browser HTTP cache and disable cache before source reload. Assertions/analysis must observe actual native material units, not assume a changed file was loaded.

Run `capture.py` and `regress.py` with the exact baseline factory bytes. Run `scene-capture.py before` before the one-line candidate. After applying the guarded candidate, run `scene-capture.py after` and `candidate-check.py`. The Python analyzers require Pillow; they use no network. Screenshots go to `output/playwright/native-label-depth-bias`, numeric inputs/results to `target/native-label-depth-bias`. Keep failed/stale attempts separately. Close the wrapper with the same session name and verify `list --all`; stop the task-owned server even on failure.

```sh
node tools/native-label-depth-bias/ray-occlusion-check.mjs
node --test tools/platform-native-shell-decal-depth-test.mjs tools/platform-manufacturer-model-test.mjs tools/platform-display-optics-test.mjs tools/platform-display-contact-test.mjs tools/platform-servo-view-test.mjs tools/platform-mosaico-model-test.mjs
```

This is an unadopted generic code candidate. It must be combined as a guarded hunk with future factory changes and revalidated on the actual combined renderer. Never replace a whole current factory with this older base. No main/material/KB/publication update or push is performed by these tools.

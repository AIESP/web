# Inactive display inspection carrier

A model can declare `presentation.screen` and reference `live-display` in an inspection group while a caller loads that same model as a role without `product.display`. The manufacturer factory preserves the declared position and rotation with a plain `Object3D` named `live-display`, marked `userData.kind = 'inactive-display-carrier'` and `userData.inactive = true`.

This datum has no geometry, material, texture, children, screen/input/control flags or physical hit surface. It is not `parts.screen`; the returned `screen` remains `null`. It supplies inspection ownership only. The sourced blank display glass remains visible, and no framebuffer, touch, output route or second CPU is enabled.

The enabled-display branch retains its existing screen behavior. Missing screen declarations do not create a datum; unrelated unknown parts and duplicate inspection ownership remain invalid. Source-bound display-contact validation is unchanged and is not bypassed for an inactive role.

Regression coverage uses the real U202 controller and accessory factories, including inspection at 0, 0.5, 1 and reset, a nonzero source rotation, no-display and unknown/duplicate ownership negatives. Real Mosaico CG/AA contact behavior is covered separately by its existing tests.

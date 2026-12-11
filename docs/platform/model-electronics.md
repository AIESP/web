# Editable electronic product bindings

An imported mechanical model can explicitly mount standard AIESP controller
models in its source node frames. `model.productBindings` is optional and has at
most 64 entries:

```json
{
  "controllerId": "primary",
  "productId": "m5stack-k151",
  "nodeId": "board-frame",
  "replaceNodes": ["source-board-mesh"],
  "positionM": [0, 0, 0],
  "rotationRad": [0, 0, 0]
}
```

The containing model supplies `modelId`; it is not repeated in each stored
entry. Replacement nodes and the frame must exist in that model. Source nodes
cannot belong to different bindings. Each controller has one binding per model
and one explicit placement across the project. Positions use metres within
±100 m; rotations use radians within ±2π. Omitted replacement/pose fields
normalize to an empty array and zero position/rotation.

`projectModelProductBindings(project)` supplies normalized bindings with
`modelId` to the renderer and mechanical UI. A missing array enables the legacy
Stackoma compatibility mapping only when its GLB asset digest exactly matches
the released built-in model. Model/project names do not trigger inference.
An explicit empty array disables that fallback. Other user imports remain unbound
until a human or agent explicitly assigns their nodes.

`upsertModelProductBinding(project, {modelId, binding})` sets or updates the
controller in `binding`. `{modelId, binding:null, controllerId}` removes it.
It returns `{model, models, bindings, operations}` and validates that each
explicit binding refers to an existing controller with the same actual product.
Its first edit materializes a legacy mapping as explicit data.

`detachModelProductBindings(project, controllerId, {hideSource:true})` removes
only that controller's bindings and optionally marks its frame/replacement nodes
invisible. It returns `{models, operations, detached}`. It preserves all source
nodes, original asset bytes, source metadata, unrelated per-part edits, firmware
files and resources. Simulation-body mounts are separate data and require the
mechanical detach operation when appropriate.

A controller removal/replacement transaction must install the detached models
in its draft before changing controllers, then validate/commit once. Removing
an explicitly bound controller first fails reference validation. Old Stackoma
projects with drifted controller hardware remain readable while the mapping is
implicit, so the repair UI can offer a correction. Editing that mapping makes
all remaining bindings explicit; a remaining mismatched controller must then be
repaired or explicitly detached before committing.

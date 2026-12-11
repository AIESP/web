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

`controller_remove({id, detachBindings:true})` explicitly stops an additional
controller, detaches its electronic placements, and freezes the mechanical
parts owned by its physical system at their current poses. Its confirmation
lists the affected CAD nodes, body mounts, communication links and physical
system. The original model assets, source folders, imported firmware and saved
Flash/TF namespaces remain. Unrelated guests and logical links keep their
existing instances. The primary project instance cannot currently be removed.

The browser project service exposes the same operation as
`project.removeTarget(id, {detachBindings})`. It prepares mechanical poses with
the mounted model editor, combines the resulting models with electronic
detachment, and validates/commits models plus controller removal once. Model
preparation or storage-flush failure leaves the project and bindings intact
and resumes the same paused guest. A remaining mismatched legacy binding must
be repaired first; it is never silently discarded. Raw model replacements are
not accepted as arguments of the AI removal tool.

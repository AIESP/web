# Controller context and agent tasks

`aiespWorkbench.getControllerContext()` describes the viewed controller. An
explicit ID reads another controller without changing the selection. The result
includes its actual product name/ID, source root and scope, role, role source,
and whether it owns a configured electromechanical system. Built-in Stackoma
head/chassis roles come from its declared assembly profile. Other projects use
instance roles or explicit `workspace.controllerRoles[id]` labels; names and
filenames do not infer a mechanical role.

Public tool defaults remain distinct:

| Entry point | Omitted controller ID |
| --- | --- |
| `window.espTester`, `run_read`, firmware build/load | Primary guest |
| `project_context`, `knowledge_read`, `model_context` | Viewed controller |
| System tools | Selected system controller |
| `run_start`, `run_pause`, `run_restart` | Whole project |

`project_context` returns `selectedTargetId`, `selectedController`, scoped
`selectedFiles`, and each controller's actual firmware/run data. `files` and
file tools continue to use explicit paths within the whole project. A secondary
controller's `model_context` reports its catalog dimensions and declared model
bindings. Measurements of primary-host anchors remain separately identified as
`displayedHostPresentation`; they are not relabelled as secondary measurements.

Each web agent message captures its controller once. Optional `controllerId`
arguments use that snapshot unless the model supplies an explicit value.
Inspecting another card during a task does not retarget it. Whole-project run
controls and operations requiring an explicit controller selection retain their
public defaults. The system prompt names the captured controller and source
root, while tool-call events show the effective arguments.

Sessions accept `getControllerContext` at creation and an overriding
`run(prompt, {controllerContext})` snapshot. Durable checkpoints retain this
bounded metadata in `config.controllerContext`; the JavaScript host validates
and removes it before restoring the strict Rust core state. Resume restores
the original target instead of reading the current viewer selection.

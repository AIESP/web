# Source-bound planar contact to full display coordinates

An optional `presentation.displayContact` registers a real physical cover with this manufacturer's actual `live-display` mesh. It does not create an external touch plane, change optical visibility or grant touch/runtime support.

```json
{
  "displayContact": {
    "id": "front-contact",
    "parentPart": "actual-cover",
    "sourceIds": ["contact-face-and-registration-source"],
    "basis": "source-planar-registration",
    "contactFrame": {"originMm": [0, 0, 1.5], "normal": [0, 0, 1], "u": [1, 0, 0]},
    "activeRegion": {"outlineMm": [[-4,-3],[4,-3],[4,3],[-4,3]]},
    "notes": "Source-supported eligible UI region and geometric registration; physical sensor calibration is separate."
  }
}
```

The frame is in the named carrier Mesh's actual local millimetres, not the world or its bounding-box centre. `normal` and `u` are orthogonal unit vectors; v=normal×u. Region coordinates use u/v in that plane. `activeRegion` means the explicitly eligible input region, not a claim that a viewing window equals the entire sensor footprint. Unknown sensor boundaries, orientation/calibration or source association must not be invented. Source review must state whether a region is a confirmed physical response region or a nominal/conservative display-corresponding UI region; this declaration does not supply raw controller calibration coefficients.

The declaration requires a unique real carrier Mesh, no existing button/encoder ownership, a live display in the same model, registered provenance source IDs, and notes. The region reuses strict plate polygon/hole validation and limits. The currently supported contact surface is planar, in front of and parallel to the registered display. Its region must fit the complete display rectangle. More complex curved/nonparallel calibrated surfaces are unsupported rather than inferred.

Mapping uses the complete `presentation.screen.sizeMm` and source rigid relationship, never the cropped geometry bounding box or optical trace. Circles retain the renderer's established width-as-diameter UV frame. The source relative carrier/display pose is captured and rechecked; common entity/orbit/inspection motion is allowed, separated/removed/hidden carriers fail safely. No opacity, SKU, name, role or visible colour implies a contact registration.

In 3D, a new contact must start at the genuine physical first hit on the declared front face and inside its source region. Region and hole boundaries are excluded from new gestures. A captured drag continues on that real cover's mathematical plane, including outside the initial region, and the existing full-frame pixel clamp remains. Release, cancel, lost capture, product change and existing gesture resets clear the capture. No new Mesh is created for this mapping.

SceneView checks the registration's target object is its current host screen. An accessory's cover or bare screen cannot send host framebuffer input. Once a host screen has a declared contact carrier, direct 3D AA hits cannot bypass that carrier if it moves away. Legacy undeclared host screens retain their existing path; the ordinary 2D framebuffer path is unchanged. `previewOnly`, `isRunning`, `runtime.touch` and existing control priority remain the final gates.

This interface is a geometric front-end registration, not proof of a manufacturer's full TP sensor region, electrical calibration, firmware boot or touch-controller compatibility. An `isRunning` callback fixture tests UI routing only; it must be labelled separately from guest execution. In particular, a TP viewing-area dimension is not by itself a measured sensor-active boundary.

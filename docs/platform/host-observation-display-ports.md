# Host observation-only ports

`assemblyDisplayPorts` includes an optional host product's `displayPorts` as informational UI rows, alongside the existing accessory profile's observation rows. Each host list is bounded to 128 entries. The consumer clones the declared observation metadata and forces `direction: 'unknown'` and `displayOnly: true`.

These rows stay outside `node.ports` and the electrical graph. They do not create pin mappings, compatible pairs, routes, adapter permissions, runtime support or saved links. Actual node port IDs and every product interface ID take precedence, including hidden legacy/internal interfaces; observations cannot shadow them. Duplicate observation IDs keep their first entry.

Model observation still needs an independent trustworthy exact-ID anchor. Without it the existing preview stays schematic and unknown-direction selection preserves the view. This UI consumer does not infer physical RF positions or relax model-anchor validation. An informational connector label can use the same `connector` field as accessory profile displayPorts.

The regression uses a caller-only pair of RF observation rows on the real U202 definition; current e697 source geometry has no RF anchors. That fixture proves ordinary host UI selection without connection choices, not source RF calibration. Product facts and geometry require a separate source-backed data proposal.

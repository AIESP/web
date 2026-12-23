// In test order. Reset at each independent start with that scenario's scale.
export const roadScales=Object.freeze({
  hairpin:10,'s-bend':10,'double-lane-change':9,'grade-control':10,'lead-braking':10,
});
export const roadScenarioIds=Object.freeze(Object.keys(roadScales));

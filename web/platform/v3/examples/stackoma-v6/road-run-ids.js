// In test order. Reset at each independent start with that scenario's scale.
export const roadScales=Object.freeze({
  'straight-lane':10,'lead-braking':10,'pedestrian-crosswalk':10,'grade-control':10,
  'bridge-deck':10,'tunnel-entry':9,'s-bend':9,'double-lane-change':9,hairpin:10,
});
export const roadScenarioIds=Object.freeze(Object.keys(roadScales));
export const isTrafficStop=id=>id==='lead-braking'||id==='pedestrian-crosswalk';

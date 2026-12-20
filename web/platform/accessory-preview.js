import {addAssemblyDevice, addAssemblyDeviceAtPort, ASSEMBLY_LIMITS} from './assembly.js';
import {projectAssemblyScene} from './assembly-runtime.js';
import {validateScene} from './catalog.js';

export function assemblyDevice(definition, id, target) {
  return {id, catalogId:definition.id, parameters:structuredClone(definition.parameters || {}),
    ...(!target && definition.model?.id === 'uart-nmea' ? {binding:'logical-uart1'} : {})};
}

// Evaluate the same draft operation as Add, without reserving a port, changing
// revisions, writing history or claiming a successful firmware test.
export function previewAccessory({scene,graph,catalog,connections}, definition) {
  if (graph.devices.length >= ASSEMBLY_LIMITS.devices) return {state:'full'};
  if (!connections?.audit) return {state:'unknown'};
  let i = 0;
  while (graph.devices.some(d=>d.id==='probe:'+i) || graph.links.some(l=>l.id==='link:probe:'+i)) i++;
  const device = assemblyDevice(definition, 'probe:'+i);
  function modeFor(next) {
    const projected = projectAssemblyScene(scene,next,catalog);
    // Validate local definitions once, in the scene rather than the base catalog.
    if (definition.id.startsWith('local:') && !projected.localAccessories?.some(item=>item.id===definition.id)) {
      (projected.localAccessories ||= []).push(definition);
    }
    const base = {...catalog, accessories:catalog.accessories.filter(item=>!item.id.startsWith('local:'))};
    if (!validateScene(projected,base).valid) return 'review';
    return projected.accessories.find(d=>d.id===device.id).wiring.mode;
  }
  try {
    const {graph:next,candidates,automatic} = addAssemblyDevice(graph,device,scene,catalog,connections);
    if (!automatic && !device.binding) {
      if (!candidates.length) return {state:'unmatched'};
      const free = candidates.filter(pair=>!pair.occupied);
      if (!free.length) return {state:'occupied'};
      const choice = {state:'choose', free:free.length, draft:free.every(pair=>pair.status==='draft')};
      if (definition.model?.status==='partial') {
        // A device may have a guest route on only some boards. Check each
        // possible new edge separately, never replacing an occupied edge.
        const modes=free.map(pair=>modeFor(addAssemblyDeviceAtPort(graph,device,pair.a,scene,catalog,connections,
          {inputPortId:pair.b.portId,kind:pair.kinds[0]}).graph));
        choice.routable=modes.includes('physical') ? 'some' : modes.includes('review') ? 'review' : 'none';
      }
      return choice;
    }
    const pair = candidates[0];
    return {state:modeFor(next), ...(pair ? {draft:pair.status==='draft', portId:pair.a.portId} : {})};
  } catch (error) {
    if (error.code === 'ASSEMBLY_LIMIT') return {state:'full'};
    // Incomplete or conflicting drafts can fail projection. Never promote
    // these to compatible based on a connector name or the model alone.
    return {state:'review'};
  }
}

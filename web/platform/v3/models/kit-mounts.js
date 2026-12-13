import {projectModelProductBindings,upsertModelProductBinding} from '../model-electronics.js';
import {projectError} from '../project.js';

const xiao='seeed-xiao-robot-kit';

// A kit can suggest a mount, never silently move a board from another
// assembly. Resolve the live controller product again after each edit.
export function kitMountOptions(project) {
  const bindings=projectModelProductBindings(project);
  const targets=(project.controllers?.targets??[{id:'primary'}]).map(target=>({
    id:target.id,productId:(target.id==='primary'?project.scene:target.scene)?.productId,
  }));
  const seats=(project.models??[]).flatMap(model=>(model.bindingPresets??[]).map(preset=>{
    const binding=bindings.find(item=>item.modelId===model.id&&item.nodeId===preset.nodeId);
    const label=model.placements?.find(item=>item.nodeId===preset.nodeId)?.name??preset.nodeId;
    const candidates=targets.filter(target=>target.productId===preset.productId&&!bindings.some(b=>b.controllerId===target.id));
    return {modelId:model.id,label,preset,binding,candidates};
  }));
  const recoverable=!(project.models??[]).some(model=>model.id===xiao)&&project.scene.accessories?.some(item=>
    item.catalogId==='local:xiao-robot-board'&&item.parameters?.modelId===xiao&&item.parameters.connector==='U3');
  return {seats,available:recoverable?[{id:xiao,name:'XIAO Robot Kit'}]:[]};
}

export function mountKitController(project,{modelId,nodeId,controllerId}) {
  const seat=kitMountOptions(project).seats.find(s=>s.modelId===modelId&&s.preset.nodeId===nodeId);
  if(!seat||controllerId!==null&&(seat.binding||!seat.candidates.some(item=>item.id===controllerId))||
      controllerId===null&&!seat.binding)throw projectError('MODEL_BINDING_CONFLICT','The controller or mounting point is unavailable.');
  return upsertModelProductBinding(project,seat.binding?{modelId,controllerId:seat.binding.controllerId,binding:null}:
    {modelId,binding:{...seat.preset,controllerId}});
}

export async function prepareKitRestore({project,store,id,fetchImpl}) {
  if(!kitMountOptions(project).available.some(item=>item.id===id))throw projectError('MODEL_MESH_NOT_FOUND','No matching detached kit in this project.');
  const {prepareXiaoAssemblyRestore}=await import('../examples/seeed-xiao-robot-kit/starter.js');
  return prepareXiaoAssemblyRestore({project,store,fetchImpl});
}

import {hasStackomaV6Assembly,STACKOMA_PRODUCT_BINDINGS} from './examples/stackoma-v6/products.js';

// A project name can be edited independently. Hardware labels always come from
// the configured scene, so an old name cannot disguise a replaced controller.
export function controllerIdentity(target,getProduct) {
  const product=getProduct(target.productId ?? target.scene?.productId);
  const name=product?.name ?? target.productId ?? target.scene?.productId ?? target.id;
  return {id:target.id,productId:product?.id ?? target.productId ?? target.scene?.productId ?? null,
    name,alias:target.name && target.name!==name && target.name!=='Primary' ? target.name : null,product};
}

export function projectControllerBindings(project,controllerId) {
  const target=controllerId==='primary' ? project : project.controllers?.targets.find(item=>item.id===controllerId);
  const bindings=(target?.system?.plant?.mounts ?? []).filter(mount=>mount.target.kind==='controller')
    .map(mount=>({kind:'mount',id:mount.id,bodyId:mount.bodyId,productId:mount.target.id}));
  if (hasStackomaV6Assembly(project)) for(const binding of STACKOMA_PRODUCT_BINDINGS) {
    if(binding.controllerId===controllerId)bindings.push({kind:'model',id:binding.modelId,nodeId:binding.nodeId,productId:binding.productId});
  }
  return bindings;
}

export function stackomaControllerConflicts(project) {
  if (!hasStackomaV6Assembly(project)) return [];
  return STACKOMA_PRODUCT_BINDINGS.flatMap(binding=>{
    const target=binding.controllerId==='primary' ? {scene:project.scene} : project.controllers?.targets.find(item=>item.id===binding.controllerId);
    return !target || target.scene?.productId!==binding.productId
      ? [{controllerId:binding.controllerId,productId:binding.productId,actualProductId:target?.scene?.productId ?? null}]
      : [];
  });
}

export function projectPlantBodies(project,observations=new Map()) {
  const targets=project.controllers?.targets ?? [{id:'primary'}];
  return targets.flatMap(target=>{
    const system=target.id==='primary'?project.system:target.system;
    const observed=new Map((observations.get(target.id)?.plant?.bodies ?? []).map(body=>[body.id,body]));
    return (system?.plant?.bodies ?? []).map(body=>{
      const actual=observed.get(body.id);
      return {...body,positionM:body.positionM ?? [0,0,0],rotation:body.rotation ?? [0,0,0,1],
        ...actual,controllerId:target.id,source:actual?'runtime':'configuration'};
    });
  });
}

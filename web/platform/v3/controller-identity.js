import {hasStackomaV6Assembly,STACKOMA_PRODUCT_BINDINGS} from './examples/stackoma-v6/products.js';
import {projectModelProductBindings} from './model-electronics.js';

export const ownsControllerRoster=project=>!!project.controllers || (project.models?.length ?? 0)>0;

// A project name can be edited independently. Hardware labels always come from
// the configured scene, so an old name cannot disguise a replaced controller.
export function controllerIdentity(target,getProduct) {
  const product=getProduct(target.productId ?? target.scene?.productId);
  const name=product?.name ?? target.productId ?? target.scene?.productId ?? target.id;
  return {id:target.id,productId:product?.id ?? target.productId ?? target.scene?.productId ?? null,
    name,alias:target.name && target.name!==name && target.name!=='Primary' ? target.name : null,product};
}

export function describeControllerContext(project,target,getProduct,{locale='zh-CN'}={}) {
  const identity=controllerIdentity(target,getProduct),en=/^en\b/i.test(locale);
  const custom=project.workspace?.controllerRoles?.[target.id];
  const binding=hasStackomaV6Assembly(project)&&projectModelProductBindings(project).find(binding=>binding.controllerId===target.id&&binding.productId===identity.productId);
  const known=binding&&STACKOMA_PRODUCT_BINDINGS.find(source=>source.controllerId===binding.controllerId&&source.productId===binding.productId&&source.modelId===binding.modelId&&source.nodeId===binding.nodeId);
  let role=target.primary?'primary':'additional',roleSource='project-instance';
  if(known){role=known.controllerId==='primary'?'head':'chassis';roleSource='stackoma-v6-profile';}
  let roleLabel=({head:en?'Head controller':'头部主控',chassis:en?'Chassis controller':'底盘主控',primary:en?'Project primary instance':'项目主实例',additional:en?'Additional controller':'附加主控'})[role];
  if(typeof custom==='string'&&custom.trim()&&custom.length<=100){role='custom';roleLabel=custom.trim();roleSource='project-metadata';}
  return {id:target.id,name:identity.name,alias:identity.alias,primary:!!target.primary,role,roleLabel,roleSource,
    productId:identity.productId,firmwareRoot:target.firmware?.root??'',firmwareScopeId:target.firmware?.scopeId??target.firmwareScopeId??'primary',
    systemConfigured:target.system?.type==='aiesp-system'};
}

export function projectControllerBindings(project,controllerId) {
  const target=controllerId==='primary' ? project : project.controllers?.targets.find(item=>item.id===controllerId);
  const bindings=(target?.system?.plant?.mounts ?? []).filter(mount=>mount.target.kind==='controller')
    .map(mount=>({kind:'mount',id:mount.id,bodyId:mount.bodyId,productId:mount.target.id}));
  for(const binding of projectModelProductBindings(project)) {
    if(binding.controllerId===controllerId)bindings.push({kind:'model',id:binding.modelId,nodeId:binding.nodeId,productId:binding.productId});
  }
  return bindings;
}

export function controllerMechanicalReferences(project,controllerId) {
  const target=controllerId==='primary'?project:project.controllers?.targets.find(target=>target.id===controllerId);
  const plant=target?.system?.plant,bodyIds=(plant?.bodies ?? []).map(body=>body.id),bodies=new Set(bodyIds);
  const attached=(project.models ?? []).flatMap(model=>[
    ...(bodies.has(model.mount?.bodyId)?[{modelId:model.id,bodyId:model.mount.bodyId}]:[]),
    ...(model.placements ?? []).filter(placement=>bodies.has(placement.mount?.bodyId)).map(placement=>({modelId:model.id,nodeId:placement.nodeId,bodyId:placement.mount.bodyId})),
  ]);
  return {plant,bodyIds,attached};
}

export function stackomaControllerConflicts(project) {
  if (!hasStackomaV6Assembly(project)) return [];
  return projectModelProductBindings(project).flatMap(binding=>{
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

import {IMPORTED_MESH_KIND} from './imported-mesh-schema.js';
import {removeImportedMesh} from './imported-mesh.js';

export const mechanicalSelectionKey = selection => selection
  ? JSON.stringify([selection.kind,selection.modelId,selection.nodeId ?? selection.partId ?? '']) : '';

/** All controllers retain their own plant; selecting a controller must not hide another one's mechanics. */
export function mechanicalSystems(project) {
  return [
    {controllerId:'primary',system:project.system},
    ...(project.controllers?.targets ?? []).filter(target=>target.id!=='primary')
      .map(target=>({controllerId:target.id,system:target.system})),
  ].filter(entry=>entry.system?.plant);
}

function electronics(model, bindings) {
  const excluded = new Set(bindings.filter(binding=>binding.modelId===model.id).flatMap(binding=>
    [binding.nodeId,...(binding.replaceNodes ?? [])]));
  // A standard library product owns its internal geometry. It stays in the full
  // assembly, but is edited from Controllers/Accessories rather than Mechanics.
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of model.nodes) {
      if (excluded.has(node.parentId) && !excluded.has(node.id)) {excluded.add(node.id);changed=true;}
    }
  }
  return excluded;
}

function modelPhysics(model, nodeId, systems) {
  const placements = new Map((model.placements ?? []).map(placement=>[placement.nodeId,placement]));
  const nodes = new Map((model.nodes ?? []).map(node=>[node.id,node]));
  let current = nodeId, mount = nodeId === undefined ? model.mount : placements.get(nodeId)?.mount;
  const visited = new Set();
  while (!mount && current && !visited.has(current)) {
    visited.add(current);
    const placement=placements.get(current);
    current = placement?.parentId===null ? undefined : placement?.parentId ?? nodes.get(current)?.parentId;
    mount = placements.get(current)?.mount;
  }
  mount ??= model.mount;
  if (!mount) return null;
  for (const {controllerId,system} of systems) {
    const body = system.plant.bodies.find(entry=>entry.id===mount.bodyId);
    if (!body) continue;
    return {controllerId,body,ownMount:nodeId===undefined ? !!model.mount :
      placements.get(nodeId)?.mount?.bodyId===mount.bodyId,
    joints:system.plant.joints.filter(joint=>joint.childId===body.id || joint.parentId===body.id),
    mounts:(system.plant.mounts ?? []).filter(entry=>entry.bodyId===body.id)};
  }
  return {controllerId:null,bodyId:mount.bodyId,body:null,joints:[],mounts:[]};
}

/** A read-only view of authored parts and actual plant relations. Never rewrites a project's model manifests. */
export function describeMechanicalModels(project,{bindings=[]}={}) {
  const systems = mechanicalSystems(project);
  return (project.models ?? []).map(model=>{
    if (model.kind!==IMPORTED_MESH_KIND) return {
      id:model.id,name:model.name,kind:'parametric',selection:{kind:'parametric',modelId:model.id},physics:modelPhysics(model,undefined,systems),
      parts:model.parts.map(part=>({id:part.id,name:part.name ?? part.id,parentId:part.parentId ?? null,visible:true,
        selection:{kind:'parametric',modelId:model.id,partId:part.id},shape:part.shape,physics:modelPhysics(model,undefined,systems)})),
    };
    const excluded = electronics(model,bindings);
    const placements = new Map(model.placements.map(placement=>[placement.nodeId,placement]));
    const nodes = new Map(model.nodes.map(node=>[node.id,node]));
    const included = model.nodes.filter(node=>!excluded.has(node.id));
    const bodyNodes = new Map();
    for (const node of included) {
      const bodyId = placements.get(node.id)?.mount?.bodyId;
      if (bodyId) bodyNodes.set(bodyId,node.id);
    }
    const parts = included.map(node=>{
      const placement = placements.get(node.id);
      const physics = modelPhysics(model,node.id,systems);
      let parentId = placement?.parentId===null ? null : placement?.parentId ?? node.parentId ?? null;
      // When CAD contains a flat export, the real joint graph is more useful
      // than an invented visual hierarchy. Preserve it only in the view model.
      if (placement?.parentId===undefined && physics?.ownMount) {
        const parentJoint = physics.joints.find(joint=>joint.childId===physics.body.id && !joint.closure);
        parentId = bodyNodes.get(parentJoint?.parentId) ?? parentId;
      }
      while (parentId && excluded.has(parentId)) parentId=nodes.get(parentId)?.parentId ?? null;
      return {id:node.id,name:placement?.name ?? node.name,parentId,sourceParentId:node.parentId ?? null,
        mesh:node.mesh,visible:placement?.visible!==false,placement,physics,
        selection:{kind:'imported',modelId:model.id,nodeId:node.id}};
    });
    return {id:model.id,name:model.name,kind:'imported',selection:{kind:'imported',modelId:model.id},
      source:model.source,parts,independentBodies:model.placements.some(placement=>placement.mount),
      electronics:bindings.filter(binding=>binding.modelId===model.id)
        .map(binding=>({nodeId:binding.nodeId,controllerId:binding.controllerId,productId:binding.productId})),
      physics:modelPhysics(model,undefined,systems)};
  });
}

/** Index explicit attachments once per model edit. A whole assembly is
 * listed once even if hundreds of its faces inherit the same mount. */
export function mechanicalPartsByBody(project,controllerId,options) {
  const result=new Map();
  if(!project?.models?.length)return result;
  for(const model of describeMechanicalModels(project,options)){
    for(const item of [model,...model.parts]){
      const {physics,selection}=item;
      if(physics?.controllerId!==controllerId||!physics?.body||!physics.ownMount)continue;
      if(selection.partId||item.visible===false)continue;
      const id=physics.body.id;
      if(!result.has(id))result.set(id,[]);
      result.get(id).push({id:item.id,name:item.name??item.id,selection});
    }
  }
  return result;
}

/** Flatten a tree defensively, including disconnected nodes exactly once. */
export function flattenMechanicalParts(parts) {
  const byId = new Map(parts.map(part=>[part.id,part])), seen = new Set(), result = [];
  function visit(part,depth) {
    if (seen.has(part.id)) return;
    seen.add(part.id);result.push({...part,depth});
    for (const child of parts) if (child.parentId===part.id) visit(child,depth+1);
  }
  for (const part of parts) if (!byId.has(part.parentId)) visit(part,0);
  for (const part of parts) visit(part,0);
  return result;
}

export function findMechanicalSelection(project,selection,options) {
  if (!selection) return null;
  const model=describeMechanicalModels(project,options).find(model=>model.id===selection.modelId);
  if (!model || model.kind!==selection.kind) return null;
  const id=selection.nodeId ?? selection.partId;
  return id===undefined ? model : model.parts.find(part=>part.id===id) ?? null;
}

/** Explain the exact visual removal without cascading into bodies, wiring, firmware or electronic devices. */
export function describeMechanicalRemoval(project,selection,{bindings=[]}={}) {
  const descriptor=findMechanicalSelection(project,selection,{bindings});
  if (!descriptor) return null;
  const model=project.models.find(model=>model.id===selection.modelId),partId=selection.nodeId ?? selection.partId;
  const affected=new Set(partId ? [partId] : (model.nodes ?? model.parts).map(part=>part.id));
  if (partId) {
    const placements=new Map((model.placements ?? []).map(placement=>[placement.nodeId,placement]));
    let changed=true;
    while (changed) {
      changed=false;
      for (const part of model.nodes ?? model.parts) {
        const placement=placements.get(part.id);
        if (placement?.mount) continue;
        const parentId=placement?.parentId===null ? null : placement?.parentId ?? part.parentId;
        if (affected.has(parentId) && !affected.has(part.id)) {affected.add(part.id);changed=true;}
      }
    }
  }
  const remainingParametricParts=selection.kind==='parametric' && partId
    ? model.parts.filter(part=>!affected.has(part.id)) : [];
  const removesModel=!partId || (selection.kind==='parametric' && !remainingParametricParts.length);
  const removedResources=[],retainedResources=[];
  const relevantIds=new Set([model.assetId,...(model.source?.original?.files ?? []).map(file=>file.assetId)].filter(Boolean));
  let nextResources=project.resources ?? [];
  if (selection.kind==='imported' && removesModel) {
    const result=removeImportedMesh(project,model.id);
    nextResources=result.operations.find(operation=>operation.field==='resources')?.value ?? nextResources;
  }
  const retainedIds=new Set(nextResources.map(resource=>resource.id));
  for (const resource of project.resources ?? []) {
    if (!relevantIds.has(resource.id)) continue;
    (retainedIds.has(resource.id)?retainedResources:removedResources).push({id:resource.id,type:resource.type,bytes:resource.bytes ?? null});
  }
  const systems=mechanicalSystems(project),physical=new Map();
  if (model.kind===IMPORTED_MESH_KIND) {
    for (const id of affected) {
      const info=modelPhysics(model,id,systems);if (info?.body) physical.set(JSON.stringify([info.controllerId,info.body.id]),info);
    }
    const root=modelPhysics(model,undefined,systems);if (root?.body) physical.set(JSON.stringify([root.controllerId,root.body.id]),root);
  } else {
    const info=modelPhysics(model,undefined,systems);if (info?.body) physical.set(JSON.stringify([info.controllerId,info.body.id]),info);
  }
  const electronicRefs=bindings.filter(binding=>binding.modelId===model.id && affected.has(binding.nodeId))
    .map(binding=>({controllerId:binding.controllerId,productId:binding.productId,nodeId:binding.nodeId}));
  const controllerIds=new Set([...physical.values()].map(info=>info.controllerId).concat(electronicRefs.map(binding=>binding.controllerId)));
  const retainedLinks=(project.controllers?.links ?? []).filter(link=>controllerIds.has(link.a)||controllerIds.has(link.b))
    .map(link=>({id:link.id,controllerId:null,a:link.a,b:link.b}));
  for (const controllerId of controllerIds) {
    const scene=controllerId==='primary'?project.scene:project.controllers?.targets.find(target=>target.id===controllerId)?.scene;
    for (const link of scene?.assembly?.links ?? []) retainedLinks.push({id:link.id,controllerId,a:link.a,b:link.b});
  }
  return {selection:structuredClone(selection),name:descriptor.name,modelId:model.id,partId:partId ?? null,
    sourcePart:selection.kind==='imported' && !!partId,removesModel,affectedPartIds:[...affected],
    bodies:[...physical.values()].map(info=>({controllerId:info.controllerId,bodyId:info.body.id,
      jointIds:info.joints.map(joint=>joint.id),mounts:info.mounts.map(mount=>({id:mount.id,target:mount.target}))})),
    electronics:electronicRefs,retainedLinks,removedResources,retainedResources};
}


import {registerSketchTools,sketchReadback} from './sketch-tools.js';
import {kitMountOptions,prepareKitRestore} from './kit-mounts.js';
import {bodyPeripheralLinks} from '../system/peripheral-context.js';
import {commandOutcome} from '../commands.js';
import {projectError} from '../project.js';
import {hashProjectBytes} from '../project-storage.js';
import {prepareImportedMesh} from './imported-mesh.js';
import {meshSourcePath,MESH_IMPORT_LIMITS} from './mesh-import-utils.js';
import {copyParts} from './part-placement.js';
import {materialFields} from './model-material.js';
import {PART_GEOMETRY_HELP,mergePart,partShapeFields} from './part-shapes.js';
import {upsertParametricModel} from './parametric-model.js';
import {editMechanicalAssembly,inspectMechanicalAssembly} from './mechanical-assembly.js';
import {projectModelProductBindings,upsertModelProductBinding} from '../model-electronics.js';
import {planPeripheralRemoval} from '../system/peripheral-removal.js';
import {planAccessoryRemoval} from '../accessory-removal.js';

const string=(maxLength=64)=>({type:'string',minLength:1,maxLength});
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const choice=(...values)=>({type:'string',enum:values});
const vector=(length,min,max)=>({type:'array',items:{type:'number',minimum:min,maximum:max},minItems:length,maxItems:length});
const notFound=message=>{throw projectError('NOT_FOUND',message);};

export function meshProjectSources(project){
  const paths=new Map();
  for(const model of project.models||[]){
    if(model.kind!=='imported-mesh')continue;
    paths.set(model.assetId,model.source.name.replace(/\.[^.]+$/u,'.glb'));
    for(const file of model.source.original?.files||[])paths.set(file.assetId,file.path);
  }
  return project.resources.filter(resource=>resource.storage==='local'&&['model-mesh','model-source'].includes(resource.type))
    .map(({id,type,bytes,mime})=>({id,type,bytes,mime,path:paths.get(id)||null}));
}

/** Reuse project-owned local bytes, never fetch a URL or read a host path. */
export async function prepareMeshResourceImport({input,project,store,signal}){
  const descriptors=input.files||[];
  if(!Array.isArray(descriptors)||descriptors.length>MESH_IMPORT_LIMITS.files)throw projectError('MODEL_IMPORT_LIMIT','Select at most 64 local source files.');
  const sources=new Map(meshProjectSources(project).map(source=>[source.id,source]));
  const mainSource=sources.get(input.sourceResourceId);
  if(!mainSource)notFound('Choose a project model source resource from model_mesh_sources.');
  const mainPath=meshSourcePath(input.path||descriptors.find(file=>file.resourceId===mainSource.id)?.path||mainSource.path||'model.glb');
  const rows=[{resourceId:mainSource.id,path:mainPath},...descriptors.filter(file=>file.resourceId!==mainSource.id)];
  if(rows.length>MESH_IMPORT_LIMITS.files)throw projectError('MODEL_IMPORT_LIMIT','Model sources exceed 64 files.');
  const seen=new Set();let total=0;const selected=[];
  for(const row of rows){
    const path=meshSourcePath(row.path),source=sources.get(row.resourceId);
    if(!source||seen.has(path))throw projectError('MODEL_IMPORT_PATH','Every source needs a unique relative path and a local model resource.');
    seen.add(path);total+=source.bytes;
    if(!Number.isSafeInteger(source.bytes)||source.bytes<1||total>MESH_IMPORT_LIMITS.sourceBytes)throw projectError('MODEL_IMPORT_LIMIT','Combined model inputs exceed 64 MiB.');
    const resource=project.resources.find(resource=>resource.id===row.resourceId);
    signal?.throwIfAborted();const bytes=await store.getAsset(resource.sha256);signal?.throwIfAborted();
    if(!bytes||bytes.byteLength!==resource.bytes||await hashProjectBytes(bytes)!==resource.sha256)throw projectError('MISSING_ASSET','The local source bytes do not match the saved resource.');
    selected.push({path,file:new File([bytes],path.split('/').at(-1),{type:source.mime||'application/octet-stream'})});
  }
  return prepareImportedMesh({...input,file:selected[0].file,files:selected,project,store,signal});
}

function modelBindings(project){
  return (project.models||[]).flatMap(model=>[
    ...(model.mount?[{modelId:model.id,bodyId:model.mount.bodyId}]:[]),
    ...(model.placements||[]).filter(part=>part.mount).map(part=>({modelId:model.id,nodeId:part.nodeId,bodyId:part.mount.bodyId})),
  ]);
}

export function registerModelEditorTools({registry,controller,store,system,catalog,configureTarget,getTargetScene,openPanel,getModelDownload=()=>null,getModelEditor=()=>null,getObserverCamera=()=>null}){
  const stops=[];
  const add=(name,description,inputSchema,handler,{mutates=false,advancesEpoch=false,capabilities=[]}={})=>stops.push(registry.register({name,description,inputSchema,mutates,advancesEpoch,capabilities},async(...args)=>{
    try{return await handler(...args);}
    catch(error){
      if(typeof error?.code==='string'&&/^(?:MODEL_(?:IMPORT|MESH|ASSEMBLY|NODE|BODY|BINDING)|MECHANICAL_|INVALID_(?:MECHANICAL|PARAMETRIC|IMPORTED|GLB|GLTF|STL|OBJ)|GLB_)/u.test(error.code))throw projectError(error.code,error.message);
      throw error;
    }
  }));
  const apply=(operations,tx)=>tx.commit(()=>controller.apply(operations,{expected:controller.getContext()}));
  const removal=(controllerId,instanceId)=>{
    const target=controller.getTarget(controllerId||system.targetId?.()||'primary'),product=catalog.products.find(product=>product.id===target.scene.productId);
    return {target,plan:planPeripheralRemoval(target.system,instanceId,{board:product.runtime.board,productId:product.id,accessoryIds:target.scene.accessories.map(accessory=>accessory.id)})};
  };
  add('system_remove_device_plan','Preview which routed peripheral, drive/sensor bindings and electronic mounts would be removed. Physical bodies, joints and power remain, with the affected joints passive.',object({controllerId:string(),instanceId:string()},['instanceId']),({controllerId,instanceId})=>{
    const {target,plan}=removal(controllerId,instanceId),ids=items=>items.map(item=>item.id||item.instanceId);
    return {controllerId:target.id,removed:{devices:ids(plan.removed.devices),routes:plan.removed.routes,actuators:ids(plan.removed.actuators),sensors:ids(plan.removed.sensors),mounts:ids(plan.removed.mounts)},
      retained:{devices:ids(plan.preserved.devices),bodies:plan.preserved.bodies.length,joints:plan.preserved.joints.length,power:true},passiveJointIds:plan.preserved.passiveJointIds,requiresReload:true};
  });
  add('system_remove_device','Remove a configured peripheral and its dependent driver/sensor bindings after reviewing system_remove_device_plan. Preserve physical bodies, joints, power, other peripherals and media. This reconfigures only the selected controller and requires firmware reload.',object({controllerId:string(),instanceId:string()},['instanceId']),({controllerId,instanceId},tx)=>{
    const {target,plan}=removal(controllerId,instanceId);return system.apply(plan.spec,tx,target.id);
  },{mutates:true,advancesEpoch:true});
  if(configureTarget)add('accessory_remove','Remove one catalog accessory and disconnect its assembly cables and payload mounts from a specific project controller. Preserve mechanical bodies, models and saved media. Applying stops only this controller and requires firmware reload.',object({controllerId:string(),id:string(128)},['id']),async({controllerId,id},tx)=>{
    const target=controller.getTarget(controllerId||system.targetId?.()||'primary'),scene=getTargetScene?.(target.id)||target.scene;
    const plan=planAccessoryRemoval({scene,system:target.system,catalog,accessoryId:id});
    return configureTarget(target.id,{scene:plan.scene,system:plan.system},tx);
  },{mutates:true,advancesEpoch:true});
  registerSketchTools({add,controller,apply,openPanel,getModelEditor,catalog});
  add('model_part_read','Read one existing parametric mechanical model and its exact editable part dimensions, poses, color and hierarchy. productId is the saved product link, not the selected controller. Pass partId for one part with parent-relative metres, xyzw quaternion, and assemblyPositionM if rendered. Cylinders use local Y. Imported CAD uses model_mesh_inspect.',object({modelId:string(),partId:string()},['modelId']),({modelId,partId})=>{
    const model=controller.get().models?.find(model=>model.id===modelId&&model.kind!=='imported-mesh');
    if(!model)notFound('Choose an existing parametric model from model_context.');
    if(partId){
      const part=model.parts.find(part=>part.id===partId);if(!part)notFound('This model has no matching part.');
      const parent=model.parts.find(item=>item.id===part.parentId);
      const rendered=getModelEditor()?.getAssemblyTransform?.({kind:'parametric',modelId,partId});
      return {modelId,productId:model.productId??null,part:structuredClone(part),...sketchReadback(part),relativeTo:parent?{kind:'part',id:parent.id,name:parent.name??parent.id}:{kind:'model',id:model.id,name:model.name},
        assemblyPositionM:rendered?.positionM??null,frame:{positionM:model.positionM,rotation:model.rotation,scale:model.scale??[1,1,1],mount:model.mount??null,anchor:model.anchor}};
    }
    return structuredClone(model);
  });
  add('model_kit_mounts','Inspect preset controller mounts, occupied sockets, available controllers and recoverable kit bodies. Use model_kit_focus to see a socket. Use model_product_binding_set with a preset and a compatible controller, or binding=null to detach.',object({}),()=>kitMountOptions(controller.get()));
  add('model_kit_focus','Show a close view of a socket from model_kit_mounts, with or without its controller. Changes the Models observer only. To return to the assembly, use workbench_observer_view with panel=models and front=true.',object({modelId:string(),nodeId:string()},['modelId','nodeId']),input=>{
    const editor=getModelEditor();if(!editor?.focusKitMount)throw projectError('VIEW_UNAVAILABLE','Open the model editor first.');
    return commandOutcome('applied',editor.focusKitMount(input));
  },{capabilities:['workbench']});
  add('model_kit_restore','Restore a removed stock kit body listed in model_kit_mounts. Keeps existing code, controllers, firmware and wiring. Loads only a pinned built-in model.',object({id:string()},['id']),async({id},tx)=>{
    const next=await prepareKitRestore({project:controller.get(),store,id});
    tx.assertCurrent();apply(next.operations,tx);openPanel('models');
    return commandOutcome('applied',{modelId:id,bindings:next.model.productBindings});
  },{mutates:true});
  add('model_product_bindings','List standard electronic product models mounted in imported mechanical assemblies. Controller IDs identify real project instances; the mechanical source files remain separate.',object({}),()=>projectModelProductBindings(controller.get()));
  add('model_product_binding_set','Mount a project controller’s standard product model onto an imported mechanical node, or pass binding=null and controllerId to detach it. Position uses local metres and rotationRad local radians. This changes visual assembly only; use mechanical system mounts for physical mass and collision.',object({
    modelId:string(),controllerId:string(),binding:{...object({controllerId:string(),productId:string(128),nodeId:string(),replaceNodes:{type:'array',maxItems:64,items:string()},positionM:vector(3,-100,100),rotationRad:vector(3,-2*Math.PI,2*Math.PI)},['controllerId','productId','nodeId']),type:['object','null']},
  },['modelId','binding']),(input,tx)=>{
    const next=upsertModelProductBinding(controller.get(),input);apply(next.operations,tx);return commandOutcome('applied',{modelId:input.modelId,bindings:next.bindings});
  },{mutates:true});
  add('model_mesh_sources','List local model files already stored in this project, including original CAD export paths. No host filesystem or remote download is available.',object({}),()=>meshProjectSources(controller.get()));
  add('model_mesh_import','Import existing local project model source resources as a new editable model. Use safe relative paths for glTF buffers or OBJ/MTL companions. STL/OBJ require explicit unit and upAxis. Native SKP/STEP and textured or animated meshes are unsupported.',object({
    sourceResourceId:string(160),path:string(240),files:{type:'array',maxItems:64,items:object({resourceId:string(160),path:string(240)},['resourceId','path'])},
    id:string(),name:string(160),assemblyId:string(),unit:choice('m','mm','cm','in','ft'),upAxis:choice('x-up','y-up','z-up'),
  },['sourceResourceId']),async(input,tx)=>{
    const prepared=await prepareMeshResourceImport({input,project:controller.get(),store,signal:tx.signal});tx.assertCurrent();apply(prepared.operations,tx);openPanel('models');
    return commandOutcome('applied',{id:prepared.model.id,statistics:prepared.statistics,source:prepared.model.source});
  },{mutates:true});
  add('model_select','Select one mechanical model or part in the model editor. Imported selection uses modelId and optional nodeId; parametric selection uses modelId and optional partId. Set focus=true to frame it, or normalToSketch=true for the local XY face of a sketch part. Only the observer moves.',object({
    kind:choice('imported','parametric'),modelId:string(),nodeId:string(),partId:string(),focus:{type:'boolean'},normalToSketch:{type:'boolean'},
  },['kind','modelId']),({focus=false,normalToSketch=false,...input})=>{
    const editor=getModelEditor();if(!editor)throw projectError('VIEW_UNAVAILABLE','Open the model editor first.');
    if(normalToSketch&&(input.kind!=='parametric'||!input.partId||
        controller.get().models?.find(m=>m.id===input.modelId)?.parts?.find(p=>p.id===input.partId)?.shape!=='extrusion'))
      throw projectError('INVALID_MODEL','Use normalToSketch only with a parametric sketch part.');
    const download=input.kind==='imported'?getModelDownload(input.modelId):null;
    if(download){
      const model=controller.get().models?.find(item=>item.id===input.modelId);
      if(!model||input.partId||input.nodeId&&!model.nodes.some(node=>node.id===input.nodeId))notFound('Choose a part from model_context.');
    }else if(!editor.getObject(input))notFound('Select an existing loaded model or part.');
    if(editor.canSelect?.(input)===false)throw projectError('MODEL_DRAFT_PENDING','Finish or revert the open model draft before switching parts.');
    openPanel('models');editor.select(input);
    const view=normalToSketch?editor.focusSelection?.({normalToSketch}):focus?editor.focusSelection?.():null;
    if((focus||normalToSketch)&&!view)throw projectError('VIEW_UNAVAILABLE','Show this model and wait for visible geometry before focusing.');
    return commandOutcome('applied',{selection:editor.getSelection(),pose:editor.getTransform(input),...(view?{view}:{}),...(download?{download}:{})});
  },{capabilities:['workbench']});
  const part=object({id:string(),name:string(100),parentId:{...string(),type:['string','null']},...partShapeFields(),sizeM:vector(3,.0005,1),positionM:vector(3,-1,1),rotation:vector(4,-1,1),...materialFields()},['id']);
  add('model_part_set','New part: id, shape and sizeM required. Existing part: read first, then send id and only the changed fields. Omitted fields stay unchanged. Use parentId=null to detach. Use #RRGGBB with optional opacity 0..1 or #RRGGBBAA. Dimensions and local position are metres; rotation is an xyzw quaternion. parentId names another part in the same model. '+PART_GEOMETRY_HELP,object({modelId:string(),part},['modelId','part']),(input,tx)=>{
    const current=controller.get(),model=current.models?.find(model=>model.id===input.modelId&&model.kind!=='imported-mesh');if(!model)notFound('Choose an existing parametric model.');
    const existing=model.parts.find(part=>part.id===input.part.id);
    if(tx.newAssembly&&existing&&!tx.createdHere?.(model.id,existing.id))throw projectError('PART_ID_IN_USE','Nothing was overwritten. Choose a new part ID for the addition.');
    if(existing&&tx.presentedPart&&!tx.createdHere?.(model.id,existing.id)&&!tx.presentedPart(model.id,existing.id))
      throw projectError('PART_READ_REQUIRED','Nothing was overwritten. For an addition choose a new part ID. For an edit read the target with model_part_read in a previous turn and preserve the unchanged fields.');
    if(!existing&&(!input.part.shape||!input.part.sizeM))throw projectError('INVALID_MODEL','For a new part include shape and sizeM. Check the ID with model_part_read before editing an existing part.');
    if(existing&&Object.keys(input.part).length===1)throw projectError('INVALID_MODEL','Specify at least one changed field.');
    const next=mergePart(existing??{},input.part);
    const parts=existing?model.parts.map(part=>part===existing?next:part):[...model.parts,next];
    const saved=upsertParametricModel(current,{...model,parts});apply([{type:'set',field:'models',value:saved.models}],tx);openPanel('models');return commandOutcome('applied',{created:!existing,modelId:model.id,productId:model.productId??null,mount:model.mount??null,part:saved.model.parts.find(p=>p.id===input.part.id)});
  },{mutates:true});
  add('model_part_pattern','Copy a saved part without its children. Read it first. copy offsets a sibling along parent +X, mirror reflects across parent X=0, radial repeats around parent Z with count including the original. No constraints are added.',object({
    modelId:string(),partId:string(),mode:choice('copy','mirror','radial'),count:{type:'integer',minimum:2,maximum:24},
  },['modelId','partId','mode']),({modelId,partId,mode,count},tx)=>{
    const current=controller.get(),model=current.models?.find(m=>m.id===modelId&&m.parts);
    if(!model?.parts.some(p=>p.id===partId))notFound('Choose a parametric part.');
    if(tx.presentedPart&&!tx.createdHere?.(modelId,partId)&&!tx.presentedPart(modelId,partId))
      throw projectError('PART_READ_REQUIRED','Read this part with model_part_read before copying it.');
    if(mode!=='radial'&&count!==undefined&&count!==2)throw projectError('INVALID_MODEL','Only radial arrays use count.');
    let saved,added;
    try{
      added=copyParts(model,partId,{mode,count,en:true});
      saved=upsertParametricModel(current,{...model,parts:[...model.parts,...added]});
    }catch(error){throw projectError('INVALID_MODEL',error.message);}
    apply([{type:'set',field:'models',value:saved.models}],tx);
    openPanel('models');
    return commandOutcome('applied',{created:true,modelId,mode,sourcePartId:partId,productId:model.productId??null,mount:model.mount??null,parts:saved.model.parts.slice(-added.length)});
  },{mutates:true});
  add('model_part_remove','Remove one parametric mechanical part. Reassign its children before removal. Imported source parts use model_mesh_edit visible=false and remain recoverable.',object({modelId:string(),partId:string()},['modelId','partId']),(input,tx)=>{
    const current=controller.get(),model=current.models?.find(model=>model.id===input.modelId&&model.kind!=='imported-mesh');if(!model||!model.parts.some(part=>part.id===input.partId))notFound('Choose an existing parametric part.');
    if(tx.newAssembly&&!tx.createdHere?.(model.id,input.partId))throw projectError('PART_ID_IN_USE','A new assembly task cannot remove an existing part.');
    if(model.parts.some(part=>part.parentId===input.partId))throw projectError('MECHANICAL_DEPENDENCY','Reassign child parts before removing their parent.');
    if(model.parts.length===1){apply([{type:'set',field:'models',value:current.models.filter(entry=>entry.id!==model.id)}],tx);return commandOutcome('applied',{...input,removedModel:true});}
    const saved=upsertParametricModel(current,{...model,parts:model.parts.filter(part=>part.id!==input.partId)});apply([{type:'set',field:'models',value:saved.models}],tx);return commandOutcome('applied',input);
  },{mutates:true});
  add('model_assembly_inspect','Inspect actual rigid bodies, joints, electronic mounts and model bindings for one controller. Omit bodyId for a compact inventory; supply a bodyId for its full geometry and dependencies. Mesh appearance is separate from primitive physical collision proxies.',object({controllerId:string(),bodyId:string()}),({controllerId,bodyId})=>{
    const id=controllerId||system.targetId?.(),target=controller.getTarget?.(id)||controller.get();
    const result=inspectMechanicalAssembly(target.system,{bodyId,modelBindings:modelBindings(controller.get())});
    if(bodyId)return {controllerId:id,...result,peripherals:bodyPeripheralLinks(target.system,bodyId)};
    return {controllerId:id,name:result.name,collisionModel:result.collisionModel,limits:result.limits,
      bodies:result.bodies.map(({id,kind,massKg,contactEnabled,collision})=>({id,kind,massKg,contactEnabled,shape:collision.shape})),
      joints:result.joints.map(({id,kind,parentId,childId})=>({id,kind,parentId,childId})),mounts:result.mounts.map(({id,bodyId,target})=>({id,bodyId,target}))};
  });
  add('model_assembly_edit','Edit the actual mechanical system of one controller and validate before applying. Supported operations: body.upsert {body}, body.patch {id,patch}, body.remove {id}, joint.upsert {joint,worldAnchorM?}, joint.remove {id}. Removal rejects referenced models, mounts, actuators or sensors. Applying stops this controller and requires reloading its firmware.',object({controllerId:string(),operation:{type:'object',maxProperties:8}},['operation']),(input,tx)=>{
    const id=input.controllerId||system.targetId?.(),target=controller.getTarget?.(id)||controller.get();
    const spec=editMechanicalAssembly(target.system,input.operation,{modelBindings:modelBindings(controller.get())});
    return system.apply(spec,tx,id);
  },{mutates:true,advancesEpoch:true});
  add('project_connections','Read the saved whole-project control buses, power rails and mechanical relationships. Start with summary; omit scopeControllerId for the whole project, or supply an explicit controller instance. Request control, power or mechanical for authored nodes/edges with exact configuration paths. This does not verify firmware execution or physical wiring.',object({view:choice('summary','control','power','mechanical'),scopeControllerId:string()}),async input=>{
    const {projectConnectionGraph}=await import('../system/project-diagram.js');
    if(input.scopeControllerId)controller.getTarget(input.scopeControllerId);
    const graph=projectConnectionGraph(controller.get(),{catalog,...(input.scopeControllerId?{scopeControllerId:input.scopeControllerId}:{})});
    const result={projectId:graph.projectId,summary:graph.summary,groups:graph.groups,notes:graph.notes};
    if(input.view&&input.view!=='summary'){
      const edges=graph.edges.filter(edge=>edge.category===input.view),linked=new Set(edges.flatMap(edge=>[edge.from,edge.to]));
      result.nodes=graph.nodes.filter(node=>node.category===input.view||linked.has(node.id));result.edges=edges;
    }
    return result;
  });
  add('workbench_observer_view','Operate the device/model observer camera or choose an explicit part editing mode (observe by default; move/rotate require an editable selection). Camera changes do not move objects or affect guest IMU or sensor cameras. eyeM and targetM are world metres and must be supplied together.',object({
    panel:choice('device','models'),editMode:choice('observe','move','rotate'),eyeM:vector(3,-10000,10000),targetM:vector(3,-10000,10000),up:vector(3,-1,1),fovDeg:{type:'number',minimum:15,maximum:110},zoomFactor:{type:'number',minimum:.05,maximum:20},front:{type:'boolean'},fit:{type:'boolean'},
  }),input=>{
    if(Boolean(input.eyeM)!==Boolean(input.targetM))throw projectError('INVALID_ARGUMENTS','Supply both eyeM and targetM.');
    openPanel(input.panel||'device');const camera=getObserverCamera();if(!camera)throw projectError('VIEW_UNAVAILABLE','The 3D observer camera is unavailable.');
    if(input.editMode!==undefined&&camera.setEditMode?.(input.editMode)===false)throw projectError('NO_SELECTION','Select an editable mechanical part before enabling move or rotate.');
    if(input.front||input.fit)camera.fit({front:input.front===true});
    if(input.zoomFactor!==undefined)camera.zoom(input.zoomFactor);
    const view=camera.get();if(!view)throw projectError('VIEW_UNAVAILABLE','Select the 3D device or model view.');
    if(input.eyeM||input.up||input.fovDeg!==undefined){
      const next={...view,...(input.eyeM?{eyeMm:input.eyeM.map(value=>value*1000),targetMm:input.targetM.map(value=>value*1000)}:{}),...(input.up?{up:input.up}:{}),...(input.fovDeg!==undefined?{fov:input.fovDeg}:{}),mode:'orbit'};
      if(input.eyeM||input.up){delete next.quaternion;delete next.viewOffset;}
      camera.set(next);
    }
    return commandOutcome('applied',{cameraRole:'observer',view:camera.get(),editMode:camera.state?.().editMode||'observe'});
  },{capabilities:['workbench']});
  return ()=>{for(const stop of stops)stop();};
}

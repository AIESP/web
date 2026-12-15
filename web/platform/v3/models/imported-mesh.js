import {decodeGlbMesh, glbNodeRecords} from './glb-mesh.js';
import {
  IMPORTED_MESH_KIND, MAX_GLB_BYTES, MODEL_MESH_MIME, MODEL_MESH_RESOURCE_TYPE, MODEL_MESH_SOURCE_RESOURCE_TYPE,
  identityMeshPose, meshError, validateImportedMeshModel,
} from './imported-mesh-schema.js';
import {materialChannels} from './model-material.js';
import {MAX_PROJECT_MODELS} from './parametric-model.js';
import {normalizeImportedMesh} from './mesh-import-formats.js';

export function listImportedMeshes(project) {
  return (project.models ?? []).filter(model => model.kind === IMPORTED_MESH_KIND);
}

function meshById(project, id) {
  const model = listImportedMeshes(project).find(entry => entry.id === id);
  if (!model) throw meshError('MODEL_MESH_NOT_FOUND', 'Import or select an available mesh first.');
  return validateImportedMeshModel(model);
}

function modelOperation(project, model) {
  return {type:'set', field:'models', value:(project.models ?? []).map(entry => entry.id === model.id ? model : entry)};
}

export function meshResource(project, model) {
  const resource = project.resources.find(entry => entry.id === model.assetId);
  if (!resource || resource.type !== MODEL_MESH_RESOURCE_TYPE || resource.storage !== 'local' ||
      resource.mime !== MODEL_MESH_MIME || !/^[a-f0-9]{64}$/u.test(resource.sha256) ||
      !Number.isSafeInteger(resource.bytes) || resource.bytes < 28 || resource.bytes > MAX_GLB_BYTES) {
    throw meshError('MODEL_MESH_ASSET_MISSING', 'The imported mesh asset could not be found in the project.');
  }
  return resource;
}

function displayName(value) {
  return value.replace(/[\x00-\x1f\x7f]/gu,' ').trim().slice(0,160);
}

function newMeshId(project, name) {
  const stem = name.replace(/[^A-Za-z0-9_.-]+/gu,'-').replace(/^[^A-Za-z0-9]+/u,'').slice(0, 44) || 'mesh';
  const inUse = new Set((project.models ?? []).map(entry => entry.id));
  let id = 'import-' + stem;
  let counter = 1;
  while (inUse.has(id)) id = 'import-' + stem + '-' + (++counter);
  return id;
}

/** Validate and normalize local mesh files before preparing one atomic project change. */
export async function prepareImportedMesh({file, files, unit, upAxis, project, store, id, name, assemblyId, preparation, signal}) {
  const models = project.models ?? [];
  if (models.length >= MAX_PROJECT_MODELS) throw meshError('GLB_LIMIT','Remove a project model before importing another.');
  const normalized = await normalizeImportedMesh({file,files,unit,upAxis,signal});
  const {bytes,decoded,originals} = normalized;
  const sourceName = displayName(file.name ?? normalized.mainPath) || 'mesh.glb';
  const label = displayName(name ?? sourceName.replace(/\.(?:glb|gltf|stl|obj)$/iu,'')) || 'Mesh';
  const modelId = id ?? newMeshId(project, label);
  if (models.some(model => model.id === modelId)) throw meshError('MODEL_ID_COLLISION','This model ID is already in use.');
  signal?.throwIfAborted();
  const original = originals.length ? {format:normalized.format,unit:normalized.unit,axis:normalized.upAxis,
    files:originals.map((entry,index) => ({path:entry.path,assetId:'pending-source-'+index}))} : undefined;
  const converted = originals.length ? 'Imported locally from ' + normalized.format + ' (' + normalized.unit + ', ' + normalized.upAxis + '); normalized to metres/Y-up. Original inputs retained.' : undefined;
  const model = validateImportedMeshModel({
    kind:IMPORTED_MESH_KIND, id:modelId, name:label, assemblyId, assetId:'pending-mesh', pose:identityMeshPose(),
    nodes:glbNodeRecords(decoded), placements:[], source:{
      format:'glb2', name:sourceName, axis:'y-up', unit:'m',
      preparation:preparation === undefined ? converted : preparation,
      ...(original ? {original} : {}),
    },
  });
  const resources = [...project.resources];
  async function asset(data,mime,type,prefix) {
    const digest = await store.putAsset(data,{kind:'source',mime});
    signal?.throwIfAborted();
    const resource = {id:prefix + digest.sha256,type,storage:'local',sha256:digest.sha256,bytes:data.byteLength,mime};
    const existing = resources.find(entry => entry.id === resource.id);
    if (existing && (existing.storage !== resource.storage || existing.sha256 !== resource.sha256 ||
        existing.type !== resource.type || existing.mime !== resource.mime || existing.bytes !== resource.bytes)) {
      throw meshError('MODEL_ID_COLLISION', 'The mesh asset ID is already used by a different resource.');
    }
    if (!existing) resources.push(resource);
    return resource.id;
  }
  model.assetId = await asset(bytes,MODEL_MESH_MIME,MODEL_MESH_RESOURCE_TYPE,'mesh-');
  for (let index=0; index<originals.length; index++) {
    const entry = originals[index];
    model.source.original.files[index].assetId = await asset(entry.bytes,entry.mime,MODEL_MESH_SOURCE_RESOURCE_TYPE,'mesh-source-');
  }
  return {model, statistics:decoded.statistics, operations:[
    {type:'set',field:'models',value:[...models,model]},
    ...(resources.length === project.resources.length ? [] : [{type:'set',field:'resources',value:resources}]),
  ]};
}

// Apply one placement change on a detached copy. No project write occurs
// until every requested part and the final hierarchy have been validated.
function updatePlacement(current,nodeId,{pose,mount,name,visible,parentId,color,opacity}) {
  if (!current.nodes.some(node => node.id === nodeId)) {
    throw meshError('MODEL_NODE_NOT_FOUND','This imported mesh has no node with that ID.');
  }
  const index = current.placements.findIndex(entry=>entry.nodeId===nodeId);
  const next = {...current.placements[index],nodeId};
  if (pose === null) delete next.pose;
  else if (pose !== undefined) next.pose = pose;
  if (mount === null) delete next.mount;
  else if (mount !== undefined) next.mount = mount;
  if (color === null) delete next.color;
  else if (color !== undefined) next.color = color;
  if (opacity === null) delete next.opacity;
  else if (opacity !== undefined) next.opacity = opacity;
  for (const [key,value] of Object.entries({name,visible,parentId})) {
    if (value===undefined) continue;
    if (key==='name' && value===null) delete next.name;
    else next[key]=value;
  }
  if (index>=0) {
    if (Object.keys(next).length>1) current.placements[index]=next;
    else current.placements.splice(index,1);
  } else if(Object.keys(next).length>1) current.placements.push(next);
}

export function editImportedMesh(project, {id, nodeId, nodeIds, pose, mount, name, visible, parentId, color, opacity}) {
  const current = meshById(project, id);
  ({color,opacity}=materialChannels(color,opacity,message=>{throw meshError('INVALID_IMPORTED_MESH',message);}));
  if ([pose,mount,name,visible,parentId,color,opacity].every(value=>value===undefined)) {
    throw meshError('INVALID_IMPORTED_MESH','Supply a color, opacity, pose, mount, name, visibility or parent to update.');
  }
  if (nodeIds!==undefined) {
    if(!Array.isArray(nodeIds)||!nodeIds.length||nodeIds.length>50||new Set(nodeIds).size!==nodeIds.length||
      [nodeId,pose,mount,name,visible,parentId].some(value=>value!==undefined)){
      throw meshError('INVALID_IMPORTED_MESH','Batch edits require a color or opacity and 1 to 50 distinct mesh part IDs.');
    }
    const paintable=new Set(current.nodes.filter(node=>node.mesh).map(node=>node.id));
    if(nodeIds.some(key=>!paintable.has(key)))throw meshError('MODEL_NODE_NOT_FOUND','Every selected ID must identify a mesh part. No color was changed.');
    for(const key of nodeIds)updatePlacement(current,key,{color,opacity});
  } else if (nodeId === undefined) {
    if (visible!==undefined || parentId!==undefined) throw meshError('INVALID_IMPORTED_MESH','Visibility and parent edits require a named part.');
    if (pose !== undefined) current.pose = pose ?? identityMeshPose();
    if (mount === null) delete current.mount;
    else if (mount !== undefined) current.mount = mount;
    if (name !== undefined) current.name = name;
    if (color === null) delete current.color;
    else if (color !== undefined) current.color = color;
    if (opacity === null) delete current.opacity;
    else if (opacity !== undefined) current.opacity = opacity;
  } else {
    updatePlacement(current,nodeId,{pose,mount,name,visible,parentId,color,opacity});
  }
  const model = validateImportedMeshModel(current);
  return {model,operations:[modelOperation(project,model)]};
}

export function removeImportedMesh(project, id) {
  const model = meshById(project, id);
  const models = (project.models ?? []).filter(entry => entry.id !== model.id);
  const own = new Set([model.assetId,...(model.source.original?.files ?? []).map(file => file.assetId)]);
  const retained = new Set(models.filter(entry => entry.kind === IMPORTED_MESH_KIND).flatMap(entry =>
    [entry.assetId,...(entry.source.original?.files ?? []).map(file => file.assetId)]));
  const resources = project.resources.filter(entry => !own.has(entry.id) || retained.has(entry.id));
  return {operations:[
    {type:'set',field:'models',value:models},
    ...(resources.length === project.resources.length ? [] : [{type:'set',field:'resources',value:resources}]),
  ]};
}

/** The project resource owns the bytes. Match all public node IDs to the actual parsed source. */
export async function loadImportedMeshAsset({model, resource, store, signal}) {
  signal?.throwIfAborted();
  const bytes = await store.getAsset(resource.sha256);
  signal?.throwIfAborted();
  if (!bytes || bytes.byteLength !== resource.bytes) {
    throw meshError('MODEL_MESH_ASSET_MISSING', 'The imported mesh bytes are missing from this project.');
  }
  const decoded = decodeGlbMesh(bytes);
  const advertised = new Map(model.nodes.map(node => [node.id,node]));
  if (decoded.instances.length !== model.nodes.length || glbNodeRecords(decoded).some(node => {
    const declared = advertised.get(node.id);
    return !declared || declared.name !== node.name || declared.mesh !== node.mesh || declared.parentId !== node.parentId;
  })) {
    throw meshError('MODEL_MESH_MANIFEST_MISMATCH', 'The imported mesh node list does not match its GLB asset.');
  }
  return decoded;
}

export async function readImportedMesh({project, store, id, nodeId, offset = 0, limit = 25, signal}) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw meshError('INVALID_IMPORTED_MESH', 'Use a positive node page size up to 50.');
  }
  const model = meshById(project,id);
  const resource = meshResource(project,model);
  const decoded = await loadImportedMeshAsset({model,resource,store,signal});
  const placements = new Map(model.placements.map(entry => [entry.nodeId,entry]));
  const nodes=nodeId===undefined?decoded.instances:decoded.instances.filter(node=>node.id===nodeId);
  if(nodeId!==undefined&&!nodes.length)throw meshError('MODEL_NODE_NOT_FOUND','This imported mesh has no node with that ID.');
  return {
    id:model.id, name:model.name, source:model.source, assemblyId:model.assemblyId ?? null,
    pose:model.pose, mount:model.mount ?? null, color:model.color??null, opacity:model.opacity??null, statistics:decoded.statistics,
    nodes:nodes.slice(offset, offset + limit).map(({id,name,parentId,mesh,transform}) => ({
      id,name,parentId:parentId ?? null,mesh,sourceTransform:transform,placement:placements.get(id) ?? null,
      ...(mesh?{effectiveColor:placements.get(id)?.color??model.color??null,
        effectiveOpacity:placements.get(id)?.opacity??model.opacity??null}:{}),
    })),
    nextOffset:offset + limit < nodes.length ? offset + limit : null,
  };
}

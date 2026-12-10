import {decodeGlbMesh, glbNodeRecords} from './glb-mesh.js';
import {
  IMPORTED_MESH_KIND, MAX_GLB_BYTES, MODEL_MESH_MIME, MODEL_MESH_RESOURCE_TYPE,
  identityMeshPose, meshError, validateImportedMeshModel,
} from './imported-mesh-schema.js';
import {MAX_PROJECT_MODELS} from './parametric-model.js';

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

/** Prepare a project change using only a user-selected GLB blob. */
export async function prepareImportedMesh({file, project, store, id, name, assemblyId, preparation, signal}) {
  if (!(file instanceof Blob) || file.size < 28) throw meshError('INVALID_GLB', 'Choose a local glTF 2.0 binary (.glb) file.');
  if (file.size > MAX_GLB_BYTES) throw meshError('GLB_LIMIT', 'GLB files must be 64 MiB or smaller.');
  const models = project.models ?? [];
  if (models.length >= MAX_PROJECT_MODELS) throw meshError('GLB_LIMIT','Remove a project model before importing another.');
  const sourceName = displayName(file.name ?? 'mesh.glb') || 'mesh.glb';
  const label = displayName(name ?? sourceName.replace(/\.glb$/iu,'')) || 'Mesh';
  const modelId = id ?? newMeshId(project, label);
  if (models.some(model => model.id === modelId)) throw meshError('MODEL_ID_COLLISION','This model ID is already in use.');
  signal?.throwIfAborted();
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal?.throwIfAborted();
  const decoded = decodeGlbMesh(bytes);
  const model = validateImportedMeshModel({
    kind:IMPORTED_MESH_KIND, id:modelId, name:label, assemblyId, assetId:'pending-mesh', pose:identityMeshPose(),
    nodes:glbNodeRecords(decoded), placements:[], source:{
      format:'glb2', name:sourceName, axis:'y-up', unit:'m', preparation,
    },
  });
  const digest = await store.putAsset(bytes,{kind:'source',mime:MODEL_MESH_MIME});
  signal?.throwIfAborted();
  const resource = {
    id:'mesh-' + digest.sha256, type:MODEL_MESH_RESOURCE_TYPE, storage:'local',
    sha256:digest.sha256, bytes:bytes.byteLength, mime:MODEL_MESH_MIME,
  };
  model.assetId = resource.id;
  const existing = project.resources.find(entry => entry.id === resource.id);
  if (existing && (existing.storage !== resource.storage || existing.sha256 !== resource.sha256 ||
      existing.type !== resource.type || existing.mime !== resource.mime || existing.bytes !== resource.bytes)) {
    throw meshError('MODEL_ID_COLLISION', 'The mesh asset ID is already used by a different resource.');
  }
  return {model, statistics:decoded.statistics, operations:[
    {type:'set',field:'models',value:[...models,model]},
    ...(existing ? [] : [{type:'set',field:'resources',value:[...project.resources,resource]}]),
  ]};
}

export function editImportedMesh(project, {id, nodeId, pose, mount}) {
  const current = meshById(project, id);
  if (pose === undefined && mount === undefined) {
    throw meshError('INVALID_IMPORTED_MESH','Supply a pose or mount to update.');
  }
  if (nodeId === undefined) {
    if (pose !== undefined) current.pose = pose ?? identityMeshPose();
    if (mount === null) delete current.mount;
    else if (mount !== undefined) current.mount = mount;
  } else {
    if (!current.nodes.some(node => node.id === nodeId)) {
      throw meshError('MODEL_NODE_NOT_FOUND','This imported mesh has no node with that ID.');
    }
    const next = {...current.placements.find(entry => entry.nodeId === nodeId),nodeId};
    if (pose === null) delete next.pose;
    else if (pose !== undefined) next.pose = pose;
    if (mount === null) delete next.mount;
    else if (mount !== undefined) next.mount = mount;
    const remaining = current.placements.filter(entry => entry.nodeId !== nodeId);
    current.placements = next.pose || next.mount ? [...remaining,next] : remaining;
  }
  const model = validateImportedMeshModel(current);
  return {model,operations:[modelOperation(project,model)]};
}

export function removeImportedMesh(project, id) {
  const model = meshById(project, id);
  const models = (project.models ?? []).filter(entry => entry.id !== model.id);
  const removeResource = !models.some(entry => entry.kind === IMPORTED_MESH_KIND && entry.assetId === model.assetId);
  return {operations:[
    {type:'set',field:'models',value:models},
    ...(removeResource ? [{type:'set',field:'resources',value:project.resources.filter(entry => entry.id !== model.assetId)}] : []),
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

export async function readImportedMesh({project, store, id, offset = 0, limit = 25, signal}) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw meshError('INVALID_IMPORTED_MESH', 'Use a positive node page size up to 50.');
  }
  const model = meshById(project,id);
  const resource = meshResource(project,model);
  const decoded = await loadImportedMeshAsset({model,resource,store,signal});
  const placements = new Map(model.placements.map(entry => [entry.nodeId,entry]));
  return {
    id:model.id, name:model.name, source:model.source, assemblyId:model.assemblyId ?? null,
    pose:model.pose, mount:model.mount ?? null, statistics:decoded.statistics,
    nodes:decoded.instances.slice(offset, offset + limit).map(({id,name,parentId,mesh,transform}) => ({
      id,name,parentId:parentId ?? null,mesh,sourceTransform:transform,placement:placements.get(id) ?? null,
    })),
    nextOffset:offset + limit < decoded.instances.length ? offset + limit : null,
  };
}

export const IMPORTED_MESH_KIND = 'imported-mesh';
export const MODEL_MESH_MIME = 'model/gltf-binary';
export const MODEL_MESH_RESOURCE_TYPE = 'model-mesh';
export const MODEL_MESH_SOURCE_RESOURCE_TYPE = 'model-source';
export const MAX_MESH_SOURCE_FILES = 64;
export const MAX_MODEL_PRODUCT_BINDINGS = 64;
export const MAX_GLB_BYTES = 64 * 1024 * 1024;
export const MAX_GLB_NODES = 512;
export const MAX_GLB_DEPTH = 32;

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/u;
const RESOURCE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const CONTROLS = /[\x00-\x1f\x7f]/u;

export function meshError(code, message) {
  return Object.assign(new Error(message), {code});
}

function invalid(message) {
  throw meshError('INVALID_IMPORTED_MESH', message);
}

function fields(value, allowed, label) {
  if (!value || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
    Object.getOwnPropertySymbols(value).length ||
    Object.entries(Object.getOwnPropertyDescriptors(value)).some(([key, descriptor]) =>
      !allowed.includes(key) || !Object.hasOwn(descriptor, 'value'))) {
    invalid(label + ' has unknown or invalid fields.');
  }
}

function identifier(value, label, pattern = ID) {
  if (typeof value !== 'string' || !pattern.test(value)) invalid(label + ' requires a stable ID.');
  return value;
}

function labelText(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || CONTROLS.test(value)) {
    invalid(label + ' must contain at most ' + max + ' characters.');
  }
  return value.trim();
}

function vector(values, low, high, label) {
  if (!Array.isArray(values) || values.length !== 3 ||
    Array.from(values).some(value => !Number.isFinite(value) || value < low || value > high)) {
    invalid(label + ' must contain three finite values within the supported range.');
  }
  return [...values];
}

export function identityMeshPose() {
  return {positionM:[0, 0, 0], rotationRad:[0, 0, 0], scale:[1, 1, 1]};
}

export function validateMeshPose(value) {
  fields(value, ['positionM','rotationRad','scale'], 'Mesh pose');
  const scale = vector(value.scale, -1000, 1000, 'Mesh scale');
  if (scale.some(component => Math.abs(component) < 0.0001)) invalid('Mesh scale cannot be zero.');
  return {
    positionM: vector(value.positionM, -100, 100, 'Mesh position'),
    rotationRad: vector(value.rotationRad, -2 * Math.PI, 2 * Math.PI, 'Mesh rotation'),
    scale,
  };
}

function mount(value) {
  fields(value, ['bodyId'], 'Mesh mount');
  return {bodyId:identifier(value.bodyId, 'Simulation body')};
}

function declaredNodes(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_GLB_NODES) {
    invalid('An imported mesh requires a bounded node list.');
  }
  const nodes = Array.from(value, item => {
    fields(item, ['id','name','parentId','mesh'], 'Imported node');
    if (typeof item.mesh !== 'boolean') invalid('Each imported node must identify whether it contains a mesh.');
    return {
      id:identifier(item.id, 'Imported node'),
      name:labelText(item.name, 'Imported node name', 160),
      ...(item.parentId === undefined ? {} : {parentId:identifier(item.parentId, 'Parent node')}),
      mesh:item.mesh,
    };
  });
  const byId = new Map(nodes.map(node => [node.id, node]));
  if (byId.size !== nodes.length || !nodes.some(node => node.mesh)) {
    invalid('Imported node IDs must be unique and include at least one mesh.');
  }
  for (const node of nodes) {
    let depth = 1;
    let parent = node.parentId;
    while (parent !== undefined) {
      if (++depth > MAX_GLB_DEPTH || !byId.has(parent)) invalid('Imported node hierarchy is cyclic, missing a parent or too deep.');
      parent = byId.get(parent).parentId;
    }
  }
  return {nodes, byId};
}

function originalSource(value) {
  fields(value,['format','unit','axis','files'],'Original mesh source');
  if (!['glb2','gltf2','stl','obj'].includes(value.format) || !['m','mm','cm','in','ft'].includes(value.unit) ||
      !['x-up','y-up','z-up'].includes(value.axis) ||
      (['glb2','gltf2'].includes(value.format) && (value.unit !== 'm' || value.axis !== 'y-up'))) {
    invalid('Original mesh sources must declare their supported format, source unit and up axis.');
  }
  if (!Array.isArray(value.files) || !value.files.length || value.files.length > MAX_MESH_SOURCE_FILES) {
    invalid('Original mesh sources require up to 64 local input file references.');
  }
  const paths = new Set();
  return {format:value.format,unit:value.unit,axis:value.axis,files:value.files.map(file => {
    fields(file,['path','assetId'],'Original mesh file');
    const path = file.path;
    if (typeof path !== 'string' || !path || path.length > 240 || path !== path.trim() ||
        /[\\:\x00-\x1f\x7f?#]/u.test(path) || path.startsWith('/') ||
        path.split('/').some(part => !part || ['.','..','__proto__','prototype','constructor'].includes(part)) || paths.has(path)) {
      invalid('Original mesh file paths must be unique safe relative paths.');
    }
    paths.add(path);
    return {path,assetId:identifier(file.assetId,'Original mesh asset',RESOURCE_ID)};
  })};
}

/** Product replacements are explicit editable data, never inferred from part names. */
export function validateModelProductBindings(value, nodes) {
  if (!Array.isArray(value) || value.length > MAX_MODEL_PRODUCT_BINDINGS) {
    invalid('A model can contain up to 64 electronic product bindings.');
  }
  const available = new Set(nodes.map(node => node.id)), controllers = new Set(), owners = new Map();
  return Array.from(value, item => {
    fields(item,['controllerId','productId','nodeId','replaceNodes','positionM','rotationRad'],'Model product binding');
    const controllerId = identifier(item.controllerId,'Product binding controller');
    const productId = identifier(item.productId,'Product binding product',RESOURCE_ID);
    const nodeId = identifier(item.nodeId,'Product binding node');
    const replaceNodes = item.replaceNodes ?? [];
    if (controllers.has(controllerId) || !available.has(nodeId) || !Array.isArray(replaceNodes) || replaceNodes.length > nodes.length) {
      invalid('Product bindings require unique controllers and existing bounded source nodes.');
    }
    controllers.add(controllerId);
    const replacements = new Set();
    for (const node of replaceNodes) {
      identifier(node,'Replacement source node');
      if (!available.has(node) || replacements.has(node)) invalid('Replacement source nodes must exist and be unique.');
      replacements.add(node);
    }
    for (const node of new Set([nodeId,...replaceNodes])) {
      if (owners.has(node)) invalid('A source node cannot belong to more than one electronic product binding.');
      owners.set(node,controllerId);
    }
    return {controllerId,productId,nodeId,replaceNodes:[...replaceNodes],
      positionM:vector(item.positionM ?? [0,0,0],-100,100,'Product binding position'),
      rotationRad:vector(item.rotationRad ?? [0,0,0],-2*Math.PI,2*Math.PI,'Product binding rotation')};
  });
}

function meshOpacity(value) {
  if(!Number.isFinite(value)||value<0||value>1)invalid('Opacity must be a number from 0 to 1.');
  return value;
}

function meshColor(color) {
  if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))invalid('Use a #RRGGBB mesh color.');
  return color.toLowerCase();
}

export function validateImportedMeshModel(value) {
  fields(value, ['kind','id','name','assemblyId','assetId','pose','nodes','placements','mount','source','productBindings','bindingPresets','color','opacity'], 'Imported mesh');
  if (value.kind !== IMPORTED_MESH_KIND) invalid('Expected an imported mesh.');
  const {nodes, byId} = declaredNodes(value.nodes);
  const placements = value.placements ?? [];
  if (!Array.isArray(placements) || placements.length > nodes.length) invalid('Invalid imported mesh node placements.');
  const placed = new Set();
  const normalizedPlacements = Array.from(placements, item => {
    fields(item, ['nodeId','pose','mount','name','visible','parentId','color','opacity'], 'Imported node placement');
    if (!byId.has(item.nodeId) || placed.has(item.nodeId) ||
        !['pose','mount','name','visible','parentId','color','opacity'].some(key=>Object.hasOwn(item,key))) {
      invalid('Each node placement must address a distinct imported node and supply an edit.');
    }
    placed.add(item.nodeId);
    if((item.color!==undefined||item.opacity!==undefined)&&!byId.get(item.nodeId).mesh)invalid('Choose a mesh part or set the assembly color.');
    if (item.visible!==undefined && typeof item.visible!=='boolean') invalid('Node visibility must be a boolean.');
    if (item.parentId!==undefined && item.parentId!==null && !byId.has(item.parentId)) invalid('Node parent must exist.');
    return {
      nodeId:item.nodeId,
      ...(item.color===undefined?{}:{color:meshColor(item.color)}),
      ...(item.opacity===undefined?{}:{opacity:meshOpacity(item.opacity)}),
      ...(item.pose === undefined ? {} : {pose:validateMeshPose(item.pose)}),
      ...(item.mount === undefined ? {} : {mount:mount(item.mount)}),
      ...(item.name === undefined ? {} : {name:labelText(item.name,'Part name',160)}),
      ...(item.visible === undefined ? {} : {visible:item.visible}),
      ...(item.parentId === undefined ? {} : {parentId:item.parentId}),
    };
  });
  const edits = new Map(normalizedPlacements.map(item=>[item.nodeId,item]));
  for (const node of nodes) {
    const visited = new Set([node.id]);
    let parent = edits.get(node.id)?.parentId ?? (edits.get(node.id)?.parentId===null ? undefined : node.parentId);
    while (parent!==undefined) {
      if (visited.has(parent) || visited.size>=MAX_GLB_DEPTH) invalid('Edited node hierarchy is cyclic or too deep.');
      visited.add(parent);
      const override = edits.get(parent);
      parent = override?.parentId ?? (override?.parentId===null ? undefined : byId.get(parent).parentId);
    }
  }
  fields(value.source, ['format','name','axis','unit','preparation','original'], 'Mesh source');
  if (value.source.format !== 'glb2' || value.source.axis !== 'y-up' || value.source.unit !== 'm') {
    invalid('Mesh sources use glTF 2.0 GLB coordinates in metres, with Y up.');
  }
  return {
    kind:IMPORTED_MESH_KIND,
    id:identifier(value.id, 'Imported mesh'),
    name:labelText(value.name, 'Imported mesh name', 160),
    ...(value.assemblyId === undefined ? {} : {assemblyId:identifier(value.assemblyId, 'Model assembly')}),
    assetId:identifier(value.assetId, 'Mesh asset', RESOURCE_ID),
    ...(value.color===undefined?{}:{color:meshColor(value.color)}),
    ...(value.opacity===undefined?{}:{opacity:meshOpacity(value.opacity)}),
    pose:validateMeshPose(value.pose ?? identityMeshPose()),
    nodes,
    ...(value.productBindings === undefined ? {} : {productBindings:validateModelProductBindings(value.productBindings,nodes)}),
    // Templates for empty sockets, never live controller references. They
    // survive unmounting the board, so no catalog re-fetch is needed to refit.
    ...(value.bindingPresets === undefined ? {} : {bindingPresets:validateModelProductBindings(value.bindingPresets,nodes)}),
    placements:normalizedPlacements,
    ...(value.mount === undefined ? {} : {mount:mount(value.mount)}),
    source:{
      format:'glb2', name:labelText(value.source.name, 'Mesh source name', 160), axis:'y-up', unit:'m',
      ...(value.source.preparation === undefined ? {} : {preparation:labelText(value.source.preparation, 'Mesh coordinate preparation', 600)}),
      ...(value.source.original === undefined ? {} : {original:originalSource(value.source.original)}),
    },
  };
}

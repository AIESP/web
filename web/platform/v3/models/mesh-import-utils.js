import {MAX_GLB_BYTES, meshError} from './imported-mesh-schema.js';

export const MESH_IMPORT_LIMITS = Object.freeze({
  sourceBytes:MAX_GLB_BYTES, files:64, jsonBytes:4 * 1024 * 1024,
  vertices:1_000_000, triangles:1_500_000, draws:768, faceVertices:256,
});
export const MESH_UNITS = Object.freeze({m:1, mm:0.001, cm:0.01, in:0.0254, ft:0.3048});
export const MESH_AXES = Object.freeze(['x-up','y-up','z-up']);

export function importError(code, message) { throw meshError(code,message); }
export function importLimit(message) { importError('MODEL_IMPORT_LIMIT',message); }

export function meshSourcePath(value) {
  if (typeof value !== 'string' || !value || value.length > 240 || value !== value.trim() ||
      /[\\:\x00-\x1f\x7f?#]/u.test(value) || value.startsWith('/') ||
      value.split('/').some(part => !part || ['.','..','__proto__','prototype','constructor'].includes(part))) {
    importError('MODEL_IMPORT_PATH','Model files require safe relative paths without URLs or parent directory traversal.');
  }
  return value;
}

export function relativeMeshPath(base, uri) {
  if (typeof uri !== 'string' || !uri || uri.length > 720) importError('MODEL_IMPORT_PATH','A model dependency path is invalid.');
  let decoded;
  try { decoded = decodeURIComponent(uri); }
  catch { importError('MODEL_IMPORT_PATH','A model dependency has an invalid encoded path.'); }
  // Dot prefixes are harmless; a parent segment is never resolved against the local filesystem.
  while (decoded.startsWith('./')) decoded = decoded.slice(2);
  meshSourcePath(decoded);
  return meshSourcePath(base.includes('/') ? base.slice(0,base.lastIndexOf('/')+1) + decoded : decoded);
}

export function decodeMeshText(bytes, format) {
  try { return new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/u,''); }
  catch { importError('INVALID_' + format,'The ' + format + ' file must contain valid UTF-8 text.'); }
}

export function sourceFrame(unit, upAxis) {
  if (!Object.hasOwn(MESH_UNITS,unit) || !MESH_AXES.includes(upAxis)) {
    importError('MODEL_IMPORT_UNITS','STL and OBJ do not declare reliable units or an up axis. Select the source unit and up axis.');
  }
  const factor = MESH_UNITS[unit];
  return (value, normal = false) => {
    const [x,y,z] = value;
    const v = upAxis === 'z-up' ? [x,z,-y] : upAxis === 'x-up' ? [-y,x,z] : [x,y,z];
    return normal ? v : v.map(component => component * factor);
  };
}

export function normalizedMeshNormal(values, fallback = [0,0,1]) {
  const norm = Math.hypot(...values);
  return norm > 1e-20 ? values.map(value => value/norm) : fallback;
}

export function triangleNormal(a,b,c) {
  const u = b.map((value,index) => value-a[index]);
  const v = c.map((value,index) => value-a[index]);
  return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
}

/** Write a self-contained GLB; the existing decoder remains the final validator. */
export function encodeMeshGlb(json, data) {
  const text = new TextEncoder().encode(JSON.stringify(json));
  if (text.length > MESH_IMPORT_LIMITS.jsonBytes) importLimit('Model metadata exceeds 4 MiB.');
  const jsonBytes = Math.ceil(text.length/4)*4, binBytes = Math.ceil(data.length/4)*4;
  const size = 28 + jsonBytes + binBytes;
  if (size > MAX_GLB_BYTES) importLimit('The converted GLB exceeds 64 MiB. Reduce the mesh before importing.');
  const result = new Uint8Array(size), view = new DataView(result.buffer);
  view.setUint32(0,0x46546c67,true); view.setUint32(4,2,true); view.setUint32(8,size,true);
  view.setUint32(12,jsonBytes,true); view.setUint32(16,0x4e4f534a,true);
  result.fill(0x20,20,20+jsonBytes); result.set(text,20);
  view.setUint32(20+jsonBytes,binBytes,true); view.setUint32(24+jsonBytes,0x004e4942,true);
  result.set(data,28+jsonBytes);
  return result;
}

/** Geometry parsers supply indexed or flat triangles, already in metres/Y-up. */
export function encodeTriangleMeshes(groups, materials = []) {
  const chunks = [], bufferViews = [], accessors = [], meshes = [], nodes = [];
  let offset = 0, vertexCount = 0, triangleCount = 0, drawCount = 0;
  function attribute(values, type) {
    const lanes = type === 'VEC3' ? 3 : type === 'VEC4' ? 4 : type === 'VEC2' ? 2 : 1;
    const array = values instanceof Uint32Array ? values : new Float32Array(values);
    const bytes = new Uint8Array(array.byteLength), view = new DataView(bytes.buffer);
    // Explicit little-endian output also works on a big-endian host.
    for (let i=0; i<array.length; i++) {
      if (array instanceof Uint32Array) view.setUint32(i*4,array[i],true);
      else view.setFloat32(i*4,array[i],true);
    }
    chunks.push({offset,bytes});
    const bufferView = bufferViews.length;
    bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length}); offset += bytes.length;
    const index = accessors.length;
    accessors.push({bufferView,componentType:array instanceof Uint32Array ? 5125 : 5126,count:array.length/lanes,type});
    return index;
  }
  for (const group of groups) {
    const primitives = [];
    for (const geometry of group.primitives) {
      const vertices = geometry.positions.length/3, triangles = (geometry.indices?.length ?? vertices)/3;
      vertexCount += vertices; triangleCount += triangles; drawCount++;
      if (vertexCount > MESH_IMPORT_LIMITS.vertices || triangleCount > MESH_IMPORT_LIMITS.triangles || drawCount > MESH_IMPORT_LIMITS.draws) {
        importLimit('The converted mesh exceeds the vertex, triangle or material draw budget.');
      }
      const attributes = {POSITION:attribute(geometry.positions,'VEC3')};
      if (geometry.normals) attributes.NORMAL = attribute(geometry.normals,'VEC3');
      if (geometry.colors) attributes.COLOR_0 = attribute(geometry.colors,'VEC3');
      if (geometry.uvs) attributes.TEXCOORD_0 = attribute(geometry.uvs,'VEC2');
      primitives.push({attributes,...(geometry.indices ? {indices:attribute(geometry.indices,'SCALAR')} : {}),
        ...(geometry.material === undefined ? {} : {material:geometry.material})});
      if (offset > MAX_GLB_BYTES) importLimit('Converted mesh buffers exceed 64 MiB.');
    }
    const node = {name:group.name};
    if (primitives.length) { node.mesh = meshes.length; meshes.push({primitives}); }
    nodes.push(node);
  }
  if (nodes.length > 512) importLimit('The converted mesh contains more than 512 nodes.');
  const roots = [];
  groups.forEach((group,index) => {
    if (group.parentIndex === undefined) roots.push(index);
    else (nodes[group.parentIndex].children ??= []).push(index);
  });
  const bin = new Uint8Array(offset);
  for (const chunk of chunks) bin.set(chunk.bytes,chunk.offset);
  return encodeMeshGlb({asset:{version:'2.0',generator:'AIESP local mesh importer'},scene:0,
    scenes:[{nodes:roots}],nodes,meshes,materials,
    buffers:[{byteLength:bin.length}],bufferViews,accessors},bin);
}

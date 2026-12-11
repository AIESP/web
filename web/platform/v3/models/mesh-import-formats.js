import {MAX_GLB_BYTES} from './imported-mesh-schema.js';
import {decodeGlbMesh} from './glb-mesh.js';
import {convertStlMesh} from './mesh-stl.js';
import {convertObjMesh} from './mesh-obj.js';
import {
  MESH_IMPORT_LIMITS, decodeMeshText, encodeMeshGlb, importError, importLimit, meshSourcePath, relativeMeshPath,
} from './mesh-import-utils.js';

export {MESH_IMPORT_LIMITS, MESH_UNITS, MESH_AXES} from './mesh-import-utils.js';
export const MESH_IMPORT_ACCEPT = '.glb,.gltf,.stl,.obj,.bin,.mtl,model/gltf-binary,model/gltf+json';
const MIME = Object.freeze({glb2:'model/gltf-binary',gltf2:'model/gltf+json',stl:'model/stl',obj:'text/plain'});

function sourceFiles(main, files) {
  if (!(main instanceof Blob) || !main.size) importError('MODEL_IMPORT_FORMAT','Choose a local GLB, glTF, STL or OBJ model.');
  const selected = Array.from(files ?? []);
  if (!selected.some(entry => entry === main || entry?.file === main)) selected.unshift(main);
  if (selected.length > MESH_IMPORT_LIMITS.files) importLimit('A model import can select up to 64 local files.');
  const entries = new Map();
  let total = 0, mainPath;
  for (const item of selected) {
    const file = item instanceof Blob ? item : item?.file;
    if (!(file instanceof Blob) || !file.size || file.size > MAX_GLB_BYTES) importLimit('Each model input must contain at most 64 MiB.');
    const path = meshSourcePath(item instanceof Blob ? file.webkitRelativePath || file.name || 'mesh.glb' : item.path);
    if (entries.has(path)) {
      if (entries.get(path).file !== file) importError('MODEL_IMPORT_DEPENDENCY','Two selected model files have the same relative path.');
      continue;
    }
    if ((total += file.size) > MESH_IMPORT_LIMITS.sourceBytes) importLimit('Selected model inputs exceed 64 MiB in total.');
    entries.set(path,{path,file});
    if (file === main) mainPath = path;
  }
  if (!mainPath) importError('MODEL_IMPORT_DEPENDENCY','The main model file is not part of this local selection.');
  return {entries,mainPath};
}

function extensionFormat(path) {
  const extension = path.slice(path.lastIndexOf('.')+1).toLowerCase();
  const format = {glb:'glb2',gltf:'gltf2',stl:'stl',obj:'obj'}[extension];
  if (!format) importError('MODEL_IMPORT_FORMAT',extension === 'skp'
    ? 'Native SketchUp (.skp) is not supported. Export GLB, STL or OBJ from SketchUp first.'
    : 'Supported model files are GLB, glTF, STL and OBJ. Choose the model file, with its local dependencies.');
  return format;
}

function bufferDataUri(uri) {
  const match = /^data:(?:application\/(?:octet-stream|gltf-buffer));base64,([A-Za-z0-9+/]*={0,2})$/u.exec(uri);
  if (!match || match[1].length % 4) importError('INVALID_GLTF','Use base64 binary glTF data buffers or selected local .bin files.');
  const size = match[1].length/4*3-(match[1].endsWith('==') ? 2 : match[1].endsWith('=') ? 1 : 0);
  if (size > MAX_GLB_BYTES) importLimit('The embedded glTF buffer exceeds 64 MiB.');
  let value;
  try { value = atob(match[1]); }
  catch { importError('INVALID_GLTF','Invalid base64 glTF buffer.'); }
  return Uint8Array.from(value,character => character.charCodeAt(0));
}

async function convertGltf(bytes, readDependency) {
  if (bytes.length > MESH_IMPORT_LIMITS.jsonBytes) importLimit('glTF JSON exceeds 4 MiB.');
  let json;
  try { json = JSON.parse(decodeMeshText(bytes,'GLTF')); }
  catch (error) {
    if (error.code) throw error;
    importError('INVALID_GLTF','The glTF file is not valid JSON.');
  }
  if (!json || typeof json !== 'object' || Array.isArray(json) || json.asset?.version !== '2.0') importError('INVALID_GLTF','Use a glTF 2.0 model.');
  // These are the same explicit static/solid-material limits as the GLB reader.
  for (const key of ['images','textures','skins','animations','extensionsUsed','extensionsRequired']) {
    if (json[key] !== undefined && (!Array.isArray(json[key]) || json[key].length)) {
      importError('UNSUPPORTED_GLB','This importer uses static uncompressed meshes with solid materials, without ' + key + '.');
    }
  }
  if (!Array.isArray(json.buffers) || !json.buffers.length || json.buffers.length > MESH_IMPORT_LIMITS.files) importError('INVALID_GLTF','glTF requires up to 64 local binary buffers.');
  if (!Array.isArray(json.bufferViews) || json.bufferViews.length > MESH_IMPORT_LIMITS.draws*5) importLimit('glTF has too many buffer views.');
  const buffers = [], offsets = []; let size = 0;
  for (const buffer of json.buffers) {
    if (!buffer || typeof buffer !== 'object' || !Number.isSafeInteger(buffer.byteLength) || buffer.byteLength < 1 || buffer.byteLength > MAX_GLB_BYTES || typeof buffer.uri !== 'string') {
      importError('INVALID_GLTF','Each glTF buffer must declare a local URI and a bounded positive byte length.');
    }
    const data = buffer.uri.startsWith('data:') ? bufferDataUri(buffer.uri) : await readDependency(buffer.uri);
    if (data.length !== buffer.byteLength) importError('INVALID_GLTF','A glTF binary buffer does not match its declared byte length.');
    offsets.push(size); buffers.push(data); size += Math.ceil(data.length/4)*4;
    if (size > MAX_GLB_BYTES) importLimit('Combined glTF buffers exceed 64 MiB.');
  }
  json.bufferViews = json.bufferViews.map(view => {
    if (!view || typeof view !== 'object' || !Number.isSafeInteger(view.buffer) || view.buffer < 0 || view.buffer >= offsets.length ||
        !Number.isSafeInteger(view.byteOffset ?? 0) || (view.byteOffset ?? 0) < 0 || !Number.isSafeInteger(view.byteLength) || view.byteLength < 1 ||
        (view.byteOffset ?? 0)+view.byteLength > buffers[view.buffer].length) importError('INVALID_GLTF','A glTF buffer view is outside its source buffer.');
    return {...view,buffer:0,byteOffset:offsets[view.buffer]+(view.byteOffset ?? 0)};
  });
  const bin = new Uint8Array(size);
  buffers.forEach((data,index) => bin.set(data,offsets[index]));
  json.buffers = [{byteLength:size}];
  return encodeMeshGlb(json,bin);
}

/**
 * Purely local conversion. A caller supplies Files (or {file,path} descriptors
 * from project resources); this module never creates URLs or fetches anything.
 * Missing files, unsupported features and all budgets fail before project writes.
 */
export async function normalizeImportedMesh({file,files,unit,upAxis,signal}) {
  const {entries,mainPath} = sourceFiles(file,files), format = extensionFormat(mainPath), originals = new Map();
  async function read(entry,path = entry.path) {
    signal?.throwIfAborted();
    let data = entry.data;
    if (!data) { data = new Uint8Array(await entry.file.arrayBuffer()); entry.data = data; }
    signal?.throwIfAborted();
    originals.set(path,{path,bytes:data,mime:path === mainPath ? MIME[format] : /\.mtl$/iu.test(path) ? 'text/plain' : 'application/octet-stream'});
    if (originals.size > MESH_IMPORT_LIMITS.files) importLimit('A model uses more than 64 local source paths.');
    return data;
  }
  async function dependency(uri,{optional = false} = {}) {
    const path = relativeMeshPath(mainPath,uri);
    let entry = entries.get(path);
    if (!entry) {
      // A multi-file picker supplies basenames; allow an unambiguous selected
      // basename, while retaining the path the authored model actually needs.
      const basename = path.slice(path.lastIndexOf('/')+1);
      const candidates = [...entries.values()].filter(value => value.path === basename);
      if (candidates.length === 1) entry = candidates[0];
    }
    if (!entry) {
      if (optional) return null;
      importError('MODEL_IMPORT_DEPENDENCY','Select the local dependency "' + path + '" together with the model. No external files are fetched.');
    }
    return read(entry,path);
  }
  const input = await read(entries.get(mainPath));
  const frame = ['stl','obj'].includes(format) ? {unit,upAxis} : {unit:'m',upAxis:'y-up'};
  let bytes;
  if (format === 'glb2') bytes = input;
  else if (format === 'gltf2') bytes = await convertGltf(input,dependency);
  else if (format === 'stl') bytes = convertStlMesh(input,frame);
  else bytes = await convertObjMesh(input,{...frame,readDependency:dependency});
  signal?.throwIfAborted();
  const decoded = decodeGlbMesh(bytes);
  return {bytes,decoded,format,mainPath,unit:frame.unit,upAxis:frame.upAxis,
    originals:format === 'glb2' ? [] : [...originals.values()]};
}

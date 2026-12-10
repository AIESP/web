import {MAX_GLB_BYTES, MAX_GLB_DEPTH, MAX_GLB_NODES, meshError} from './imported-mesh-schema.js';

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_DRAWS = 768;
const MAX_VERTICES = 1_000_000;
const MAX_TRIANGLES = 1_500_000;
const MAX_ACCESSORS = MAX_DRAWS * 5;
const MAX_COORDINATES_M = 1000;
const MAX_WORLD_TERM = 1e12;
const PART_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/u;
const POISON = new Set(['__proto__', 'constructor', 'prototype']);
const ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
const COMPONENTS = new Map([
  [5120, [Int8Array, 'getInt8']],
  [5121, [Uint8Array, 'getUint8']],
  [5122, [Int16Array, 'getInt16']],
  [5123, [Uint16Array, 'getUint16']],
  [5125, [Uint32Array, 'getUint32']],
  [5126, [Float32Array, 'getFloat32']],
]);
const TYPES = new Map([['SCALAR', 1], ['VEC2', 2], ['VEC3', 3], ['VEC4', 4]]);

function invalid(message) {
  throw meshError('INVALID_GLB', message);
}

function unsupported(message) {
  throw meshError('UNSUPPORTED_GLB', message);
}

function limit(message) {
  throw meshError('GLB_LIMIT', message);
}

function record(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Expected GLB object metadata.');
  return value;
}

function boundedInteger(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) invalid(label + ' is out of bounds.');
  return value;
}

function entries(value, count, label) {
  if (!Array.isArray(value)) invalid(label + ' must be an array.');
  if (value.length > count) limit(label + ' exceeds the import budget.');
  return value;
}

function vector(value, length, min, max, label) {
  if (!Array.isArray(value) || value.length !== length ||
    value.some(component => !Number.isFinite(component) || component < min || component > max)) {
    invalid(label + ' is out of bounds.');
  }
  return value;
}

function at(list, index, label) {
  return list[boundedInteger(index, 0, list.length - 1, label)];
}

function header(input) {
  const bytes = input instanceof Uint8Array ? input : input instanceof ArrayBuffer ? new Uint8Array(input) : null;
  if (!bytes || bytes.byteLength < 28) invalid('Choose a binary glTF 2.0 (.glb) file.');
  if (bytes.byteLength > MAX_GLB_BYTES) limit('GLB files must be 64 MiB or smaller.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== 2 ||
      view.getUint32(8, true) !== view.byteLength) invalid('Invalid GLB 2.0 signature or file length.');
  const jsonLength = view.getUint32(12, true);
  if (jsonLength > MAX_JSON_BYTES) limit('GLB metadata exceeds 4 MiB.');
  const binHeader = 20 + jsonLength;
  if (!jsonLength || jsonLength % 4 || binHeader + 8 > view.byteLength ||
      view.getUint32(16, true) !== JSON_CHUNK) invalid('GLB must start with one aligned JSON chunk.');
  const dataLength = view.getUint32(binHeader, true);
  const dataOffset = binHeader + 8;
  if (!dataLength || dataLength % 4 || dataOffset + dataLength !== view.byteLength ||
      view.getUint32(binHeader + 4, true) !== BIN_CHUNK) {
    invalid('GLB must have one self-contained aligned binary chunk.');
  }
  let json;
  try {
    json = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes.subarray(20, binHeader)));
  } catch {
    invalid('GLB metadata is not valid UTF-8 JSON.');
  }
  return {json:record(json), bin:bytes.subarray(dataOffset), byteLength:bytes.byteLength};
}

function validateMetadata(json) {
  let budget = 150_000;
  function inspect(value, depth) {
    if (--budget < 0 || depth > MAX_GLB_DEPTH) limit('GLB metadata is too deeply nested or complex.');
    if (typeof value === 'number' && !Number.isFinite(value)) invalid('GLB metadata contains a non-finite number.');
    if (!value || typeof value !== 'object') return;
    for (const key of Object.keys(value)) {
      if (POISON.has(key)) invalid('Invalid GLB metadata property.');
      if (key === 'extensions' && Object.keys(record(value[key])).length) unsupported('This GLB uses a glTF extension.');
      inspect(value[key], depth + 1);
    }
  }
  inspect(json, 0);
  const asset = record(json.asset);
  if (asset.version !== '2.0' || (asset.minVersion !== undefined && asset.minVersion !== '2.0')) {
    unsupported('Use glTF 2.0 for a binary CAD mesh.');
  }
  for (const key of ['extensionsUsed','extensionsRequired','images','textures','skins','animations']) {
    if (json[key] !== undefined && entries(json[key], 1024, key).length) {
      unsupported('This CAD importer uses static triangle GLB files without ' + key + '.');
    }
  }
}

function parseViews(json, bin) {
  const [buffer] = entries(json.buffers, 1, 'GLB buffers');
  record(buffer);
  if (buffer.uri !== undefined) unsupported('External and embedded URI buffers are unavailable. Include the binary GLB chunk.');
  const encodedBytes = boundedInteger(buffer.byteLength, 1, bin.length, 'GLB buffer length');
  if (bin.length - encodedBytes > 3) invalid('GLB binary chunk does not match its buffer declaration.');
  return entries(json.bufferViews, MAX_ACCESSORS, 'GLB buffer views').map(raw => {
    record(raw);
    if (raw.buffer !== 0) invalid('Buffer views must reference the local binary chunk.');
    const offset = boundedInteger(raw.byteOffset ?? 0, 0, encodedBytes, 'Buffer view offset');
    const length = boundedInteger(raw.byteLength, 1, encodedBytes - offset, 'Buffer view length');
    const stride = raw.byteStride === undefined ? null : boundedInteger(raw.byteStride, 4, 252, 'Vertex stride');
    if (stride % 4) invalid('Vertex stride must be four-byte aligned.');
    return {offset, length, stride};
  });
}

function parseAccessors(json, views) {
  return entries(json.accessors, MAX_ACCESSORS, 'GLB accessors').map(raw => {
    record(raw);
    if (raw.sparse !== undefined) unsupported('Sparse GLB geometry must be exported as dense arrays.');
    const lanes = TYPES.get(raw.type);
    const layout = COMPONENTS.get(raw.componentType);
    if (!layout || !lanes || (raw.normalized !== undefined && typeof raw.normalized !== 'boolean')) {
      invalid('Invalid GLB accessor type.');
    }
    const [ArrayType] = layout;
    const buffer = at(views, raw.bufferView, 'Accessor buffer view');
    const itemBytes = ArrayType.BYTES_PER_ELEMENT * lanes;
    const stride = buffer.stride ?? itemBytes;
    const offset = boundedInteger(raw.byteOffset ?? 0, 0, buffer.length, 'Accessor offset');
    const count = boundedInteger(raw.count, 1, MAX_TRIANGLES * 3, 'Accessor count');
    if (offset % ArrayType.BYTES_PER_ELEMENT || (buffer.offset + offset) % ArrayType.BYTES_PER_ELEMENT ||
        stride < itemBytes || stride % ArrayType.BYTES_PER_ELEMENT ||
        offset + (count - 1) * stride + itemBytes > buffer.length) invalid('Accessor data is misaligned or is outside its buffer view.');
    return {count, lanes, itemBytes, stride, offset:buffer.offset + offset, layout,
      normalized:raw.normalized ?? false, componentType:raw.componentType, interleaved:buffer.stride !== null};
  });
}

function parseMaterials(value) {
  return entries(value ?? [], MAX_DRAWS, 'GLB materials').map(raw => {
    record(raw);
    const pbr = record(raw.pbrMetallicRoughness ?? {});
    if (Object.keys(raw).some(key => /Texture$/u.test(key)) ||
        Object.keys(pbr).some(key => /Texture$/u.test(key))) unsupported('Use solid materials for this CAD mesh.');
    const color = vector(pbr.baseColorFactor ?? [1,1,1,1], 4, 0, 1, 'Material color');
    const emissive = vector(raw.emissiveFactor ?? [0,0,0], 3, 0, 1, 'Material emissive factor');
    const [metallic, roughness, alphaCutoff] = vector(
      [pbr.metallicFactor ?? 1, pbr.roughnessFactor ?? 1, raw.alphaCutoff ?? 0.5], 3, 0, 1, 'Material factors',
    );
    const alphaMode = raw.alphaMode ?? 'OPAQUE';
    if (!['OPAQUE','MASK','BLEND'].includes(alphaMode) || (raw.doubleSided !== undefined && typeof raw.doubleSided !== 'boolean')) {
      invalid('Invalid GLB material flags.');
    }
    return {color, emissive, metallic, roughness, alphaCutoff, alphaMode, doubleSided:raw.doubleSided ?? false};
  });
}

function primitiveLayout(raw, accessors, materials) {
  record(raw);
  if ((raw.mode ?? 4) !== 4 || raw.targets !== undefined) unsupported('Use static TRIANGLES mesh primitives.');
  const attributes = record(raw.attributes);
  const position = at(accessors, attributes.POSITION, 'POSITION accessor');
  const normal = attributes.NORMAL === undefined ? null : at(accessors, attributes.NORMAL, 'NORMAL accessor');
  const color = attributes.COLOR_0 === undefined ? null : at(accessors, attributes.COLOR_0, 'COLOR_0 accessor');
  for (const [name, index] of Object.entries(attributes)) {
    at(accessors, index, 'Vertex attribute accessor');
    if (/^(?:JOINTS_|WEIGHTS_)/u.test(name)) unsupported('Use an unskinned static mesh.');
  }
  if (position.componentType !== 5126 || position.lanes !== 3 || position.normalized) {
    unsupported('Mesh POSITION must use three float coordinates per vertex.');
  }
  if (normal && (normal.componentType !== 5126 || normal.lanes !== 3 || normal.normalized || normal.count !== position.count)) {
    invalid('NORMAL must match the float POSITION count.');
  }
  if (color && (![3,4].includes(color.lanes) || color.count !== position.count ||
    !(color.componentType === 5126 && !color.normalized || [5121,5123].includes(color.componentType) && color.normalized))) {
    unsupported('COLOR_0 must use float colors or normalized unsigned colors.');
  }
  const indices = raw.indices === undefined ? null : at(accessors, raw.indices, 'Triangle index accessor');
  if (indices && (indices.lanes !== 1 || ![5121,5123,5125].includes(indices.componentType) || indices.normalized || indices.interleaved)) {
    invalid('Triangle indices must be a contiguous unsigned array.');
  }
  const count = indices?.count ?? position.count;
  if (count % 3) invalid('Triangle primitives must contain complete triangles.');
  const material = raw.material === undefined ? null : at(materials, raw.material, 'Primitive material');
  return {position, normal, color, indices, material, vertices:position.count, triangles:count / 3};
}

function nodeTransform(raw) {
  if (raw.matrix !== undefined) {
    if (raw.translation !== undefined || raw.rotation !== undefined || raw.scale !== undefined) {
      invalid('A GLB node may supply a matrix or a translation, rotation and scale.');
    }
    const matrix = vector(raw.matrix,16,-MAX_COORDINATES_M,MAX_COORDINATES_M,'Node matrix');
    if (matrix[3] !== 0 || matrix[7] !== 0 || matrix[11] !== 0 || matrix[15] !== 1) invalid('Mesh node matrices must be affine.');
    return {matrix};
  }
  const rotation = vector(raw.rotation ?? [0,0,0,1], 4, -1, 1, 'Node rotation');
  const norm = Math.hypot(...rotation);
  if (norm < 1e-6) invalid('Mesh node rotation is an empty quaternion.');
  const scale = vector(raw.scale ?? [1,1,1], 3, -1000, 1000, 'Node scale');
  return {positionM:vector(raw.translation ?? [0,0,0], 3, -MAX_COORDINATES_M, MAX_COORDINATES_M, 'Node translation'),
    rotation:rotation.map(value => value / norm), scale};
}

function transformEnvelope(transform, parent) {
  const matrix = transform.matrix;
  const offset = matrix ? Math.hypot(matrix[12],matrix[13],matrix[14]) : Math.hypot(...transform.positionM);
  const linear = matrix
    ? Math.hypot(matrix[0],matrix[1],matrix[2],matrix[4],matrix[5],matrix[6],matrix[8],matrix[9],matrix[10])
    : Math.max(...transform.scale.map(Math.abs));
  const reach = parent.reach + offset * parent.scale;
  const scale = linear * parent.scale;
  if (scale > MAX_WORLD_TERM || reach > MAX_WORLD_TERM) limit('Combined GLB node transforms exceed the scene budget.');
  return {scale,reach};
}

function nodeLayout(json, meshes) {
  const nodes = entries(json.nodes, MAX_GLB_NODES, 'GLB nodes');
  const scenes = entries(json.scenes, 32, 'GLB scenes');
  const scene = record(at(scenes, json.scene ?? 0, 'Default GLB scene'));
  const roots = entries(scene.nodes || [], MAX_GLB_NODES, 'Scene roots');
  const encountered = new Map();
  let draws = 0, triangles = 0, vertices = 0;
  function visit(index, parentIndex, depth, parentEnvelope) {
    if (depth > MAX_GLB_DEPTH) limit('GLB node hierarchy is too deep.');
    if (encountered.has(index)) invalid('GLB scene nodes must form a tree without cycles or shared children.');
    const raw = record(at(nodes, index, 'Scene node'));
    if (raw.skin !== undefined || raw.weights !== undefined) unsupported('Use static node transforms.');
    const primitives = raw.mesh === undefined ? [] : at(meshes, raw.mesh, 'Node mesh');
    for (const entry of primitives) {
      draws++;
      triangles += entry.triangles;
      vertices += entry.vertices;
    }
    if (draws > MAX_DRAWS || vertices > MAX_VERTICES || triangles > MAX_TRIANGLES) {
      limit('GLB scene exceeds its primitive, vertex or triangle budget.');
    }
    const name = (typeof raw.name === 'string' ? raw.name.replace(/[\x00-\x1f\x7f]/gu,' ').trim() : '').slice(0, 160);
    const transform = nodeTransform(raw);
    const envelope = transformEnvelope(transform,parentEnvelope);
    encountered.set(index, {index, parentIndex, name, meshIndex:raw.mesh, transform});
    for (const child of entries(raw.children ?? [], MAX_GLB_NODES, 'Node children')) {
      visit(child, index, depth + 1, envelope);
    }
  }
  for (const root of roots) visit(root, undefined, 1, {scale:1,reach:0});
  if (!draws) invalid('The default GLB scene contains no triangle mesh.');

  const names = new Map();
  for (const node of encountered.values()) {
    if (PART_ID.test(node.name)) names.set(node.name, 1 + (names.get(node.name) ?? 0));
  }
  const used = new Set([...names].filter(([, count]) => count === 1).map(([name]) => name));
  for (const node of encountered.values()) {
    if (names.get(node.name) === 1) node.id = node.name;
    else {
      let id = 'node-' + (node.index + 1);
      while (used.has(id)) id += '-part';
      node.id = id;
      used.add(id);
    }
  }
  const instances = [...encountered.values()].map(node => ({
    id:node.id, name:node.name || node.id, mesh:node.meshIndex !== undefined,
    ...(node.parentIndex === undefined ? {} : {parentId:encountered.get(node.parentIndex).id}),
    meshIndex:node.meshIndex, transform:node.transform,
  }));
  return {instances, draws, triangles, vertices};
}

function accessorReader(bin) {
  const cached = new Map();
  return accessor => {
    if (!accessor) return null;
    if (cached.has(accessor)) return cached.get(accessor);
    const [ArrayType, method] = accessor.layout;
    const bytes = ArrayType.BYTES_PER_ELEMENT;
    const offset = bin.byteOffset + accessor.offset;
    const count = accessor.count * accessor.lanes;
    let data;
    if ((ENDIAN || bytes === 1) && offset % bytes === 0 && accessor.stride === accessor.itemBytes) {
      data = new ArrayType(bin.buffer, offset, count);
    } else {
      const source = new DataView(bin.buffer, offset, (accessor.count - 1) * accessor.stride + accessor.itemBytes);
      data = new ArrayType(count);
      for (let item = 0; item < accessor.count; item++) {
        for (let lane = 0; lane < accessor.lanes; lane++) {
          data[item * accessor.lanes + lane] = source[method](item * accessor.stride + lane * bytes, true);
        }
      }
    }
    cached.set(accessor, data);
    return data;
  };
}

function checkNumbers(values, min, max, label) {
  for (const value of values ?? []) {
    if (!Number.isFinite(value) || value < min || value > max) invalid('Invalid value in GLB ' + label + '.');
  }
}

/** Decode one static, local GLB. This reader uses no loaders, DOM or network. */
export function decodeGlbMesh(input) {
  const {json, bin, byteLength} = header(input);
  validateMetadata(json);
  const accessors = parseAccessors(json, parseViews(json, bin));
  const materials = parseMaterials(json.materials);
  let declaredDraws = 0;
  const meshes = entries(json.meshes, MAX_GLB_NODES, 'GLB meshes').map(raw => {
    record(raw);
    if (raw.weights !== undefined) unsupported('Use a static mesh without morph weights.');
    const primitives = entries(raw.primitives, MAX_DRAWS - declaredDraws, 'GLB mesh primitives');
    if (!primitives.length) invalid('GLB mesh must contain a primitive.');
    declaredDraws += primitives.length;
    return primitives.map(primitive => primitiveLayout(primitive, accessors, materials));
  });
  const {instances, draws, triangles, vertices} = nodeLayout(json, meshes);
  const read = accessorReader(bin);
  const activeMeshes = new Set(instances.filter(node => node.mesh).map(node => node.meshIndex));
  const decoded = new Map();
  for (const index of activeMeshes) {
    decoded.set(index, meshes[index].map(entry => {
      const positions = read(entry.position);
      const normals = read(entry.normal);
      const colors = read(entry.color);
      const indices = read(entry.indices);
      checkNumbers(positions, -MAX_COORDINATES_M, MAX_COORDINATES_M, 'positions');
      checkNumbers(normals, -1.01, 1.01, 'normals');
      if (colors instanceof Float32Array) checkNumbers(colors, 0, 1, 'colors');
      checkNumbers(indices, 0, entry.vertices - 1, 'triangle indices');
      return {positions, normals, colors, indices, colorLanes:entry.color?.lanes,
        normalizedColors:entry.color?.normalized, material:entry.material};
    }));
  }
  return {instances, meshes:decoded, statistics:{bytes:byteLength, nodeCount:instances.length, draws, vertices, triangles}};
}

export function glbNodeRecords({instances}) {
  return instances.map(({id,name,parentId,mesh}) => ({id,name,...(parentId === undefined ? {} : {parentId}),mesh}));
}

import {
  MESH_IMPORT_LIMITS, decodeMeshText, encodeTriangleMeshes, importError, importLimit,
  normalizedMeshNormal, sourceFrame, triangleNormal,
} from './mesh-import-utils.js';

function invalid(message) { importError('INVALID_STL',message); }
function point(values) {
  if (values.length !== 3 || values.some(value => !Number.isFinite(value))) invalid('STL coordinates and normals must contain three finite numbers.');
  return values;
}
function addTriangle(geometry, raw, authoredNormal, frame, color) {
  if (geometry.positions.length/9 >= Math.min(MESH_IMPORT_LIMITS.triangles,MESH_IMPORT_LIMITS.vertices/3)) importLimit('STL exceeds its triangle or vertex budget.');
  const p = raw.map(value => frame(point(value)));
  const normal = normalizedMeshNormal(frame(point(authoredNormal),true),normalizedMeshNormal(triangleNormal(...p)));
  for (const vertex of p) {
    geometry.positions.push(...vertex); geometry.normals.push(...normal);
    if (color) geometry.colors.push(...color);
  }
}

function binaryStl(bytes, triangles, frame) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const geometry = {positions:[],normals:[],colors:[]};
  const header = new TextDecoder('latin1').decode(bytes.subarray(0,80));
  const marker = header.indexOf('COLOR=');
  const magics = marker >= 0 && marker+10 <= 80;
  const baseColor = magics ? Array.from(bytes.subarray(marker+6,marker+9),value => value/255) : [0.75,0.77,0.8];
  let hasColors = magics;
  for (let i=0; i<triangles; i++) {
    const offset = 84+i*50;
    const values = Array.from({length:12},(_,index) => view.getFloat32(offset+index*4,true));
    const attribute = view.getUint16(offset+48,true);
    let color = baseColor;
    if (magics ? !(attribute & 0x8000) : Boolean(attribute & 0x8000)) {
      color = magics ? [attribute & 31,(attribute>>5)&31,(attribute>>10)&31].map(value => value/31)
        : [(attribute>>10)&31,(attribute>>5)&31,attribute & 31].map(value => value/31);
      hasColors = true;
    } else if (!magics && attribute) {
      importError('UNSUPPORTED_STL','This STL uses an unknown binary facet attribute. Export standard STL or GLB to preserve its appearance.');
    }
    addTriangle(geometry,[values.slice(3,6),values.slice(6,9),values.slice(9,12)],values.slice(0,3),frame,color);
  }
  if (!hasColors) delete geometry.colors;
  const materials = [];
  if (magics) {
    const alpha = bytes[marker+9]/255;
    geometry.material = 0;
    materials.push({pbrMetallicRoughness:{baseColorFactor:[1,1,1,alpha],metallicFactor:0,roughnessFactor:1},
      alphaMode:alpha < 1 ? 'BLEND' : 'OPAQUE'});
  }
  return {groups:[{name:'STL mesh',primitives:[geometry]}],materials};
}

function asciiStl(bytes, frame) {
  const text = decodeMeshText(bytes,'STL'), groups = [];
  const lines = text.split(/\r?\n/u);
  if (lines.length > 2_000_000) importLimit('STL has too many lines.');
  let state = 'solid', group, normal, vertices, triangles = 0;
  const geometry = () => ({positions:[],normals:[]});
  for (let index=0; index<lines.length; index++) {
    const line = lines[index].trim();
    if (!line) continue;
    if (line.length > 32768) importLimit('A line in this STL is too long.');
    const parts = line.split(/\s+/u), keyword = parts.shift().toLowerCase();
    if (state === 'solid' && keyword === 'solid') {
      group = {name:parts.join(' ').slice(0,160) || 'STL mesh',primitives:[geometry()]};
      if (groups.length >= 512) importLimit('STL contains more than 512 solids.');
      state = 'facet';
    } else if (state === 'facet' && keyword === 'endsolid') {
      if (group.primitives[0].positions.length) groups.push(group);
      state = 'solid';
    } else if (state === 'facet' && keyword === 'facet' && parts.shift()?.toLowerCase() === 'normal') {
      normal = point(parts.map(Number)); vertices = []; state = 'loop';
    } else if (state === 'loop' && keyword === 'outer' && parts.length === 1 && parts[0].toLowerCase() === 'loop') {
      state = 'vertices';
    } else if (state === 'vertices' && keyword === 'vertex' && vertices.length < 3) {
      vertices.push(point(parts.map(Number)));
      if (vertices.length === 3) state = 'endloop';
    } else if (state === 'endloop' && keyword === 'endloop' && !parts.length) {
      state = 'endfacet';
    } else if (state === 'endfacet' && keyword === 'endfacet' && !parts.length) {
      if (++triangles > MESH_IMPORT_LIMITS.triangles || triangles*3 > MESH_IMPORT_LIMITS.vertices) importLimit('STL exceeds its triangle or vertex budget.');
      addTriangle(group.primitives[0],vertices,normal,frame); state = 'facet';
    } else invalid('Unexpected STL syntax at line ' + (index+1) + '. Export a complete ASCII or binary STL.');
  }
  if (state !== 'solid' || !groups.length) invalid('The ASCII STL is incomplete or contains no triangles.');
  return groups;
}

export function convertStlMesh(bytes, {unit,upAxis}) {
  const frame = sourceFrame(unit,upAxis);
  let parsed;
  if (bytes.byteLength >= 84) {
    const count = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(80,true);
    if (84+count*50 === bytes.byteLength) {
      if (!count) invalid('The STL contains no triangles.');
      if (count > MESH_IMPORT_LIMITS.triangles || count*3 > MESH_IMPORT_LIMITS.vertices) importLimit('STL exceeds its triangle or vertex budget.');
      parsed = binaryStl(bytes,count,frame);
    }
  }
  return encodeTriangleMeshes(parsed?.groups ?? asciiStl(bytes,frame),parsed?.materials ?? []);
}

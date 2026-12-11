import {
  MESH_IMPORT_LIMITS, decodeMeshText, encodeTriangleMeshes, importError, importLimit,
  normalizedMeshNormal, sourceFrame, triangleNormal,
} from './mesh-import-utils.js';

function invalid(message) { importError('INVALID_OBJ',message); }
function number(value) {
  const parsed = Number(value);
  if (value === undefined || !Number.isFinite(parsed)) invalid('OBJ values must be finite numbers.');
  return parsed;
}
function boundedColor(values) {
  if (values.length !== 3 || values.some(value => !Number.isFinite(value) || value < 0 || value > 1)) invalid('OBJ material and vertex colors must be between zero and one.');
  return values;
}
function lines(bytes) {
  const text = decodeMeshText(bytes,'OBJ').replace(/\\\r?\n/gu,' '), result = text.split(/\r?\n/u);
  if (result.length > 2_000_000 || result.some(line => line.length > 32768)) importLimit('OBJ text exceeds the line budget.');
  return result.map(line => line.replace(/#.*$/u,'').trim());
}

function parseMtl(bytes, definitions) {
  let current;
  for (const line of lines(bytes)) {
    if (!line) continue;
    const [token,...parts] = line.split(/\s+/u), key = token.toLowerCase(), text = parts.join(' ');
    if (key === 'newmtl') {
      if (!text || definitions.has(text)) invalid('MTL material names must be nonempty and unique.');
      if (definitions.size >= MESH_IMPORT_LIMITS.draws) importLimit('OBJ has too many materials.');
      current = {name:text.slice(0,160),pbrMetallicRoughness:{baseColorFactor:[0.8,0.8,0.8,1],metallicFactor:0,roughnessFactor:1}};
      definitions.set(text,current); continue;
    }
    if (/^(?:map_|bump$|disp$|decal$|refl$|norm$)/u.test(key)) {
      importError('UNSUPPORTED_OBJ','Textured OBJ materials are not supported yet. Export solid materials or use the original CAD application to remove textures.');
    }
    if (!current) invalid('MTL properties must follow a newmtl declaration.');
    const pbr = current.pbrMetallicRoughness;
    if (key === 'kd') pbr.baseColorFactor.splice(0,3,...boundedColor(parts.map(number)));
    else if (key === 'ke') current.emissiveFactor = boundedColor(parts.map(number));
    else if (key === 'd' || key === 'tr') {
      const value = number(parts.length === 2 && parts[0] === '-halo' ? parts[1] : parts[0]);
      if (value < 0 || value > 1) invalid('MTL opacity must be between zero and one.');
      pbr.baseColorFactor[3] = key === 'tr' ? 1-value : value;
      current.alphaMode = pbr.baseColorFactor[3] < 1 ? 'BLEND' : 'OPAQUE';
    } else if (key === 'ns') {
      const exponent = number(parts[0]);
      if (exponent < 0 || exponent > 1000) invalid('MTL shininess must be between zero and 1000.');
      pbr.roughnessFactor = Math.sqrt(2/(exponent+2));
    } else if (key === 'pr' || key === 'pm') {
      const value = number(parts[0]);
      if (value < 0 || value > 1) invalid('MTL PBR factors must be between zero and one.');
      pbr[key === 'pr' ? 'roughnessFactor' : 'metallicFactor'] = value;
    } else if (['ka','ks','tf','ni','illum','sharpness'].includes(key)) {
      // Legacy illumination/Phong terms have no exact PBR equivalent. Raw MTL is retained.
      if (!parts.length || parts.some(value => !Number.isFinite(Number(value)))) invalid('Invalid MTL illumination value.');
    } else importError('UNSUPPORTED_OBJ','Unsupported MTL property: ' + token + '. The original file has not been imported.');
  }
}

function objIndex(value, length, label) {
  if (!/^-?\d+$/u.test(value ?? '')) invalid('Invalid OBJ ' + label + ' index.');
  const raw = Number(value), index = raw > 0 ? raw-1 : length+raw;
  if (!Number.isSafeInteger(index) || !raw || index < 0 || index >= length) invalid('OBJ ' + label + ' index is outside its declared array.');
  return index;
}

/** Ear clipping handles concave planar CAD polygons; ambiguous/non-planar faces are rejected. */
function triangulate(face, positions) {
  if (face.length === 3) return [[0,1,2]];
  if (face.length > MESH_IMPORT_LIMITS.faceVertices) importLimit('An OBJ face has more than 256 vertices. Triangulate it before exporting.');
  const points = face.map(entry => positions[entry.v]);
  const normal = [0,0,0];
  points.forEach((p,index) => {
    const next = points[(index+1)%points.length];
    normal[0] += (p[1]-next[1])*(p[2]+next[2]);
    normal[1] += (p[2]-next[2])*(p[0]+next[0]);
    normal[2] += (p[0]-next[0])*(p[1]+next[1]);
  });
  const norm = Math.hypot(...normal);
  if (norm < 1e-20) invalid('OBJ polygon is degenerate or self-intersecting.');
  const unit = normal.map(value => value/norm), extent = Math.max(...points.map(p => Math.hypot(...p.map((v,i) => v-points[0][i]))));
  if (points.some(p => Math.abs(p.reduce((sum,v,i) => sum+(v-points[0][i])*unit[i],0)) > Math.max(1e-9,extent*1e-5))) {
    invalid('OBJ contains a non-planar polygon. Triangulate faces in the CAD application first.');
  }
  const drop = normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs)));
  const p2 = points.map(p => p.filter((_,index) => index !== drop));
  const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const area = p2.reduce((sum,p,index) => { const q=p2[(index+1)%p2.length]; return sum+p[0]*q[1]-q[0]*p[1]; },0);
  if (Math.abs(area) < 1e-20) invalid('OBJ polygon has zero projected area.');
  const direction = Math.sign(area), epsilon = Math.max(extent*extent*1e-12,1e-24);
  function onSegment(a,b,p) {
    return Math.abs(cross(a,b,p)) <= epsilon && p[0] >= Math.min(a[0],b[0])-epsilon &&
      p[0] <= Math.max(a[0],b[0])+epsilon && p[1] >= Math.min(a[1],b[1])-epsilon && p[1] <= Math.max(a[1],b[1])+epsilon;
  }
  for (let i=0; i<p2.length; i++) for (let j=i+1; j<p2.length; j++) {
    if (j === i+1 || i === 0 && j === p2.length-1) continue;
    const a=p2[i],b=p2[(i+1)%p2.length],c=p2[j],d=p2[(j+1)%p2.length];
    if (cross(a,b,c)*cross(a,b,d) < 0 && cross(c,d,a)*cross(c,d,b) < 0 ||
        onSegment(a,b,c) || onSegment(a,b,d) || onSegment(c,d,a) || onSegment(c,d,b)) {
      invalid('OBJ polygon contains crossing or duplicate edges. Repair the face before importing.');
    }
  }
  const remaining = face.map((_,index) => index), triangles = [];
  while (remaining.length > 3) {
    let found = false;
    for (let i=0; i<remaining.length; i++) {
      const a=remaining[(i+remaining.length-1)%remaining.length],b=remaining[i],c=remaining[(i+1)%remaining.length];
      if (cross(p2[a],p2[b],p2[c])*direction <= epsilon) continue;
      if (remaining.some(p => p!==a && p!==b && p!==c &&
          cross(p2[a],p2[b],p2[p])*direction >= -epsilon && cross(p2[b],p2[c],p2[p])*direction >= -epsilon &&
          cross(p2[c],p2[a],p2[p])*direction >= -epsilon)) continue;
      triangles.push([a,b,c]); remaining.splice(i,1); found = true; break;
    }
    if (!found) invalid('OBJ polygon cannot be triangulated safely. Remove duplicate vertices or triangulate it before exporting.');
  }
  triangles.push([...remaining]);
  return triangles;
}

export async function convertObjMesh(bytes, {unit,upAxis,readDependency}) {
  const frame = sourceFrame(unit,upAxis), input = lines(bytes), definitions = new Map(), loaded = new Set();
  for (const line of input) if (/^mtllib\s/iu.test(line)) {
    const rest = line.slice(6).trim();
    const direct = await readDependency(rest,{optional:true});
    const names = direct ? [rest] : (rest.match(/"[^"]+"|'[^']+'|[^\s]+/gu) ?? []).map(value => value.replace(/^["']|["']$/gu,''));
    if (!names.length) invalid('OBJ mtllib requires a local MTL filename.');
    for (const name of names) if (!loaded.has(name)) {
      parseMtl(direct && name === rest ? direct : await readDependency(name),definitions); loaded.add(name);
    }
  }
  const materials = [...definitions.values()], materialIndex = new Map([...definitions.keys()].map((key,index) => [key,index]));
  const positions = [], normals = [], colors = [], uvs = [], groups = [], objects = new Map(), segments = new Map(), smoothNormals = new Map();
  let objectName = 'OBJ mesh', groupName = '', materialName, smoothing = 'off', faceId = 0, vertices = 0, triangles = 0;
  function group() {
    if (!objects.has(objectName)) { objects.set(objectName,groups.length); groups.push({name:objectName,primitives:[]}); }
    const parentIndex = objects.get(objectName), key = parentIndex + '\n' + groupName;
    if (!groupName) return groups[parentIndex];
    if (!segments.has(key)) { segments.set(key,groups.length); groups.push({name:groupName,parentIndex,primitives:[]}); }
    if (groups.length > 512) importLimit('OBJ has more than 512 objects and groups.');
    return groups[segments.get(key)];
  }
  function primitive() {
    const owner = group(), index = materialName === undefined ? undefined : materialIndex.get(materialName);
    if (materialName !== undefined && index === undefined) importError('MODEL_IMPORT_DEPENDENCY','OBJ references material "' + materialName.slice(0,120) + '" without a matching local MTL definition.');
    let value = owner.primitives.find(entry => entry.material === index);
    if (!value) { value = {positions:[],normals:[],uvs:[],colors:[],indices:[],material:index,cache:new Map(),authored:[],normalKeys:[],hasUv:false,hasColor:false}; owner.primitives.push(value); }
    return value;
  }
  for (const line of input) {
    if (!line) continue;
    const [key,...parts] = line.split(/\s+/u);
    if (key === 'v') {
      if (![3,4,6].includes(parts.length)) invalid('OBJ vertices require XYZ, optional homogeneous W, or XYZ plus RGB.');
      const values = parts.map(number), w = parts.length === 4 ? values[3] : 1;
      if (!w) invalid('An OBJ homogeneous vertex has zero W.');
      positions.push(frame(values.slice(0,3).map(value => value/w)));
      colors.push(parts.length === 6 ? boundedColor(values.slice(3,6)) : null);
      if (positions.length > MESH_IMPORT_LIMITS.vertices) importLimit('OBJ has too many source vertices.');
    } else if (key === 'vn') {
      if (parts.length !== 3) invalid('OBJ normals require XYZ.');
      normals.push(normalizedMeshNormal(frame(parts.map(number),true)));
      if (normals.length > MESH_IMPORT_LIMITS.vertices) importLimit('OBJ has too many normals.');
    } else if (key === 'vt') {
      if (parts.length < 1 || parts.length > 3) invalid('OBJ texture coordinates require one to three values.');
      const values = parts.map(number);
      if (values.length === 3 && values[2] !== 0) importError('UNSUPPORTED_OBJ','Three-dimensional OBJ texture coordinates cannot be represented by this mesh importer.');
      uvs.push([values[0],values[1] ?? 0]);
      if (uvs.length > MESH_IMPORT_LIMITS.vertices) importLimit('OBJ has too many texture coordinates.');
    } else if (key === 'o') { objectName = parts.join(' ').slice(0,160) || 'OBJ mesh'; groupName = ''; }
    else if (key === 'g') groupName = parts.join(' ').slice(0,160);
    else if (key === 'usemtl') materialName = parts.join(' ') || undefined;
    else if (key === 's') { if (parts.length !== 1) invalid('Invalid OBJ smoothing group.'); smoothing = ['off','0'].includes(parts[0]) ? 'off' : parts[0]; }
    else if (key === 'mtllib') continue;
    else if (key === 'f') {
      if (parts.length < 3) invalid('OBJ faces require at least three vertices.');
      const face = parts.map(value => {
        const entry = value.split('/');
        if (entry.length > 3) invalid('Invalid OBJ face reference.');
        return {v:objIndex(entry[0],positions.length,'vertex'),
          ...(entry[1] ? {t:objIndex(entry[1],uvs.length,'UV')} : {}),
          ...(entry[2] ? {n:objIndex(entry[2],normals.length,'normal')} : {})};
      });
      const geometry = primitive(), faces = triangulate(face,positions); faceId++;
      for (const triple of faces) {
        if (++triangles > MESH_IMPORT_LIMITS.triangles) importLimit('OBJ has too many triangles.');
        const normal = triangleNormal(...triple.map(index => positions[face[index].v]));
        for (const corner of triple) {
          const entry = face[corner], smooth = entry.n === undefined ? smoothing === 'off' ? 'face-'+faceId : 'smooth-'+smoothing : '';
          const cacheKey = [entry.v,entry.t,entry.n,smooth].join('/');
          let index = geometry.cache.get(cacheKey);
          if (index === undefined) {
            if (++vertices > MESH_IMPORT_LIMITS.vertices) importLimit('OBJ expands to too many vertices.');
            index = geometry.positions.length/3; geometry.cache.set(cacheKey,index);
            geometry.positions.push(...positions[entry.v]); geometry.normals.push(...(entry.n === undefined ? [0,0,0] : normals[entry.n]));
            geometry.uvs.push(...(entry.t === undefined ? [0,0] : uvs[entry.t])); geometry.hasUv ||= entry.t !== undefined;
            geometry.colors.push(...(colors[entry.v] ?? [1,1,1])); geometry.hasColor ||= colors[entry.v] !== null;
            geometry.authored.push(entry.n !== undefined);
            geometry.normalKeys.push(entry.n === undefined && smoothing !== 'off' ? objectName+'\n'+smoothing+'\n'+entry.v : null);
          }
          if (!geometry.authored[index]) {
            const key = geometry.normalKeys[index];
            const target = key ? smoothNormals.get(key) ?? [0,0,0] : null;
            for (let lane=0; lane<3; lane++) {
              if (target) target[lane] += normal[lane];
              else geometry.normals[index*3+lane] += normal[lane];
            }
            if (key) smoothNormals.set(key,target);
          }
          geometry.indices.push(index);
        }
      }
    } else importError('UNSUPPORTED_OBJ','Unsupported OBJ directive: ' + key.slice(0,80) + '. Export a static triangle or polygon mesh.');
  }
  if (!triangles) invalid('OBJ contains no faces.');
  for (const owner of groups) for (const geometry of owner.primitives) {
    for (let i=0; i<geometry.normals.length; i+=3) {
      const normal = normalizedMeshNormal(smoothNormals.get(geometry.normalKeys[i/3]) ?? geometry.normals.slice(i,i+3));
      for (let lane=0; lane<3; lane++) geometry.normals[i+lane] = normal[lane];
    }
    geometry.indices = new Uint32Array(geometry.indices);
    if (!geometry.hasUv) delete geometry.uvs;
    if (!geometry.hasColor) delete geometry.colors;
  }
  return encodeTriangleMeshes(groups,materials);
}

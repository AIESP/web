import assert from 'node:assert/strict';
import test from 'node:test';
import {createProject, createProjectController, validateProject} from '../web/platform/v3/project.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createProjectZip, readProjectZip} from '../web/platform/v3/project-zip.js';
import {decodeGlbMesh} from '../web/platform/v3/models/glb-mesh.js';
import {meshResource, prepareImportedMesh, readImportedMesh, removeImportedMesh} from '../web/platform/v3/models/imported-mesh.js';
import {normalizeImportedMesh} from '../web/platform/v3/models/mesh-import-formats.js';
import {validateImportedMeshModel} from '../web/platform/v3/models/imported-mesh-schema.js';

const asciiStl = `solid cap
 facet normal 0 0 1
  outer loop
   vertex 0 0 0
   vertex 100 0 0
   vertex 0 50 0
  endloop
 endfacet
endsolid cap
`;
const file = (text,name,type='application/octet-stream') => new File([text],name,{type});
const near = (actual,expected,epsilon=1e-6) => {
  assert.equal(actual.length,expected.length);
  actual.forEach((value,index) => assert.ok(Math.abs(value-expected[index]) <= epsilon,`${value} != ${expected[index]}`));
};
const primitive = result => result.decoded.meshes.values().next().value[0];
const baseProject = () => createProject({projectId:'mesh-format-fixture',name:'Mechanical parts',scene:{schemaVersion:'1',productId:'example'}});

function binaryStl(attribute=0) {
  const bytes = new Uint8Array(134),view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('solid binary file; the name is not its format'));
  view.setUint32(80,1,true);
  [0,0,1, 0,0,0, 100,0,0, 0,50,0].forEach((value,index) => view.setFloat32(84+index*4,value,true));
  view.setUint16(132,attribute,true);
  return bytes;
}

function gltfFixture() {
  const positions = new Float32Array([0,0,0, 0.1,0,0, 0,0.05,0]);
  const normals = new Float32Array([0,0,1, 0,0,1, 0,0,1]);
  const indices = new Uint16Array([0,1,2]);
  const attributes = new Uint8Array(72); attributes.set(new Uint8Array(positions.buffer)); attributes.set(new Uint8Array(normals.buffer),36);
  const json = {asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{name:'assembly',translation:[0.02,0.04,0.06],children:[1]},
      {name:'cap',mesh:0,rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2]}],
    meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1},indices:2,material:0}]}],
    materials:[{name:'green aluminium',pbrMetallicRoughness:{baseColorFactor:[0.1,0.8,0.3,0.7],metallicFactor:0.6,roughnessFactor:0.2},doubleSided:true,alphaMode:'BLEND'}],
    buffers:[{byteLength:72,uri:'buffers/attributes.bin'},{byteLength:6,uri:'indices.bin'}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:36},{buffer:1,byteLength:6}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},
      {bufferView:1,componentType:5126,count:3,type:'VEC3'},{bufferView:2,componentType:5123,count:3,type:'SCALAR'}]};
  return {json,attributes,indices:new Uint8Array(indices.buffer)};
}

test('binary and ASCII STL use explicitly selected units/up axis, retain normals and choose format by binary length',async()=>{
  const ascii = await normalizeImportedMesh({file:file(asciiStl,'cap.stl'),unit:'mm',upAxis:'z-up'});
  const binary = await normalizeImportedMesh({file:file(binaryStl(),'cap.stl'),unit:'mm',upAxis:'z-up'});
  near(primitive(ascii).positions,[0,0,0, 0.1,0,0, 0,0,-0.05]);
  near(primitive(ascii).normals,[0,1,0, 0,1,0, 0,1,0]);
  near(primitive(binary).positions,[...primitive(ascii).positions]);
  near(primitive(binary).normals,[...primitive(ascii).normals]);
  assert.equal(ascii.unit,'mm'); assert.equal(ascii.upAxis,'z-up');
  assert.equal(ascii.originals[0].path,'cap.stl');
  assert.equal(new TextDecoder().decode(ascii.originals[0].bytes),asciiStl);
  const inches = await normalizeImportedMesh({file:file(asciiStl,'cap.stl'),unit:'in',upAxis:'x-up'});
  near(primitive(inches).positions,[0,0,0, 0,2.54,0, -1.27,0,0]);
});

test('binary STL VisCAM colors survive conversion and unknown attributes are rejected',async()=>{
  const result = await normalizeImportedMesh({file:file(binaryStl(0x8000 | (31<<10)),'color.stl'),unit:'mm',upAxis:'y-up'});
  near(primitive(result).colors,[1,0,0,1,0,0,1,0,0]);
  await assert.rejects(normalizeImportedMesh({file:file(binaryStl(2),'unknown.stl'),unit:'mm',upAxis:'y-up'}),{code:'UNSUPPORTED_STL'});
  const magics=binaryStl(0x8000);
  magics.fill(0,0,80); magics.set(new TextEncoder().encode('COLOR=')); magics.set([255,128,0,128],6);
  const colored=await normalizeImportedMesh({file:file(magics,'magics.stl'),unit:'mm',upAxis:'y-up'});
  near(primitive(colored).colors,[1,128/255,0,1,128/255,0,1,128/255,0]);
  near(primitive(colored).material.color,[1,1,1,128/255]);
  assert.equal(primitive(colored).material.alphaMode,'BLEND');
});

test('multi-solid STL exposes independently selectable parts and never guesses missing coordinate conventions',async()=>{
  const result = await normalizeImportedMesh({file:file(asciiStl+asciiStl.replaceAll('cap','base'),'parts.stl'),unit:'cm',upAxis:'y-up'});
  assert.deepEqual(result.decoded.instances.map(value => value.name),['cap','base']);
  assert.equal(result.decoded.statistics.triangles,2);
  await assert.rejects(normalizeImportedMesh({file:file(asciiStl,'cap.stl')}),{code:'MODEL_IMPORT_UNITS'});
  await assert.rejects(normalizeImportedMesh({file:file(asciiStl.replace('vertex 100','vertex NaN'),'bad.stl'),unit:'mm',upAxis:'z-up'}),{code:'INVALID_STL'});
  await assert.rejects(normalizeImportedMesh({file:file(asciiStl.replace('endfacet',''),'bad.stl'),unit:'mm',upAxis:'z-up'}),{code:'INVALID_STL'});
});

test('glTF combines selected local buffers while preserving hierarchy, authored transforms, materials and normals',async()=>{
  const {json,attributes,indices} = gltfFixture(),main=file(JSON.stringify(json),'robot.gltf');
  const result = await normalizeImportedMesh({file:main,files:[main,file(attributes,'attributes.bin'),file(indices,'indices.bin')],unit:'mm',upAxis:'z-up'});
  assert.equal(result.unit,'m'); assert.equal(result.upAxis,'y-up');
  assert.deepEqual(result.originals.map(value => value.path),['robot.gltf','buffers/attributes.bin','indices.bin']);
  assert.deepEqual(result.decoded.instances.map(value => [value.id,value.parentId]),[['assembly',undefined],['cap','assembly']]);
  near(result.decoded.instances[0].transform.positionM,[0.02,0.04,0.06]);
  near(result.decoded.instances[1].transform.rotation,[0,0,Math.SQRT1_2,Math.SQRT1_2]);
  const mesh = primitive(result);
  near(mesh.positions,[0,0,0,0.1,0,0,0,0.05,0]); near(mesh.normals,[0,0,1,0,0,1,0,0,1]);
  assert.deepEqual([...mesh.indices],[0,1,2]);
  assert.deepEqual(mesh.material,{color:[0.1,0.8,0.3,0.7],emissive:[0,0,0],metallic:0.6,roughness:0.2,alphaCutoff:0.5,alphaMode:'BLEND',doubleSided:true});
});

test('glTF supports explicit folder descriptors and embedded base64 buffers without a network API',async()=>{
  const {json,attributes,indices} = gltfFixture(),main=file(JSON.stringify(json),'robot.gltf');
  const result = await normalizeImportedMesh({file:main,files:[{file:main,path:'robot/robot.gltf'},
    {file:file(attributes,'attributes.bin'),path:'robot/buffers/attributes.bin'},
    {file:file(indices,'indices.bin'),path:'robot/indices.bin'}]});
  assert.equal(result.originals[1].path,'robot/buffers/attributes.bin');
  json.buffers[0].uri='data:application/octet-stream;base64,'+Buffer.from(attributes).toString('base64');
  json.buffers[1].uri='data:application/gltf-buffer;base64,'+Buffer.from(indices).toString('base64');
  const embedded=await normalizeImportedMesh({file:file(JSON.stringify(json),'embedded.gltf')});
  assert.equal(embedded.originals.length,1);
  near(primitive(embedded).normals,[...primitive(result).normals]);
});

test('missing, remote, traversal and cross-buffer glTF dependencies fail locally before any store write',async()=>{
  for (const uri of ['https://example.invalid/mesh.bin','//example.invalid/mesh.bin','../mesh.bin','%2e%2e/mesh.bin','file:///tmp/mesh.bin','data:text/html;base64,WA==']) {
    const {json}=gltfFixture(); json.buffers[0].uri=uri;
    await assert.rejects(normalizeImportedMesh({file:file(JSON.stringify(json),'robot.gltf')}),error => ['MODEL_IMPORT_PATH','INVALID_GLTF'].includes(error.code));
  }
  const {json,attributes,indices}=gltfFixture();
  await assert.rejects(normalizeImportedMesh({file:file(JSON.stringify(json),'robot.gltf')}),{code:'MODEL_IMPORT_DEPENDENCY'});
  json.bufferViews[0].byteLength=76;
  await assert.rejects(normalizeImportedMesh({file:file(JSON.stringify(json),'robot.gltf'),files:[file(attributes,'attributes.bin'),file(indices,'indices.bin')]}),{code:'INVALID_GLTF'});
  let writes=0; const project=baseProject(),before=structuredClone(project);
  await assert.rejects(prepareImportedMesh({file:file(asciiStl,'cap.stl'),project,store:{putAsset(){writes++;}}}),{code:'MODEL_IMPORT_UNITS'});
  assert.equal(writes,0); assert.deepEqual(project,before);
});

test('textures, animations, compressed glTF extensions and proprietary native CAD are explicit unsupported cases',async()=>{
  for (const change of [json=>json.images=[{uri:'image.png'}],json=>json.animations=[{}],json=>json.extensionsRequired=['KHR_draco_mesh_compression']]) {
    const {json}=gltfFixture(); change(json);
    await assert.rejects(normalizeImportedMesh({file:file(JSON.stringify(json),'robot.gltf')}),{code:'UNSUPPORTED_GLB'});
  }
  await assert.rejects(normalizeImportedMesh({file:file('native-data','robot.skp')}),{code:'MODEL_IMPORT_FORMAT'});
  await assert.rejects(normalizeImportedMesh({file:file('native-data','robot.step')}),{code:'MODEL_IMPORT_FORMAT'});
});

const obj = `mtllib finish.mtl
o chassis
g bracket
v 0 0 0 1 0 0
v 100 0 0 0 1 0
v 100 100 0 0 0 1
v 50 50 0 1 1 1
v 0 100 0 1 1 1
vt 0 0
vt 1 0
vt 1 1
vt .5 .5
vt 0 1
vn 0 0 1
usemtl green
f -5/1/1 -4/2/1 -3/3/1 -2/4/1 -1/5/1
`;
const mtl = `newmtl green
Kd .1 .7 .2
Ke .02 .03 .04
Ns 48
d .8
Pm .3
`;

test('OBJ triangulates concave polygons, negative indices, object/group hierarchy, supplied normals, colors and local MTL',async()=>{
  const result = await normalizeImportedMesh({file:file(obj,'part.obj'),files:[file(mtl,'finish.mtl')],unit:'mm',upAxis:'z-up'});
  assert.deepEqual(result.decoded.instances.map(value => [value.name,value.parentId,value.mesh]),[['chassis',undefined,false],['bracket','chassis',true]]);
  assert.equal(result.decoded.statistics.triangles,3);
  assert.equal(result.decoded.statistics.vertices,5);
  const mesh = primitive(result),normal = [...mesh.normals];
  for (let i=0;i<normal.length;i+=3) near(normal.slice(i,i+3),[0,1,0]);
  assert.ok(mesh.colors && mesh.colors.length===15);
  assert.deepEqual(mesh.material.color,[0.1,0.7,0.2,0.8]);
  assert.deepEqual(mesh.material.emissive,[0.02,0.03,0.04]);
  assert.equal(mesh.material.metallic,0.3); assert.equal(mesh.material.roughness,0.2);
  // The sum of triangle areas must equal the concave polygon's area (0.0075 m²).
  let area=0;
  for (let i=0;i<mesh.indices.length;i+=3) {
    const p=[...mesh.indices.slice(i,i+3)].map(index => [...mesh.positions.slice(index*3,index*3+3)]);
    area+=Math.abs((p[1][0]-p[0][0])*(p[2][2]-p[0][2])-(p[1][2]-p[0][2])*(p[2][0]-p[0][0]))/2;
  }
  assert.ok(Math.abs(area-0.0075)<1e-8);
});

test('OBJ generated normals respect smoothing groups and support filenames with spaces',async()=>{
  const source = `mtllib brushed finish.mtl
o frame
v 0 0 0
v 1 0 0
v 0 1 0
v 0 0 1
s 1
usemtl green
f 1 2 3
f 1 4 2
`;
  const smooth=await normalizeImportedMesh({file:file(source,'frame.obj'),files:[file(mtl,'brushed finish.mtl')],unit:'m',upAxis:'y-up'});
  assert.equal(smooth.decoded.statistics.vertices,4);
  near([...primitive(smooth).normals.slice(0,3)],[0,Math.SQRT1_2,Math.SQRT1_2]);
  const flat=await normalizeImportedMesh({file:file(source.replace('s 1','s off'),'frame.obj'),files:[file(mtl,'brushed finish.mtl')],unit:'m',upAxis:'y-up'});
  assert.equal(flat.decoded.statistics.vertices,6);
});

test('OBJ smoothing is continuous across UV seams and material primitives',async()=>{
  const source=`mtllib two.mtl
o cover
v 0 0 0
v 1 0 0
v 0 1 0
v 0 0 1
vt 0 0
vt 1 1
s 1
usemtl one
f 1/1 2/1 3/1
usemtl two
f 1/2 4/2 2/2
`;
  const result=await normalizeImportedMesh({file:file(source,'cover.obj'),files:[file('newmtl one\nKd 1 0 0\nnewmtl two\nKd 0 1 0\n','two.mtl')],unit:'m',upAxis:'y-up'});
  const primitives=result.decoded.meshes.values().next().value;
  assert.equal(primitives.length,2);
  for (const mesh of primitives) near([...mesh.normals.slice(0,3)],[0,Math.SQRT1_2,Math.SQRT1_2]);
});

test('OBJ rejects missing materials, textures, unsafe dependencies, invalid indices and non-planar polygons',async()=>{
  await assert.rejects(normalizeImportedMesh({file:file(obj,'part.obj'),unit:'mm',upAxis:'z-up'}),{code:'MODEL_IMPORT_DEPENDENCY'});
  await assert.rejects(normalizeImportedMesh({file:file(obj,'part.obj'),files:[file(mtl+'map_Kd finish.png\n','finish.mtl')],unit:'mm',upAxis:'z-up'}),{code:'UNSUPPORTED_OBJ'});
  await assert.rejects(normalizeImportedMesh({file:file(obj.replace('finish.mtl','../finish.mtl'),'part.obj'),unit:'mm',upAxis:'z-up'}),{code:'MODEL_IMPORT_PATH'});
  await assert.rejects(normalizeImportedMesh({file:file('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 0 2 3\n','part.obj'),unit:'m',upAxis:'y-up'}),{code:'INVALID_OBJ'});
  await assert.rejects(normalizeImportedMesh({file:file('v 0 0 0\nv 1 0 0\nv 1 1 1\nv 0 1 0\nf 1 2 3 4\n','part.obj'),unit:'m',upAxis:'y-up'}),{code:'INVALID_OBJ'});
  await assert.rejects(normalizeImportedMesh({file:file('v 0 0 0\nv 2 1 0\nv 0 2 0\nv 2 0 0\nv 2 2 0\nf 1 2 3 4 5\n','crossing.obj'),unit:'m',upAxis:'y-up'}),{code:'INVALID_OBJ'});
});

test('import budgets cover source selection, paths, polygon fanout, binary counts and numeric scene bounds',async()=>{
  const main=file(asciiStl,'cap.stl');
  await assert.rejects(normalizeImportedMesh({file:main,files:Array.from({length:65},(_,index)=>file('x','file-'+index+'.bin'))}),{code:'MODEL_IMPORT_LIMIT'});
  await assert.rejects(normalizeImportedMesh({file:main,files:[{file:main,path:'../cap.stl'}]}),{code:'MODEL_IMPORT_PATH'});
  const binary = binaryStl(); new DataView(binary.buffer).setFloat32(96,Infinity,true);
  await assert.rejects(normalizeImportedMesh({file:file(binary,'bad.stl'),unit:'mm',upAxis:'y-up'}),{code:'INVALID_STL'});
  await assert.rejects(normalizeImportedMesh({file:file(asciiStl.replace('vertex 100','vertex 1000000000'),'large.stl'),unit:'m',upAxis:'y-up'}),{code:'INVALID_GLB'});
  const polygon=Array.from({length:257},(_,index)=>`v ${Math.cos(index/257*2*Math.PI)} ${Math.sin(index/257*2*Math.PI)} 0`).join('\n')+'\nf '+Array.from({length:257},(_,index)=>index+1).join(' ');
  await assert.rejects(normalizeImportedMesh({file:file(polygon,'many.obj'),unit:'m',upAxis:'y-up'}),{code:'MODEL_IMPORT_LIMIT'});
});

test('original CAD files and normalized GLB survive hash-checked project ZIP and shared-resource removal',async()=>{
  const store=createProjectStore({name:'mesh-formats-source'}),restoredStore=createProjectStore({name:'mesh-formats-restored'});
  const controller=createProjectController(baseProject());
  try {
    const args={file:file(obj,'part.obj'),files:[file(mtl,'finish.mtl')],unit:'mm',upAxis:'z-up',store};
    const first=await prepareImportedMesh({...args,project:controller.get(),id:'first'}); controller.apply(first.operations);
    const second=await prepareImportedMesh({...args,project:controller.get(),id:'second'}); controller.apply(second.operations);
    assert.equal(controller.get().resources.length,3);
    assert.deepEqual(first.model.source.original,{format:'obj',unit:'mm',axis:'z-up',files:[
      {path:'part.obj',assetId:first.model.source.original.files[0].assetId},
      {path:'finish.mtl',assetId:first.model.source.original.files[1].assetId}]});
    controller.apply(removeImportedMesh(controller.get(),'first').operations);
    assert.equal(controller.get().resources.length,3);
    const archive=await readProjectZip(await createProjectZip(controller.get(),{getAsset:store.getAsset}));
    await restoredStore.importArchive(archive.project,archive.assets);
    const restored=await restoredStore.load(controller.get().projectId),model=restored.models[0];
    assert.deepEqual(model.source,second.model.source);
    const report=await readImportedMesh({project:restored,store:restoredStore,id:'second'});
    assert.equal(report.statistics.triangles,3); assert.equal(report.nodes[1].id,'bracket');
    for (const [index,text] of [obj,mtl].entries()) {
      const resource=restored.resources.find(entry=>entry.id===model.source.original.files[index].assetId);
      assert.equal(new TextDecoder().decode(await restoredStore.getAsset(resource.sha256)),text);
    }
    const decoded=decodeGlbMesh(await restoredStore.getAsset(meshResource(restored,model).sha256));
    assert.equal(decoded.statistics.triangles,3);
    controller.apply(removeImportedMesh(controller.get(),'second').operations);
    assert.deepEqual(controller.get().resources,[]);
  } finally { store.close(); restoredStore.close(); }
});

test('project validation rejects lost raw source refs and unsafe imported source manifests',async()=>{
  const store=createProjectStore({name:'mesh-formats-validation'});
  try {
    const controller=createProjectController(baseProject());
    const prepared=await prepareImportedMesh({file:file(asciiStl,'cap.stl'),unit:'mm',upAxis:'z-up',project:controller.get(),store});
    controller.apply(prepared.operations);
    const missing=controller.get(); missing.resources=missing.resources.filter(entry=>entry.type!=='model-source');
    assert.throws(()=>validateProject(missing),{code:'INVALID_RESOURCE'});
    const model=structuredClone(prepared.model); model.source.original.files[0].path='../cap.stl';
    assert.throws(()=>validateImportedMeshModel(model),{code:'INVALID_IMPORTED_MESH'});
    model.source.original.files[0].path='cap.stl'; model.source.original.unit='guess';
    assert.throws(()=>validateImportedMeshModel(model),{code:'INVALID_IMPORTED_MESH'});
  } finally { store.close(); }
});

test('glTF source dependency paths can be recovered from project ZIP and reimported without material or hierarchy changes',async()=>{
  const store=createProjectStore({name:'gltf-original-source'}),restoredStore=createProjectStore({name:'gltf-original-restored'});
  try {
    const {json,attributes,indices}=gltfFixture(),main=file(JSON.stringify(json),'robot.gltf'),controller=createProjectController(baseProject());
    const prepared=await prepareImportedMesh({file:main,files:[main,file(attributes,'attributes.bin'),file(indices,'indices.bin')],project:controller.get(),store});
    controller.apply(prepared.operations);
    const archive=await readProjectZip(await createProjectZip(controller.get(),{getAsset:store.getAsset}));
    await restoredStore.importArchive(archive.project,archive.assets);
    const project=await restoredStore.load(controller.get().projectId),source=project.models[0].source.original,files=[];
    for (const input of source.files) {
      const resource=project.resources.find(value=>value.id===input.assetId);
      files.push({path:input.path,file:file(await restoredStore.getAsset(resource.sha256),input.path.split('/').at(-1),resource.mime)});
    }
    const again=await normalizeImportedMesh({file:files[0].file,files});
    assert.equal(again.decoded.statistics.triangles,1);
    assert.deepEqual(again.decoded.instances.map(value=>[value.name,value.parentId]),[['assembly',undefined],['cap','assembly']]);
    assert.deepEqual(primitive(again).material.color,[0.1,0.8,0.3,0.7]);
    assert.deepEqual(again.originals.map(value=>value.path),source.files.map(value=>value.path));
  } finally { store.close();restoredStore.close(); }
});

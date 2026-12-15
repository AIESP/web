import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createProject, createProjectController} from '../web/platform/v3/project.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createProjectZip, readProjectZip} from '../web/platform/v3/project-zip.js';
import {decodeGlbMesh, glbNodeRecords} from '../web/platform/v3/models/glb-mesh.js';
import {editImportedMesh, meshResource, prepareImportedMesh, readImportedMesh, removeImportedMesh} from '../web/platform/v3/models/imported-mesh.js';
import {createImportedMeshLayer, createMeshProjection} from '../web/platform/v3/models/imported-mesh-preview.js';
import {identityMeshPose} from '../web/platform/v3/models/imported-mesh-schema.js';
import {upsertParametricModel} from '../web/platform/v3/models/parametric-model.js';

function triangleGlb(change=()=>{}, indices=[0,1,2]) {
  const json = {
    asset:{version:'2.0'},
    scene:0, scenes:[{nodes:[0]}],
    nodes:[{name:'assembly',children:[1]}, {name:'right-arm',mesh:0,translation:[0.02,0.04,0.06]}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
    buffers:[{byteLength:42}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:36}, {buffer:0,byteOffset:36,byteLength:6}],
    accessors:[
      {bufferView:0,type:'VEC3',componentType:5126,count:3},
      {bufferView:1,type:'SCALAR',componentType:5123,count:3},
    ],
  };
  change(json);
  const source = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = Math.ceil(source.length / 4) * 4;
  const bytes = new Uint8Array(28 + jsonLength + 44);
  bytes.fill(0x20, 20, 20 + jsonLength).set(source, 20);
  const view = new DataView(bytes.buffer);
  view.setUint32(0,0x46546c67,true);
  view.setUint32(4,2,true);
  view.setUint32(8,bytes.length,true);
  view.setUint32(12,jsonLength,true);
  view.setUint32(16,0x4e4f534a,true);
  view.setUint32(20+jsonLength,44,true);
  view.setUint32(24+jsonLength,0x004e4942,true);
  const offset = 28 + jsonLength;
  [0,0,0, 0.08,0,0, 0,0.04,0].forEach((value,index)=>view.setFloat32(offset + 4*index,value,true));
  indices.forEach((value,index)=>view.setUint16(offset + 36 + 2*index,value,true));
  return bytes;
}

const componentNear = (values,expected) => {
  assert.equal(values.length,expected.length);
  values.forEach((value,index)=>assert.ok(Math.abs(value-expected[index])<1e-6,value+' != '+expected[index]));
};

test('static GLB preserves authored Y-up metre geometry and stable part names',()=>{
  const source = decodeGlbMesh(triangleGlb());
  assert.deepEqual(glbNodeRecords(source),[
    {id:'assembly',name:'assembly',mesh:false},
    {id:'right-arm',name:'right-arm',parentId:'assembly',mesh:true},
  ]);
  assert.deepEqual(source.instances[1].transform.positionM,[0.02,0.04,0.06]);
  assert.equal(source.statistics.triangles,1);
  assert.equal(source.statistics.vertices,3);
  assert.equal(source.statistics.draws,1);
});

test('GLB refuses outside buffers, cyclic parts, unsafe binary ranges and invalid index values',()=>{
  assert.throws(()=>decodeGlbMesh(triangleGlb(json=>json.buffers[0].uri='https://example.invalid/data.bin')),
    {code:'UNSUPPORTED_GLB'});
  assert.throws(()=>decodeGlbMesh(triangleGlb(json=>json.nodes[1].children=[0])), {code:'INVALID_GLB'});
  assert.throws(()=>decodeGlbMesh(triangleGlb(json=>json.accessors[0].byteOffset=4)), {code:'INVALID_GLB'});
  assert.throws(()=>decodeGlbMesh(triangleGlb(()=>{},[0,1,3])), {code:'INVALID_GLB'});
  assert.throws(()=>decodeGlbMesh(triangleGlb(json=>json.meshes[0].primitives[0].mode=1)), {code:'UNSUPPORTED_GLB'});
  assert.throws(()=>decodeGlbMesh(triangleGlb(json=>json.extensionsRequired=['KHR_draco_mesh_compression'])),
    {code:'UNSUPPORTED_GLB'});
  assert.throws(()=>decodeGlbMesh(triangleGlb(json=>{
    json.nodes=Array.from({length:6},(_,index)=>({scale:[1000,1000,1000],
      ...(index===5 ? {mesh:0} : {children:[index+1]})}));
  })),{code:'GLB_LIMIT'});
});

test('Mesh installation, named placement and re-editing survive project ZIP without changing source bytes',async()=>{
  const store = createProjectStore({name:'mesh-test-first'});
  const restoredStore = createProjectStore({name:'mesh-test-restore'});
  const first = createProjectController(createProject({name:'Mesh test',scene:{schemaVersion:'1',productId:'example'}}));
  try {
    const input = triangleGlb();
    const file = new File([input],'example.glb',{type:'model/gltf-binary'});
    const imported = await prepareImportedMesh({file,project:first.get(),store,id:'machine',
      preparation:'CAD exported in the native glTF assembly frame.'});
    first.apply(imported.operations);
    const pose = {...identityMeshPose(),positionM:[0.02,0.03,0.04]};
    first.apply(editImportedMesh(first.get(),{id:'machine',nodeId:'right-arm',pose,mount:{bodyId:'servo-arm'},color:'#F03344'}).operations);
    const solid = upsertParametricModel(first.get(),{id:'cover',name:'Cover',productId:'example',
      parts:[{id:'block',shape:'box',sizeM:[0.01,0.01,0.01]}]});
    first.apply([{type:'set',field:'models',value:solid.models}]);

    const zip = await createProjectZip(first.get(),{getAsset:store.getAsset});
    const archive = await readProjectZip(zip);
    await restoredStore.importArchive(archive.project,archive.assets);
    const restored = await restoredStore.load(first.get().projectId);
    const read = await readImportedMesh({project:restored,store:restoredStore,id:'machine',offset:1,limit:1});
    assert.equal(read.nodes[0].id,'right-arm');
    assert.deepEqual(read.nodes[0].placement.mount,{bodyId:'servo-arm'});
    assert.deepEqual(read.nodes[0].placement.pose,pose);
    assert.equal(read.nodes[0].effectiveColor,'#f03344');
    assert.equal(read.nextOffset,null);
    assert.deepEqual(new Uint8Array(await restoredStore.getAsset(meshResource(restored,restored.models[0]).sha256)),input);

    const second = createProjectController(restored);
    second.apply(editImportedMesh(second.get(),{id:'machine',nodeId:'right-arm',mount:null,pose:null,color:null}).operations);
    assert.deepEqual(second.get().models[0].placements,[]);
    second.apply(removeImportedMesh(second.get(),'machine').operations);
    assert.deepEqual(second.get().models.map(entry=>entry.id),['cover']);
    assert.deepEqual(second.get().resources,[]);
  } finally {
    store.close();
    restoredStore.close();
  }
});

test('First view waits for active mesh reads and can open with missing assets',async()=>{
  const store = createProjectStore({name:'mesh-test-first-view'});
  const controller = createProjectController(createProject({scene:{schemaVersion:'1',productId:'example'}}));
  try {
    const file = new File([triangleGlb()],'sample.glb',{type:'model/gltf-binary'});
    controller.apply((await prepareImportedMesh({file,project:controller.get(),store,id:'sample'})).operations);
    for (const available of [true,false]) {
      const layer = createImportedMeshLayer({store:available ? store : {getAsset:async()=>null}});
      try {
        layer.setProject(controller.get());
        assert.deepEqual(layer.pendingLoads(),[]);
        layer.setHost(new THREE.Group());
        const reads = layer.pendingLoads();
        assert.equal(reads.length,1);
        await Promise.all(reads);
        const [entry] = layer.presentation();
        assert.equal(entry.status,available ? 'ready' : 'error');
        assert.equal(entry.error,available ? null : 'MODEL_MESH_ASSET_MISSING');
        assert.equal(entry.placed,available);
        assert.deepEqual(layer.pendingLoads(),[]);
      } finally { layer.dispose(); }
    }
  } finally { store.close(); }
});

test('Moving a simulated body updates the mounted part with the original Three object',()=>{
  const source = decodeGlbMesh(triangleGlb());
  const projection = createMeshProjection(source);
  const parent = new THREE.Group();
  parent.add(projection.root);
  try {
    const model = {id:'machine',pose:identityMeshPose(),placements:[]};
    projection.place(model,new Map());
    const node = projection.meshNode('right-arm');
    componentNear(projection.observedPose('right-arm').positionM,[0.02,0.04,0.06]);
    model.placements = [{nodeId:'right-arm',pose:{...identityMeshPose(),positionM:[0.02,0.03,0.04]},mount:{bodyId:'body'}}];
    const bodies = new Map([['body',{positionM:[0.10,0,0],rotation:[0,Math.SQRT1_2,0,Math.SQRT1_2]}]]);
    projection.place(model,bodies);
    componentNear(projection.observedPose('right-arm').positionM,[0.14,0.03,-0.02]);
    bodies.get('body').positionM=[0.20,0.10,0];
    projection.updateBodies(bodies);
    assert.equal(projection.meshNode('right-arm'),node);
    componentNear(projection.observedPose('right-arm').positionM,[0.24,0.13,-0.02]);
    projection.updateBodies(new Map());
    assert.equal(projection.observedPose('right-arm'),null);
  } finally {
    projection.dispose();
  }
});

test('one GLB instance color never mutates shared materials and restores precisely',()=>{
  const source=decodeGlbMesh(triangleGlb(doc=>{
    doc.nodes[0].children.push(2);
    doc.nodes.push({name:'left-arm',mesh:0});
  }));
  const projection=createMeshProjection(source);
  new THREE.Group().add(projection.root);
  try{
    const model={id:'pair',pose:identityMeshPose(),placements:[]};
    const place=()=>projection.place(model,new Map());
    place();
    const right=projection.meshNode('right-arm').children[0],left=projection.meshNode('left-arm').children[0];
    const original=left.material;
    assert.equal(right.material,original);
    model.placements=[{nodeId:'right-arm',color:'#aaff07'}];place();
    assert.equal(right.material.color.getHexString(),'aaff07');
    assert.notEqual(right.material,original);
    assert.equal(left.material,original);
    let disposed=0;
    right.material.addEventListener('dispose',()=>disposed++);
    model.color='#3a1026';place();
    assert.equal(left.material.color.getHexString(),'3a1026');
    assert.equal(right.material.color.getHexString(),'aaff07');
    model.placements=[];place();assert.equal(right.material.color.getHexString(),'3a1026');
    delete model.color;place();
    assert.equal(right.material,original);assert.equal(left.material,original);
    assert.equal(disposed,1);
  }finally{projection.dispose();}
});

test('mesh opacity is per instance, inherits independently of color, and restores authored glTF alpha',()=>{
  for(const alphaMode of ['OPAQUE','MASK','BLEND']){
    const source=decodeGlbMesh(triangleGlb(doc=>{
      doc.nodes[0].children.push(2);
      doc.nodes.push({name:'left-arm',mesh:0});
      doc.materials=[{alphaMode,alphaCutoff:0.38,pbrMetallicRoughness:{baseColorFactor:[1,0.7,0.2,0.8]}}];
      doc.meshes[0].primitives[0].material=0;
    }));
    const projection=createMeshProjection(source);
    new THREE.Group().add(projection.root);
    try{
      const model={id:'pair',pose:identityMeshPose(),placements:[]};
      const place=()=>projection.place(model,new Map());
      place();
      const right=projection.meshNode('right-arm').children[0],left=projection.meshNode('left-arm').children[0];
      const original=left.material,properties=m=>[m.opacity,m.transparent,m.depthWrite,m.alphaTest];
      const base=properties(original);
      assert.deepEqual(base,[alphaMode==='OPAQUE'?1:0.8,alphaMode==='BLEND',alphaMode!=='BLEND',alphaMode==='MASK'?0.38:0]);
      model.placements=[{nodeId:'right-arm',opacity:0.5}];place();
      assert.equal(right.material.color.getHexString(),original.color.getHexString());
      assert.deepEqual(properties(right.material),[0.5,true,false,0]);
      assert.equal(left.material,original);assert.deepEqual(properties(left.material),base);
      model.opacity=0;model.placements[0]={nodeId:'right-arm',color:'#ff8c00',opacity:1};place();
      assert.deepEqual(properties(left.material),[0,true,false,0]);
      assert.deepEqual(properties(right.material),[1,false,true,0]);
      delete model.placements[0].opacity;place();
      assert.equal(right.material.color.getHexString(),'ff8c00');
      assert.deepEqual(properties(right.material),[0,true,false,0]);
      delete model.opacity;place();
      assert.deepEqual(properties(right.material),base);assert.equal(left.material,original);
      model.placements=[];place();
      assert.equal(right.material,original);assert.deepEqual(properties(original),base);
    }finally{projection.dispose();}
  }
});

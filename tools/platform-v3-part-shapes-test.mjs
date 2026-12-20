import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {validateParametricModel} from '../web/platform/v3/models/parametric-model.js';
import {partGeometry,partMaterial,createPartPreview} from '../web/platform/v3/models/part-mesh.js';
import {mergePart,scaledPart} from '../web/platform/v3/models/part-shapes.js';
import {roundCase,caseSettings,ROUND_DEVICE} from '../web/platform/v3/models/round-case.js';
import {copyParts} from '../web/platform/v3/models/part-placement.js';
import {createPartHistory} from '../web/platform/v3/models/part-history.js';
import {createProject,createProjectController} from '../web/platform/v3/project.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {buildProjectShare,readProjectShare} from '../web/platform/v3/project-sharing.js';
import {createPartReview} from '../web/platform/v3/agent/part-review.js';
import {taskFocus} from '../web/platform/v3/agent/tool-discovery.js';

const box={id:'tab',shape:'roundedBox',sizeM:[.008,.004,.006],radiusM:.001,finish:'satin',color:'#007966'};
const arc={id:'wall',shape:'ring',sizeM:[.056,.056,.008],wallM:.002,startDeg:25,sweepDeg:100};
const ring={...arc,sweepDeg:360};
const assembly=(...parts)=>validateParametricModel({id:'housing',name:'Shell',parts});
const normalized=part=>assembly(part).parts[0];
const close=(x,y,err=1e-6)=>assert.ok(Math.abs(x-y)<err,x+' ≠ '+y);
const hit=(mesh,point,dir=[0,0,-1])=>new THREE.Raycaster(new THREE.Vector3(...point),
  new THREE.Vector3(...dir).normalize()).intersectObject(mesh).length>0;
function checkSurface(geometry){
  const {position,normal}=geometry.attributes;
  assert.ok(position.count<=1664&&geometry.index.count<=9600);
  const v=i=>new THREE.Vector3().fromBufferAttribute(position,geometry.index.getX(i));
  const n=i=>new THREE.Vector3().fromBufferAttribute(normal,geometry.index.getX(i));
  const edges=new Map();
  for(let i=0;i<geometry.index.count;i+=3){
    const tri=[v(i),v(i+1),v(i+2)];
    const face=new THREE.Triangle(...tri).getNormal(new THREE.Vector3());
    for(let j=0;j<3;j++){
      close(n(i+j).length(),1);
      assert.ok(face.dot(n(i+j))>.93,'degenerate face or wrong winding at '+i);
      const a=tri[j].toArray().join(),b=tri[(j+1)%3].toArray().join();
      const k=a<b?a+'|'+b:b+'|'+a;
      const prev=edges.get(k)??[];
      prev.push(a<b?1:-1);edges.set(k,prev);
    }
  }
  for(const [k,edge] of edges)assert.deepEqual(edge.sort(),[-1,1],k);
}

test('rounded boxes preserve all three extents and soften edges even at the limiting radius',()=>{
  for(const part of [box,{...box,radiusM:.002},{...box,sizeM:[.004,.004,.004],radiusM:.002},{...box,radiusM:0}]){
    const geometry=partGeometry(normalized(part));checkSurface(geometry);
    geometry.computeBoundingBox();
    assert.deepEqual(geometry.boundingBox.getSize(new THREE.Vector3()).toArray(),part.sizeM.map(n=>1000*n));
    const mesh=new THREE.Mesh(geometry);
    assert.equal(hit(mesh,[.2,.1,9]),true);
    assert.equal(hit(mesh,[part.sizeM[0]*500-.05,1.95,9]),!part.radiusM);
    mesh.material.dispose();geometry.dispose();
  }
});

test('a ring has open space, inward-facing walls, exact arc ends and no cap across a full revolution',()=>{
  for(const part of [ring,arc,{...ring,edgeRadiusM:.00035},{...arc,edgeRadiusM:.001},{...arc,edgeRadiusM:.0001},
    {...arc,sizeM:[.056,.056,.002],edgeRadiusM:.001},{...arc,startDeg:359.9,sweepDeg:1},{...arc,startDeg:360,sweepDeg:359.9},
    {...arc,startDeg:302,sweepDeg:95},{...arc,startDeg:0,sweepDeg:90}]){
    const geometry=partGeometry(normalized(part));checkSurface(geometry);
    const mesh=new THREE.Mesh(geometry);
    assert.equal(hit(mesh,[0,0,10]),false);
    const point=(angle,r=27)=>[r*Math.cos(angle*Math.PI/180),r*Math.sin(angle*Math.PI/180),10];
    const mid=part.startDeg+part.sweepDeg/2;
    assert.equal(hit(mesh,point(mid)),true);
    const d=point(mid);d[2]=0;
    assert.equal(hit(mesh,[0,0,0],d),true);
    if(part.sweepDeg===360)assert.equal(hit(mesh,[0,-27,10]),true);
    else assert.equal(hit(mesh,point(mid+180)),false);
    geometry.dispose();mesh.material.dispose();
  }
  const quarter=new THREE.Mesh(partGeometry(normalized({...arc,startDeg:0,sweepDeg:90})));
  assert.equal(hit(quarter,[27,-7,0],[0,1,0]),true);
  assert.equal(hit(quarter,[-7,27,0],[1,0,0]),true);
  assert.equal(hit(quarter,[-27,2,0],[1,0,0]),true);
  quarter.geometry.dispose();quarter.material.dispose();
});

test('dimensions, shape-specific keys, materials, angular limits and defaults use the same contract',()=>{
  for(const bad of [{...box,radiusM:-1},{...box,radiusM:.0021},{...box,radiusM:null},{...box,wallM:0},
    {...arc,shape:'cylinder'},{...arc,radiusM:0},{...arc,wallM:0},{...arc,wallM:.02799},{...arc,edgeRadiusM:.0011},
    {...arc,sizeM:[.03,.029,.002]},{...arc,sizeM:[.03,.03,0]},{...arc,startDeg:361},{...arc,startDeg:NaN},
    {...arc,sweepDeg:0},{...arc,sweepDeg:360.1},{...arc,sweepDeg:null},{...arc,finish:'unknown'},
    {...box,operation:'subtract'}])assert.throws(()=>normalized(bad),{code:'INVALID_PARAMETRIC_MODEL'});
  assert.equal(normalized({...arc,wallM:.0279}).wallM,.0279);
  assert.equal(normalized({id:'box',shape:'roundedBox',sizeM:box.sizeM}).radiusM,.0008);
  assert.equal(normalized({id:'loop',shape:'ring',sizeM:arc.sizeM}).sweepDeg,360);
  assert.equal(normalized({id:'loop',shape:'ring',sizeM:[.0005,.0005,.0005]}).wallM,.0001);
  assert.equal(normalized(mergePart(arc,{shape:'box'})).wallM,undefined);
  assert.equal(normalized(mergePart(box,{shape:'ring',sizeM:ring.sizeM})).radiusM,undefined);
  assert.equal(scaledPart(box,[2,3,4]).radiusM,.002);
  assert.equal(scaledPart(arc,[1.5,1.5,1]).wallM,.003);
  assert.throws(()=>normalized(scaledPart(arc,[1,1.01,1])),/equal X and Y/);
});

test('draft geometry and pose exist only during drawing and are released on cancel and exceptions',()=>{
  const saved=normalized(box),mesh=new THREE.Mesh(partGeometry(saved),partMaterial(saved));
  const {geometry,material}=mesh;
  let disposed=0;
  const preview=createPartPreview(()=>{});
  preview.set(mesh,normalized({...arc,finish:'metal',opacity:.65}),{positionM:[.001,0,0],rotationRad:[0,0,.1]});
  assert.throws(()=>preview.draw(()=>{
    assert.notEqual(mesh.geometry,geometry);assert.equal(mesh.material.metalness,.6);
    assert.equal(mesh.position.x,1);assert.equal(mesh.material.depthWrite,false);
    for(const resource of [mesh.geometry,mesh.material])resource.addEventListener('dispose',()=>disposed++);
    throw Error('paint');
  }),/paint/);
  assert.equal(mesh.geometry,geometry);assert.equal(mesh.material,material);assert.equal(mesh.position.x,0);
  assert.equal(mesh.matrixWorld.elements[12],0);
  preview.clear();preview.clear();assert.equal(disposed,2);
  mesh.geometry.dispose();mesh.material.dispose();
});

test('shape data survive local save, ZIP and project links without rewriting old boxes',async t=>{
  const legacy={id:'base',shape:'box',sizeM:[.01,.02,.03],positionM:[0,0,0],rotation:[0,0,0,1],color:'#336699'};
  const model=assembly(legacy,box,{...arc,parentId:'tab',opacity:.4});
  assert.equal(JSON.stringify(model.parts[0]),JSON.stringify(legacy));
  const project=createProject({name:'Case test',scene:{schemaVersion:'1',productId:'m5stack-stopwatch'},models:[model]});
  const store=createProjectStore({name:'case-test'});t.after(()=>store.dispose?.());
  await store.save(project);
  const loaded=await store.load(project.projectId);
  const {project:fromZip}=await readProjectZip(await createProjectZip(loaded));
  const url='https://example.com/platform/';
  const shared=readProjectShare(new URLSearchParams(new URL(buildProjectShare(fromZip,url)).hash.slice(1)).get('project'),url);
  for(const actual of [loaded,fromZip,shared])assert.deepEqual(actual.models,[model]);
});

test('model history preserves firmware patches and cannot undo across foreign writes or a reopened project',()=>{
  const controller=createProjectController(createProject({models:[assembly(box)],name:'History'}));
  const history=createPartHistory(controller);
  const edit=models=>history.edit('housing',models,controller.getContext());
  edit([assembly(box,arc)]);
  controller.apply([{type:'writeFile',path:'main.cpp',content:'// manual'}]);
  assert.deepEqual(history.state(),{undo:true,redo:false});
  history.step();
  assert.deepEqual(controller.get().models,[assembly(box)]);
  assert.equal(controller.get().files['main.cpp'],'// manual');
  history.step(true);assert.deepEqual(controller.get().models,[assembly(box,arc)]);
  edit([]);history.step();assert.deepEqual(controller.get().models,[assembly(box,arc)]);
  edit([assembly(ring)]);
  assert.equal(history.state().redo,false);
  controller.apply([{type:'set',field:'models',value:[assembly(arc)]}]);
  controller.apply([{type:'set',field:'models',value:[assembly(ring)]}]);
  assert.throws(()=>history.step(),{code:'MODEL_HISTORY_UNAVAILABLE'});
  edit([assembly(box)]);
  controller.activate(controller.get());
  assert.throws(()=>history.step(),{code:'MODEL_HISTORY_UNAVAILABLE'});
});

test('sibling copies, reflection of a rotated arc and circular patterns preserve local parenting',()=>{
  const model=assembly(box,{...arc,parentId:box.id,positionM:[.003,.001,0],rotation:[.3,.4,.5,.6]});
  const before=structuredClone(model),source=model.parts[1];
  const [copy]=copyParts(model,arc.id);
  assert.equal(copy.parentId,box.id);assert.notEqual(copy.id,arc.id);assert.ok(copy.positionM[0]>.03);
  const [mirror]=copyParts(model,arc.id,{mode:'mirror'});
  assert.equal(mirror.startDeg,55);assert.equal(mirror.positionM[0],-.003);
  const point=deg=>new THREE.Vector3(Math.cos(deg*Math.PI/180),Math.sin(deg*Math.PI/180),.2);
  const a=point(source.startDeg).applyQuaternion(new THREE.Quaternion(...source.rotation));
  const b=point(mirror.startDeg+mirror.sweepDeg).applyQuaternion(new THREE.Quaternion(...mirror.rotation));
  close(a.x,-b.x);close(a.y,b.y);close(a.z,b.z);
  const radial=copyParts(model,arc.id,{mode:'radial',count:4});
  assert.equal(radial.length,3);close(radial[0].positionM[0],-.001);close(radial[0].positionM[1],.003);
  assert.equal(assembly(...model.parts,...radial).parts.length,5);
  for(const count of [0,2.1,24,200])assert.throws(()=>copyParts(model,arc.id,{mode:'radial',count}));
  assert.deepEqual(model,before);
});

test('agent discovers shape tasks and distrusts matching colors with changed shape parameters',()=>{
  for(const prompt of ['创建一个圆环','创建一个挂耳','增加弧形侧壁','新建圆角长方体','Make a bezel','Create an arc'])
    assert.equal(taskFocus(prompt).create,true,prompt);
  for(const prompt of ['给设备添加 LED 灯环','Create a ring buffer','添加一个圆环贴纸'])
    assert.equal(taskFocus(prompt).create,false,prompt);
  for(const [part,key,other] of [[box,'radiusM',.0011],[arc,'wallM',.003],[arc,'startDeg',12],[arc,'sweepDeg',80],[arc,'edgeRadiusM',.0005],[box,'finish','metal']]){
    const review=createPartReview('新建一个模型并读回',{productId:'test-device'});
    const model=assembly(part);
    review.record({name:'model_save',ok:true,stage:'applied',value:{created:true,model}});
    const read=value=>review.record({name:'model_part_read',ok:true,stage:'executed',value});
    read(assembly({...part,[key]:other}));assert.equal(review.verifiedRead,false,key);
    read(model);assert.equal(review.verifiedRead,true,key);
  }
});

test('StopWatch housing leaves screen, eye and radial button and port paths open',()=>{
  const model=roundCase({id:'case-1',productId:ROUND_DEVICE});
  assert.equal(model.productId,ROUND_DEVICE);assert.equal(model.anchor,'origin');assert.equal(model.parts.length,16);
  const meshes=new Map(model.parts.map(part=>{
    const geometry=partGeometry(part);checkSurface(geometry);
    const mesh=new THREE.Mesh(geometry);
    mesh.position.fromArray(part.positionM).multiplyScalar(1000);
    mesh.quaternion.fromArray(part.rotation);
    return [part.id,mesh];
  }));
  const group=new THREE.Group();
  for(const part of model.parts)(meshes.get(part.parentId)??group).add(meshes.get(part.id));
  group.updateMatrixWorld(true);
  const blocked=(p,d)=>Array.from(meshes.values()).some(mesh=>hit(mesh,p,d));
  const radial=(angle,z)=>{
    const a=angle*Math.PI/180,dir=[Math.cos(a),Math.sin(a),0];
    return blocked([dir[0]*42,dir[1]*42,z],dir.map(n=>-n));
  };
  for(const angle of [45,135,225,270,315])for(const z of [-3.9,0,3.9]){
    // Stop at the centre. The opposite side may have a wall.
    const a=angle*Math.PI/180,x=Math.cos(a),y=Math.sin(a);
    const ray=new THREE.Raycaster(new THREE.Vector3(42*x,42*y,z),new THREE.Vector3(-x,-y,0),0,21);
    assert.equal(ray.intersectObject(group).length,0,angle+' degrees');
  }
  assert.equal(radial(0,1),true);
  const eye=meshes.get('eye').position;
  assert.equal(blocked([0,0,15]),false);
  assert.equal(blocked([22.225,0,15]),false);
  assert.equal(blocked([25.5,0,15]),true);
  assert.equal(blocked([0,eye.y,15]),false);
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12;
    assert.equal(blocked([2.96*Math.cos(a),eye.y+2.96*Math.sin(a),15]),false);
  }
  assert.equal(blocked([4,eye.y,15]),true);
  for(const mesh of meshes.values()){mesh.geometry.dispose();mesh.material.dispose();}
});

test('round case presets bound inputs and support independent placement, without inferred hardware links',()=>{
  assert.throws(()=>caseSettings({productId:ROUND_DEVICE,diameterMm:60}),RangeError);
  for(const arg of [{diameterMm:200},{depthMm:2},{wallMm:.4},{boreMm:0},{clearanceMm:Infinity}])
    assert.throws(()=>caseSettings(arg),RangeError);
  for(const settings of [{diameterMm:20,depthMm:8,wallMm:1,clearanceMm:.2,boreMm:2},
    {diameterMm:140,depthMm:36,wallMm:4,clearanceMm:2,boreMm:10}]){
    let size;
    const model=roundCase({id:'detached',...settings},{en:true,independentPositionM:values=>{size=values;return [.2,0,0];}});
    assert.ok(size[0]>settings.diameterMm/1000);
    assert.deepEqual(model.positionM,[.2,0,0]);assert.equal(model.productId,undefined);
    assert.equal(model.parts.find(p=>p.id==='wall').sweepDeg,360);
    const eye=model.parts.find(p=>p.id==='eye');
    close(eye.sizeM[0]-2*eye.wallM,settings.boreMm/1000);
    assert.equal(model.parts.filter(p=>p.parentId==='eye').length,2);
  }
});

test('agent requires an actual case receipt and a matching readback for template work',()=>{
  const review=createPartReview('创建一个绑定当前产品的挂绳外壳并读回',{productId:ROUND_DEVICE});
  const model=roundCase({id:'my-case',productId:ROUND_DEVICE});
  review.record({name:'model_case_create',ok:true,stage:'applied',value:{created:true,model}});
  assert.equal(review.unconfirmed,true);
  review.record({name:'model_part_read',ok:true,stage:'executed',value:model});
  assert.equal(review.verifiedRead,true);assert.equal(review.unconfirmed,false);
});

test('lug endpoints reach both pieces, including at the smallest shell with a large hole',()=>{
  for(const diameterMm of [20,52,140])for(const boreMm of [2,6,10])for(const wallMm of [1,2.4,4])for(const clearanceMm of [.2,2]){
    const model=roundCase({id:'shell',diameterMm,wallMm,clearanceMm,boreMm});
    const eye=model.parts.find(part=>part.id==='eye'),inside=diameterMm/2+clearanceMm;
    for(const lug of model.parts.filter(p=>p.parentId==='eye')){
      const end=side=>new THREE.Vector3(0,lug.sizeM[1]*side/2,0)
        .applyQuaternion(new THREE.Quaternion(...lug.rotation)).add(new THREE.Vector3(...lug.positionM));
      const foot=end(-1).add(new THREE.Vector3(...eye.positionM)).length()*1000;
      const top=end(1).length()*1000;
      assert.ok(foot>inside&&foot<inside+wallMm,'disconnected lug base');
      assert.ok(top>boreMm/2&&top<eye.sizeM[0]*500,'disconnected lug tip');
    }
  }
});

test('sub-resolution fillets on metre-scale parts cannot collapse face normals',()=>{
  checkSurface(partGeometry(normalized({...arc,sizeM:[1,1,1],edgeRadiusM:1e-8})));
  checkSurface(partGeometry(normalized({...box,sizeM:[1,1,1],radiusM:1e-8})));
});

test('a sparse pre-feature box can be copied, mirrored and patterned without mutation',()=>{
  const legacy={id:'frame',name:'Frame',parts:[{id:'plate',shape:'box',sizeM:[.05,.05,.002]}]};
  for(const mode of ['copy','mirror','radial']){
    const [part]=copyParts(legacy,'plate',{mode});
    assert.equal(part.positionM.length,3);
    assert.equal(part.rotation.length,4);
  }
  assert.deepEqual(Object.keys(legacy.parts[0]),['id','shape','sizeM']);
});

test('stock button surfaces reachable from the front stay reachable through all three front layers',async()=>{
  const {readFile}=await import('node:fs/promises');
  const root=new URL('../web/platform/assets/m5stack-stopwatch/',import.meta.url);
  const source=JSON.parse(await readFile(new URL('model.json',root),'utf8'));
  const binary=await readFile(new URL(source.binary,root));
  const bare=new THREE.Group(),covered=new THREE.Group();
  for(const part of source.parts){
    const a=new Float32Array(binary.buffer,binary.byteOffset+part.byteOffset,part.vertexCount*6);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a,6),3,0));
    const mesh=new THREE.Mesh(geometry);mesh.name=part.name;bare.add(mesh);
  }
  // The opaque glass in stopwatch-model.js covers part of each button
  // that is visible if only the manufacturer's CAD meshes are loaded.
  const glass=new THREE.Mesh(new THREE.CylinderGeometry(24.54,24.54,.5,128));
  glass.rotation.x=Math.PI/2;glass.position.z=7.5;bare.add(glass);
  const model=roundCase({id:'cover',productId:ROUND_DEVICE});
  const parts=new Map();
  for(const part of model.parts){
    const mesh=new THREE.Mesh(partGeometry(part));
    mesh.name=part.id;mesh.position.fromArray(part.positionM).multiplyScalar(1000);mesh.quaternion.fromArray(part.rotation);
    parts.set(part.id,mesh);(parts.get(part.parentId)??covered).add(mesh);
  }
  bare.updateMatrixWorld(true);covered.updateMatrixWorld(true);
  for(const part of source.parts.filter(p=>p.name.includes('button'))){
    const [[xmin,ymin],[xmax,ymax]]=part.boundsMm;
    let hitCount=0;
    for(let i=Math.ceil(xmin*2);i<=xmax*2;i++)for(let j=Math.ceil(ymin*2);j<=ymax*2;j++){
      const ray=new THREE.Raycaster(new THREE.Vector3(i/2,j/2,80),new THREE.Vector3(0,0,-1));
      const hit=ray.intersectObject(bare)[0];if(hit?.object.name!==part.name)continue;
      const cover=ray.intersectObject(covered)[0];
      assert.ok(!cover||cover.distance>hit.distance,part.name+' behind '+cover?.object.name);
      hitCount++;
    }
    assert.ok(hitCount>=3,part.name+' lacks baseline samples');
  }
  for(const g of [bare,covered])g.traverse(node=>{node.geometry?.dispose();node.material?.dispose();});
});

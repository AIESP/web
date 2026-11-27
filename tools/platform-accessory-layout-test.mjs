import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {planVisualAccessoryLayout} from '../web/platform/accessory-layout.js';
import {createSceneView} from '../web/platform/scene-view.js';
import {connectorFrame} from '../web/platform/accessory-view.js';
const box=object=>new THREE.Box3().setFromObject(object);
const jsonBox=value=>({min:value.min.toArray(),max:value.max.toArray()});
const groupBox=(w,h,d,offset=[0,0,0])=>{const root=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d).translate(...offset),new THREE.MeshStandardMaterial({color:'#d75422'}));root.add(mesh);return root;};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const localItem=(object,id)=>{const clone=object.clone(true);clone.position.set(0,0,0);clone.updateMatrixWorld(true);return {id,bounds:jsonBox(box(clone)),position:object.position.toArray()};};
const separated=(a,b,gap=0)=>a.max.x+gap<=b.min.x+1e-6||b.max.x+gap<=a.min.x+1e-6||a.max.y+gap<=b.min.y+1e-6||b.max.y+gap<=a.min.y+1e-6;
function assertNoOverlap(objects,obstacles=[],gap=0){
  for(const [index,object]of objects.entries()){
    const a=box(object);for(const b of obstacles.map(box))assert.ok(separated(a,b,gap),'visual accessory intersects a fixed obstacle');
    for(const other of objects.slice(index+1))assert.ok(separated(a,box(other),gap),'visual accessories overlap');
  }
}

test('actual rotated 54 mm modules separate without changing CAD offsets, scale, controls or materials',()=>{
  const host=groupBox(50,70,20),objects=Array.from({length:4},(_,i)=>{const root=groupBox(54,54,13,[370,-85,6]);root.rotation.z=-Math.PI/4;root.position.set(64+i*36,-9-i*5,0);return root;});
  assert.ok(box(objects[0]).intersectsBox(box(objects[1])),'the fixture must reproduce the original 36 mm pitch collision');
  const button=new THREE.Mesh(new THREE.BoxGeometry(5,4,2),new THREE.MeshStandardMaterial({color:'#2277cc'}));button.position.set(400,-55,15);button.userData.control='push';objects[0].add(button);objects[0].scale.set(1.2,.9,1);
  const before=objects.map(object=>({quaternion:object.quaternion.toArray(),scale:object.scale.toArray(),vertices:[...object.children[0].geometry.attributes.position.array],material:object.children[0].material}));
  const input=objects.map((object,i)=>localItem(object,String(i))),snapshot=structuredClone(input),placements=planVisualAccessoryLayout(input,[jsonBox(box(host))]);
  for(const [i,result]of placements.entries())objects[i].position.fromArray(result.position);
  assertNoOverlap(objects,[host],12);assert.deepEqual(input,snapshot,'the layout function is pure');
  for(const [i,object]of objects.entries()){assert.deepEqual(object.quaternion.toArray(),before[i].quaternion);assert.deepEqual(object.scale.toArray(),before[i].scale);assert.deepEqual([...object.children[0].geometry.attributes.position.array],before[i].vertices);assert.equal(object.children[0].material,before[i].material);}
  assert.equal(button.userData.control,'push');assert.equal(button.material.color.getHexString(),'2277cc');assert.ok(placements.every(result=>result.column<3));
});

test('32 varied full Three assemblies use at most three columns and avoid all fixed host/physical/logical obstacles',()=>{
  const host=groupBox(72,123,22);host.position.set(-31,10,0);
  const physical=groupBox(24,48,8),logical=groupBox(60,38,12);physical.position.set(112,42,0);logical.position.set(240,-65,4);physical.rotation.z=.3;
  const obstacles=[host,physical,logical],fixed=obstacles.map(item=>({position:item.position.toArray(),quaternion:item.quaternion.toArray()}));
  const objects=Array.from({length:32},(_,i)=>{const object=groupBox(22+i%5*11,18+i%3*25,5+i%6,[i*43,-i*15,i%4]);object.rotation.set(i%3*.17,i%2*.28,-Math.PI/4+i%4*.1);object.position.z=i%7;return object;});
  const layouts=planVisualAccessoryLayout(objects.map((item,i)=>localItem(item,`part-${i}`)),obstacles.map(item=>jsonBox(box(item))));
  for(const result of layouts)objects[Number(result.id.slice(5))].position.fromArray(result.position);
  assertNoOverlap(objects,obstacles,12);assert.equal(new Set(layouts.map(item=>item.column)).size,3);assert.equal(new Set(layouts.map(item=>item.row)).size,11);
  for(const [i,item]of obstacles.entries()){assert.deepEqual(item.position.toArray(),fixed[i].position);assert.deepEqual(item.quaternion.toArray(),fixed[i].quaternion);}
  for(const [i,object]of objects.entries())assert.equal(object.position.z,i%7);
});

test('recomputing a final scene is independent of prior partial arrival and removal history',()=>{
  const objects=Array.from({length:8},(_,i)=>{const root=groupBox(16+i*8,22+i*3,8,[i*200,i*-30,0]);root.rotation.z=-Math.PI/4;return root;}),obstacles=[jsonBox(box(groupBox(40,50,20)))];
  const full=objects.map((item,i)=>localItem(item,String(i))),expected=planVisualAccessoryLayout(full,obstacles);
  for(const index of [6,2,7,0,4,1,5,3]){const subset=full.filter(item=>Number(item.id)<=index);for(const step of planVisualAccessoryLayout(subset,obstacles))objects[Number(step.id)].position.fromArray(step.position);}
  assert.deepEqual(planVisualAccessoryLayout(objects.map((item,i)=>localItem(item,String(i))),obstacles),expected);
  assert.deepEqual(planVisualAccessoryLayout([],obstacles),[]);assert.equal(planVisualAccessoryLayout(full.slice(0,1),obstacles)[0].row,0);
});

test('layout validates bounds and has no unbounded scene or column expansion',()=>{
  const good={id:'a',bounds:{min:[-1,-2,0],max:[3,4,5]},position:[0,0,0]};
  for(const args of [[[...Array.from({length:33},(_,i)=>({...good,id:String(i)}))],[]],[[good],Array(34).fill(good.bounds)],[[good],[],{columns:4}],[[good],[],{gapMm:0}],[[{...good,bounds:{min:[0,0,0],max:[NaN,2,2]}}],[]],[[good,good],[]]])assert.throws(()=>planVisualAccessoryLayout(...args));
});

// Exercise the actual scene attachment/cable lifecycle. Only DOM/GPU plumbing
// and image transport are test doubles; geometry and connector math are real.
test('scene ready callbacks reflow deterministically, preserve fixed nodes, rebuild cables and reject stale completions',async()=>{
  const saved=Object.fromEntries(['document','window','ResizeObserver','requestAnimationFrame','fetch'].map(key=>[key,globalThis[key]])),originalAdd=THREE.Group.prototype.add,originalLoad=THREE.TextureLoader.prototype.loadAsync,originalProjection=THREE.PerspectiveCamera.prototype.updateProjectionMatrix;
  const element=()=>({style:{},dataset:{},classList:{toggle(){}},setAttribute(){},removeAttribute(){},addEventListener(){},removeEventListener(){},append(){},replaceChildren(){},getContext(){return {fillRect(){},fillText(){}};},clientWidth:800,clientHeight:600});
  const vertices=(width,height,offset=0)=>{const geometry=new THREE.BoxGeometry(width,height,10).translate(offset,0,0).toNonIndexed(),p=geometry.attributes.position,n=geometry.attributes.normal,result=[];for(let i=0;i<p.count;i++)result.push(p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i));return new Float32Array(result);};
  const binary={host:vertices(50,70),a:vertices(54,54,300),b:vertices(70,24,-250),c:vertices(30,90,80),fixed:vertices(40,40),logical:vertices(20,25),hub:vertices(24,20),child:vertices(28,38),late:vertices(95,95)};
  const loads=new Map(),roots=[];let view,sceneCamera;
  const flush=async()=>{for(let i=0;i<15;i++)await new Promise(resolve=>setImmediate(resolve));};
  const sourceId=url=>new URL(url).pathname.split('/').at(-2).replace('test-layout-','');
  const release=key=>{const next=loads.get(key)?.shift();assert.ok(next,`missing delayed texture ${key}`);next(new THREE.Texture());};
  const definition=(id,mode='visual')=>({id:`test-layout-${id}`,instanceId:id,connector:{type:'HY2.0-4P'},visual:{modelUrl:`./assets/test-layout-${id}/model.json`},wiring:{mode}});
  const current=()=>roots.at(-1);
  const snapshot=()=>Object.fromEntries(current().children.filter(child=>child.name.startsWith('accessory:')).map(child=>[child.name,child.position.toArray()]));
  const inLocalSpace=root=>{const clone=root.clone(true);clone.position.set(0,0,0);clone.quaternion.identity();clone.scale.set(1,1,1);clone.updateMatrixWorld(true);return clone;};
  try{
    globalThis.document={createElement:element,createElementNS(){throw Error('CPU lifecycle fixture has no GPU');}};globalThis.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}};globalThis.ResizeObserver=class{observe(){}disconnect(){}};globalThis.requestAnimationFrame=()=>1;
    globalThis.fetch=async url=>{
      const key=sourceId(url),data=binary[key]||binary.host;
      const metadata={unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'body',role:'shell',byteOffset:0,vertexCount:data.length/6,color:'#bbbbbb'}],derivedParts:[{id:'paper',kind:'label',texture:'paper.png',geometry:{sizeMm:[2,2],centerMm:[0,0,5.01]}},{id:'grove',kind:'connector-visual',connectorType:'HY2.0-4P',housingColor:'#eeeeeb',allowConnections:true,pinOrder:['gnd','vcc','signal1','signal2'],sourceIds:['fixture'],geometry:{centerMm:[0,-15,0]}}]};
      return new Response(new URL(url).pathname.endsWith('model.json')?JSON.stringify(metadata):data.buffer);
    };
    THREE.TextureLoader.prototype.loadAsync=url=>{const key=sourceId(url);if(key==='host')return Promise.resolve(new THREE.Texture());return new Promise(resolve=>{const pending=loads.get(key)||[];pending.push(resolve);loads.set(key,pending);});};
    THREE.PerspectiveCamera.prototype.updateProjectionMatrix=function(){if(this.fov===32)sceneCamera=this;return originalProjection.call(this);};
    THREE.Group.prototype.add=function(...objects){for(const object of objects)if(object.name==='accessory-assembly')roots.push(object);return originalAdd.apply(this,objects);};
    const mount=element();view=createSceneView(mount);view.setProduct({id:'test-layout-host',model:{url:'./assets/test-layout-host/model.json'},runtime:{},controls:[]});await flush();assert.equal(mount.dataset.modelStatus,'ready');
    const defs=[definition('a'),definition('b'),definition('c'),definition('fixed','physical'),definition('logical','logical'),{...definition('hub','physical'),model:{id:'passive-hub-u006'}},{...definition('child','physical'),wiring:{mode:'physical',viaAccessoryId:'hub',portId:'port-2'}}];
    view.setAccessories(defs);await flush();for(const id of ['b','fixed','logical','hub','child'])release(id);await flush();release('a');release('c');await flush();
    const final=snapshot(),first=current(),local=inLocalSpace(first.parent),assembly=local.getObjectByName('accessory-assembly'),visual=['a','b','c'].map(id=>assembly.getObjectByName(`accessory:${id}`)),fixedNodes=['fixed','logical','hub','child'].map(id=>assembly.getObjectByName(`accessory:${id}`)),host=local.getObjectByName('test-layout-host');
    assertNoOverlap(visual,[...fixedNodes,host],12);assert.deepEqual(final['accessory:fixed'],[64+3*36,-9-3*5,0]);assert.deepEqual(final['accessory:logical'],[64+4*36,-9-4*5,0]);assert.deepEqual(final['accessory:hub'],[64,0,0]);assert.deepEqual(final['accessory:child'],[112,0,0]);near(fixedNodes[2].rotation.z,0);near(fixedNodes[3].rotation.z,0);for(const object of visual)near(object.rotation.z,-Math.PI/4);
    assert.ok(sceneCamera);first.parent.updateWorldMatrix(true,true);sceneCamera.updateMatrixWorld();
    first.parent.traverseVisible(object=>{if(!object.isMesh||!object.geometry||object.userData.pickIgnore||object.userData.framingIgnore)return;object.geometry.computeBoundingBox();const b=object.geometry.boundingBox;for(const x of[b.min.x,b.max.x])for(const y of[b.min.y,b.max.y])for(const z of[b.min.z,b.max.z]){const point=new THREE.Vector3(x,y,z).applyMatrix4(object.matrixWorld).project(sceneCamera);assert.ok(Math.abs(point.x)<=1.000001&&Math.abs(point.y)<=1.000001&&point.z>=-1&&point.z<=1,'updated camera must frame the final host/accessory/cable geometry');}});
    const cable=first.getObjectByName('grove-cable-visual-only');assert.ok(cable,'visual planning still uses the existing verified-connector cable rule');
    const selected=first.children.find(object=>object.userData.connection==='grove-visual-only');assert.ok(selected);const actualFrame=connectorFrame({anchor:selected.getObjectByName('grove').getObjectByName('connector:grove:mouth'),normal:new THREE.Vector3(0,0,1)},first.parent);assert.deepEqual(cable.userData.endpoints.to.map(v=>+v.toFixed(6)),actualFrame.position.toArray().map(v=>+v.toFixed(6)));
    view.setAccessories(defs);await flush();for(const id of ['child','logical','c','a','hub','fixed','b']){release(id);await flush();}assert.deepEqual(snapshot(),final);assert.equal(first.parent,null);
    const nested=[definition('logical','logical'),{...definition('fixed','physical'),physicalSupported:true,wiring:{mode:'physical',viaAccessoryId:'child',portId:'port-1'}},{...definition('child','physical'),physicalSupported:true,model:{id:'passive-hub-u006'},wiring:{mode:'physical',viaAccessoryId:'hub',portId:'port-2'}},{...definition('hub','physical'),physicalSupported:true,model:{id:'passive-hub-u006'},wiring:{mode:'physical',interfaceId:'grove'}},definition('a')];
    view.setAccessories(nested);await flush();for(const id of ['child','a','hub','fixed','logical']){release(id);await flush();}
    const nestedFinal=snapshot(),nestedLocal=inLocalSpace(current().parent),nestedAssembly=nestedLocal.getObjectByName('accessory-assembly'),nestedHost=nestedLocal.getObjectByName('test-layout-host'),physical=['hub','child','fixed'].map(id=>nestedAssembly.getObjectByName(`accessory:${id}`));
    const logicalObstacle=nestedAssembly.getObjectByName('accessory:logical');
    assert.deepEqual(nestedFinal['accessory:logical'],[64,-9,0]);
    assertNoOverlap(physical,[nestedHost,logicalObstacle],12);assertNoOverlap([nestedAssembly.getObjectByName('accessory:a')],[nestedHost,logicalObstacle,...physical],12);
    assert.equal(current().children.find(child=>child.name==='accessory:child').userData.connection,'unconnected-preview','a routed child without a verified output connector must not gain a cable');
    view.setAccessories(nested);await flush();for(const id of ['fixed','hub','a','logical','child']){release(id);await flush();}assert.deepEqual(snapshot(),nestedFinal,'nested measured poses must not depend on model arrival order');
    const managed={...definition('a','physical'),physicalSupported:true,assemblyManaged:true,assemblyConnection:{id:'graph-cable',kind:'cable',a:{nodeId:'device:host',portId:'grove'},b:{nodeId:'a',portId:'in'}}};
    view.setAccessories([managed]);await flush();release('a');await flush();assert.equal(current().getObjectByName('grove-cable-visual-only')?.userData.assemblyLinkId,'graph-cable','a complete graph cable with verified endpoints is rendered');
    for(const edge of [null,{...managed.assemblyConnection,b:null},{...managed.assemblyConnection,a:{nodeId:'device:host',portId:'unverified'}},{...managed.assemblyConnection,kind:'direct'}]){
      view.setAccessories([{...managed,assemblyConnection:edge}]);await flush();release('a');await flush();assert.equal(current().getObjectByName('grove-cable-visual-only'),undefined,'loose, absent, unknown or direct graph connections never inherit legacy automatic Grove cables');
    }
    view.setAccessories([]);assert.equal(current().children.length,0);view.setAccessories([definition('late')]);await flush();const removed=current();view.setAccessories([]);release('late');await flush();assert.equal(removed.parent,null);assert.equal(current().children.length,0);
    view.setAccessories([definition('late')]);await flush();const stale=current();view.setProduct({id:'test-layout-host',model:{url:'./assets/test-layout-host/model.json'},runtime:{},controls:[]});release('late');await flush();assert.equal(stale.parent,null);assert.equal(current().children.length,0);
  }finally{view?.dispose();THREE.Group.prototype.add=originalAdd;THREE.TextureLoader.prototype.loadAsync=originalLoad;THREE.PerspectiveCamera.prototype.updateProjectionMatrix=originalProjection;for(const[key,value]of Object.entries(saved))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
});

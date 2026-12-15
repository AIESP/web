import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createProject} from '../web/platform/v3/project.js';
import {applyProjectTargetChanges} from '../web/platform/v3/project-targets.js';
import {readProjectZip} from '../web/platform/v3/project-zip.js';
import {createProjectManual,sanitizeManualVisual,bundleManualThree,decodeManualGeometryArray,PROJECT_MANUAL_LIMITS} from '../web/platform/v3/project-manual.js';

const now='2026-12-12T00:00:00.000Z';
const scene=productId=>({schemaVersion:'1',productId,firmware:null,accessories:[],keyMapping:{},view:{mode:'studio',deviceView:'3d'}});
const catalog={products:[{id:'main-board',name:'Main control',sku:'MAIN',chip:'ESP32-S3',runtime:{board:'stackchan',status:'partial'},controls:[{id:'touch-a',name:'Front touch',type:'button'}]},{id:'wheel-board',name:'Wheel control',sku:'WHEEL',runtime:{board:'core2',status:'partial'}}],accessories:[{id:'sensor',name:'Distance sensor',sku:'SENSOR'}]};
const project=(options={})=>createProject({projectId:'manual-project',name:'Assembly study',scene:scene('main-board'),files:{'main/main.c':'void app_main(void) { puts("HEAD"); }','README.md':'# Assembly notes\n\nAuthored instructions.'},now,...options});
function visual(){
  const root=new THREE.Group();root.name='actual-project';
  const front=new THREE.Mesh(new THREE.BufferGeometry().copy(new THREE.BoxGeometry(80,40,25)),new THREE.MeshStandardMaterial({color:0x16b887}));front.name='front-part';front.position.set(-50,20,0);front.userData={apiKey:'private-visual-value'};
  const wheel=new THREE.Mesh(new THREE.BufferGeometry().copy(new THREE.CylinderGeometry(15,15,10,24)),new THREE.MeshStandardMaterial({color:0x354d41}));wheel.name='wheel-part';wheel.position.set(40,15,0);wheel.rotation.z=Math.PI/2;
  root.add(front,wheel);root.updateMatrixWorld(true);return {scene:root.toJSON(),unit:'mm',note:'Actual project geometry snapshot.'};
}
function compactArray(array,type,itemSize=1){
  const bytesPerElement=type==='Uint16Array'?2:4,bytes=new Uint8Array(array.length*bytesPerElement),view=new DataView(bytes.buffer);
  for(let i=0;i<array.length;i++){if(type==='Float32Array')view.setFloat32(i*4,array[i],true);else if(type==='Uint16Array')view.setUint16(i*2,array[i],true);else view.setUint32(i*4,array[i],true);}
  return {type,count:array.length/itemSize,...(type==='Float32Array'?{itemSize,normalized:false}:{}),arrayBase64:Buffer.from(bytes).toString('base64')};
}
function compactVisual(){
  const result=visual();
  for(const geometry of result.scene.geometries){
    for(const [name,attribute]of Object.entries(geometry.data.attributes))geometry.data.attributes[name]=compactArray(attribute.array,'Float32Array',attribute.itemSize);
    if(geometry.data.index)geometry.data.index=compactArray(geometry.data.index.array,geometry.data.index.type);
  }
  return result;
}

test('manual exports the selected project as a portable read-only HTML snapshot',async()=>{
  const p=project(),before=structuredClone(p),manual=createProjectManual({project:p,catalog,generatedAt:now});
  assert.deepEqual(p,before);assert.equal(manual.blob.type,'text/html;charset=utf-8');assert.equal(await manual.blob.text(),manual.html);
  assert.equal(manual.filename,'Assembly study-说明书.html');assert.equal(manual.summary.controllers,1);assert.equal(manual.summary.sourceFiles,2);assert.equal(manual.summary.interactive3d,false);
  assert.match(manual.html,/Assembly study/);assert.match(manual.html,/Main control/);assert.match(manual.html,/Authored instructions/);assert.match(manual.html,/connect-src &#39;none&#39;|connect-src 'none'/);
  assert.doesNotMatch(manual.html,/window\.espTester|aiespWorkbench|fetch\(/);assert.match(manual.html,/只读说明书/);
});

test('manual keeps per-controller identities, sources, firmware hashes and authored scope roots',()=>{
  let p=project();p=applyProjectTargetChanges(p,[{type:'add',target:{id:'wheels',name:'Wheel target',scene:scene('wheel-board')},firmware:{files:{'main/main.c':'puts("WHEELS");'}}},{type:'setFirmwareRoot',root:'firmware/primary/'}],{now}).project;
  const resource={id:'wheel-app',type:'firmware-file',storage:'local',path:'wheel.bin',sha256:'c'.repeat(64),bytes:4};
  p=applyProjectTargetChanges(p,[{type:'setFirmware',targetId:'wheels',build:{imported:{paths:[resource.id]}},resources:[resource]}],{now}).project;
  const manual=createProjectManual({project:p,catalog,generatedAt:now});
  assert.equal(manual.summary.controllers,2);assert.match(manual.html,/Main control/);assert.match(manual.html,/Wheel control/);assert.match(manual.html,/firmware\/primary\//);assert.match(manual.html,/firmware\/wheels\//);
  assert.match(manual.html,/HEAD/);assert.match(manual.html,/WHEELS/);assert.match(manual.html,/c{64}/);assert.match(manual.html,/wheel\.bin/);assert.doesNotMatch(manual.html,/firmware binary bytes/);
});

test('project labels, source text and model names cannot break out into HTML or scripts',()=>{
  const attack='</script><img src=x onerror=alert(1)><script>';
  const p=project({name:attack,files:{'main/main.c':'const char *s="'+attack+'";'}});
  const manual=createProjectManual({project:p,catalog,visual:{note:attack},generatedAt:now});
  assert.ok(manual.html.includes('&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;'));
  assert.doesNotMatch(manual.html,/<img src=x|<script>alert|<script>const char/);
  const data=manual.html.match(/<script id="manual-data" type="application\/json">([^]*?)<\/script>/)[1];
  assert.equal(JSON.parse(data).visual.note,attack);assert.doesNotMatch(data,/<|>/);
});

test('manual includes declared wiring and truthful applied/draft status without inventing pins',()=>{
  const p=project();p.scene.assembly={schemaVersion:'1',revision:2,appliedRevision:1,devices:[{id:'range1',catalogId:'sensor',parameters:{}}],links:[{id:'wire1',kind:'cable',a:{nodeId:'device:host',portId:'port-a'},b:{nodeId:'range1',portId:'in'}}],positions:{}};
  const manual=createProjectManual({project:p,catalog,generatedAt:now});
  assert.equal(manual.summary.connections,1);assert.equal(manual.summary.manualConnections,1);assert.equal(manual.summary.peripheralRoutes,0);assert.equal(manual.summary.logicalLinks,0);
  assert.match(manual.html,/<div data-stat="manualConnections"><strong>1<\/strong><span>手动绘制连接<\/span>/);assert.match(manual.html,/Distance sensor/);assert.match(manual.html,/device:host/);assert.match(manual.html,/port-a/);assert.match(manual.html,/连接草稿/);assert.match(manual.html,/不推测缺失的针序/);
});

test('single and dual controller manuals do not infer routes or communication from the controller count',()=>{
  const single=project();single.scene.accessories=[{id:'unrouted',catalogId:'sensor',parameters:{}}];
  const dual=applyProjectTargetChanges(single,[{type:'add',target:{id:'wheels',name:'Wheel target',scene:scene('wheel-board')}}],{now}).project;
  for(const [p,count]of [[single,1],[dual,2]]){
    const manual=createProjectManual({project:p,catalog,generatedAt:now});
    assert.equal(manual.summary.controllers,count);assert.equal(manual.summary.manualConnections,0);assert.equal(manual.summary.peripheralRoutes,0);assert.equal(manual.summary.logicalLinks,0);
    for(const kind of ['manualConnections','peripheralRoutes','logicalLinks'])assert.match(manual.html,new RegExp('<div data-stat="'+kind+'"><strong>0</strong>'));
    assert.match(manual.html,/尚未手动绘制电子连线/);assert.doesNotMatch(manual.html,/未保存电子连接图|<span>连接<\/span>/);
  }
});

test('mechanical joints, power rails and mounts never count as electronic routes',()=>{
  const p=project();p.system={plant:{bodies:[{id:'frame',kind:'fixed'},{id:'arm',kind:'dynamic'}],joints:[{id:'hinge',kind:'revolute',parentId:'frame',childId:'arm'}],mounts:[{id:'board',bodyId:'frame',target:{kind:'controller',id:'main-board'}}],powerNetwork:{rails:[{id:'motor-power',voltageV:12}]}}};
  const manual=createProjectManual({project:p,catalog,generatedAt:now});
  assert.equal(manual.summary.manualConnections,0);assert.equal(manual.summary.peripheralRoutes,0);assert.equal(manual.summary.logicalLinks,0);assert.match(manual.html,/hinge/);assert.match(manual.html,/motor-power/);
});

test('configured peripheral routes and explicit controller links are counted separately, including disconnected devices',()=>{
  let p=project();p.system={electronics:{port:'port-a',devices:[{instanceId:'drive',kind:'pca9685',address:64,connected:false}],rs485:[]}};
  p=applyProjectTargetChanges(p,[{type:'add',target:{id:'wheels',name:'Wheel target',scene:scene('wheel-board'),system:{electronics:{rs485:[{instanceId:'drive',kind:'roller485-lite',port:'port-b',address:2,supplyVoltageV:12}]}}}},{type:'setLinks',links:[{id:'control-link',kind:'esp-now-logical',a:'primary',b:'wheels'}]}],{now}).project;
  const manual=createProjectManual({project:p,catalog,generatedAt:now});
  assert.equal(manual.summary.manualConnections,0);assert.equal(manual.summary.peripheralRoutes,2);assert.equal(manual.summary.logicalLinks,1);
  assert.match(manual.html,/<div data-stat="peripheralRoutes"><strong>2<\/strong><span>外设路由<\/span>/);assert.match(manual.html,/<div data-stat="logicalLinks"><strong>1<\/strong><span>主控逻辑链路<\/span>/);
  assert.match(manual.html,/外设路由与供电/);assert.match(manual.html,/断开/);assert.match(manual.html,/port-a · 0x40/);assert.match(manual.html,/port-b · 0x2/);
  const english=createProjectManual({project:p,catalog,generatedAt:now,locale:'en'});
  assert.match(english.html,/<span>drawn connections<\/span>/);assert.match(english.html,/<span>peripheral routes<\/span>/);assert.match(english.html,/<span>controller links<\/span>/);
});

test('the actual Stackoma project reports five peripheral routes and one controller link despite zero drawn connections',async()=>{
  const input=await readFile(new URL('../web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip',import.meta.url));
  const {project:p}=await readProjectZip(new Blob([input]));
  const manual=createProjectManual({project:p,generatedAt:now});
  assert.equal(manual.summary.controllers,2);assert.equal(manual.summary.manualConnections,0);assert.equal(manual.summary.peripheralRoutes,5);assert.equal(manual.summary.logicalLinks,1);
  assert.match(manual.html,/<div data-stat="manualConnections"><strong>0<\/strong><span>手动绘制连接<\/span>/);assert.match(manual.html,/<div data-stat="peripheralRoutes"><strong>5<\/strong><span>外设路由<\/span>/);assert.match(manual.html,/<div data-stat="logicalLinks"><strong>1<\/strong><span>主控逻辑链路<\/span>/);
  assert.match(manual.html,/外设路由与供电/);assert.match(manual.html,/esp-now-logical/);assert.doesNotMatch(manual.html,/未保存电子连接图/);
});

test('mechanics-only projects do not invent a controller and nested battery pack values are preserved',()=>{
  const empty=createProject({projectId:'mechanics-only',name:'Mechanical study',scene:null,now});
  assert.equal(createProjectManual({project:empty,generatedAt:now}).summary.controllers,0);
  const p=project();p.system={electronics:{devices:[],rs485:[{instanceId:'motor',kind:'roller485-lite',port:'port-a',address:4,supplyVoltageV:12}]},plant:{bodies:[],powerNetwork:{packs:[{id:'pack-a',battery:{nominalVoltageV:7.4,capacityAh:2.5,source:{kind:'estimate'}}}],rails:[]}}};
  const manual=createProjectManual({project:p,catalog,generatedAt:now});assert.match(manual.html,/7\.4 V/);assert.match(manual.html,/2\.5 Ah/);assert.match(manual.html,/12 V/);assert.match(manual.html,/port-a · 0x4/);
});

test('visual snapshot preserves real geometry while stripping userData, invisible objects and network images',()=>{
  const v=visual();v.scene.object.userData={token:'private-root-value'};
  v.scene.object.children.push({uuid:'hidden',type:'Mesh',visible:false,userData:{secret:'private-hidden-value'},geometry:'missing',material:'missing'});
  const material=v.scene.materials[0];material.map='remote-texture';v.scene.textures=[{uuid:'remote-texture',image:'remote-image'}];v.scene.images=[{uuid:'remote-image',url:'https://private.invalid/image.png?token=value'}];
  const safe=sanitizeManualVisual(v),serialized=JSON.stringify(safe);
  assert.equal(safe.meshCount,2);assert.ok(safe.vertexCount>20);assert.equal(safe.omittedImages,1);assert.equal(safe.scene.textures.length,0);assert.equal(safe.scene.materials[0].map,undefined);
  assert.doesNotMatch(serialized,/private-|userData|https:/);assert.equal(safe.scene.object.name,'actual-project');
});

test('visual sanitizer rejects malformed geometry, custom shaders and partial missing objects',()=>{
  const malformed=visual();malformed.scene.geometries[0].data.attributes.position.array[0]=NaN;
  assert.throws(()=>sanitizeManualVisual(malformed),{code:'MANUAL_VISUAL_INVALID'});
  const shader=visual();shader.scene.materials[0].type='ShaderMaterial';assert.throws(()=>sanitizeManualVisual(shader),{code:'MANUAL_VISUAL_INVALID'});
  const missing=visual();missing.scene.geometries.pop();assert.throws(()=>sanitizeManualVisual(missing),{code:'MANUAL_VISUAL_INVALID'});
  const fallback=createProjectManual({project:project(),catalog,visual:shader,generatedAt:now});assert.equal(fallback.summary.interactive3d,false);assert.equal(fallback.summary.visualFallback,'MANUAL_VISUAL_INVALID');assert.match(fallback.html,/已保留项目资料/);
  assert.throws(()=>createProjectManual({project:project(),generatedAt:'not-a-date'}),{code:'MANUAL_DATE_INVALID'});
});

test('safe local raster images and exact DataTexture pixel arrays remain embedded offline',()=>{
  const v=visual(),texture=new THREE.DataTexture(new Uint8Array([20,40,60,255]),1,1);texture.needsUpdate=true;
  v.scene.materials[0].map=texture.uuid;v.scene.textures=[texture.toJSON()];v.scene.images=[{uuid:texture.source.uuid,url:{data:[20,40,60,255],width:1,height:1,type:'Uint8Array'}}];
  const safe=sanitizeManualVisual(v);assert.equal(safe.scene.textures.length,1);assert.equal(safe.scene.images[0].url.data[0],20);
  assert.equal(sanitizeManualVisual({imageDataUrl:'data:image/svg+xml;base64,PHN2Zz4='}).imageDataUrl,null);
});

test('the locally split Three runtime is rebundled without relative or remote module imports',()=>{
  assert.equal(bundleManualThree('import {x} from "./three.core.min.js";'),null);
  const bundled=bundleManualThree('import {x} from "./three.core.min.js";export {x} from "./three.core.min.js";','export const x=1;');
  assert.ok(bundled.startsWith('data:application/javascript;base64,'));const module=atob(bundled.split(',')[1]);assert.doesNotMatch(module,/\.\/three/);assert.equal((module.match(/data:application\/javascript;base64,/g)||[]).length,2);
  assert.throws(()=>bundleManualThree('import x from "https://example.invalid/a.js"'),{code:'MANUAL_RUNTIME_INVALID'});
  const manual=createProjectManual({project:project(),catalog,visual:visual(),threeModuleSource:'export const test=1;',generatedAt:now});assert.equal(manual.summary.interactive3d,true);
});

test('only the selected project document is exported, with no workspace checkpoints or model-service connection data',()=>{
  const p=project();p.workspace={layout:{documentName:'private-layout-marker'}};p.checkpoints=[{taskId:'old-call',projectId:p.projectId,revision:0,epoch:0,state:{reply:'private-agent-log-marker'}}];
  const manual=createProjectManual({project:p,catalog,generatedAt:now});assert.doesNotMatch(manual.html,/private-layout-marker|private-agent-log-marker|old-call/);
  const invalid=structuredClone(p);invalid.workspace.apiKey='must-not-export';assert.throws(()=>createProjectManual({project:invalid,catalog}),{code:'FORBIDDEN_DATA'});
});

test('compact attributes preserve exact little-endian Float32 values and typed index widths',()=>{
  const values=[1.5,-0,Math.fround(.1),Math.fround(3e38)],entry=compactArray(values,'Float32Array',2),decoded=decodeManualGeometryArray(entry);
  assert.ok(decoded instanceof Float32Array);assert.deepEqual([...decoded],values);assert.equal(Object.is(decoded[1],-0),true);
  const u16=decodeManualGeometryArray(compactArray([0,65535],'Uint16Array'),{index:true}),u32=decodeManualGeometryArray(compactArray([1,1000000],'Uint32Array'),{index:true});
  assert.ok(u16 instanceof Uint16Array);assert.ok(u32 instanceof Uint32Array);assert.deepEqual([...u16],[0,65535]);assert.deepEqual([...u32],[1,1000000]);
});

test('compact geometry is validated without JSON number inflation and ObjectLoader restores its exact mesh',()=>{
  const input=compactVisual(),safe=sanitizeManualVisual(input),expanded=structuredClone(safe.scene);
  assert.equal(safe.meshCount,2);assert.ok(safe.geometryBytes>0);assert.ok(safe.triangleCount>0);assert.doesNotMatch(JSON.stringify(safe.scene),/"array":/u);
  for(const geometry of expanded.geometries){
    for(const attribute of Object.values(geometry.data.attributes)){attribute.array=decodeManualGeometryArray(attribute);delete attribute.arrayBase64;delete attribute.count;}
    if(geometry.data.index){geometry.data.index.array=decodeManualGeometryArray(geometry.data.index,{index:true});delete geometry.data.index.arrayBase64;delete geometry.data.index.count;}
  }
  const actual=new THREE.ObjectLoader().parse(expanded),original=new THREE.ObjectLoader().parse(visual().scene);
  assert.deepEqual([...actual.children[1].geometry.attributes.position.array],[...original.children[1].geometry.attributes.position.array]);
  assert.deepEqual([...actual.children[1].geometry.index.array],[...original.children[1].geometry.index.array]);
  assert.deepEqual(actual.children[1].position.toArray(),original.children[1].position.toArray());
  const manual=createProjectManual({project:project(),catalog,visual:input,threeModuleSource:'export const x=1;',generatedAt:now});assert.equal(manual.summary.interactive3d,true);assert.ok(manual.html.includes('arrayBase64'));
});

test('compact arrays reject malformed encoding, forged counts, unknown types, mixed payloads and nonfinite values',()=>{
  const valid=compactArray([1,2,3],'Float32Array',3);
  for(const entry of [{...valid,array:[1,2,3]},{...valid,count:2},{...valid,count:.5},{...valid,type:'Float64Array'},{...valid,normalized:true},{...valid,arrayBase64:'!'.repeat(valid.arrayBase64.length)},{...valid,arrayBase64:valid.arrayBase64+'='},compactArray([Infinity],'Float32Array'),compactArray([NaN],'Float32Array')])assert.throws(()=>decodeManualGeometryArray(entry),{code:'MANUAL_VISUAL_INVALID'});
  assert.throws(()=>decodeManualGeometryArray({...valid,count:PROJECT_MANUAL_LIMITS.geometryBytes}),{code:'MANUAL_VISUAL_LIMIT'});
  const badIndex=compactVisual();badIndex.scene.geometries[0].data.index=compactArray([0,1,9999],'Uint32Array');assert.throws(()=>sanitizeManualVisual(badIndex),{code:'MANUAL_VISUAL_INVALID'});
});

test('normal numeric arrays and compact buffers can coexist with the same aggregate budgets',()=>{
  const mixed=compactVisual(),normal=visual();mixed.scene.geometries[0]=normal.scene.geometries[0];mixed.scene.object.children[0].geometry=normal.scene.object.children[0].geometry;
  const safe=sanitizeManualVisual(mixed);assert.ok(safe.scene.geometries[0].data.attributes.position.array);assert.ok(safe.scene.geometries[1].data.attributes.position.arrayBase64);assert.equal(safe.meshCount,2);
  const mismatch=compactVisual();mismatch.scene.geometries[0].data.attributes.normal=compactArray([0,1,0],'Float32Array',3);assert.throws(()=>sanitizeManualVisual(mismatch),{code:'MANUAL_VISUAL_INVALID'});
});

test('case manual shows local dimensions and distinguishes curved parts from verified manufacturing data',async()=>{
  const p=project({models:[{id:'body',name:'Housing',scale:[2,2,2],parts:[
    {id:'loop',shape:'ring',sizeM:[.016,.016,.005],wallM:.002,startDeg:32,sweepDeg:86,edgeRadiusM:.00045},
    {id:'lug',shape:'roundedBox',sizeM:[.01,.005,.004],radiusM:.001},
  ]}]});
  for(const locale of ['en','zh-CN']){
    const file=createProjectManual({project:p,catalog,locale,generatedAt:now});
    const html=await file.blob.text();
    assert.match(html,/Ø16 mm/);assert.match(html,/12 mm/);assert.match(html,/32°/);assert.match(html,/86°/);
    assert.match(html,locale==='en'?/Wall 2 mm/:/壁厚 2 mm/);
    assert.match(html,/R0.45 mm/);assert.match(html,/10 × 5 × 4 mm/);assert.match(html,/R1 mm/);
    assert.match(html,locale==='en'?/printability are unverified/:/未验证装配间隙/);
  }
});

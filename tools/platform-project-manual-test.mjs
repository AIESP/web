import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createProject} from '../web/platform/v3/project.js';
import {applyProjectTargetChanges} from '../web/platform/v3/project-targets.js';
import {createProjectManual,sanitizeManualVisual,bundleManualThree} from '../web/platform/v3/project-manual.js';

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
  assert.equal(manual.summary.connections,1);assert.match(manual.html,/Distance sensor/);assert.match(manual.html,/device:host/);assert.match(manual.html,/port-a/);assert.match(manual.html,/连接草稿/);assert.match(manual.html,/不推测缺失的针序/);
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

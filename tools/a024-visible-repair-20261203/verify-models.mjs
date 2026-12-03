#!/usr/bin/env node
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import * as THREE from '../../web/platform/vendor/three.module.min.js';
import {createIllustrativeAccessory} from '../../web/platform/accessory-view.js';
import {assemblyContext} from '../../web/platform/assembly.js';
import {assemblyDisplayPorts} from '../../web/platform/assembly-picker.js';
import {planVisiblePortCamera,frameAssembly} from '../../web/platform/viewer-camera.js';
import {visibleRaycastMaterial} from '../../web/platform/scene-interaction.js';
import {modelPortViewAnchor} from '../../web/platform/model-port-anchors.js';
const [beforeArg,outArg]=process.argv.slice(2);assert(beforeArg&&outArg,'Require readonly before asset root and output');
const platform=new URL('../../web/platform/',import.meta.url),hash=b=>createHash('sha256').update(b).digest('hex'),json=p=>JSON.parse(readFileSync(new URL(p,platform))),cat={products:json('catalog/products.json').items,accessories:json('catalog/accessories.json').items},connections=json('catalog/accessory-connections.json');
const ids=['m5stack-psu-us-a024-b','m5stack-psu-eu-a024-c','m5stack-psu-uk-a024-d'],nativeFetch=globalThis.fetch,nativeLoad=THREE.TextureLoader.prototype.loadAsync,reads=new Map();let phase='after';
function body(url){const u=new URL(url);const suffix=u.pathname.split('/platform/assets/')[1];assert(suffix&&!suffix.includes('..'));const f=phase==='before'?`${beforeArg}/${suffix}`:fileURLToPath(new URL('assets/'+suffix,platform));const b=readFileSync(f);reads.set(f,{sha256:hash(b),bytes:b.length});return b;}
globalThis.fetch=async url=>new Response(body(url));THREE.TextureLoader.prototype.loadAsync=async url=>{const b=body(url),r=spawnSync(process.env.PYTHON||'python3',['-B','-c','import sys,struct,io;from PIL import Image;im=Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGBA");sys.stdout.buffer.write(struct.pack("<II",*im.size)+im.tobytes())'],{input:b,maxBuffer:32*1024*1024});assert.equal(r.status,0,r.stderr.toString());const t=new THREE.Texture();t.image={width:r.stdout.readUInt32LE(0),height:r.stdout.readUInt32LE(4),data:new Uint8Array(r.stdout.subarray(8))};return t;};
const negative=[],results=[];
try{
 phase='before';for(const id of ids){const m=createIllustrativeAccessory({id,visual:{modelUrl:`./assets/${id}/model.json`}});try{await assert.rejects(m.ready,/Uncalibrated models require an isolated appearance preview/);negative.push({id,defaultFactoryRejected:true,oldModelSha256:hash(readFileSync(`${beforeArg}/${id}/model.json`))});}finally{m.dispose();}}
 phase='after';for(const id of ids){
 const definition=cat.accessories.find(x=>x.id===id),scene={productId:'m5stack-k151',accessories:[],assembly:{schemaVersion:'1',revision:0,devices:[{id:'subject',catalogId:id,parameters:{}}],links:[]}},ctx=assemblyContext(scene,cat,connections),node=ctx.nodes.get('subject'),ports=assemblyDisplayPorts(node);assert.deepEqual(ports.map(p=>p.id).sort(),['dc-end','regional-ac']);assert(node.ports.some(p=>p.id==='in'&&p.legacyUnmapped));const models=[],root=new THREE.Group(),checks=[];
 try{
 for(let i=0;i<2;i++){const m=createIllustrativeAccessory({...definition,instanceId:`${id}:${i}`,modelPorts:ports},i);await m.ready;m.group.position.x+=i*320;root.add(m.group);models.push(m);assert.equal(Object.keys(m.connectors).length,0);assert.equal(m.buttons.length,0);assert(m.group.userData.modelEstimate?.text);assert.equal(m.group.getObjectByName('connector:in:mouth'),undefined);}
 const original=models.map(m=>({position:m.group.position.toArray(),rotation:m.group.quaternion.toArray()}));
 for(const state of ['assembled','rigid-rotation','inspection-half','inspection-full','reset'])for(let i=0;i<2;i++){
  for(const [j,m]of models.entries()){m.group.userData.inspection.setProgress(state==='inspection-half'?.5:state==='inspection-full'?1:0);m.group.quaternion.fromArray(original[j].rotation);if(state==='rigid-rotation'&&i===j)m.group.rotation.set(.42,-.71,1.12);}
  for(const port of ports)for(const aspect of[.46,1,2.2])for(const fill of[.86,.92]){
   root.quaternion.identity();root.updateMatrixWorld(true);const anchor=modelPortViewAnchor(models[i].group,port.id);assert(anchor);const target=anchor.parent,p=anchor.getWorldPosition(new THREE.Vector3()),n=new THREE.Vector3(...anchor.userData.normal).transformDirection(target.matrixWorld),samples=anchor.userData.mouthViewSamplesMm.map(s=>new THREE.Vector3(...s).applyMatrix4(target.matrixWorld).toArray()),expected=new THREE.Vector3(...anchor.position.toArray()).applyMatrix4(target.matrixWorld);assert(expected.distanceTo(p)<1e-8);
   const planned=planVisiblePortCamera(root,p.toArray(),n.toArray(),{samples,target,aspect,fill});root.quaternion.copy(planned.orientation);root.updateMatrixWorld(true);const camera=new THREE.PerspectiveCamera(32,aspect,2,3000);frameAssembly(camera,root,{fill});const meshes=[];root.traverseVisible(o=>{if(o.isMesh&&!o.userData.pickIgnore&&!o.userData.framingIgnore)meshes.push(o);});let visible=0,inViewport=0,ownTargetHits=0;const blockers=[];
   for(const s of samples){const q=new THREE.Vector3(...s).applyMatrix4(root.matrixWorld),ndc=q.clone().project(camera),delta=q.clone().sub(camera.position),distance=delta.length();if(Math.abs(ndc.x)<=1+1e-7&&Math.abs(ndc.y)<=1+1e-7&&ndc.z>=-1&&ndc.z<=1)inViewport++;const hit=new THREE.Raycaster(camera.position,delta.normalize(),0,distance-.001).intersectObjects(meshes,false).find(visibleRaycastMaterial);let own=false;for(let o=hit?.object;o;o=o.parent)if(o===target)own=true;if(!hit||own){visible++;if(own)ownTargetHits++;}else blockers.push({part:hit.object.name,remainingMm:distance-hit.distance});}
   checks.push({instance:i,state,port:port.id,sourceAnchor:port.modelAnchorId,carrier:target.name,aspect,fill,plannerClear:planned.clear,visible,inViewport,total:samples.length,ownTargetHits,blockers});
  }
 }
 for(const [i,m]of models.entries()){m.group.userData.inspection.setProgress(0);m.group.quaternion.fromArray(original[i].rotation);}root.quaternion.identity();root.updateMatrixWorld(true);for(const [i,m]of models.entries()){assert.deepEqual(m.group.position.toArray(),original[i].position);assert.deepEqual(m.group.quaternion.toArray(),original[i].rotation);assert.equal(m.group.userData.inspection.progress,0);}
 const falseClear=checks.filter(c=>c.plannerClear&&c.visible<c.total),offscreen=checks.filter(c=>c.inViewport<c.total),blocked=checks.filter(c=>!c.plannerClear);assert.equal(falseClear.length,0);assert.equal(offscreen.length,0);const meta=json(`assets/${id}/model.json`);results.push({id,modelSha256:hash(readFileSync(new URL(`assets/${id}/model.json`,platform))),geometrySha256:hash(readFileSync(new URL(`assets/${id}/${meta.binary}`,platform))),normalFactoryAccepted:true,inUnmapped:true,physicalSockets:0,notice:models[0].group.userData.modelEstimate,readonlyPorts:ports,checks,falseClear:0,offscreen:0,trueBlockedViews:blocked.length,resetExact:true});
 }finally{for(const m of models)m.dispose();}
 }
 const report={status:'PASS',factorySha256:hash(readFileSync(new URL('manufacturer-model.js',platform))),beforeNegative:negative,results,inputReads:[...reads].map(([path,r])=>({path,...r})),scope:'Actual current source factory and graph display identities; two instances/five states/six perspective views per observer. Observer normal is an estimated viewing direction, not electrical insertion or manufacturing calibration. True blocked views are retained, no per-SKU camera.'};writeFileSync(outArg,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:'PASS',products:results.length,views:results.reduce((n,r)=>n+r.checks.length,0),trueBlocked:results.map(r=>({id:r.id,views:r.trueBlockedViews})),oldRejects:negative.length,physicalSockets:0}));
}finally{globalThis.fetch=nativeFetch;THREE.TextureLoader.prototype.loadAsync=nativeLoad;}

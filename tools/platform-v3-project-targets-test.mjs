import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,createProjectController,applyProjectChanges,validateProject,forkProjectDocument} from '../web/platform/v3/project.js';
import {applyProjectTargetChanges,resolveProjectTarget,projectTargetContext,assertProjectTargetContext,projectTargetStorageIdentity,listProjectTargets,projectFirmwareResourceId} from '../web/platform/v3/project-targets.js';
import {createProjectStore,hashProjectBytes} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {buildProjectShare,readProjectShare} from '../web/platform/v3/project-sharing.js';

const t0='2026-12-11T00:00:00.000Z',t1='2026-12-11T00:00:01.000Z';
const scene=productId=>({schemaVersion:'1',productId,firmware:null,accessories:[],keyMapping:{},view:{mode:'studio',deviceView:'3d'}});
let sequence=0;
const single=()=>createProject({projectId:`target-fixture-${++sequence}`,name:'Multi controller test',scene:scene('board-a'),files:{'main/main.c':'primary source'},now:t0});
const apply=(p,operations,options={})=>applyProjectTargetChanges(p,operations,{now:t1,...options}).project;
const add=(id='chassis',firmwareScopeId)=>({type:'add',target:{id,name:id,scene:scene('board-b'),...(firmwareScopeId?{firmwareScopeId}:{})},...(firmwareScopeId?{}:{firmware:{files:{'main/main.c':`${id} source`}}})});

test('old projects stay single-target and adding a separate target never moves or copies primary source',()=>{
  const p=single(),before=structuredClone(p),multi=apply(p,[add()]);
  assert.equal(p.controllers,undefined);assert.deepEqual(p,before);assert.equal(listProjectTargets(p).length,1);
  assert.deepEqual(resolveProjectTarget(multi).files,p.files);assert.equal(multi.files['main/main.c'],'primary source');
  assert.deepEqual(resolveProjectTarget(multi,'chassis').files,{'main/main.c':'chassis source'});assert.equal(multi.controllers.firmwareScopes[0].root,'');
  assert.equal(projectTargetStorageIdentity(multi),'target-fixture-'+sequence);assert.equal(projectTargetStorageIdentity(multi,'primary',{legacyPrimary:true}),null);
  assert.equal(projectTargetStorageIdentity(multi,'chassis'),`${p.projectId}/controller/chassis`);
});

test('explicit separate directories produce parallel firmware roots and preserve relative build sources',()=>{
  const p=apply(single(),[add(),{type:'setFirmwareRoot',root:'firmware/primary/'}]);
  assert.deepEqual(Object.keys(p.files).sort(),['firmware/chassis/main/main.c','firmware/primary/main/main.c']);
  assert.deepEqual(resolveProjectTarget(p).files,{'main/main.c':'primary source'});
  const restored=apply(p,[{type:'setFirmwareRoot',root:''}]);assert.equal(restored.files['main/main.c'],'primary source');assert.equal(restored.files['firmware/chassis/main/main.c'],'chassis source');
});

test('separate target source and epochs are independent; explicitly shared firmware invalidates all its consumers',()=>{
  let p=apply(single(),[add()]);const primary=projectTargetContext(p),secondary=projectTargetContext(p,'chassis');
  p=apply(p,[{type:'writeFile',targetId:'chassis',path:'main/main.c',content:'updated',expectedContent:'chassis source'}]);
  assert.deepEqual(projectTargetContext(p),primary);assert.throws(()=>assertProjectTargetContext(p,secondary),{code:'STALE_TARGET_CONTEXT'});
  const controller=createProjectController(p,{now:t1}),stillPrimary=controller.getTargetContext();controller.beginTargetEpoch('chassis');assert.deepEqual(controller.getTargetContext(),stillPrimary);
  controller.beginEpoch();assert.equal(controller.getTargetContext('chassis').epoch,1);assert.equal(controller.getTargetContext('chassis').generation,secondary.generation);
  p=apply(controller.get(),[add('peer','primary')]);const peer=projectTargetContext(p,'peer');
  p=apply(p,[{type:'writeFile',path:'main/main.c',content:'shared update'}]);assert.equal(resolveProjectTarget(p,'peer').files['main/main.c'],'shared update');
  assert.throws(()=>assertProjectTargetContext(p,peer),{code:'STALE_TARGET_CONTEXT'});
});

test('links and controller removal are atomic; source is retained unless an unused scope is explicitly removed',()=>{
  const p=apply(single(),[add(),{type:'setLinks',links:[{id:'radio',kind:'esp-now-logical',a:'primary',b:'chassis'}]}]);
  assert.throws(()=>apply(p,[add('third'),{type:'setLinks',links:[...p.controllers.links,{id:'bad',kind:'esp-now-logical',a:'primary',b:'third'}]}]),{code:'INVALID_PROJECT_TARGETS'});
  assert.equal(p.controllers.targets.length,2);const retained=apply(p,[{type:'remove',targetId:'chassis'}]);assert.deepEqual(retained.controllers.links,[]);assert.equal(retained.files['firmware/chassis/main/main.c'],'chassis source');
  const shared=apply(p,[add('peer','chassis')]);assert.throws(()=>apply(shared,[{type:'remove',targetId:'chassis',removeFirmware:true}]),{code:'FIRMWARE_SCOPE_IN_USE'});
  const removed=apply(p,[{type:'remove',targetId:'chassis',removeFirmware:true}]);assert.equal(removed.files['firmware/chassis/main/main.c'],undefined);
  assert.throws(()=>apply(p,[{type:'remove',targetId:'primary'}]),{code:'PRIMARY_TARGET_REQUIRED'});
});

test('source path collisions, traversal, asset collisions and invalid secondary scenes cannot partially apply',()=>{
  const p=single();p.files['firmware/chassis/main/main.c']='existing unscoped work';
  assert.throws(()=>apply(p,[add()]),{code:'FIRMWARE_SCOPE_CONFLICT'});
  const m=apply(single(),[add()]);
  for(const path of ['../other.c','/absolute.c','main/../../escape'])assert.throws(()=>apply(m,[{type:'writeFile',targetId:'chassis',path,content:'bad'}]),{code:'INVALID_FILE_PATH'});
  assert.throws(()=>apply(m,[{type:'writeFile',path:'firmware/chassis/main/main.c',content:'cross scope'}]),{code:'FIRMWARE_SCOPE_ESCAPE'});
  assert.throws(()=>apply(m,[{type:'configure',targetId:'chassis',scene:scene('invalid')}],{validateScene:value=>value.productId!=='invalid'}),{code:'INVALID_SCENE'});
  assert.equal(projectFirmwareResourceId('primary','firmware-build-app'),'firmware-build-app');assert.equal(projectFirmwareResourceId('chassis','firmware-build-app'),'fw:chassis:firmware-build-app');
});

test('storage protects independent target versions and a target projection cannot replace a complete project',async()=>{
  const store=createProjectStore({name:`target-storage-${++sequence}`,indexedDB:null});let p=apply(single(),[add()]);
  try {
    await store.save(p);const bad=structuredClone(p);bad.revision++;bad.controllers.targets[1].scene=scene('other');
    await assert.rejects(store.save(bad),{code:'TARGET_REVISION_REQUIRED'});
    const projection=structuredClone(p);delete projection.controllers;projection.revision++;
    await assert.rejects(store.save(projection),{code:'PROJECT_CONTROLLER_ROLLBACK'});
    p=applyProjectChanges(p,[{type:'writeFile',path:'firmware/chassis/main/main.c',content:'root editor update'}],{now:t1}).project;
    assert.equal(resolveProjectTarget(p,'chassis').firmware.revision,1);assert.equal(resolveProjectTarget(p).firmware.revision,0);await store.save(p);
    const c=createProjectController(p,{now:t1});c.beginTargetEpoch('chassis');await store.save(c.get());c.activate(c.get());await store.save(c.get());
    assert.equal((await store.load(p.projectId)).controllers.generation,1);
  } finally {store.close();}
});

test('the ordinary project ZIP keeps both source trees and scoped assets, and forks rebind target checkpoints',async()=>{
  const store=createProjectStore({name:`target-zip-${++sequence}`,indexedDB:null});
  try {
    const asset=await store.putAsset('firmware bytes'),resource={id:'fw:chassis:app',type:'firmware-file',group:'import',storage:'local',path:'app.bin',sha256:asset.sha256,bytes:asset.bytes};
    const p=apply(single(),[add(),{type:'setFirmwareRoot',root:'firmware/primary/'},{type:'setFirmware',targetId:'chassis',build:{selection:{type:'import'},imported:{paths:[resource.id]}},resources:[resource]},{type:'checkpoint',targetId:'chassis',checkpoint:{taskId:'task',state:{step:'ready'}}}]);
    await store.save(p);const decoded=await readProjectZip(await createProjectZip(p,{getAsset:hash=>store.getAsset(hash)}));assert.deepEqual(decoded.project,p);assert.equal(decoded.assets.length,1);
    const fork=forkProjectDocument(p,{projectId:'forked-target-project',now:t1});assert.equal(fork.checkpoints[0].target.projectId,fork.projectId);validateProject(fork);
    assert.notEqual(projectTargetStorageIdentity(p,'chassis'),projectTargetStorageIdentity(fork,'chassis'));
  } finally {store.close();}
});

test('the first scoped edit promotes legacy versions without accepting a stale primary source context',()=>{
  const p=single(),before=projectTargetContext(p),changed=apply(p,[{type:'writeFile',path:'main/main.c',content:'first scoped edit'}]);
  assert.equal(projectTargetContext(changed).firmwareRevision,before.firmwareRevision+1);assert.throws(()=>assertProjectTargetContext(changed,before),{code:'STALE_TARGET_CONTEXT'});
  const malformed=structuredClone(changed.controllers);malformed.targets={};assert.throws(()=>applyProjectChanges(changed,[{type:'set',field:'controllers',value:malformed}]),{code:'INVALID_PROJECT_TARGETS'});
});

test('a complete target ZIP import is atomic on quota failure and preserves all scoped original assets on success',async()=>{
  const source=createProjectStore({name:`target-original-${++sequence}`,indexedDB:null}),small=createProjectStore({name:`target-small-${++sequence}`,indexedDB:null,quotaBytes:1}),restored=createProjectStore({name:`target-restored-${++sequence}`,indexedDB:null});
  try {
    const bytes=new Uint8Array([1,2,3]),asset=await source.putAsset(bytes),resource={id:projectFirmwareResourceId('chassis','app'),type:'firmware-file',storage:'local',sha256:asset.sha256,bytes:asset.bytes};
    const p=apply(single(),[add(),{type:'setFirmware',targetId:'chassis',build:{imported:{paths:[resource.id]}},resources:[resource]}]);
    await source.save(p);const decoded=await readProjectZip(await createProjectZip(p,{getAsset:hash=>source.getAsset(hash)}));
    await assert.rejects(small.importArchive(decoded.project,decoded.assets),{code:'STORAGE_QUOTA'});assert.equal(await small.load(p.projectId),null);assert.equal(await small.getAsset(asset.sha256),null);
    await restored.importArchive(decoded.project,decoded.assets);assert.deepEqual(await restored.getAsset(asset.sha256),bytes);assert.deepEqual(await restored.load(p.projectId),p);
  } finally {source.close();small.close();restored.close();}
});

test('public shares include secondary scenes and explicit links, omit local source/build data, and reject local selections',()=>{
  let p=single();p.scene.firmware={url:'https://example.com/primary.bin',sha256:'a'.repeat(64)};
  p=apply(p,[{type:'add',target:{id:'chassis',name:'Chassis',scene:{...scene('board-b'),firmware:{url:'https://example.com/chassis.bin',sha256:'b'.repeat(64)}}}},{type:'setLinks',links:[{id:'radio',kind:'esp-now-logical',a:'primary',b:'chassis'}]}]);
  const base='https://example.com/web/platform/',shared=readProjectShare(new URLSearchParams(new URL(buildProjectShare(p,base)).hash.slice(1)).get('project'),base);
  assert.notEqual(shared.projectId,p.projectId);assert.deepEqual(shared.controllers.links,p.controllers.links);assert.deepEqual(shared.files,{});assert.equal(resolveProjectTarget(shared,'chassis').scene.firmware.url,'https://example.com/chassis.bin');
  const local=apply(p,[{type:'setFirmware',targetId:'chassis',build:{selection:{type:'build'},lastBuild:{paths:['local-image']}},resources:[]}]);
  assert.throws(()=>buildProjectShare(local,base),{code:'LOCAL_FIRMWARE'});
  const privateScene=structuredClone(p);privateScene.controllers.targets[1].scene.firmware.url='https://example.com/chassis.bin?token=private';assert.throws(()=>buildProjectShare(privateScene,base),{code:'FORBIDDEN_DATA'});
});

test('unused source workspaces need explicit removal and independent asset resource IDs cannot collide',()=>{
  let p=apply(single(),[add()]);p=apply(p,[{type:'remove',targetId:'chassis'}]);
  p=apply(p,[{type:'removeFirmwareScope',scopeId:'chassis'}]);assert.equal(p.files['firmware/chassis/main/main.c'],undefined);assert.equal(p.controllers.firmwareScopes.length,1);
  const a=apply(single(),[add()]),asset={id:'same',type:'firmware-file',storage:'local',sha256:'a'.repeat(64),bytes:3};
  assert.throws(()=>apply(a,[{type:'setFirmware',build:{},resources:[asset]},{type:'setFirmware',targetId:'chassis',build:{},resources:[asset]}]),{code:'INVALID_RESOURCE'});
  for(const links of [[{id:'self',kind:'esp-now-logical',a:'primary',b:'primary'}],[{id:'bad',kind:'tcp',a:'primary',b:'chassis'}],[{id:'absent',kind:'esp-now-logical',a:'primary',b:'missing'}]])assert.throws(()=>apply(a,[{type:'setLinks',links}]),{code:'INVALID_PROJECT_TARGETS'});
});

test('mesh and parametric models share IDs while imported GLB originals must exist and remain bounded local assets',()=>{
  const resource={id:'mesh-original',type:'model-mesh',storage:'local',sha256:'a'.repeat(64),bytes:100,mime:'model/gltf-binary'},mesh={kind:'imported-mesh',id:'mesh',name:'Imported',assetId:resource.id,nodes:[{id:'root',name:'Root',mesh:true}],source:{name:'part.glb',format:'glb2',axis:'y-up',unit:'m'}};
  const p=single();p.resources=[resource];p.models=[mesh];validateProject(p);
  for(const change of [{resources:[]},{resources:[{...resource,mime:'image/svg+xml'}]},{resources:[{...resource,bytes:65*1024*1024}]}])assert.throws(()=>validateProject({...p,...change}),{code:'INVALID_RESOURCE'});
  assert.throws(()=>validateProject({...p,models:[mesh,{id:'mesh',name:'Parametric',productId:'board-a',parts:[{id:'box',shape:'box',sizeM:[.01,.01,.01]}]}]}),{code:'INVALID_PARAMETRIC_MODEL'});
});

test('source member ordering in an ordinary ZIP cannot create a false scope revision conflict',async()=>{
  const store=createProjectStore({name:`target-order-${++sequence}`,indexedDB:null});
  try {
    const original=single();original.files={'z/last.h':'last','main/main.c':'primary source'};const p=apply(original,[add()]);await store.save(p);
    const decoded=await readProjectZip(await createProjectZip(p));assert.notDeepEqual(Object.keys(decoded.project.files),Object.keys(p.files));
    await store.importArchive(decoded.project,decoded.assets);assert.deepEqual((await store.load(p.projectId)).files,p.files);
    assert.throws(()=>apply(p,[add('constructor')]),{code:'INVALID_PROJECT_TARGETS'});
  } finally {store.close();}
});

async function sharedOutputFixture() {
  const store=createProjectStore({name:`shared-outputs-${++sequence}`,indexedDB:null});
  const p=single();p.scene=scene('m5stack-core2-v11');
  const multi=apply(p,[{type:'add',target:{id:'chassis',name:'S3 controller',scene:scene('m5stack-k151'),firmwareScopeId:'primary'}}]);
  const sourceFingerprint=await hashProjectBytes(JSON.stringify(Object.entries(resolveProjectTarget(multi).files).sort(([a],[b])=>a.localeCompare(b))));
  // Controlled metadata/byte fixtures exercise persistence, not guest execution.
  const definitions=[['primary','esp32','core2','m5stack-core2-v11',0],['chassis','esp32s3','stackchan','m5stack-k151',9]],outputs=[];
  for(const [id,chip,board,productId,chipId] of definitions) {
    const data=new Uint8Array(32);data.set([0xe9,1,2,3]);data[12]=chipId;data[31]=chipId+41;
    const asset=await store.putAsset(data),resourceId=projectFirmwareResourceId('primary','firmware-build-app',id);
    const resource={id:resourceId,type:'firmware-file',group:'build',storage:'local',path:'app.bin',sha256:asset.sha256,bytes:data.length};
    const build={selection:{type:'build'},lastBuild:{format:'image',paths:[resourceId],sourceFingerprint,receipt:{profile:chip,target:chip,device:{productId,board,chip},artifacts:[{path:'app.bin',sha256:asset.sha256,bytes:data.length}]}}};
    outputs.push({id,build,resource,data});
  }
  return {store,multi,outputs};
}

test('one source tree retains two chip-specific builds, selections and assets without changing the other output context',async()=>{
  const {store,multi,outputs}=await sharedOutputFixture();
  try {
    const controller=createProjectController(multi,{now:t1}),beforeB=controller.getTargetContext('chassis');
    controller.applyTargets([{type:'setFirmware',targetId:'primary',build:outputs[0].build,resources:[outputs[0].resource]}]);
    assert.deepEqual(controller.getTargetContext('chassis'),beforeB);const beforeA=controller.getTargetContext();
    controller.applyTargets([{type:'setFirmware',targetId:'chassis',build:outputs[1].build,resources:[outputs[1].resource]}],{expectedTarget:beforeB});
    assert.deepEqual(controller.getTargetContext(),beforeA);assert.equal(Object.keys(controller.get().files).length,1);assert.equal(controller.get().files['firmware/chassis/main/main.c'],undefined);
    for(const output of outputs){assert.deepEqual(controller.getTarget(output.id).build,output.build);assert.equal(controller.getTarget(output.id).resources.length,1);assert.equal(controller.getTarget(output.id).resources[0].sha256,output.resource.sha256);}
    assert.equal(controller.get().controllers.firmwareScopes[0].outputs.find(value=>value.targetId==='primary').build,undefined);
    await store.save(controller.get());const stableA=controller.getTargetContext(),oldB=controller.getTargetContext('chassis');
    controller.applyTargets([{type:'setFirmware',targetId:'chassis',build:{...outputs[1].build,selection:{type:'scene'}}}]);
    assert.deepEqual(controller.getTargetContext(),stableA);assert.throws(()=>assertProjectTargetContext(controller.get(),oldB),{code:'STALE_TARGET_CONTEXT'});assert.equal(controller.getTarget('chassis').firmware.revision,0);
    controller.applyTargets(outputs.map(output=>({type:'checkpoint',targetId:output.id,checkpoint:{taskId:`built-${output.id}`,state:{ready:true}}})));await store.save(controller.get());
    const decoded=await readProjectZip(await createProjectZip(controller.get(),{getAsset:hash=>store.getAsset(hash)}));assert.deepEqual(decoded.project,controller.get());assert.equal(decoded.assets.length,2);
    for(const output of outputs)assert.deepEqual(decoded.assets.find(asset=>asset.sha256===output.resource.sha256).data,output.data);
    await store.importArchive(decoded.project,decoded.assets);
    const publicProject=apply(controller.get(),[
      {type:'configure',scene:{...controller.getTarget().scene,firmware:{url:'https://example.com/primary.bin'}}},
      {type:'configure',targetId:'chassis',scene:{...controller.getTarget('chassis').scene,firmware:{url:'https://example.com/chassis.bin'}}},
      ...outputs.map(output=>({type:'setFirmware',targetId:output.id,build:{...output.build,selection:{type:'scene'}}})),
    ]);
    const publicUrl=buildProjectShare(publicProject,'https://example.com/web/platform/'),publicCode=new URLSearchParams(new URL(publicUrl).hash.slice(1)).get('project'),publicCopy=readProjectShare(publicCode,publicUrl);
    assert.equal(JSON.stringify(publicCopy).includes('lastBuild'),false);assert.equal(publicCopy.resources.length,0);assert.equal(resolveProjectTarget(publicCopy,'chassis').build.lastBuild,undefined);
    const beforeSource=outputs.map(output=>controller.getTargetContext(output.id));
    controller.applyTargets([{type:'writeFile',path:'main/main.c',content:'shared source changed'}]);
    for(const context of beforeSource)assert.throws(()=>assertProjectTargetContext(controller.get(),context),{code:'STALE_TARGET_CONTEXT'});
    assert.equal(controller.getTarget().firmware.revision,1);assert.equal(controller.getTarget('chassis').firmware.revision,1);
  } finally {store.close();}
});

test('stored output versions and bound asset references reject cross-controller overwrite even with a newer project revision',async()=>{
  const {store,multi,outputs}=await sharedOutputFixture();
  try {
    let p=apply(multi,outputs.map(output=>({type:'setFirmware',targetId:output.id,build:output.build,resources:[output.resource]})));await store.save(p);
    const bad=structuredClone(p);bad.revision++;bad.controllers.firmwareScopes[0].outputs.find(output=>output.targetId==='chassis').build.selection={type:'scene'};
    await assert.rejects(store.save(bad),{code:'OUTPUT_REVISION_REQUIRED'});
    const cross=structuredClone(p);cross.controllers.firmwareScopes[0].outputs.find(output=>output.targetId==='chassis').build.lastBuild.paths=[outputs[0].resource.id];
    assert.throws(()=>validateProject(cross),{code:'FIRMWARE_OUTPUT_RESOURCE'});
    const overwritten=structuredClone(p);overwritten.revision++;overwritten.controllers.firmwareScopes[0].outputs=overwritten.controllers.firmwareScopes[0].outputs.filter(output=>output.targetId!=='chassis');
    overwritten.resources=overwritten.resources.filter(resource=>resource.firmwareTargetId!=='chassis');
    await assert.rejects(store.save(overwritten),{code:'FIRMWARE_OUTPUT_REQUIRED'});
    assert.deepEqual(await store.load(p.projectId),p);
  } finally {store.close();}
});

test('long shared controller names get stable bounded resource IDs and remove/re-add cannot reuse a pending target context',()=>{
  const scope='s'.repeat(64),target='t'.repeat(64),id='firmware-build-app-'+('a'.repeat(64)),allocated=projectFirmwareResourceId(scope,id,target);
  assert.ok(allocated.length<=128);assert.equal(projectFirmwareResourceId(scope,id,target),allocated);assert.notEqual(projectFirmwareResourceId(scope,id,target.slice(0,-1)+'u'),allocated);
  let p=apply(single(),[add('chassis','primary'),{type:'configure',targetId:'chassis',name:'before removal'},{type:'checkpoint',targetId:'chassis',checkpoint:{taskId:'old-target',state:{waiting:true}}}]);const old=projectTargetContext(p,'chassis');
  p=apply(p,[{type:'remove',targetId:'chassis'}]);p=apply(p,[add('chassis','primary')]);validateProject(p);
  assert.throws(()=>assertProjectTargetContext(p,old),{code:'STALE_TARGET_CONTEXT'});assert.equal(p.checkpoints[0].target.generation,old.generation);assert.ok(p.controllers.generation>old.generation);
  const combined=apply(p,[{type:'remove',targetId:'chassis'},add('chassis','primary')]);assert.ok(projectTargetContext(combined,'chassis').revision>projectTargetContext(p,'chassis').revision);assert.throws(()=>assertProjectTargetContext(combined,projectTargetContext(p,'chassis')),{code:'STALE_TARGET_CONTEXT'});
});

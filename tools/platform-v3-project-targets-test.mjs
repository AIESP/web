import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,createProjectController,applyProjectChanges,validateProject,forkProjectDocument} from '../web/platform/v3/project.js';
import {applyProjectTargetChanges,resolveProjectTarget,projectTargetContext,assertProjectTargetContext,projectTargetStorageIdentity,listProjectTargets,projectFirmwareResourceId} from '../web/platform/v3/project-targets.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';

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

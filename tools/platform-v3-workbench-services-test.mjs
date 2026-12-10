import assert from 'node:assert/strict';
import test from 'node:test';
import {createDefaultScene} from '../web/platform/catalog.js';
import {createProjectStore,createMemoryProjectMetadata,hashProjectBytes} from '../web/platform/v3/project-storage.js';
import {createWorkbenchServices} from '../web/platform/v3/workbench-services.js';
import {preserveFirmwareSource,restoreFirmwareSource} from '../web/platform/v3/firmware/build-service.js';

let sequence=0;
const clone=value=>structuredClone(value),errorCode=code=>error=>error.code===code;
const catalog={products:[{id:'test-s3',name:'S3 test controller',manufacturer:'Tests',controls:[],interfaces:[],runtime:{board:'stopwatch',status:'partial',flashMb:4}}],accessories:[],firmwares:[]};
const makeScene=()=>createDefaultScene(catalog,'test-s3');
const source=(name,values,bootMode)=>({file:new File([new Uint8Array(values)],name),...(bootMode?{bootMode}:{})});
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
const memory=()=>{const data=new Map();return {getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,value),data};};

function fakeApi() {
  let state={scene:makeScene(),status:'configured',stats:{},product:catalog.products[0],firmware:null};
  const listeners=new Set(),configured=[],loaded=[],systems=[];
  const emit=()=>{for(const listener of listeners)listener({type:'state',state:clone(state)});};
  return {
    configured,loaded,systems,
    observe:async()=>clone(state),capabilities:async()=>({productSystem:{configurable:true}}),
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
    async configureProject(scene,namespace){configured.push({scene:clone(scene),namespace});state={...state,scene:clone(scene),status:'configured',firmware:null,namespace};emit();return clone(state);},
    async configureSystem(spec){systems.push(clone(spec));state={...state,status:'configured',firmware:null};emit();return clone(state);},
    async loadFirmware(value){loaded.push(value);const file=value.file||value.files.find(file=>file.name.endsWith('.bin')),data=await file.arrayBuffer();state={...state,status:'ready',firmware:{source:'local',artifacts:[{sha256:await hashProjectBytes(data),bytes:data.byteLength,kind:'app'}]}};emit();return clone(state);},
    async cancelPendingLoad(){return clone(state);},
  };
}

test('mount-only edits validate and apply through the runtime while preserving the project bench',async t=>{
  const {services,api}=await fixture();
  t.after(()=>services.dispose());
  const mount={id:'carrier',bodyId:'lever',target:{kind:'controller',id:'test-s3'},
    appearance:{shape:'box',sizeM:[0.04,0.02,0.03]},positionM:[0.09,0.02,0]};
  await assert.rejects(services.execute('system_mount_set',{mounts:[mount]}),errorCode('NO_MECHANICAL_SYSTEM'));
  assert.equal(api.systems.length,0);
  const receipt=await services.execute('system_mount_set',{base:'example',mounts:[mount]});
  assert.equal(receipt.requiresFirmwareLoad,true);
  assert.equal(receipt.base,'example');
  assert.deepEqual(receipt.mounts[0].target,mount.target);
  const previous=services.project.controller.get().system;
  const targets=await services.execute('system_mount_targets');
  assert.deepEqual(targets.mounts,previous.plant.mounts);
  assert.ok(targets.bodies.some(body=>body.id==='lever'&&body.kind==='dynamic'));
  await assert.rejects(services.execute('system_mount_set',{mounts:[{...mount,bodyId:'unknown'}]}),errorCode('INVALID_SYSTEM_SPEC'));
  await assert.rejects(services.execute('system_mount_set',{mounts:[],joints:[]}),errorCode('INVALID_ARGUMENTS'));
  assert.equal(api.systems.length,1);
  assert.deepEqual(services.project.controller.get().system,previous);
  await services.execute('system_mount_set',{mounts:[]});
  const current=services.project.controller.get().system;
  assert.equal(api.systems.length,2);
  assert.deepEqual(current,{...previous,plant:{...previous.plant,mounts:[]}});
});
async function fixture({store,storage=memory(),api=fakeApi(),legacyFirmware,pageUrl='https://example.com/platform/?workbench=3'}={}) {
  store??=createProjectStore({name:`service-test-${++sequence}`});const reflected=[],replaced=[];
  const services=await createWorkbenchServices({api,catalog,store,storage,legacyFirmware,pageUrl,getScene:()=>clone(api.configured.at(-1)?.scene||makeScene()),
    onProjectFirmware:(source,context)=>reflected.push({source,context}),replacePageUrl:url=>replaced.push(url)});
  return {services,store,storage,api,reflected,replaced};
}

test('a new project gets an independent default controller scene, not the old assembly or binary history',async()=>{
  const value=await fixture();
  const next=value.services.project.createProject({name:'fresh',productId:'test-s3',scene:{...makeScene(),accessories:[{id:'working-accessory'}]}});
  assert.notEqual(next.projectId,value.services.project.controller.get().projectId);assert.deepEqual(next.scene.accessories,[]);assert.deepEqual(next.build,{});assert.deepEqual(next.resources,[]);
  value.services.dispose();
});

test('a later local import replaces only its own firmware references and restores exact bytes/boot mode after reopen',async()=>{
  const name=`import-test-${++sequence}`,storage=memory(),first=source('first.bin',[1,2,3]),second=source('second.bin',[9,8,7],'app-direct');
  let value=await fixture({store:createProjectStore({name}),storage,legacyFirmware:first});
  const projectId=value.services.project.controller.get().projectId;
  await value.services.project.recordLocalFirmware(second,{productId:'test-s3'});
  const stored=await value.store.load(projectId),resource=stored.resources.find(item=>item.type==='firmware-file');
  assert.equal(resource.sha256,await hashProjectBytes(await second.file.arrayBuffer()));assert.equal(stored.build.selection.type,'import');assert.equal(stored.scene.firmware,null);
  value.services.dispose();
  value=await fixture({store:createProjectStore({name}),storage,legacyFirmware:source('unrelated.bin',[0,0,0])});
  assert.equal(value.services.project.controller.get().projectId,projectId);
  const restored=value.reflected.at(-1).source;assert.equal(restored.file.name,'second.bin');assert.equal(restored.bootMode,'app-direct');assert.deepEqual([...new Uint8Array(await restored.file.arrayBuffer())],[9,8,7]);
  value.services.dispose();
});

test('the selected new build remains preferred to an older import and is rejected after its source changes',async()=>{
  const name=`build-choice-${++sequence}`,storage=memory();let value=await fixture({store:createProjectStore({name}),storage,legacyFirmware:source('old.bin',[1,1,1])});
  const controller=value.services.project.controller,p=controller.get(),built=source('new.bin',[2,2,2]);
  const preserved=await preserveFirmwareSource(value.store,built,{group:'build',kind:'derived'}),{resources,...descriptor}=preserved;
  const sourceFingerprint=await hashProjectBytes(JSON.stringify(Object.entries(p.files).sort(([a],[b])=>a.localeCompare(b))));
  controller.apply([{type:'set',field:'build',value:{...p.build,lastBuild:{...descriptor,sourceFingerprint},selection:{type:'build'}}},{type:'set',field:'resources',value:[...p.resources,...resources]}]);
  await value.services.project.saveProject();value.services.dispose();
  value=await fixture({store:createProjectStore({name}),storage});
  assert.equal(value.reflected.at(-1).source.file.name,'new.bin');
  await value.services.execute('firmware_load',{source:'project'});assert.equal(value.api.loaded.at(-1).file.name,'new.bin');
  value.services.project.controller.apply([{type:'writeFile',path:'main/main.c',content:'changed source'}]);
  await assert.rejects(value.services.execute('firmware_load',{source:'project'}),errorCode('STALE_BUILD'));
  value.services.dispose();
});

test('project activation restores its layout object and always reconfigures its own namespace',async()=>{
  const {services,store,api}=await fixture();const first=services.project.controller.get();
  services.workspace.setSpace('simulate');services.workspace.setSelection({objectId:'first-object'});await services.project.saveProject();
  const second=services.project.createProject({name:'second',productId:'test-s3'});await services.project.activateProject(second,{reason:'new'});
  const secondNamespace=api.configured.at(-1).namespace;assert.equal(secondNamespace,await hashProjectBytes(second.projectId));assert.equal(services.workspace.get().space,'build');assert.equal(services.workspace.get().selection,null);
  await services.project.configureScene(makeScene());assert.equal(api.configured.at(-1).namespace,secondNamespace);
  const receipt=await services.project.activateProject(await store.load(first.projectId),{savedRevision:first.revision});
  assert.equal(receipt.project.projectId,first.projectId);assert.equal(api.configured.at(-1).namespace,null);assert.equal(services.workspace.get().space,'simulate');assert.deepEqual(services.workspace.get().selection,{objectId:'first-object'});
  services.dispose();
});

test('serialized saves track the actual stored revision without losing edits made during a save',async()=>{
  const base=createProjectStore({name:`queue-test-${++sequence}`}),gate=deferred(),started=deferred();let block=false;
  const wrapped={...base,async save(project,options){if(block){block=false;started.resolve();await gate.promise;}return base.save(project,options);}};
  const {services}=await fixture({store:wrapped}),controller=services.project.controller;
  controller.apply([{type:'rename',name:'first'}]);block=true;const first=services.project.saveProject();await started.promise;
  controller.apply([{type:'writeFile',path:'main/new.c',content:'new source'}]);const second=services.project.saveProject();gate.resolve();await Promise.all([first,second]);
  const loaded=await base.load(controller.get().projectId);assert.equal(loaded.name,'first');assert.equal(loaded.files['main/new.c'],'new source');assert.equal(services.project.savedRevision,loaded.revision);
  services.dispose();
});

test('opening the current project preserves the latest unpersisted source instead of reactivating an old snapshot',async()=>{
  const {services,store}=await fixture(),controller=services.project.controller,old=await store.load(controller.get().projectId);
  controller.apply([{type:'writeFile',path:'main/new.c',content:'unsaved source'}]);
  const receipt=await services.project.activateProject(old,{savedRevision:old.revision});assert.equal(receipt.project.files['main/new.c'],'unsaved source');assert.equal((await store.load(old.projectId)).files['main/new.c'],'unsaved source');
  services.dispose();
});

test('ZIP import forks identity, keeps the old working project and consumes a legacy share only after activation',async()=>{
  const value=await fixture({pageUrl:'https://example.com/platform/?workbench=3#scene=legacy-code&recording=legacy-recording&theme=light'}),{services,store}=value;
  await services.project.recordLocalFirmware(source('private-app.bin',[4,5,6]),{productId:'test-s3'});
  const original=services.project.controller.get();original.checkpoints=[{taskId:'task-1',projectId:original.projectId,revision:0,epoch:0,state:{done:true}}];
  const zip=await services.project.exportZip(original),receipt=await services.project.importArchive(zip);
  assert.notEqual(receipt.project.projectId,original.projectId);assert.equal(receipt.project.checkpoints[0].projectId,receipt.project.projectId);assert.equal((await store.load(original.projectId)).projectId,original.projectId);assert.equal(value.replaced.length,0);
  const restored=await restoreFirmwareSource(store,receipt.project,receipt.project.build.imported);assert.deepEqual([...new Uint8Array(await restored.file.arrayBuffer())],[4,5,6]);
  await services.project.activateProject(receipt.project,{savedRevision:receipt.project.revision,reason:'import'});
  const url=new URL(value.replaced.at(-1));assert.equal(url.hash,'#theme=light');assert.equal(value.api.configured.at(-1).namespace,await hashProjectBytes(receipt.project.projectId));services.dispose();
});

test('legacy JSON import still works and does not borrow another project local asset by digest alone',async()=>{
  const {services,store}=await fixture(),scene=makeScene(),imported=await services.project.importArchive(JSON.stringify(scene));
  assert.equal(imported.project.scene.productId,'test-s3');
  const asset=await store.putAsset('private-source'),project=services.project.createProject({name:'reference-only',scene});project.resources=[{id:'private',storage:'local',sha256:asset.sha256}];
  await assert.rejects(services.project.importArchive(JSON.stringify(project)),errorCode('MISSING_ASSET'));services.dispose();
});

test('an old queued save cannot write the previous scene into a newly active project',async()=>{
  const {services}=await fixture(),next=services.project.createProject({name:'next',productId:'test-s3'}),opening=services.project.activateProject(next,{reason:'new'}),stale=services.project.saveProject({scene:makeScene()});
  await opening;await assert.rejects(stale,errorCode('STALE_CONTEXT'));assert.equal(services.project.controller.get().projectId,next.projectId);services.dispose();
});

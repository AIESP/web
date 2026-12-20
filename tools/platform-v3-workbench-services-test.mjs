import assert from 'node:assert/strict';
import test from 'node:test';
import {createDefaultScene} from '../web/platform/catalog.js';
import {createProjectStore,createMemoryProjectMetadata,hashProjectBytes} from '../web/platform/v3/project-storage.js';
import {createWorkbenchServices} from '../web/platform/v3/workbench-services.js';
import {inspectLocalBuild} from '../web/platform/local-firmware.js';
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
    configured,loaded,systems,setState(next){state={...state,...clone(next)};emit();},
    observe:async()=>clone(state),capabilities:async()=>({productSystem:{configurable:true}}),
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
    async configureProject(scene,namespace,options){configured.push({scene:clone(scene),namespace,options:clone(options)});state={...state,scene:clone(scene),status:'configured',firmware:null,namespace};emit();return clone(state);},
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
async function fixture({store,storage=memory(),api=fakeApi(),legacyFirmware,pageUrl='https://example.com/platform/?workbench=3',testCatalog=catalog,applyAssemblyGraph,releaseInputs}={}) {
  store??=createProjectStore({name:`service-test-${++sequence}`});const reflected=[],replaced=[];
  const services=await createWorkbenchServices({api,catalog:testCatalog,store,storage,legacyFirmware,pageUrl,applyAssemblyGraph,releaseInputs,getScene:()=>clone(api.configured.at(-1)?.scene||makeScene()),
    onProjectFirmware:(source,context)=>reflected.push({source,context}),replacePageUrl:url=>replaced.push(url)});
  return {services,store,storage,api,reflected,replaced};
}

test('targeted edits require one literal match and preserve every other byte',async t=>{
  const {services}=await fixture();
  t.after(()=>services.dispose());
  const path='main/fixture.c',source='// 固件\r\nvoid app_main(void) {\r\n  init();\r\n  init();\r\n}\r\n';
  const write=(oldText,newText)=>services.execute('project_replace_text',{path,oldText,newText});
  await services.execute('project_write_file',{path,content:source,expectedContent:null});
  const context=services.project.controller.getContext();
  await assert.rejects(write('init();','removed'),errorCode('TEXT_NOT_UNIQUE'));
  await assert.rejects(write('not present','new'),errorCode('TEXT_NOT_FOUND'));
  await assert.rejects(write('','insert'),errorCode('INVALID_ARGUMENTS'));
  await assert.rejects(write('app_main','app_main'),errorCode('NO_SOURCE_CHANGE'));
  await assert.rejects(write('void app_main(void) {','void app_main(void) {\\n  puts("hello");'),errorCode('SOURCE_ESCAPED_NEWLINE'));
  await assert.rejects(services.execute('project_apply_files',{changes:[
    {type:'writeFile',path:'main/new.h',content:'// hello',expectedContent:null},
    {type:'writeFile',path,content:'void main() {\\n}',expectedContent:source},
  ]}),errorCode('SOURCE_ESCAPED_NEWLINE'));
  assert.equal(services.project.controller.get().files['main/new.h'],undefined);
  assert.deepEqual(services.project.controller.getContext(),context);
  const anchor='void app_main(void) {';
  const receipt=await write(anchor,anchor+'\r\n  // $& 中文');
  assert.equal(receipt.line,2);
  assert.equal(receipt.files[0].path,path);
  const before=services.project.controller.get().files[path];
  assert.equal(before,source.split(anchor).join(anchor+'\r\n  // $& 中文'));
  await assert.rejects(write(anchor+'\r\n  init();','stale'),errorCode('TEXT_NOT_FOUND'));
  assert.equal(services.project.controller.get().files[path],before);
  await write(anchor,anchor+'\r\n  printf("hello\\n"); /* \\n */ // \\n\r\n  puts(R"x(hi"\\n)x");');
});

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

test('individual IDF files remain a flat selection after reopen and directory imports never guess other paths',async()=>{
  const name='loose-import-'+(++sequence), storage=memory();
  const sourceFiles=prefix=>{
    const cfg={'0x0':'bootloader/bootloader.bin','0x8000':'partition_table/partition-table.bin','0x10000':'app.bin'};
    return ['flasher_args.json',...Object.values(cfg)].map((path,index)=>{
      const file=new File([index?new Uint8Array([index]):JSON.stringify({flash_files:cfg})],path.split('/').at(-1));
      if(prefix)Object.defineProperty(file,'webkitRelativePath',{value:(prefix==='wrong'&&index===1?'other/':'build/')+path});
      return file;
    });
  };
  for(const prefix of ['', 'folder','wrong']){
    let value=await fixture({store:createProjectStore({name}),storage});
    const files=sourceFiles(prefix);
    try{
      const original=await inspectLocalBuild(files);
      await value.services.project.recordLocalFirmware({format:'build',files},{productId:'test-s3'});
      const doc=value.services.project.controller.get();
      value.services.dispose();
      value=await fixture({store:createProjectStore({name}),storage});
      const restored=await restoreFirmwareSource(value.store,doc,doc.build.imported);
      assert.equal(value.services.project.controller.get().projectId,doc.projectId);
      const reopened=await inspectLocalBuild(value.reflected.at(-1).source.files);
      const expected=prefix==='wrong'?['bootloader/bootloader.bin']:[];
      assert.deepEqual(original.missingFiles,expected);
      assert.deepEqual(reopened.missingFiles,expected);
      assert.deepEqual((await inspectLocalBuild(restored.files)).missingFiles,expected);
      assert.deepEqual(reopened.segments.map(s=>s.offset),original.segments.map(s=>s.offset));
      assert.equal((await preserveFirmwareSource(value.store,restored)).fingerprint,doc.build.imported.fingerprint);
      if(!prefix){
        const manifest={...doc.build.imported,receipt:{device:{},artifacts:doc.build.imported.paths.map(id=>doc.resources.find(r=>r.id===id))}};
        const strict=await restoreFirmwareSource(value.store,doc,manifest);
        assert.equal((await inspectLocalBuild(strict.files)).missingFiles.length,2);
      }
    }finally{value.services.dispose();}
  }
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

test('reopening the active project preserves its running epoch and leaves storage ready for the next save',async t=>{
  const {services,store,api}=await fixture();t.after(()=>services.dispose());
  api.setState({status:'running',stats:{time:99},firmware:{source:'fixture'}});
  const current=services.project.controller.get(),runtime=await api.observe(),receipt=await services.project.activateProject(current,{savedRevision:current.revision});
  assert.deepEqual(await api.observe(),runtime);assert.equal(api.configured.length,0);assert.equal(receipt.project.epoch,current.epoch);
  services.project.controller.apply([{type:'writeFile',path:'main/after-open.c',content:'still writable'}]);await services.project.saveProject();
  assert.equal((await store.load(current.projectId)).files['main/after-open.c'],'still writable');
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

test('an automatic save queued behind opening an imported project discards the previous project layout',async t=>{
  const {services,store}=await fixture();
  t.after(()=>services.dispose());
  const original=services.project.controller.get();
  const next=services.project.createProject({name:'Imported project',productId:'test-s3'});
  const opening=services.project.activateProject(next,{reason:'import'});
  const oldAutosave=services.project.saveProject({background:true,scene:original.scene,layout:{resource:'old-controller'}});
  await opening;
  assert.equal(await oldAutosave,null);
  const active=await store.load(next.projectId);
  assert.equal(active.name,'Imported project');
  assert.equal(active.workspace.ui,undefined);
  assert.equal((await store.load(original.projectId)).workspace.ui,undefined);
});

const twoControllers={...catalog,products:[...catalog.products,{...catalog.products[0],id:'test-other',name:'Other controller'}]};

test('a runtime SYSTEM_PORT_CONFLICT keeps the old project, epoch, layout and running guest intact',async t=>{
  const {services,api,storage}=await fixture({testCatalog:twoControllers});t.after(()=>services.dispose());
  services.workspace.setSpace('simulate');services.workspace.setSelection({objectId:'keep-me'});
  api.setState({status:'running',stats:{time:123,cycles:456},firmware:{source:'fixture',sha256:'a'.repeat(64)}});
  const before=services.project.controller.get(),layout=services.workspace.get(),runtime=await api.observe(),active=clone([...storage.data]);
  const configure=api.configureProject;let rejected=0;
  api.configureProject=async(...args)=>{if(args[0].productId==='test-other'){rejected++;throw Object.assign(Error('occupied Grove route'),{code:'SYSTEM_PORT_CONFLICT'});}return configure(...args);};
  await assert.rejects(services.project.configureScene(createDefaultScene(twoControllers,'test-other')),errorCode('SYSTEM_PORT_CONFLICT'));
  assert.equal(rejected,1);assert.deepEqual(services.project.controller.get(),before);assert.deepEqual(services.workspace.get(),layout);
  assert.deepEqual(await api.observe(),runtime);assert.deepEqual([...storage.data],active);assert.equal(api.configured.length,0);
});

for(const transition of ['configure','activate'])test(`a partial runtime ${transition} rejection restores the actual still-active project without deleting its data`,async t=>{
  const {services,store,api}=await fixture({testCatalog:twoControllers});t.after(()=>services.dispose());
  const controller=services.project.controller;controller.apply([{type:'writeFile',path:'main/retained.c',content:'preserved source'}]);await services.project.saveProject();
  const before=controller.get(),configure=api.configureProject;let rejected=false;
  api.configureProject=async(...args)=>{
    const result=await configure(...args);
    if(!rejected&&args[0].productId==='test-other'){rejected=true;throw Object.assign(Error('prepared media checksum failed after detaching old firmware'),{code:'STORAGE_CORRUPT'});}
    return result;
  };
  const next=services.project.createProject({name:'partial runtime target',productId:'test-other'});
  await assert.rejects(transition==='configure'?services.project.configureScene(next.scene):services.project.activateProject(next,{reason:'new'}),errorCode('STORAGE_CORRUPT'));
  assert.equal(controller.get().projectId,before.projectId);assert.equal(controller.get().files['main/retained.c'],'preserved source');
  assert.equal((await api.observe()).scene.productId,before.scene.productId);assert.ok(controller.get().epoch>before.epoch);
  assert.equal(api.configured.length,2);await services.project.saveProject();assert.equal((await store.load(before.projectId)).files['main/retained.c'],'preserved source');
});

test('actual target quota admission fails before changing the active project, runtime or local controls',async t=>{
  const store=createProjectStore({name:`activation-quota-${++sequence}`,quotaBytes:10000});
  const {services,api,storage,reflected}=await fixture({store,testCatalog:twoControllers});t.after(()=>services.dispose());
  api.setState({status:'running',stats:{time:321},firmware:{source:'fixture'}});
  services.workspace.setSpace('simulate');services.workspace.setSelection({objectId:'retained'});
  const before=services.project.controller.get(),context=services.project.controller.getContext(),runtime=await api.observe(),layout=services.workspace.get(),active=clone([...storage.data]),reflections=reflected.length;
  const next=services.project.createProject({name:'quota target',productId:'test-other',files:{'main/large.c':'x'.repeat(20000)}});
  await assert.rejects(services.project.activateProject(next,{reason:'new'}),errorCode('STORAGE_QUOTA'));
  assert.deepEqual(services.project.controller.getContext(),context);assert.equal(services.project.controller.get().projectId,before.projectId);
  assert.deepEqual(await api.observe(),runtime);assert.deepEqual(services.workspace.get(),layout);assert.deepEqual([...storage.data],active);
  assert.equal(reflected.length,reflections);assert.equal(api.configured.length,0);assert.equal(await store.load(next.projectId),null);
  assert.equal((await store.load(before.projectId)).projectId,before.projectId);
});

test('a rejected activation keeps the previous running session and a successful activation persists its exact final epoch',async t=>{
  const {services,store,api}=await fixture({testCatalog:twoControllers});t.after(()=>services.dispose());
  api.setState({status:'running',stats:{time:44},firmware:{source:'fixture'}});
  const before=services.project.controller.getContext(),runtime=await api.observe(),next=services.project.createProject({name:'new target',productId:'test-other'}),configure=api.configureProject;
  api.configureProject=async()=>{throw Object.assign(Error('occupied'),{code:'SYSTEM_PORT_CONFLICT'});};
  await assert.rejects(services.project.activateProject(next,{reason:'new'}),errorCode('SYSTEM_PORT_CONFLICT'));
  assert.deepEqual(services.project.controller.getContext(),before);assert.deepEqual(await api.observe(),runtime);assert.equal(api.configured.length,0);
  const draft=await store.load(next.projectId);assert.ok(draft);api.configureProject=configure;
  const receipt=await services.project.activateProject(draft,{savedRevision:draft.revision});
  assert.deepEqual(receipt.project,services.project.controller.get());assert.deepEqual(await store.load(next.projectId),receipt.project);
  assert.equal((await api.observe()).scene.productId,'test-other');assert.equal(api.configured.length,1);
});

test('late source edits during target admission abort opening while retaining the actual current project',async t=>{
  const base=createProjectStore({name:`activation-stale-${++sequence}`}),gate=deferred(),started=deferred();let target;
  const store={...base,async save(value,options){if(value.projectId===target){started.resolve();await gate.promise;}return base.save(value,options);}};
  const {services,api}=await fixture({store});t.after(()=>services.dispose());
  const controller=services.project.controller,before=controller.getContext(),next=services.project.createProject({name:'blocked admission',productId:'test-s3'});target=next.projectId;
  const pending=services.project.activateProject(next,{reason:'new'});await started.promise;
  controller.apply([{type:'writeFile',path:'main/during-save.c',content:'preserve latest source'}]);gate.resolve();
  await assert.rejects(pending,errorCode('STALE_CONTEXT'));assert.equal(controller.get().projectId,before.projectId);
  assert.equal(controller.get().files['main/during-save.c'],'preserve latest source');assert.equal(api.configured.length,0);
});

test('a source edit during runtime activation is retained when the stale opening is rolled back',async t=>{
  const api=fakeApi(),gate=deferred(),started=deferred(),configure=api.configureProject;let block=false;
  api.configureProject=async(...args)=>{if(block){block=false;started.resolve();await gate.promise;}return configure(...args);};
  const {services,store}=await fixture({api,testCatalog:twoControllers});t.after(()=>services.dispose());
  const controller=services.project.controller,before=controller.getContext(),next=services.project.createProject({name:'stale open',productId:'test-other'});
  block=true;const pending=services.project.activateProject(next,{reason:'new'});await started.promise;
  controller.apply([{type:'writeFile',path:'main/during-configure.c',content:'retained on rollback'}]);gate.resolve();
  await assert.rejects(pending,errorCode('STALE_CONTEXT'));
  assert.equal(controller.get().projectId,before.projectId);assert.equal(controller.get().files['main/during-configure.c'],'retained on rollback');
  assert.equal((await api.observe()).scene.productId,'test-s3');assert.ok(controller.get().epoch>before.epoch);
  await services.project.saveProject();assert.equal((await store.load(before.projectId)).files['main/during-configure.c'],'retained on rollback');
});

test('normal scene changes preserve source edits made during configuration and select the right system',async t=>{
  const api=fakeApi(),gate=deferred(),started=deferred(),configure=api.configureProject;let block=false;
  api.configureProject=async(...args)=>{if(block){block=false;started.resolve();await gate.promise;}return configure(...args);};
  const {services}=await fixture({api,testCatalog:twoControllers});t.after(()=>services.dispose());
  const controller=services.project.controller,spec=await services.system.example(false);controller.apply([{type:'set',field:'system',value:spec}]);
  block=true;const pending=services.project.configureScene({...makeScene(),firmware:{url:'https://example.com/app.bin'}});await started.promise;
  controller.apply([{type:'writeFile',path:'main/concurrent.c',content:'keep this edit'}]);gate.resolve();await pending;
  assert.equal(controller.get().files['main/concurrent.c'],'keep this edit');assert.deepEqual(api.configured.at(-1).options.system,spec);
  await services.project.configureScene(createDefaultScene(twoControllers,'test-other'));
  assert.equal(api.configured.at(-1).options.system,null);assert.deepEqual(controller.get().system,{});
});

test('assembly tools use one owning project transaction and return the new context without an external epoch',async t=>{
  const api=fakeApi();api.assemblyObserve=()=>({graph:{revision:1,appliedRevision:0}});
  const next={...makeScene(),firmware:{url:'https://example.com/assembly.bin'}};
  const {services}=await fixture({api,applyAssemblyGraph:async configure=>{await configure(next);return {graph:{revision:1,appliedRevision:1},pending:false};}});t.after(()=>services.dispose());
  const controller=services.project.controller,events=[],stop=controller.subscribe(event=>events.push(event));t.after(stop);
  const before=controller.getContext(),receipt=await services.registry.execute('assembly_apply',{}, {context:before,requestId:'agent-assembly'});
  assert.equal(receipt.ok,true);assert.equal(receipt.value.pending,false);assert.equal(receipt.context.epoch,before.epoch+1);assert.equal(receipt.context.revision,before.revision+1);
  assert.deepEqual(receipt.context,controller.getContext());assert.deepEqual(events.filter(event=>event.type==='epoch').map(event=>event.external),[false]);
  assert.equal(api.configured.length,1);assert.equal((await services.registry.execute('run_read',{}, {context:receipt.context})).ok,true);
});

test('an assembly projection that became stale while waiting cannot reconfigure or overwrite newer source',async t=>{
  const api=fakeApi(),gate=deferred(),started=deferred();api.assemblyObserve=()=>({graph:{}});
  const {services}=await fixture({api,applyAssemblyGraph:async configure=>{started.resolve();await gate.promise;return configure(makeScene());}});t.after(()=>services.dispose());
  const controller=services.project.controller,before=controller.getContext(),pending=services.registry.execute('assembly_apply',{}, {context:before});await started.promise;
  controller.apply([{type:'writeFile',path:'main/new.c',content:'latest source'}]);const latest=controller.get();gate.resolve();
  const receipt=await pending;assert.equal(receipt.ok,false);assert.equal(receipt.error.code,'STALE_CONTEXT');assert.deepEqual(controller.get(),latest);assert.equal(api.configured.length,0);
});

test('Pro opens the requested local project ahead of recent history without inheriting a legacy firmware',async t=>{
  const name='project-link-'+(++sequence),storage=memory(),key='aiesp:v3:active:/platform/';
  const first=await fixture({store:createProjectStore({name}),storage});
  const original=first.services.project.controller.get(),linked=first.services.project.createProject({
    name:'Linked',productId:'test-s3',files:{'main/url-check.c':'int link_test;'},
  });
  await first.store.save(linked,{expectedRevision:null});
  await first.services.dispose();
  assert.equal(storage.getItem(key),original.projectId);
  const pageUrl='https://example.com/platform/?workbench=pro#projectId='+linked.projectId+'&space=program&panel=code';
  const opened=await fixture({store:createProjectStore({name}),storage,pageUrl,legacyFirmware:source('old.bin',[1,2,3])});
  t.after(()=>opened.services.dispose());
  assert.equal(opened.services.importingPage,false);
  assert.equal(opened.services.project.controller.get().projectId,linked.projectId);
  assert.equal(opened.services.project.controller.get().files['main/url-check.c'],'int link_test;');
  assert.equal(opened.api.configured.at(-1).namespace,await hashProjectBytes(linked.projectId));
  assert.equal(opened.api.loaded.length,0);
  assert.deepEqual(await opened.store.load(original.projectId),original);
  assert.equal(storage.getItem(key),linked.projectId);
  const shared=new URL(opened.services.project.share());
  assert.equal(shared.search,'?workbench=3');
  assert.deepEqual([...new URLSearchParams(shared.hash.slice(1)).keys()],['project']);
});

test('a missing or ambiguous Pro project link never writes or configures the most recent project',async t=>{
  const name='missing-project-link-'+(++sequence),storage=memory();
  const first=await fixture({store:createProjectStore({name}),storage});
  const original=first.services.project.controller.get(),active=[...storage.data];
  await first.services.dispose();
  const store=createProjectStore({name}),api=fakeApi();
  t.after(()=>store.close());
  for(const [hash,code] of [['projectId=gone','LOCAL_PROJECT_NOT_FOUND'],['projectId=','INVALID_PROJECT_LINK'],
    ['projectId=first&projectId=second','INVALID_PROJECT_LINK'],['projectId=first&autostart=1','INVALID_PROJECT_LINK']]){
    await assert.rejects(fixture({api,storage,store,pageUrl:'https://example.com/platform/?workbench=3#'+hash}),errorCode(code));
  }
  assert.equal(api.configured.length,0);
  assert.deepEqual([...storage.data],active);
  assert.equal((await store.list()).length,1);
  assert.deepEqual(await store.load(original.projectId),original);
});

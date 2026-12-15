import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProject,validateProject,importProject,exportProject,applyProjectChanges,createProjectController,projectContext,assertProjectContext,safeProjectPath,assertSafeJson} from '../web/platform/v3/project.js';
import {createCommandRegistry,commandOutcome} from '../web/platform/v3/commands.js';
import {createProjectStore,createMemoryProjectMetadata,hashProjectBytes} from '../web/platform/v3/project-storage.js';
import {createWorkspaceController,createWorkspaceState,responsiveBand,validateWorkspaceLayout,defaultWorkspaceLayout} from '../web/platform/v3/workspace.js';

const now='2026-12-10T00:00:00.000Z';
const scene={schemaVersion:'1',productId:'m5stack-k151',firmware:null,accessories:[],keyMapping:{},view:{mode:'3d'}};
let sequence=0;
const project=(changes={})=>createProject({projectId:`test-project-${++sequence}`,name:'产品验证',scene,now,...changes});
const code=value=>error=>error.code===value;
const store=(options={})=>createProjectStore({name:`project-test-${++sequence}`,now:()=>now,...options});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const tool=(name,mutates=false,properties={})=>({name,description:'Project test command',mutates,inputSchema:{type:'object',properties,additionalProperties:false}});

test('legacy scene import retains product/firmware identity but creates an independent project format',()=>{
  const imported=importProject(JSON.stringify(scene),{projectId:'legacy-test',name:'旧场景',now,validateScene:value=>({valid:value.productId==='m5stack-k151'})});
  assert.equal(imported.kind,'aiesp-project');assert.equal(imported.schemaVersion,1);assert.deepEqual(imported.scene,scene);
  assert.deepEqual(importProject(exportProject(imported)),imported);
  assert.throws(()=>importProject({...imported,schemaVersion:99}),code('UNSUPPORTED_PROJECT_VERSION'));
});

test('credentials, device snapshots, unsafe JSON and accessors are rejected without executing getters',()=>{
  const p=project();
  for(const key of ['apiKey','providerApiKey','token','authorization','password','flashImage','cpuState'])assert.throws(()=>validateProject({...p,system:{[key]:'private'}}),code('FORBIDDEN_DATA'));
  assert.throws(()=>project({scene:{...scene,firmware:{manifestUrl:'https://example.com/firmware.json?token=private'}}}),code('FORBIDDEN_DATA'));
  assert.throws(()=>importProject('{"kind":"aiesp-project","__proto__":{}}'),code('UNSAFE_KEY'));
  let invoked=false;const system={};Object.defineProperty(system,'value',{enumerable:true,get(){invoked=true;return 'unexpected';}});
  assert.throws(()=>project({system}),code('INVALID_JSON'));assert.equal(invoked,false);
  assert.throws(()=>assertSafeJson({value:NaN}),code('INVALID_JSON'));
  const cyclic={};cyclic.self=cyclic;assert.throws(()=>assertSafeJson(cyclic),code('INVALID_JSON'));
  assert.throws(()=>validateProject({...p,createdAt:undefined}),code('INVALID_JSON'));
});

test('source files stay project-relative and private credential files use a separate store',()=>{
  for(const path of ['/tmp/main.c','../main.c','main/../x.c','main\\x.c','main//x.c','C:/x.c','.git/config','.env','main/.env.development','credentials.json','main/\0x.c'])assert.throws(()=>safeProjectPath(path));
  assert.equal(safeProjectPath('main/servo_test.cpp'),'main/servo_test.cpp');
});

test('source change sets are atomic and reject stale file contents or project revisions',()=>{
  const p=project({files:{'main/main.c':'old\n'}}),context=projectContext(p);
  assert.throws(()=>applyProjectChanges(p,[{type:'writeFile',path:'main/main.c',content:'new\n'},{type:'deleteFile',path:'missing.c'}]),code('FILE_NOT_FOUND'));
  assert.equal(p.files['main/main.c'],'old\n');assert.equal(p.revision,0);
  assert.throws(()=>applyProjectChanges(p,[{type:'writeFile',path:'main/main.c',content:'new',expectedContent:'other'}]),code('FILE_CONFLICT'));
  const result=applyProjectChanges(p,[{type:'writeFile',path:'main/main.c',content:'new\n',expectedContent:'old\n'}],{expected:context,now});
  assert.equal(result.project.revision,1);assert.equal(result.files[0].addedLines,1);assert.equal(result.files[0].removedLines,1);
  assert.throws(()=>applyProjectChanges(result.project,[{type:'rename',name:'too late'}],{expected:context}),code('STALE_CONTEXT'));
});

test('controller activation prevents A to B to A responses from reusing an old session',()=>{
  const a=project(),b=project(),controller=createProjectController(a,{now,onChange:()=>{throw Error('view failure');}}),old=controller.getContext();
  controller.activate(b);
  assert.deepEqual(controller.getIdentity(),{id:b.projectId,name:b.name});
  controller.activate(a);
  assert.equal(controller.get().projectId,a.projectId);assert.equal(controller.get().revision,0);assert.equal(controller.getContext().epoch,2);
  assert.throws(()=>assertProjectContext(controller.getContext(),old),code('STALE_CONTEXT'));
  const epoch=controller.beginEpoch();assert.equal(epoch.context.epoch,3);
  assert.equal(controller.apply([{type:'rename',name:'新名称'}]).project.name,'新名称');
  assert.deepEqual(controller.getIdentity(),{id:a.projectId,name:'新名称'});
});

test('small task checkpoints carry project identity and are retained until explicitly removed',()=>{
  const p=project(),result=applyProjectChanges(p,[{type:'checkpoint',checkpoint:{taskId:'task-a',state:{completedTools:['source.write']}}}],{now});
  assert.equal(result.project.checkpoints[0].projectId,p.projectId);assert.equal(result.project.checkpoints[0].revision,0);
  assert.equal(applyProjectChanges(result.project,[{type:'removeCheckpoint',taskId:'task-a'}]).project.checkpoints.length,0);
  assert.throws(()=>applyProjectChanges(p,[{type:'checkpoint',checkpoint:{taskId:'task-a',state:{api_key:'private'}}}]),code('FORBIDDEN_DATA'));
});

test('presentation changes persist without invalidating an in-flight project tool',async()=>{
  const controller=createProjectController(project({files:{'main/main.c':'keep'}}),{now}),persistence=store(),registry=createCommandRegistry({getContext:controller.getContext}),gate=deferred(),started=deferred();
  await persistence.save(controller.get());const original=controller.getContext();
  registry.register(tool('test.presentation-read'),async()=>{started.resolve();await gate.promise;return 'current-result';});
  const task=registry.execute('test.presentation-read');await started.promise;
  const result=controller.setPresentation({space:'simulate',layouts:{'simulate:mobile':{mainView:'3d'}}},{expected:original});
  assert.deepEqual(result.context,original);assert.equal(result.project.files['main/main.c'],'keep');await persistence.save(result.project);
  assert.equal((await persistence.load(result.project.projectId)).workspace.space,'simulate');gate.resolve();assert.equal((await task).ok,true);
  controller.beginEpoch();assert.throws(()=>controller.setPresentation({space:'build'},{expected:original}),code('STALE_CONTEXT'));
});

test('presentation-only saves cannot smuggle source edits or overwrite a later content revision',async()=>{
  const controller=createProjectController(project({files:{'main/main.c':'original'}})),persistence=store();await persistence.save(controller.get());
  const presentation=controller.setPresentation({space:'program'}).project,altered=structuredClone(presentation);altered.files['main/main.c']='without-revision';
  await assert.rejects(persistence.save(altered),code('PROJECT_REVISION_REQUIRED'));
  await persistence.save(controller.apply([{type:'writeFile',path:'main/main.c',content:'new-source'}]).project);
  await assert.rejects(persistence.save(presentation),code('PROJECT_ROLLBACK'));assert.equal((await persistence.load(presentation.projectId)).files['main/main.c'],'new-source');
  const epoch=controller.beginEpoch();assert.deepEqual(epoch.project,controller.get());
});

test('export rejects configured private markers while project files remain ordinary source text',()=>{
  const marker='private-test-marker-only',p=project({files:{'main/main.c':`const char* x = "${marker}";`}});
  assert.throws(()=>exportProject(p,{forbiddenValues:[marker]}),code('FORBIDDEN_DATA'));
  assert.equal(importProject(exportProject(p)).files['main/main.c'],p.files['main/main.c']);
});

test('remote resource URLs cannot hide credentials and local resources require a content digest',()=>{
  assert.throws(()=>project({resources:[{id:'model',storage:'local'}]}),code('INVALID_RESOURCE'));
  for(const url of ['javascript:alert(1)','https://user:pass'+'@'+'example.com/x','https://example.com/x?api_key=private','https://example.com/x?token=private','http://example.com/x'])assert.throws(()=>project({resources:[{id:'model',storage:'remote',url}]}),code('FORBIDDEN_DATA'));
  assert.equal(project({resources:[{id:'model',storage:'remote',url:'./assets/test.glb'}]}).resources[0].url,'./assets/test.glb');
});

test('registry publishes JSON Schema and distinguishes a tool execution from guest consumption',async()=>{
  const controller=createProjectController(project()),registry=createCommandRegistry({getContext:controller.getContext});
  registry.register(tool('project.observe'),()=>({revision:controller.getContext().revision}));
  registry.register(tool('runtime.input'),()=>commandOutcome('consumed',{guestCycles:123}));
  assert.equal(registry.list()[0].inputSchema.type,'object');
  assert.equal((await registry.execute('project.observe')).stage,'executed');
  assert.equal((await registry.execute('runtime.input')).stage,'consumed');
});

test('schema/capability/authorization rejection occurs before handler dispatch',async()=>{
  const controller=createProjectController(project());let called=0;
  const registry=createCommandRegistry({getContext:controller.getContext,getCapabilities:()=>[],authorize:()=>false});
  registry.register({...tool('test.schema',false,{angle:{type:'number',minimum:0,maximum:180}}),inputSchema:{type:'object',properties:{angle:{type:'number',minimum:0,maximum:180}},required:['angle'],additionalProperties:false}},()=>called++);
  assert.equal((await registry.execute('test.schema',{angle:181})).error.code,'INVALID_ARGUMENTS');
  assert.equal((await registry.execute('test.schema',{angle:45})).error.code,'COMMAND_DENIED');
  registry.register({...tool('test.capability'),capabilities:['model.physics']},()=>called++);
  assert.equal((await registry.execute('test.capability')).error.code,'CAPABILITY_UNAVAILABLE');assert.equal(called,0);
  assert.throws(()=>registry.register({...tool('test.ref'),inputSchema:{$ref:'#/unused'}},()=>{}),code('INVALID_TOOL_SCHEMA'));
});

test('a guarded project write returns the new revision and duplicated requests execute once',async()=>{
  const controller=createProjectController(project()),registry=createCommandRegistry({getContext:controller.getContext});let calls=0;
  registry.register(tool('project.rename',true,{name:{type:'string'}}),(args,ctx)=>ctx.commit(()=>{calls++;return controller.apply([{type:'rename',name:args.name}],{expected:ctx.context}).context;}));
  const context=controller.getContext(),options={context,requestId:'rename-once'};
  const first=await registry.execute('project.rename',{name:'updated'},options),second=await registry.execute('project.rename',{name:'updated'},options);
  assert.equal(first.ok,true);assert.equal(first.context.revision,1);assert.equal(second.deduplicated,true);assert.equal(calls,1);
  assert.equal((await registry.execute('project.rename',{name:'another'},options)).error.code,'REQUEST_CONFLICT');
});

test('late tools cannot overwrite a user edit while awaiting an external result',async()=>{
  const controller=createProjectController(project()),registry=createCommandRegistry({getContext:controller.getContext}),gate=deferred(),started=deferred();
  registry.register(tool('project.late-write',true),async(args,ctx)=>{started.resolve();await gate.promise;return ctx.commit(()=>controller.apply([{type:'rename',name:'late'}]));});
  const task=registry.execute('project.late-write');await started.promise;controller.apply([{type:'rename',name:'human'}]);gate.resolve();
  assert.equal((await task).error.code,'STALE_CONTEXT');assert.equal(controller.get().name,'human');
});

test('only declared lifecycle tools can advance their own running epoch through commit',async()=>{
  const controller=createProjectController(project()),registry=createCommandRegistry({getContext:controller.getContext});
  registry.register({...tool('runtime.reset',true),advancesEpoch:true},(args,ctx)=>ctx.commit(()=>controller.beginEpoch()));
  const first=await registry.execute('runtime.reset');assert.equal(first.ok,true);assert.equal(first.context.epoch,1);
  registry.register(tool('runtime.undeclared-reset',true),(args,ctx)=>ctx.commit(()=>controller.beginEpoch()));
  assert.equal((await registry.execute('runtime.undeclared-reset')).error.code,'STALE_CONTEXT');
  assert.throws(()=>registry.register({...tool('runtime.read-reset'),advancesEpoch:true},()=>{}),code('INVALID_TOOL'));
  registry.register({...tool('project.switch',true),advancesEpoch:true},(args,ctx)=>ctx.commit(()=>controller.activate(project())));
  assert.equal((await registry.execute('project.switch')).error.code,'STALE_CONTEXT');
});

test('cancel immediately stops a queued or unresponsive tool and its late commit remains blocked',async()=>{
  const controller=createProjectController(project()),registry=createCommandRegistry({getContext:controller.getContext}),gate=deferred(),started=deferred();let late;
  registry.register(tool('project.cancel',true),async(args,ctx)=>{started.resolve();await gate.promise;try{ctx.commit(()=>controller.apply([{type:'rename',name:'too late'}]));}catch(error){late=error.code;}});
  const task=registry.execute('project.cancel',{}, {owner:'agent-a'});await started.promise;
  assert.equal(registry.cancel({owner:'agent-a'}),1);assert.equal((await task).error.code,'CANCELLED');
  gate.resolve();await new Promise(resolve=>setImmediate(resolve));assert.equal(late,'CANCELLED');
  const queued=registry.execute('project.cancel',{}, {owner:'agent-b'});assert.equal(registry.cancel({owner:'agent-b'}),1);assert.equal((await queued).error.code,'CANCELLED');
});

test('pending request deduplication and owner-specific cancellation preserve unrelated work',async()=>{
  const controller=createProjectController(project()),registry=createCommandRegistry({getContext:controller.getContext}),first=deferred(),second=deferred();let count=0;
  registry.register(tool('test.wait',false,{which:{type:'string'}}),args=>{count++;return args.which==='first'?first.promise:second.promise;});
  const options={requestId:'one',owner:'agent-a'},a=registry.execute('test.wait',{which:'first'},options),duplicate=registry.execute('test.wait',{which:'first'},options),b=registry.execute('test.wait',{which:'second'},{requestId:'two',owner:'human'});
  await new Promise(resolve=>setImmediate(resolve));registry.cancel({owner:'agent-a'});assert.equal((await a).error.code,'CANCELLED');assert.equal((await duplicate).error.code,'CANCELLED');
  second.resolve('human-result');assert.equal((await b).value,'human-result');assert.equal(count,2);first.resolve(null);
});

test('unknown tool errors cannot leak arbitrary provider/native error text',async()=>{
  const registry=createCommandRegistry({getContext:()=>projectContext(p)}),p=project();
  registry.register(tool('test.error'),()=>{throw Object.assign(new Error('secret-test-marker'),{code:'API_ERROR'});});
  const result=await registry.execute('test.error');assert.equal(result.error.code,'TOOL_FAILED');assert.equal(JSON.stringify(result).includes('secret-test-marker'),false);
});

test('runtime tools keep actionable causes without exposing native exception text or request details',async()=>{
  const p=project(),registry=createCommandRegistry({getContext:()=>projectContext(p)});
  const secret='private-test-marker';
  const errors={
    firmware_load:{code:'FETCH_FAILED',details:{resourceKind:'wasm',url:secret}},
    run_pause:{code:'SYSTEM_RUN_FAILED',details:{stopCode:1,trace:secret,
      motionFault:{bodyId:'sled',quantity:'speedMps',value:50.01,limit:50,extra:secret}}},
    run_start:{code:'BOOT_FAILED',details:{url:secret}},
    run_step:{code:'UNKNOWN',details:{url:secret}},
    'test.unrelated':{code:'FETCH_FAILED',details:{url:secret}},
  };
  for (const [name,failure] of Object.entries(errors)) {
    registry.register(tool(name),()=>{throw Object.assign(new Error(secret),failure);});
    const result=await registry.execute(name);
    assert.equal(result.ok,false);
    assert.equal(JSON.stringify(result).includes(secret),false);
    assert.equal(result.error.code,['run_step','test.unrelated'].includes(name)?'TOOL_FAILED':failure.code);
    if(name==='firmware_load')assert.deepEqual(result.error.details,{resourceKind:'wasm'});
    if(name==='run_pause')assert.deepEqual(result.error.details.motionFault,
      {bodyId:'sled',quantity:'speedMps',value:50.01,limit:50,unit:'m/s'});
  }
});

test('completed command history is bounded and stale cached results do not cross project sessions',async()=>{
  const controller=createProjectController(project()),registry=createCommandRegistry({getContext:controller.getContext,maxHistory:3});registry.register(tool('test.read'),()=>true);
  for(let index=0;index<10;index++)assert.equal((await registry.execute('test.read',{}, {requestId:`r-${index}`})).ok,true);
  assert.ok(registry.status().history<=3);
  const context=controller.getContext();await registry.execute('test.read',{}, {requestId:'last',context});controller.beginEpoch();
  assert.equal((await registry.execute('test.read',{}, {requestId:'last',context})).error.code,'STALE_CONTEXT');
});

test('all breakpoint edges are explicit CSS-width decisions',()=>{
  for(const [width,expected] of [[390,'mobile'],[767,'mobile'],[768,'tablet'],[1023,'tablet'],[1024,'compact'],[1439,'compact'],[1440,'desktop'],[3000,'desktop']])assert.equal(responsiveBand(width),expected);
  assert.throws(()=>responsiveBand(0),code('INVALID_VIEWPORT'));assert.throws(()=>responsiveBand(NaN),code('INVALID_VIEWPORT'));
});

test('responsive changes preserve independent desktop layouts, bindings and selection',()=>{
  const workspace=createWorkspaceController(undefined,{width:1440});workspace.addPanel({id:'custom-angle',type:'sensors',objectId:'tilt',signalId:'angle'},{groupId:'bottom-right'});workspace.setSelection({objectId:'tilt'});
  const desktop=workspace.getLayout();workspace.setWidth(390);assert.equal(workspace.getLayout().groups.length,1);workspace.setMainView('connections');workspace.setWidth(1024);workspace.setWidth(1440);
  assert.deepEqual(workspace.getLayout(),desktop);assert.deepEqual(workspace.get().selection,{objectId:'tilt'});
  workspace.setWidth(390);assert.equal(workspace.getLayout().mainView,'connections');
});

test('mobile/tablet resources and AI are mutually exclusive surfaces',()=>{
  const workspace=createWorkspaceController(undefined,{width:390});workspace.show('resources');assert.equal(workspace.get().mobileView,'project');workspace.show('ai');assert.equal(workspace.get().overlay,'ai');assert.equal(workspace.get().mobileView,'ai');
  workspace.closeOverlay();assert.equal(workspace.get().overlay,null);assert.equal(workspace.get().mobileView,'workbench');workspace.setWidth(1024);assert.equal(workspace.getLayout().visibleResources,false);assert.equal(workspace.getLayout().visibleAi,false);
});

test('panel moves, closes and restored optional Dockview payloads retain a valid layout',()=>{
  const workspace=createWorkspaceController(createWorkspaceState());const id=workspace.getLayout().panels[0].id;
  workspace.movePanel(id,{groupId:'inspector'});workspace.selectPanel(id);workspace.closePanel(id);assert.equal(workspace.getLayout().groups.some(group=>group.id==='inspector'),false);
  const layout={...workspace.getLayout(),dockview:{grid:{root:'custom-plugin'}}};workspace.setLayout(layout);assert.deepEqual(workspace.getLayout().dockview,layout.dockview);
  const broken=defaultWorkspaceLayout();broken.groups[1].panelIds.push(broken.groups[0].panelIds[0]);assert.throws(()=>validateWorkspaceLayout(broken),code('INVALID_LAYOUT'));
});

test('project persistence rejects a second writer instead of silently overwriting source',async()=>{
  const metadata=createMemoryProjectMetadata({name:`shared-test-${++sequence}`}),a=store({metadata}),b=store({metadata}),p=project({files:{'main/main.c':'original'}});
  await a.save(p);const first=await a.load(p.projectId),second=await b.load(p.projectId);
  const saved=await a.save(applyProjectChanges(first,[{type:'writeFile',path:'main/main.c',content:'first writer'}]).project);
  assert.equal(saved.persistent,false);assert.ok(saved.warning);
  await assert.rejects(b.save(applyProjectChanges(second,[{type:'writeFile',path:'main/main.c',content:'second writer'}]).project),code('PROJECT_CONFLICT'));
  assert.equal((await a.load(p.projectId)).files['main/main.c'],'first writer');
});

test('a source mutation cannot bypass revision checks and a stale tab cannot restore an old epoch',async()=>{
  const persistence=store(),p=project({files:{'main/main.c':'original'}});await persistence.save(p);
  await persistence.save(Object.fromEntries(Object.entries(p).reverse()));
  const altered=structuredClone(p);altered.files['main/main.c']='without-revision';await assert.rejects(persistence.save(altered),code('PROJECT_REVISION_REQUIRED'));
  const controller=createProjectController(p);controller.beginEpoch();await persistence.save(controller.get());
  await assert.rejects(persistence.save(p),code('PROJECT_ROLLBACK'));assert.equal((await persistence.load(p.projectId)).epoch,1);assert.equal((await persistence.load(p.projectId)).files['main/main.c'],'original');
});

test('assets deduplicate by digest, return owned bytes and upgrade imported caches to source',async()=>{
  const persistence=store({quotaBytes:100}),data=new Uint8Array([1,2,3]),first=await persistence.putAsset(data,{kind:'cache'}),second=await persistence.putAsset(data,{kind:'source'});
  assert.equal(first.sha256,await hashProjectBytes(data));assert.equal(second.deduplicated,true);assert.equal(second.kind,'source');assert.equal((await persistence.usage()).usedBytes,3);
  data[0]=99;const read=await persistence.getAsset(first.sha256);assert.equal(read[0],1);read[0]=88;assert.equal((await persistence.getAsset(first.sha256))[0],1);
});

test('quota eviction removes only unreferenced rebuildable assets and keeps unique inputs',async()=>{
  const persistence=store({quotaBytes:10}),source=await persistence.putAsset(new Uint8Array([1,1,1,1,1,1])),cache=await persistence.putAsset(new Uint8Array([2,2,2,2]),{kind:'cache'}),added=await persistence.putAsset(new Uint8Array([3,3,3,3]));
  assert.deepEqual(added.evicted,[cache.sha256]);assert.equal(await persistence.getAsset(cache.sha256),null);assert.equal((await persistence.getAsset(source.sha256)).byteLength,6);
  await assert.rejects(persistence.putAsset(new Uint8Array([4])),code('STORAGE_QUOTA'));assert.equal((await persistence.usage()).usedBytes,10);
});

test('local project references protect assets and missing/incorrect inputs fail atomically',async()=>{
  const persistence=store({quotaBytes:100000}),asset=await persistence.putAsset('model-input',{kind:'cache'}),p=project({resources:[{id:'model',storage:'local',sha256:asset.sha256,bytes:asset.bytes}]});
  await persistence.save(p);await assert.rejects(persistence.removeAsset(asset.sha256),code('ASSET_IN_USE'));
  const bad=applyProjectChanges(p,[{type:'set',field:'resources',value:[{id:'model',storage:'local',sha256:asset.sha256,bytes:999}]}]).project;
  await assert.rejects(persistence.save(bad),code('ASSET_HASH_MISMATCH'));assert.equal((await persistence.load(p.projectId)).revision,0);
  const missing=project({resources:[{id:'missing',storage:'local',sha256:'a'.repeat(64)}]});await assert.rejects(persistence.save(missing),code('MISSING_ASSET'));assert.equal(await persistence.load(missing.projectId),null);
});

test('quota-failed autosave keeps the last stored source and unique asset unchanged',async()=>{
  const p=project({files:{'main/main.c':'old'}}),quota=new TextEncoder().encode(exportProject(p)).length+20,persistence=store({quotaBytes:quota}),asset=await persistence.putAsset(new Uint8Array([1,2,3]));
  await persistence.save(p);const next=applyProjectChanges(p,[{type:'writeFile',path:'main/main.c',content:'x'.repeat(5000)}]).project;
  await assert.rejects(persistence.save(next),code('STORAGE_QUOTA'));assert.equal((await persistence.load(p.projectId)).files['main/main.c'],'old');assert.deepEqual(await persistence.getAsset(asset.sha256),new Uint8Array([1,2,3]));
});

test('deleting a project releases references but retains its source inputs until explicit removal',async()=>{
  const persistence=store(),asset=await persistence.putAsset('unique-model'),p=project({resources:[{id:'asset',storage:'local',sha256:asset.sha256}]});await persistence.save(p);
  assert.equal(await persistence.remove(p.projectId),true);assert.ok(await persistence.getAsset(asset.sha256));await assert.rejects(persistence.removeAsset(asset.sha256),code('ASSET_IN_USE'));
  assert.equal(await persistence.removeAsset(asset.sha256,{allowSource:true}),true);assert.equal((await persistence.usage()).usedBytes,0);
});

test('portable bundles include original local assets and import source plus assets atomically',async()=>{
  const a=store(),input=new Uint8Array(70001);for(let index=0;index<input.length;index++)input[index]=index%251;
  const asset=await a.putAsset(input),p=project({files:{'main/main.c':'return 0;'},resources:[{id:'model',storage:'local',sha256:asset.sha256,bytes:input.byteLength}]});await a.save(p);
  const bundle=await a.exportBundle(p.projectId),b=store(),result=await b.importBundle(bundle);
  assert.equal(result.project.projectId,p.projectId);assert.deepEqual(await b.getAsset(asset.sha256),input);assert.deepEqual((await b.load(p.projectId)).files,p.files);
  const altered=JSON.parse(bundle);altered.assets[0].base64='AQ==';await assert.rejects(store().importBundle(altered),code('ASSET_HASH_MISMATCH'));
});

test('bundle failure leaves neither half a project nor partial asset records',async()=>{
  const a=store(),asset=await a.putAsset('unique-input'),p=project({resources:[{id:'model',storage:'local',sha256:asset.sha256}]});await a.save(p);const bundle=await a.exportBundle(p);
  const b=store({quotaBytes:1});await assert.rejects(b.importBundle(bundle),code('STORAGE_QUOTA'));assert.equal(await b.load(p.projectId),null);assert.equal(await b.getAsset(asset.sha256),null);assert.equal((await b.usage()).usedBytes,0);
  const unrelated=JSON.parse(bundle);unrelated.project.resources=[];await assert.rejects(store().importBundle(unrelated),code('INVALID_BUNDLE'));
});

test('storage write failures are visible rather than reported as durable memory saves',async()=>{
  const metadata=createMemoryProjectMetadata({name:`fail-test-${++sequence}`}),base=metadata.batch;metadata.batch=async()=>{throw Object.assign(new Error('private-provider-body'),{name:'QuotaExceededError'});};
  const persistence=store({metadata}),p=project();await assert.rejects(persistence.save(p),code('STORAGE_QUOTA'));assert.equal(await persistence.load(p.projectId),null);metadata.batch=base;
  assert.equal((await persistence.save(p)).project.projectId,p.projectId);
});

test('asset corruption is detected before bytes are returned',async()=>{
  const records=new Map(),metadata=createMemoryProjectMetadata({name:`corrupt-test-${++sequence}`,records}),persistence=store({metadata}),asset=await persistence.putAsset('original');
  records.get(`blob/${asset.sha256}`).value[0]=0;await assert.rejects(persistence.getAsset(asset.sha256),code('STORAGE_CORRUPT'));
});

test('failed external cache unlink retains a recovery receipt and can be retried',async()=>{
  const files=new Map();let failRemove=true;
  const blobs={async put(hash,data){files.set(hash,data.slice());},async get(hash){return files.get(hash)?.slice()||null;},async remove(hash){if(failRemove)throw Error('transient unlink failure');files.delete(hash);}};
  const persistence=store({blobs,quotaBytes:3}),cache=await persistence.putAsset(new Uint8Array([1,1,1]),{kind:'cache'}),replacement=await persistence.putAsset(new Uint8Array([2,2,2]));
  assert.equal(replacement.warnings.length,1);assert.equal((await persistence.usage()).pendingFileCleanupBytes,3);assert.ok(files.has(cache.sha256));
  failRemove=false;assert.equal((await persistence.collectGarbage()).removed,1);assert.equal(files.has(cache.sha256),false);assert.equal((await persistence.usage()).pendingFileCleanupBytes,0);
});

test('garbage collection cannot unlink an asset reimported after an interrupted delete',async()=>{
  const files=new Map();let failRemove=true;
  const blobs={async put(hash,data){files.set(hash,data.slice());},async get(hash){return files.get(hash)?.slice()||null;},async remove(hash){if(failRemove)throw Error('transient unlink failure');files.delete(hash);}};
  const persistence=store({blobs}),input=new Uint8Array([9,9,9]),asset=await persistence.putAsset(input,{kind:'cache'});await persistence.removeAsset(asset.sha256);
  assert.equal((await persistence.usage()).pendingFileCleanupBytes,3);await persistence.putAsset(input,{kind:'cache'});failRemove=false;await persistence.collectGarbage();
  assert.deepEqual(await persistence.getAsset(asset.sha256),input);assert.ok(files.has(asset.sha256));assert.equal((await persistence.usage()).pendingFileCleanupBytes,0);
});

test('a write waiting for a storage lock cannot save after its owner closes',async()=>{
  const gate=deferred(),metadata=createMemoryProjectMetadata({name:`close-test-${++sequence}`}),persistence=store({metadata,withLock:async fn=>{await gate.promise;return fn();}}),p=project(),task=persistence.save(p);
  persistence.close();gate.resolve();await assert.rejects(task,code('STORAGE_CLOSED'));assert.equal(await metadata.read(`project/${p.projectId}`),null);
});

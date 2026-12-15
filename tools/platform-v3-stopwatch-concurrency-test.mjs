import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDefaultScene} from '../web/platform/catalog.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createWorkbenchServices} from '../web/platform/v3/workbench-services.js';
import {createCommandRegistry} from '../web/platform/v3/commands.js';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
import {reviewFirmware,recordFirmwareStep,needsBuild,claimsBuild} from '../web/platform/v3/agent/firmware-review.js';

const wasmBytes=await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url));
const products=JSON.parse(await readFile(new URL('../web/platform/catalog/products.json',import.meta.url),'utf8')).items;
const watch=products.find(item=>item.id==='m5stack-stopwatch'),file='main/main.c';
const catalog={products:[watch],accessories:[],firmwares:[]};
const shell={id:'strap',name:'StopWatch strap',parts:[{id:'tab',shape:'box',sizeM:[.008,.004,.006]}]};
async function fixture(t){
  const state={scene:createDefaultScene(catalog,watch.id),product:watch,stats:{},status:'configured'};
  const api={observe:async()=>structuredClone(state),subscribe:()=>()=>{},capabilities:async()=>({})};
  const services=await createWorkbenchServices({api,catalog,store:createProjectStore({name:'stopwatch-review',indexedDB:null}),
    getScene:()=>state.scene,pageUrl:'https://example.com/?workbench=3&example=none',storage:null});
  t.after(()=>services.dispose());
  return services;
}

function agent(t,services,turn,{draft=()=>false,events=[],onEvent=()=>{}}={}){
  const {registry,project}=services,{getContext,changeSince}=project.controller;
  return createAgentSession({registry,getContext,changeSince,wasmBytes,worker:false,hasSourceDraft:draft,
    getControllerContext:()=>project.getControllerContext(),provider:{complete:turn},
    onEvent:event=>{events.push(event);onEvent(event);}}).then(session=>{t.after(()=>session.dispose());return session;});
}
const tool=(name,args={})=>({name,arguments:args,id:name});
const read=()=>tool('project_read_file',{path:file});
const write=()=>tool('project_write_file',{path:file,content:'// agent edit'});
const calls=(...tools)=>({toolCalls:tools});
const userEdit=services=>services.execute('project_write_file',{path:file,content:'// human edit'});
const modelEdit=services=>services.execute('model_save',shell);

test('source-only requests follow model transactions without retrying a single tool',async t=>{
  const s=await fixture(t),events=[],before=s.project.controller.getContext();
  const session=await agent(t,s,async({turn})=>{
    if(turn===1)return calls(read());
    if(turn===2){
      await modelEdit(s);
      await s.execute('model_part_set',{modelId:shell.id,part:{...shell.parts[0],color:'#ffee41'}});
      return calls(write());
    }
    return {text:'Source edited.'};
  },{events});
  const outcome=await session.run('Implement the timer');
  assert.equal(outcome.status,'completed');
  assert.deepEqual(outcome.toolReceipts.map(t=>t.result.name),['project_read_file','project_write_file']);
  assert.equal(events.filter(e=>e.type==='model_revision').length,1);
  const project=s.project.controller.get();
  assert.equal(project.revision,before.revision+3);
  assert.equal(project.files[file],'// agent edit');
  assert.equal(project.models[0].parts[0].color,'#ffee41');
});

for(const kind of ['source','edit then undo','mixed transaction','project','session','mixed batch','prior geometry','draft']){
  test('a late reply never writes through '+kind,async t=>{
    const s=await fixture(t),controller=s.project.controller;
    const before=controller.get(),events=[];
    let dirty=false;
    const session=await agent(t,s,async({turn})=>{
      if(turn===1)return calls(kind==='prior geometry'?tool('model_context'):read());
      assert.equal(turn,2);
      if(kind==='source'||kind==='edit then undo')await userEdit(s);
      if(kind==='edit then undo')await s.execute('project_write_file',{path:file,content:before.files[file]});
      if(kind==='session')controller.beginEpoch();
      if(kind==='project')controller.activate({...before,projectId:'other'});
      if(kind==='mixed transaction')controller.apply([{type:'rename',name:'Retained title'},{type:'set',field:'models',value:[]}]);
      if(kind==='draft')dirty=true;
      await modelEdit(s);
      return kind==='mixed batch'?calls(write(),tool('model_remove',{id:shell.id})):calls(write());
    },{draft:()=>dirty,events});
    const result=await session.run('Implement a timer');
    assert.equal(result.status,'failed');
    assert.equal(result.error.code,kind==='draft'?'SOURCE_DRAFT':'STALE_CONTEXT');
    assert.equal(events.filter(event=>event.type==='tool_start').length,1);
    assert.equal(controller.get().files[file],kind==='source'?'// human edit':before.files[file]);
    assert.equal(controller.get().models[0].id,shell.id);
    if(kind==='source'||kind==='edit then undo')assert.equal(result.error.kind,'source');
    if(kind==='session'||kind==='project')assert.equal(result.error.kind,kind);
  });
}

test('a draft entered just before acceptance blocks a whole-file write',async t=>{
  const s=await fixture(t),before=s.project.controller.get();
  let dirty=false;
  const session=await agent(t,s,async()=>calls(write()),{draft:()=>dirty,onEvent:event=>{
    if(event.type==='tool_start')dirty=true;
  }});
  const result=await session.run('Change the file');
  assert.equal(result.error.code,'SOURCE_DRAFT');
  assert.deepEqual(s.project.controller.get(),before);
});

test('model drafts can cross source edits but cannot overwrite another model edit, even if reverted',async t=>{
  const s=await fixture(t),c=s.project.controller;
  await modelEdit(s);
  const start=c.getContext();
  await userEdit(s);
  assert.ok(c.canKeepModelDraft(start));
  await s.execute('model_part_set',{modelId:shell.id,part:{...shell.parts[0],name:'other'}});
  await modelEdit(s);
  assert.equal(c.canKeepModelDraft(start),false);
  const current=c.getContext();
  c.beginEpoch();
  assert.equal(c.canKeepModelDraft(current),false);
  assert.equal(c.changeSince(start),'session');
});

test('old requests are never admitted just because only models have changed',async t=>{
  const s=await fixture(t),context=s.project.controller.getContext();
  await modelEdit(s);
  for(const [name,args] of [['firmware_status',{}],['project_write_file',{path:file,content:'stale'}]]){
    const result=await s.registry.execute(name,args,{context});
    assert.equal(result.error.code,'STALE_CONTEXT');
  }
});

test('in-flight commands keep mixed tasks, foreign reads and model writes strictly versioned',async t=>{
  const s=await fixture(t),c=s.project.controller;
  const registry=createCommandRegistry({getContext:c.getContext,changeSince:c.changeSince});
  t.after(()=>registry.close());
  let commits=0;
  for(const [name,mutates] of [['firmware_build',true],['firmware_status',false],['project_read_file',false],
    ['model_context',false],['project_write_file',true]]){
    registry.register({name,description:name,mutates},async(args,transaction)=>{
      c.apply([{type:'set',field:'models',value:[]}]);
      if(mutates)transaction.commit(()=>{commits++;});
    });
  }
  for(const [name,sourceOnly] of [['firmware_status',false],['firmware_build',false],['model_context',true],['project_write_file',true]]){
    const result=await registry.execute(name,{},{sourceOnly});
    assert.equal(result.error?.code,'STALE_CONTEXT',name);
  }
  assert.equal(commits,0);
  assert.ok((await registry.execute('project_read_file',{},{sourceOnly:true})).ok);
  assert.ok((await registry.execute('firmware_build')).ok);
  assert.equal(commits,1);
});

test('only a matching executed build establishes compilation of the edited firmware',async()=>{
  const operation={filesChanged:new Set([file]),prompt:'实现秒表',controllerContext:{id:'primary',firmwareRoot:'',productId:watch.id}};
  const status={controllerId:'primary',productId:watch.id,root:'',buildState:'current',sourceFingerprint:'new',builtFingerprint:'new'};
  const check=overrides=>reviewFirmware(operation,{project:{},inspect:async()=>({...status,...overrides})});
  const build={name:'firmware_build',ok:true,stage:'executed',value:{sourceFingerprint:'new',device:{productId:watch.id}}};
  assert.equal(await check(),'unverified');
  recordFirmwareStep(operation,{...build,stage:'queued'});
  assert.equal(await check(),'unverified');
  recordFirmwareStep(operation,build);
  for(const mismatch of [{builtFingerprint:'old'},{sourceFingerprint:'edited'},{buildState:'stale'},{controllerId:'peer'},{productId:'other'},{root:'firmware/peer/'}]){
    assert.equal(await check(mismatch),'unverified');
  }
  assert.equal(await check(),null);
  recordFirmwareStep(operation,{name:'run_assert_serial',ok:false,error:{code:'WAIT_TIMEOUT'}});
  assert.equal(await check(),'assertion_failed');
  recordFirmwareStep(operation,{...build,ok:false,error:{code:'BUILD_FAILED'}});
  assert.equal(await check(),'unverified');
  assert.equal(needsBuild({filesChanged:new Set(),prompt:'请编译验证'}),true);
  assert.equal(needsBuild({filesChanged:new Set(['notes.txt']),prompt:'只检查源码，不要编译'}),false);
});

test('explicit compilation or a claimed success needs evidence even with no new file edits',async()=>{
  for(const prompt of ['编译验证，不要运行','只编译不启动','Compile but do not run','Do not run, just build']){
    assert.equal(needsBuild({filesChanged:new Set(),prompt}),true,prompt);
  }
  for(const prompt of ['请先别编译','不需要重新编译','如何编译','Do not build','Build a watch case','Edit without compiling']){
    assert.equal(needsBuild({filesChanged:new Set(),prompt}),false,prompt);
  }
  for(const reply of ['编译验证已完成。','编译通过','Compiled successfully']){
    const operation={filesChanged:new Set(),prompt:'实现秒表',buildClaim:claimsBuild(reply)};
    assert.equal(await reviewFirmware(operation,{}),'unverified');
  }
});

test('one controller cannot verify a different source directory',async()=>{
  const project={controllers:{targets:[{id:'primary',firmwareScopeId:'primary'},{id:'peer',firmwareScopeId:'peer'}],
    firmwareScopes:[{id:'primary',root:''},{id:'peer',root:'firmware/peer/'}]}};
  const operation={filesChanged:new Set(['firmware/peer/main/main.c']),controllerContext:{id:'peer'}};
  recordFirmwareStep(operation,{name:'firmware_build',ok:true,stage:'executed',value:{sourceFingerprint:'same'}});
  const inspect=async controllerId=>({controllerId,buildState:'current',sourceFingerprint:'same',builtFingerprint:'same'});
  assert.equal(await reviewFirmware(operation,{project,inspect}),'unverified');
});

test('model tools describe CAD limitations and reject a pretend subtraction before saving',async t=>{
  const s=await fixture(t);
  const context=await s.execute('model_context');
  assert.equal(context.geometry.booleanSubtract,false);
  assert.equal(context.geometry.printMeshExport,false);
  const before=s.project.controller.get();
  await assert.rejects(s.execute('model_save',{...shell,parts:[{...shell.parts[0],operation:'subtract'}]}),{code:'INVALID_ARGUMENTS'});
  assert.deepEqual(s.project.controller.get(),before);
  await modelEdit(s);
  const part=await s.execute('model_part_read',{modelId:shell.id,partId:'tab'});
  assert.deepEqual(part.relativeTo,{kind:'model',id:shell.id,name:shell.name});
  assert.equal(part.assemblyPositionM,null);
});

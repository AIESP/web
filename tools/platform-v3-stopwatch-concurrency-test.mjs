import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {installAutomation} from '../web/platform/automation.js';
import {createDefaultScene} from '../web/platform/catalog.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createWorkbenchServices} from '../web/platform/v3/workbench-services.js';
import {createCommandRegistry} from '../web/platform/v3/commands.js';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
import {createPartReview} from '../web/platform/v3/agent/part-review.js';
import {createProvider} from '../web/platform/v3/agent/provider.js';
import {reviewFirmware,recordSourceStep,recordFirmwareStep,needsBuild,claimsBuild,needsSerialCheck,claimsSerialCheck,missingSourceEdit,editOnly} from '../web/platform/v3/agent/firmware-review.js';

const wasmBytes=await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url));
const products=JSON.parse(await readFile(new URL('../web/platform/catalog/products.json',import.meta.url),'utf8')).items;
const watch=products.find(item=>item.id==='m5stack-stopwatch'),file='main/main.c';
const catalog={products:[watch],accessories:[],firmwares:[]};
const shell={id:'strap',name:'StopWatch strap',parts:[{id:'tab',shape:'box',sizeM:[.008,.004,.006]}]};
async function fixture(t,override){
  const state={scene:createDefaultScene(catalog,watch.id),product:watch,stats:{},status:'configured'};
  const api=override??{observe:async()=>structuredClone(state),subscribe:()=>()=>{},capabilities:async()=>({})};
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

for(const kind of ['during request','during backoff','late mixed batch','user source','draft']){
  test('model retry respects dependencies without replaying a write / '+kind,async t=>{
    const s=await fixture(t),events=[];
    let retry=0,dirty=false,changed=false;
    const session=await agent(t,s,async({turn})=>{
      if(turn===1)return calls(read());
      if(turn===2)return calls(write());
      if(turn===3&&!retry++){
        if(kind!=='during backoff')await modelEdit(s);
        if(kind==='user source')await userEdit(s);
        if(kind==='draft')dirty=true;
        throw Object.assign(new Error('test timeout'),{code:'MODEL_TIMEOUT',retryable:true});
      }
      if(kind==='late mixed batch')return calls(write(),tool('model_remove',{id:shell.id}));
      return {text:'Review the saved changes.'};
    },{events,draft:()=>dirty,onEvent:event=>{
      if(kind==='during backoff'&&!changed&&event.type==='state'&&event.state.phase==='retry'){
        changed=true;
        s.project.controller.apply([{type:'set',field:'models',value:[shell]}]);
      }
    }});
    const result=await session.run('Edit the timer');
    const state=s.project.controller.get(),blocked=['late mixed batch','user source','draft'].includes(kind);
    assert.equal(result.status,blocked?'failed':'completed');
    assert.equal(events.filter(e=>e.type==='tool_start'&&e.call.name==='project_write_file').length,1);
    if(blocked)assert.equal(result.error.code,kind==='draft'?'SOURCE_DRAFT':'STALE_CONTEXT');
    else{
      assert.equal(events.filter(e=>e.type==='model_revision').length,1);
      assert.equal(retry,2);
    }
    assert.equal(state.files[file],kind==='user source'?'// human edit':'// agent edit');
    assert.equal(state.models[0].id,shell.id);
  });
}

test('whole-file AI writes require a full read in this task or explicit compare-and-swap',async t=>{
  const s=await fixture(t),human='// human draft\n'.repeat(175);
  await s.execute('project_write_file',{path:file,content:human});
  for(const first of [null,read(),tool('project_read_file',{path:file,startLine:8,lines:400})]){
    const session=await agent(t,s,async({turn})=>{
      if(first&&turn===1)return calls(first);
      if(turn===(first?2:1))return calls(write());
      return {text:'Check the edit.'};
    });
    const result=await session.run('Replace source');
    const receipt=result.toolReceipts.at(-1).result;
    assert.equal(receipt.error.code,'READ_BEFORE_WRITE');
    assert.deepEqual(receipt.attempt.paths,[file]);
    assert.equal(s.project.controller.get().files[file],human);
  }
  const cas=await agent(t,s,async({turn})=>turn===1?calls(tool('project_write_file',{path:file,content:'edits',expectedContent:human})):{text:'Edited.'});
  assert.equal((await cas.run('Update source')).toolReceipts.at(-1).result.stage,'applied');
  const stale=await agent(t,s,async()=>calls(tool('project_write_file',{path:file,content:'overwritten',expectedContent:human})));
  assert.equal((await stale.run('Update source')).error.code,'FILE_CONFLICT');
  assert.equal(s.project.controller.get().files[file],'edits');
  const other=await agent(t,s,async({turn})=>turn===1?calls(tool('project_write_file',{path:'notes.txt',content:'new'})):{text:'New note.'});
  assert.equal((await other.run('Add a note')).toolReceipts[0].result.ok,true);
  assert.equal(s.project.controller.get().files['notes.txt'],'new');
});

for(const condition of [null,'// invented baseline']){
  test('an incorrect precondition on unchanged, fully observed text is rejected and correctable / '+condition,async t=>{
    const s=await fixture(t);
    await userEdit(s);
    const before=s.project.controller.get();
    const session=await agent(t,s,async({turn})=>{
      if(turn===1)return calls(read());
      if(turn===2)return calls(tool('project_write_file',{path:file,content:'// unwanted',expectedContent:condition}));
      if(turn===3){
        assert.deepEqual(s.project.controller.get(),before);
        return calls(tool('project_replace_text',{path:file,oldText:'human',newText:'reviewed'}));
      }
      return {text:'Edited.'};
    });
    const outcome=await session.run('Replace one word in the comment');
    const [,rejected,corrected]=outcome.toolReceipts.map(item=>item.result);
    assert.equal(rejected.error.code,'EXPECTED_CONTENT_MISMATCH');
    assert.equal(rejected.stage,'rejected');
    assert.equal(corrected.value.files[0].readBack,true);
    assert.equal(s.project.controller.get().files[file],'// reviewed edit');
    assert.equal(s.project.controller.get().revision,before.revision+1);
    await assert.rejects(s.execute('project_write_file',{path:file,content:'// unwanted',expectedContent:condition}),{code:'FILE_CONFLICT'});
  });
}

test('a real edit still stops an AI write with a mistaken create-only condition',async t=>{
  const s=await fixture(t);
  const session=await agent(t,s,async({turn})=>{
    if(turn===1)return calls(read());
    if(turn===2)await userEdit(s);
    return calls(tool('project_write_file',{path:file,content:'// unwanted',expectedContent:null}));
  });
  const result=await session.run('Edit source');
  assert.equal(result.error.code,'STALE_CONTEXT');
  assert.equal(s.project.controller.get().files[file],'// human edit');
});

test('intentional edit-only tasks distinguish reading back from compilation or failed writes',async()=>{
  const op={prompt:'仅改一行并读回，不用编译或启动。',filesChanged:new Set()};
  const readback={name:'project_read_file',ok:true,stage:'executed',value:{path:file,startLine:1,truncated:false}};
  const write={name:'project_replace_text',ok:true,stage:'applied',value:{files:[{path:file}]}};
  recordSourceStep(op,{name:'project_write_file',ok:false,attempt:{paths:[file]}});
  assert.ok(op.unwritten.has(file));
  recordSourceStep(op,readback);
  recordSourceStep(op,write);
  assert.equal(op.unwritten.size,0);
  assert.equal(op.readBack,undefined);
  assert.equal(editOnly(op),true);
  assert.equal(needsBuild(op),false);
  recordSourceStep(op,readback);
  assert.ok(op.readBack.has(file));
  recordSourceStep(op,write);
  assert.equal(op.readBack.size,0);
  for(const prompt of ['Compile the changes','只修改，不用编译。随后编译验证','实现秒表']){
    assert.equal(needsBuild({...op,prompt}),true,prompt);
  }
  assert.equal(editOnly({...op,prompt:'Edit without compiling'}),true);
  assert.equal(await reviewFirmware({...op,buildClaim:true},{}),'unverified');
  assert.equal(await reviewFirmware({...op,buildAttempts:1},{}),'unverified');
});

test('a different target, image or assertion cannot clear an earlier failure',async()=>{
  const operation={filesChanged:new Set(),prompt:'编译验证'};
  const artifact={path:'app.bin',offset:65536,sha256:'a'.repeat(64)};
  const build=controllerId=>({name:'firmware_build',stage:'executed',ok:true,value:{controllerId,sourceFingerprint:'now',
    device:{productId:watch.id},artifacts:[artifact]}});
  const check=(values={},passed=true)=>({name:'run_assert_serial',ok:passed,stage:passed?'asserted':'rejected',
    [passed?'value':'attempt']:{controllerId:'primary',productId:watch.id,includes:'WATCH_MS=',port:'uart0',fromNow:true,
      firmware:{segments:[artifact]},...values}});
  const review=()=>reviewFirmware(operation,{project:{},inspect:async controllerId=>({controllerId,buildState:'current',productId:watch.id,
    sourceFingerprint:'now',builtFingerprint:'now'})});
  recordFirmwareStep(operation,{name:'firmware_build',ok:false,attempt:{controllerId:'secondary'}});
  recordFirmwareStep(operation,build('primary'));
  assert.equal(await review(),'unverified');
  recordFirmwareStep(operation,build('secondary'));
  assert.equal(await review(),null);
  recordFirmwareStep(operation,check({},false));
  for(const values of [{controllerId:'secondary'},{includes:'OK'},{port:'usb'},{fromNow:false},{productId:'other'},
    {firmware:{segments:[{...artifact,sha256:'old'}]}},{firmware:{segments:[{...artifact,offset:0}]}},{firmware:{}}]){
    recordFirmwareStep(operation,check(values));
    assert.equal(await review(),'assertion_failed');
  }
  recordFirmwareStep(operation,check());
  assert.equal(await review(),null);
  assert.equal(operation.assertions,5);
  recordFirmwareStep(operation,build('primary'));
  operation.receipts.get('primary').artifacts=[{...artifact,sha256:'new-image'}];
  assert.equal(await review(),'assertion_failed');
});

test('a preceding read in the same assistant batch does not authorize a blind full write',async t=>{
  const s=await fixture(t);
  await userEdit(s);
  const session=await agent(t,s,async({turn})=>turn===1?calls(read(),write()):{text:'Read first.'});
  const result=await session.run('Implement a timer',{toolDiscovery:true});
  assert.equal(result.toolReceipts.at(-1).result.error.code,'READ_BEFORE_WRITE');
  assert.equal(s.project.controller.get().files[file],'// human edit');
});

for(const kind of ['model','source']){
  test('a paused model retry retains the concurrent edit guard / '+kind,async t=>{
    const s=await fixture(t);
    let tries=0,paused;
    const session=await agent(t,s,async({turn})=>{
      if(turn===1)return calls(read());
      if(!tries++){
        await modelEdit(s);
        throw Object.assign(new Error('test timeout'),{code:'MODEL_TIMEOUT',retryable:true});
      }
      if(kind==='model')return calls(tool('model_save',{...shell,name:'stale edit'}));
      return {text:'Read complete.'};
    },{onEvent:event=>{
      if(event.type==='error'&&event.retryable)paused=session.suspend();
    }});
    const first=await session.run('Review the timer',{toolDiscovery:true});
    assert.equal(first.status,'paused');
    const saved=await paused;
    assert.equal(saved.config.retryRevision,true);
    const result=await session.resume(saved);
    if(kind==='model')assert.equal(result.error?.code,'STALE_CONTEXT');
    else assert.equal(result.status,'completed');
    assert.equal(s.project.controller.get().models[0].name,shell.name);
  });
}

test('host read-back verifies the exact change and authorizes only a later, fully observed correction',async t=>{
  for(const full of [true,false]){
    const s=await fixture(t),content='// original\n// preserved';
    await s.execute('project_write_file',{path:file,content});
    const session=await agent(t,s,async({turn})=>{
      if(turn===1)return calls(tool('project_read_file',{path:file,lines:full?20:1}));
      if(turn===2)return calls(tool('project_replace_text',{path:file,oldText:'original',newText:'$& new'}));
      if(turn===3)return calls(tool('project_write_file',{path:file,content:'// corrected\n// preserved'}));
      return {text:'Review changes.'};
    });
    const result=await session.run('仅修改源码，不用编译',{toolDiscovery:true});
    const [,patch,replace]=result.toolReceipts.map(r=>r.result);
    assert.equal(patch.value.files[0].readBack,true);
    assert(!JSON.stringify(patch.value).includes('preserved'));
    if(full){
      assert.equal(replace.stage,'applied');
      assert.equal(replace.value.files[0].readBack,true);
    }else assert.equal(replace.error?.code,'READ_BEFORE_WRITE');
    assert.equal(s.project.controller.get().files[file],full?'// corrected\n// preserved':'// $& new\n// preserved');
    const op={filesChanged:new Set()};
    recordSourceStep(op,patch);
    assert.ok(op.readBack.has(file));
    recordSourceStep(op,{...patch,value:{files:[{path:file,readBack:false}]}});
    assert.ok(!op.readBack.has(file)&&op.unwritten.has(file));
  }
});

test('a concurrent human edit after read-back still wins over the next correction',async t=>{
  const s=await fixture(t);
  await userEdit(s);
  const session=await agent(t,s,async({turn})=>{
    if(turn===1)return calls(read());
    if(turn===2)return calls(tool('project_replace_text',{path:file,oldText:'human edit',newText:'agent'}));
    await userEdit(s);
    return calls(write());
  });
  assert.equal((await session.run('修改源码')).error.code,'STALE_CONTEXT');
  assert.equal(s.project.controller.get().files[file],'// human edit');
});

test('only explicit checks and claims require serial evidence, not a print statement or a compile-only request',async()=>{
  const op={filesChanged:new Set(),controllerContext:{id:'chassis'}};
  for(const prompt of ['检查串口输出','请运行固件并验证输出','验证一下 UART0 日志','verify the serial output','Check UART1 messages']){
    assert.equal(needsSerialCheck({...op,prompt}),true,prompt);
    assert.equal(await reviewFirmware({...op,prompt},{}),'assertion_missing',prompt);
  }
  for(const prompt of ['在串口输出 HELLO 并编译验证，不要启动。','只读，告诉我如何验证串口输出','不要检查串口输出','跳过验证串口输出','How do I verify serial output?','print to serial without checking it','Do not verify serial output']){
    assert.equal(needsSerialCheck({...op,prompt}),false,prompt);
  }
  for(const output of ['串口验证已成功。','UART0 输出检查通过','Serial output check passed.']){
    assert.ok(claimsSerialCheck(output));
    assert.equal(await reviewFirmware({...op,serialClaim:claimsSerialCheck(output)},{}),'assertion_missing');
  }
  for(const output of ['串口检查通过后再修改','还没验证串口。','Output was not verified.'])assert.equal(claimsSerialCheck(output),false);
  const verify=id=>recordFirmwareStep(op,{name:'run_assert_serial',ok:true,stage:'asserted',value:{controllerId:id,includes:'HELLO'}});
  op.prompt='验证串口输出';
  verify('primary');
  assert.equal(await reviewFirmware(op,{}),'assertion_missing');
  verify('chassis');
  assert.equal(await reviewFirmware(op,{}),null);
});

test('a successful current build does not certify a missing runtime check',async()=>{
  const op={filesChanged:new Set(),prompt:'编译固件并验证串口输出'};
  recordFirmwareStep(op,{name:'firmware_build',ok:true,stage:'executed',value:{controllerId:'primary',sourceFingerprint:'v1'}});
  const inspect=async controllerId=>({controllerId,buildState:'current',sourceFingerprint:'v1',builtFingerprint:'v1'});
  assert.equal(await reviewFirmware(op,{inspect}),'assertion_missing');
  assert.equal(op.builds,1);
  assert.equal(op.assertions,0);
});

test('an explicit inspection task cannot discover or invoke mutating tools, even with an exact name',async t=>{
  const s=await fixture(t);
  await userEdit(s);
  const before=s.project.controller.get();
  for(const prompt of ['只读，检查源码能否使用 project_write_file','只读 检查源码','只查看源码，不要改项目','Read-only inspection of the source']){
    const session=await agent(t,s,async({turn,tools,messages})=>{
      assert.ok(tools.some(tool=>tool.name==='project_read_file'));
      assert.ok(!tools.some(tool=>tool.name==='project_write_file'||tool.name==='run_start'));
      if(turn===1)return calls(tool('tool_search',{names:['project_write_file']}));
      assert.doesNotMatch(messages.at(-1).content,/"exposed":\["project_write_file"/);
      return calls(tool('project_write_file',{path:file,content:'// unexpected',expectedContent:'// human edit'}));
    });
    const result=await session.run(prompt,{toolDiscovery:true});
    assert.equal(result.status,'failed',prompt);
    assert.equal(result.error.code,'UNKNOWN_TOOL_CALL',prompt);
    assert.deepEqual(s.project.controller.get(),before);
  }
});

test('creating new models cannot replace a previous model or part, and defaults mirror manual placement',async t=>{
  const s=await fixture(t);
  await modelEdit(s);
  const before=s.project.controller.get().models[0];
  let placements=0;
  s.setWorkbench({openPanel:()=>true,projectModels:{independentPositionM:size=>{
    placements++;assert.deepEqual(size,shell.parts[0].sizeM);return [.1,.02,.03];
  }}});
  const add=async (model,prompt='新增一个独立支架')=>{
    const run=await agent(t,s,async({turn})=>turn===1?calls(tool('model_save',model)):{text:'Check the result.'});
    const result=await run.run(prompt,{toolDiscovery:true});
    assert.equal(result.status,'completed',result.error?.code);
    return result.toolReceipts.at(-1).result;
  };
  for(const prompt of ['新增一个独立支架','新增一个独立支架，不要改动现有模型','增加一个独立支架，不要覆盖原模型']){
    const duplicate=await add({...shell,name:'unwanted'},prompt);
    assert.equal(duplicate.error.code,'MODEL_ID_IN_USE',prompt);
  }
  const run=await agent(t,s,async({turn})=>turn===1?calls(tool('model_part_set',{modelId:'strap',part:{...shell.parts[0],color:'#f00505'}})):{text:'Check the result.'});
  const result=await run.run('在支架上添加一个部件，不要覆盖已有部件',{toolDiscovery:true});
  assert.equal(result.toolReceipts.at(-1).result.error.code,'PART_ID_IN_USE');
  assert.deepEqual(s.project.controller.get().models[0],before);
  assert.deepEqual((await add({...shell,id:'default'})).value.model.positionM,[.1,.02,.03]);
  for(const [id,args] of [['exact',{positionM:[0,0,0]}],['anchored',{productId:watch.id,anchor:'top'}],
    ['composite',{parts:[shell.parts[0],{...shell.parts[0],id:'other'}]}],['local',{parts:[{...shell.parts[0],positionM:[.1,0,0]}]}]]){
    const receipt=await add({...shell,id,...args});
    assert.deepEqual(receipt.value.model.positionM,[0,0,0],id);
  }
  const manual=await s.execute('model_save',{...shell,id:'api'});
  assert.deepEqual(manual.model.positionM,[0,0,0]);
  assert.equal(placements,1);
});

test('serial assertion evidence must match a named UART and explicit literals, including unquoted tokens',async()=>{
  for(const prompt of ['验证 UART1 输出包含 "READY"','检查 UART1 日志包含“READY”','verify UART1 output contains READY']){
    const op={filesChanged:new Set(),prompt};
    const passed=(port,includes)=>recordFirmwareStep(op,{name:'run_assert_serial',ok:true,stage:'asserted',value:{port,includes}});
    for(const [port,text] of [['uart0','READY'],['any','READY'],['uart1','BOOT'],['uart1','REA']]){
      passed(port,text);
      assert.equal(await reviewFirmware(op,{}),'assertion_missing',prompt+' '+port+' '+text);
    }
    passed('uart1','BOOT READY');
    assert.equal(await reviewFirmware(op,{}),null,prompt);
  }
  const op={filesChanged:new Set(),prompt:'在仿真中启动，验证串口输出包含 WATCH_MS=。'};
  recordFirmwareStep(op,{name:'run_assert_serial',ok:true,stage:'asserted',value:{includes:'WATCH_MS'}});
  assert.equal(await reviewFirmware(op,{}),'assertion_missing');
  recordFirmwareStep(op,{name:'run_assert_serial',ok:true,stage:'asserted',value:{includes:'WATCH_MS=1000'}});
  assert.equal(await reviewFirmware(op,{}),null);
});

test('model prose alone does not confirm edits, builds or runtime checks',()=>{
  for(const prompt of ['修改固件一行，不编译','在 app_main 添加一行注释，不编译','请修改当前源码']){
    assert.ok(missingSourceEdit({prompt,filesChanged:new Set()},'已修改并读回。'),prompt);
    assert.equal(missingSourceEdit({prompt,filesChanged:new Set([file])},'已修改并读回。'),false);
  }
  assert.ok(claimsBuild('已成功编译。'));
  assert.ok(claimsSerialCheck('已验证串口输出。'));
  assert.equal(missingSourceEdit({prompt:'查询启动文字',filesChanged:new Set()},'TIMER_READY'),false);
});

test('serial observations can confirm explicit text, never a different target, image or fresh wait',async()=>{
  const image={path:'app.bin',offset:65536,sha256:'a'.repeat(64)};
  const build={name:'firmware_build',ok:true,stage:'executed',value:{controllerId:'primary',device:{productId:watch.id},sourceFingerprint:'now',artifacts:[image]}};
  const inspect=async controllerId=>({controllerId,productId:watch.id,buildState:'current',sourceFingerprint:'now',builtFingerprint:'now'});
  const sample=(overrides={})=>({name:'run_read',ok:true,stage:'executed',value:{status:'running',controllerId:'primary',productId:watch.id,
    serial:{uart1:'START\nREADY\n'},firmware:{segments:[image]},...overrides}});
  const prompt='编译固件，验证 UART1 输出包含「READY」';
  for(const [request,overrides] of [[prompt,{controllerId:'secondary'}],[prompt,{status:'configured'}],
    [prompt,{serial:{uart0:'READY'}}],[prompt,{serial:{uart1:'RE'}}],[prompt,{firmware:{}}],
    [prompt,{firmware:{segments:[{...image,offset:0}]}}],[prompt,{productId:'another-device'}],
    [prompt,{firmware:{segments:[{...image,sha256:'b'.repeat(64)}]}}],
    ['编译固件，从现在开始验证 UART1 输出包含 "READY"',{}],['编译固件，检查串口输出',{}]]){
    const op={prompt:request,filesChanged:new Set()};
    recordFirmwareStep(op,build);
    recordFirmwareStep(op,sample(overrides));
    assert.equal(await reviewFirmware(op,{inspect}),'assertion_missing',request+' '+JSON.stringify(overrides));
  }
  const op={prompt,filesChanged:new Set()};
  recordFirmwareStep(op,build);
  for(let i=0;i<2;i++)recordFirmwareStep(op,sample());
  assert.equal(await reviewFirmware(op,{inspect}),null);
  assert.equal(op.assertions,1);
  assert.deepEqual([...op.observedPorts],['uart1']);
  recordFirmwareStep(op,{name:'run_assert_serial',ok:false,attempt:{controllerId:'primary',port:'uart1',includes:'READY'}});
  recordFirmwareStep(op,sample());
  assert.equal(await reviewFirmware(op,{inspect}),'assertion_failed');
});

test('repeating the same failed start stops early without replaying the build and suggests loading firmware',async t=>{
  const s=await fixture(t),events=[];
  const session=await agent(t,s,async()=>calls(tool('run_start')),{events});
  const result=await session.run('启动固件并检查串口输出',{toolDiscovery:true});
  const attempts=events.filter(e=>e.type==='tool_result'&&e.result.name==='run_start');
  assert.equal(attempts.length,2);
  assert.match(attempts[0].result.error.message,/firmware_load/);
  assert.equal(result.error.code,'REPEATED_START_FAILURE');
  assert.equal(s.project.controller.get().revision,0);
});

test('quoted punctuation, multiple literals and decimal samples are never reduced to a weaker check',async()=>{
  for(const [prompt,port,weak,strong] of [
    ['验证 UART1 输出包含 “READY, GO!”','uart1','READY','READY, GO!'],
    ['verify USB serial output contains "Hello, ESP!"','usb','ESP','Hello, ESP!'],
    ['检查 UART0 日志包含 “A”、“B”','uart0','A','B'],
    ['核对串口输出包含 STAMP=1000.05','uart0','STAMP=1000','STAMP=1000.05'],
    ['核对串口输出包含 “skip; no need”','uart0','skip','skip; no need']
  ]){
    const op={filesChanged:new Set(),prompt};
    const passed=includes=>recordFirmwareStep(op,{name:'run_assert_serial',ok:true,stage:'asserted',value:{port,includes}});
    passed(weak);
    assert.equal(await reviewFirmware(op,{}),'assertion_missing',prompt);
    passed(strong);
    assert.equal(await reviewFirmware(op,{}),null,prompt);
  }
});

test('an emulator diagnostic cannot satisfy a serial observation or a buffered or fresh firmware assertion',async t=>{
  const listeners=new Set();
  const state={scene:createDefaultScene(catalog,watch.id),product:watch,stats:{},status:'running',serialByPort:{emulator:'DIAGNOSTIC'}};
  const runtime={observe:async()=>structuredClone(state),subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},capabilities:async()=>({})};
  const api=installAutomation(runtime,{target:{}});
  const s=await fixture(t,api);
  const op={filesChanged:new Set(),prompt:'检查串口输出包含 DIAGNOSTIC'};
  const sample=()=>recordFirmwareStep(op,{name:'run_read',ok:true,stage:'executed',
    value:{status:'running',controllerId:'primary',firmware:{},serial:state.serialByPort}});
  sample();
  assert.equal(await reviewFirmware(op,{}),'assertion_missing');
  // Explicit host diagnostics remain available to existing automation clients.
  assert.equal((await api.waitFor({serialIncludes:'DIAGNOSTIC',timeoutMs:200})).status,'running');
  const check=fromNow=>s.execute('run_assert_serial',{includes:'DIAGNOSTIC',timeoutMs:60,fromNow});
  await assert.rejects(check(false),{code:'WAIT_TIMEOUT'});
  const broadcast=source=>{for(const fn of listeners)fn({type:'serial',source,data:'DIAGNOSTIC'});};
  const interval=setInterval(()=>broadcast('emulator'),5);
  try{await assert.rejects(check(true),{code:'WAIT_TIMEOUT'});}finally{clearInterval(interval);}
  state.serialByPort.usb='DIAGNOSTIC';
  sample();
  assert.equal(await reviewFirmware(op,{}),null);
  assert.deepEqual([...op.observedPorts],['usb']);
  assert.equal((await check(false)).includes,'DIAGNOSTIC');
});

const orderedPrompt='创建一个绑定当前产品的挂绳模型，先红后蓝并读回';
const redTab={...shell.parts[0],name:'Attached tab',positionM:[.013,0,0],color:'#ff0000'};
const createRed=()=>calls(tool('model_save',{...shell,productId:watch.id,parts:[redTab]}));
const changeTab=(color='#0000ff')=>calls(tool('model_part_set',{modelId:shell.id,part:{...shell.parts[0],color}}));
const readTab=()=>calls(tool('model_part_read',{modelId:shell.id,partId:redTab.id}));

test('resume after creating a part uses the exact receipt and does not replay creation or drop product and pose',async t=>{
  const s=await fixture(t),applied=[];
  let pause;
  const session=await agent(t,s,async({turn,messages})=>{
    if(turn===1)return createRed();
    if(turn===2){
      assert.deepEqual(JSON.parse(messages.at(-1).content).nextPartCheck,{id:shell.id,partId:'tab',save:'#0000ff'});
      return changeTab();
    }
    if(turn===3){
      assert.equal(JSON.parse(messages.at(-1).content).nextPartCheck.read,'model_part_read');
      return readTab();
    }
    return {text:'已读回。'};
  },{onEvent:event=>{
    if(event.type!=='tool_result')return;
    applied.push(event.result.name);
    if(event.result.name==='model_save')pause=session.suspend();
  }});
  const first=await session.run(orderedPrompt,{toolDiscovery:true});
  assert.equal(first.status,'paused');
  assert.equal(s.project.controller.get().models[0].parts[0].color,'#ff0000');
  const saved=await pause;
  assert.equal(saved.toolReceipts.length,1);
  assert.equal(saved.toolReceipts[0].result.value.created,true);
  const last=await session.resume(saved);
  assert.equal(last.status,'completed',last.error?.code);
  assert.deepEqual(applied,['model_save','model_part_set','model_part_read']);
  const review=createPartReview(orderedPrompt,s.project.getControllerContext());
  for(const {result} of last.toolReceipts)review.record(result);
  assert.equal(review.unconfirmed,false);
  assert.equal(review.verifiedRead,true);
  const {part,productId}=last.toolReceipts.at(-1).result.value;
  assert.equal(productId,watch.id);
  assert.equal(part.color,'#0000ff');
  assert.equal(part.name,redTab.name);
  assert.deepEqual(part.positionM,redTab.positionM);
});

test('new assembly receipts grant no access to user models, siblings or later tasks',async t=>{
  const s=await fixture(t);
  await s.execute('model_save',{...shell,productId:watch.id,parts:[redTab]});
  const original=s.project.controller.get().models[0];
  for(const prompt of ['先不要改固件，创建一个绑定当前产品的 Skydive 模型，先红后蓝并读回',
    '不要改代码，新增一个长方体，先红后蓝并读回','新建一个名为 Skydive 的模型，先红色再蓝色并读回','创建红色长方体，修改成蓝色并读回','Create a cube. Red then blue, read it back.']){
    const session=await agent(t,s,async({turn})=>{
      if(turn===1)return readTab();
      if(turn===2)return calls(tool('model_save',{...shell,name:'Replacement'}));
      if(turn===3)return changeTab();
      if(turn===4)return calls(tool('model_part_remove',{modelId:shell.id,partId:'tab'}));
      if(turn===5)return calls(tool('model_remove',{id:shell.id}));
      return {text:'Done.'};
    });
    const result=await session.run(prompt,{toolDiscovery:true});
    assert.deepEqual(result.toolReceipts.slice(1).map(r=>r.result.error?.code),['MODEL_ID_IN_USE','PART_ID_IN_USE','PART_ID_IN_USE','MODEL_ID_IN_USE']);
    assert.deepEqual(s.project.controller.get().models[0],original);
  }
  const extra={...redTab,id:'new-tab'};
  const session=await agent(t,s,async({turn})=>{
    if(turn===1||turn===2)return calls(tool('model_part_set',{modelId:shell.id,part:{...extra,color:turn===1?'#ff0000':'#0000ff'}}));
    if(turn===3)return changeTab();
    return {text:'OK'};
  });
  const result=await session.run('添加一个部件，先红后蓝',{toolDiscovery:true});
  assert.deepEqual(result.toolReceipts.map(r=>r.result.value?.created??r.result.error.code),[true,false,'PART_ID_IN_USE']);
  const edited=s.project.controller.get().models[0];
  assert.deepEqual(edited.parts[0],original.parts[0]);
  assert.equal(edited.parts[1].color,'#0000ff');
  const fresh=await session.run('再新增一个部件',{toolDiscovery:true});
  assert.equal(fresh.toolReceipts[0].result.error.code,'PART_ID_IN_USE');
  assert.deepEqual(s.project.controller.get().models[0],edited);
});

test('a user edit between two color steps still wins the revision check',async t=>{
  const s=await fixture(t),events=[];
  const session=await agent(t,s,async({turn})=>{
    if(turn===1)return createRed();
    await s.execute('model_part_set',{modelId:shell.id,part:{...redTab,name:'Manual',color:'#00aaaa'}});
    return changeTab();
  },{events});
  const result=await session.run(orderedPrompt,{toolDiscovery:true});
  assert.equal(result.error.code,'STALE_CONTEXT');
  assert.equal(events.filter(event=>event.type==='tool_result').length,1);
  assert.equal(events.some(event=>event.type==='complete'),false);
  const current=s.project.controller.get().models[0];
  assert.equal(current.productId,watch.id);
  assert.equal(current.parts[0].name,'Manual');
  assert.equal(current.parts[0].color,'#00aaaa');
});

test('HTTP detail crosses the WASM session as local labels only, without credentials, raw errors, retries or checkpoint changes',async t=>{
  const s=await fixture(t),events=[],marker='MOCK_INTERNAL_MESSAGE';
  const before=s.project.controller.get();
  let requests=0;
  const mock=createProvider({model:'test',baseURL:'https://model.invalid/v1',allowBrowserDirect:true,fetchImpl:async()=>{
    requests++;
    return Response.json({error:{code:'unsupported_parameter',param:'max_tokens',message:marker}},{status:400});
  }});
  const session=await agent(t,s,request=>mock.complete(request),{events});
  const result=await session.run('写秒表固件',{toolDiscovery:true});
  assert.equal(requests,1);
  assert.equal(result.status,'failed');
  assert.equal(result.error.code,'MODEL_HTTP_400');
  assert.equal(result.error.diagnostic.param,'max_tokens');
  assert.equal(events.find(e=>e.type==='error').diagnostic.issue,'tokens');
  assert(!JSON.stringify({result,events}).includes(marker));
  assert(!JSON.stringify(result.checkpoint).includes('"diagnostic"'));
  assert.deepEqual(s.project.controller.get(),before);
  const bad=await agent(t,s,async()=>{throw Object.assign(Error(marker),{code:'MODEL_HTTP_422',diagnostic:{issue:'tools',param:'tools',sent:['tools'],raw:marker}});});
  const failure=await bad.run('Read the project',{toolDiscovery:true});
  assert.deepEqual(failure.error,{code:'MODEL_HTTP_422'});
  assert(!JSON.stringify(failure).includes(marker));
});

test('web model replacements need a target read in an earlier turn, independent of prompt classification',async t=>{
  const s=await fixture(t);
  await s.execute('model_save',{...shell,productId:watch.id,parts:[redTab]});
  const original=s.project.controller.get().models[0];
  const replace=()=>calls(tool('model_save',{...original,name:'Updated'}));
  for(const [full,allow] of [[false,false],[true,true]]){
    const session=await agent(t,s,async({turn})=>{
      if(turn===1)return replace();
      if(turn===2)return calls(tool('model_part_read',{modelId:shell.id,...(full?{}:{partId:'tab'})}),tool('model_save',shell));
      if(turn===3)return replace();
      return {text:'Check.'};
    });
    const result=await session.run('调整这个装配',{toolDiscovery:true});
    assert.equal(result.toolReceipts[0].result.error.code,'MODEL_READ_REQUIRED');
    assert.equal(result.toolReceipts[2].result.error.code,'MODEL_READ_REQUIRED');
    assert.equal(result.toolReceipts[3].result.ok,allow);
    assert.equal(s.project.controller.get().models[0].name,allow?'Updated':original.name);
    assert.equal(s.project.controller.get().models[0].productId,watch.id);
  }
  const r=await agent(t,s,async({turn})=>turn===1?changeTab():turn===2?readTab():turn===3?changeTab():{text:'Applied.'});
  const result=await r.run('调整这个装配',{toolDiscovery:true});
  assert.equal(result.toolReceipts[0].result.error.code,'PART_READ_REQUIRED');
  assert.equal(result.toolReceipts[2].result.ok,true);
});

test('template and pattern creation use real tool receipts, block original removal and survive a read-back',async t=>{
  const s=await fixture(t);
  await s.execute('model_save',shell);
  const original=s.project.controller.get().models[0];
  for(const [prompt,mode,count] of [['镜像复制这个部件，保留原件并读回','mirror',2],['将这个部件做 4 个圆周阵列并读回','radial',4]]){
    const sequence=await agent(t,s,async({turn})=>{
      if(turn===1)return readTab();
      if(turn===2)return calls(tool('model_part_pattern',{modelId:shell.id,partId:'tab',mode,count}));
      if(turn===3)return calls(tool('model_part_remove',{modelId:shell.id,partId:'tab'}));
      if(turn===4)return calls(tool('model_remove',{id:shell.id}));
      if(turn===5)return calls(tool('model_part_read',{modelId:shell.id}));
      return {text:'Review copies.'};
    });
    const result=await sequence.run(prompt,{toolDiscovery:true});
    const receipts=result.toolReceipts.map(r=>r.result);
    assert.equal(receipts[1].value.parts.length,count-1);
    assert.equal(receipts[2].error.code,'PART_ID_IN_USE');
    assert.equal(receipts[3].error.code,'MODEL_ID_IN_USE');
    assert.deepEqual(s.project.controller.get().models[0].parts[0],original.parts[0]);
    const review=createPartReview(prompt,{productId:watch.id});
    for(const rec of receipts)review.record(rec);
    assert.equal(review.verifiedRead,true);
    const wrong=createPartReview('将这个部件做 8 个圆周阵列并读回',{productId:watch.id});
    for(const rec of receipts)wrong.record(rec);
    assert.equal(wrong.verifiedRead,false);assert.equal(wrong.unconfirmed,true);
  }
  const creator=await agent(t,s,async({turn})=>{
    if(turn===1)return calls(tool('model_context'));
    if(turn===2)return calls(tool('model_case_create',{id:'round',productId:watch.id}));
    if(turn===3)return calls(tool('model_part_read',{modelId:'round'}));
    return {text:'Saved case.'};
  });
  const prompt='创建一个绑定当前产品的挂绳外壳并读回';
  const receipts=(await creator.run(prompt,{toolDiscovery:true})).toolReceipts;
  assert.equal(receipts[1].result.value.model.parts.length,16);
  const review=createPartReview(prompt,{productId:watch.id});
  for(const rec of receipts)review.record(rec.result);
  assert.equal(review.verifiedRead,true);
});

test('a stored and re-read plain box is insufficient evidence of a requested rounded, cut or annular shape',async t=>{
  const services=await fixture(t);
  const session=await agent(t,services,async({turn})=>{
    if(turn===1)return calls(tool('model_save',{...shell,productId:watch.id}));
    if(turn===2)return calls(tool('model_part_read',{modelId:shell.id}));
    return {text:'Done'};
  });
  const result=await session.run('新建圆角长方体并读回',{toolDiscovery:true});
  assert.ok(result.toolReceipts.every(r=>r.result.ok));
  for(const prompt of ['新建圆角长方体并读回','创建一个绑定当前产品的挂绳外壳并读回','创建一个薄壁圆环并读回','创建圆弧并读回','镜像复制这个部件，保留原件并读回']){
    const review=createPartReview(prompt,{productId:watch.id});
    for(const {result:receipt} of result.toolReceipts)review.record(receipt);
    assert.equal(review.verifiedRead,false,prompt);
    assert.equal(review.unconfirmed,true,prompt);
    assert.match(review.explain(zh=>zh),/形状|副本/);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createCommandRegistry} from '../web/platform/v3/commands.js';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
import {acceptsAgentEvent} from '../web/platform/v3/agent/project-conversation.js';

const a={projectId:'first',revision:1,epoch:2};
const b={projectId:'second',revision:1,epoch:2};

test('a delayed result, stale request or duplicate task identity cannot establish current UI evidence',()=>{
  const operation={origin:a,ticket:{sequence:3}};
  const later={...a,revision:10,epoch:7};
  for(const event of [{context:b},{result:{context:b}},{state:{context:b}},{eventScope:2}]){
    assert.equal(acceptsAgentEvent(operation,event,'first'),false);
  }
  assert.equal(acceptsAgentEvent(operation,{type:'text'},'second'),false);
  assert.equal(acceptsAgentEvent(operation,{type:'tool_result',eventScope:3,result:{context:later}},'first'),true);
  assert.equal(acceptsAgentEvent({...operation,expired:true},{context:a},'first'),false);
  assert.equal(acceptsAgentEvent(undefined,{type:'usage'},'first'),false);
});

test('real Agent WASM scopes host events without sending UI history, scope markers or previous source to another project',async t=>{
  const wasmBytes=await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url));
  let live=a;
  const calls=[],messages=[],events=[],getContext=()=>({...live});
  const registry=createCommandRegistry({getContext});
  registry.register({name:'project_read_file',description:'Read the requested file.',mutates:false,
    inputSchema:{type:'object',properties:{path:{type:'string'}},required:['path'],additionalProperties:false}},({path},tx)=>{
    calls.push([tx.context.projectId,path]);return {path,content:tx.context.projectId==='first'?'first-secret-free-marker':'second-marker'};
  });
  const provider={complete:async request=>{
    messages.push(JSON.stringify(request));
    return request.turn===1?{text:'',toolCalls:[{name:'project_read_file',arguments:{path:'main/main.c'},id:'reused-id'}]}:
      {text:'Read back.',toolCalls:[]};
  }};
  const session=await createAgentSession({registry,wasmBytes,getContext,provider,onEvent:event=>events.push(event)});
  t.after(()=>session.dispose());
  const first=await session.run('Read the first-project-marker file.',{eventScope:17});
  assert.equal(first.status,'completed');assert.ok(events.length&&events.every(e=>e.eventScope===17));
  assert.ok(messages[1].includes('first-secret-free-marker'));
  assert.doesNotMatch(JSON.stringify(await session.checkpoint()),/eventScope/);
  events.length=0;messages.length=0;
  live=b;
  const second=await session.run('Check main/main.c.',{eventScope:25});
  assert.equal(second.status,'completed');
  assert.ok(events.some(e=>e.type==='tool_result'));
  assert.ok(events.every(e=>e.eventScope===25));
  assert.deepEqual(calls,[['first','main/main.c'],['second','main/main.c']]);
  assert.match(messages[1],/second-marker/);
  assert.doesNotMatch(messages.join(''),/first-project-marker|first-secret-free-marker|eventScope/);
  assert.doesNotMatch(JSON.stringify(await session.checkpoint()),/first-project-marker|first-secret-free-marker|eventScope/);
});

test('a controller switch while a real command is waiting preserves the destination source even with identical revisions',async()=>{
  let live=a,release,entered;
  const ready=new Promise(resolve=>entered=resolve);
  const unblocked=new Promise(resolve=>release=resolve);
  const files={first:'source a',second:'source b'};
  const registry=createCommandRegistry({getContext:()=>({...live})});
  registry.register({name:'project_write_file',description:'Guard a controlled write.',mutates:true,
    inputSchema:{type:'object',properties:{},additionalProperties:false}},async(_,tx)=>{
    entered();await unblocked;
    tx.commit(()=>{files[live.projectId]='stale write';});
    return {};
  });
  const pending=registry.execute('project_write_file',{}, {context:a});
  await ready;live=b;release();
  const receipt=await pending;
  assert.equal(receipt.ok,false);assert.equal(receipt.error.code,'STALE_CONTEXT');
  assert.deepEqual(files,{first:'source a',second:'source b'});
});

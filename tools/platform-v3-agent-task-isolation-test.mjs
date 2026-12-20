import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
import {createMemoryProjectMetadata} from '../web/platform/v3/project-storage.js';
import {createTaskCheckpointStore,saveTaskPause} from '../web/platform/v3/agent/task-checkpoints.js';

const wasmBytes=await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url));
const first={projectId:'alpha',revision:3,epoch:4},second={...first,projectId:'beta'};

async function switchedSession(t){
  let live=first;
  const session=await createAgentSession({wasmBytes,getContext:()=>({...live}),
    registry:{list:()=>[],execute:assert.fail},
    provider:{complete:async()=>({text:live.projectId+' reply',toolCalls:[],inputTokens:14,outputTokens:7})}});
  t.after(()=>session.dispose());
  const initial=await session.run('alpha request',{controllerContext:{id:'board',name:'alpha controller'}});
  assert.equal(initial.output,'alpha reply');
  assert.equal(initial.usage.totalTokens,21);
  live=second;
  await session.cancel('project-context-changed');
  return session;
}

test('switching project clears output and the checkpoint before the next WASM start settles',async t=>{
  const session=await switchedSession(t);
  const running=session.run('beta request');
  const during=session.state,checkpoint=await session.checkpoint();
  const next=await running;
  assert.deepEqual(during.context,second);
  assert.equal(during.output,'');
  assert.equal(during.usage,null);
  assert.equal(during.controllerContext,null);
  assert.equal(checkpoint,null);
  assert.equal(next.status,'completed');
  assert.equal(next.output,'beta reply');
  assert.doesNotMatch(JSON.stringify(next),/alpha/);
});

test('a refused WASM start cannot return the previous project’s output, controller, usage or checkpoint',async t=>{
  const session=await switchedSession(t);
  // The WASM core rejects a config larger than its 2 MiB envelope before
  // producing the first effect. No model transport is involved.
  const failed=await session.run('x'.repeat(2*1024*1024));
  assert.equal(failed.status,'failed');
  assert.equal(failed.error.code,'CONFIG_TOO_LARGE');
  for(const state of [failed,session.state]){
    assert.deepEqual(state.context,second);
    assert.equal(state.output,'');
    assert.equal(state.controllerContext,null);
    assert.equal(state.usage,null);
  }
  assert.equal(failed.checkpoint,null);
  assert.equal(await session.checkpoint(),null);
  assert.equal((await session.run('beta retry')).output,'beta reply');
});

test('a validation failure before WASM starts cannot return the previous project',async t=>{
  const session=await switchedSession(t);
  const invalid=await session.run('beta request',{controllerContext:{id:'bad id'}});
  assert.equal(invalid.error.code,'INVALID_AGENT_CONTROLLER_CONTEXT');
  assert.deepEqual(invalid.context,second);
  assert.equal(invalid.checkpoint,null);
  assert.doesNotMatch(JSON.stringify(invalid),/alpha/);
});

// Pause an actual two-call batch after the first receipt. Both calls use the
// same tool name, but their request IDs and their effects must remain distinct.
async function pauseBatch(t,context=first){
  const calls=[],events=[];
  const registry={
    list:()=>[{name:'read_status',inputSchema:{type:'object'},mutates:false}],
    async execute(name,{index}){
      calls.push(index);
      return {name,ok:true,stage:'executed',value:{index},context};
    },
  };
  let suspending;
  const session=await createAgentSession({registry,wasmBytes,getContext:()=>({...context}),
    provider:{complete:async request=>request.turn===1?
      {text:'',toolCalls:[1,2].map(index=>({name:'read_status',id:'read-'+index,arguments:{index}}))}:
      {text:'Done',toolCalls:[]}},
    onEvent(event){
      events.push(event);
      if(event.type==='tool_result'&&!suspending)suspending=session.suspend();
    }});
  t.after(()=>session.dispose());
  const result=await session.run(context.projectId+' inspect',{eventScope:11});
  assert.equal(result.status,'paused');
  assert.deepEqual(calls,[1]);
  const checkpoint=await suspending;
  assert.equal(checkpoint.toolReceipts.length,1);
  return {session,calls,events,checkpoint};
}

test('a stale resume is rejected without attaching results from either older task',async t=>{
  const session=await switchedSession(t);
  const prior=await pauseBatch(t);
  assert.equal(await session.checkpoint(),null);
  const restored=await session.resume(prior.checkpoint);
  assert.equal(restored.status,'failed');
  assert.equal(restored.error.code,'STALE_CONTEXT');
  assert.deepEqual(restored.context,second);
  assert.equal(restored.checkpoint,null);
  assert.doesNotMatch(JSON.stringify(restored),/alpha/);
});

test('resume keeps the pending call and never replays its same-name predecessor',async t=>{
  const {session,calls,events}=await pauseBatch(t);
  const result=await session.resume(undefined,{eventScope:12});
  assert.equal(result.status,'completed');
  assert.deepEqual(calls,[1,2]);
  const completed=events.filter(event=>event.type==='tool_result');
  assert.deepEqual(completed.map(event=>event.eventScope),[11,12]);
  assert.notEqual(completed[0].requestId,completed[1].requestId);
  assert.doesNotMatch(JSON.stringify(result.checkpoint),/eventScope/);
});

// Delay acknowledgement of the first committed metadata batch so that Stop
// or a second writer can arrive before the original save promise resolves.
function delayedStore(t){
  const base=createMemoryProjectMetadata({records:new Map()});
  let enter,release,firstBatch=true,live=first;
  const committed=new Promise(resolve=>enter=resolve),gate=new Promise(resolve=>release=resolve);
  const metadata={...base,async batch(changes){
    const result=await base.batch(changes);
    if(firstBatch){firstBatch=false;enter();await gate;}
    return result;
  }};
  const store=createTaskCheckpointStore({metadata,getContext:()=>live});
  t.after(()=>{release();store.close();base.close();});
  return {store,committed,release,select:context=>{live=context;}};
}

test('stop during a delayed pause write leaves no resumable task',async t=>{
  const {checkpoint}=await pauseBatch(t);
  const {store,committed,release}=delayedStore(t);
  const operation={cancelled:false};
  const saving=saveTaskPause(store,checkpoint,operation);
  await committed;
  operation.cancelled=true;
  release();
  assert.equal(await saving,null);
  assert.equal(await store.peek(),null);
  assert.equal(await store.take(),null);
});

test('a late stop only retracts its own pause and leaves the replacement intact',async t=>{
  const old=await pauseBatch(t),next=await pauseBatch(t);
  const {store,committed,release}=delayedStore(t);
  const operation={cancelled:false};
  const saving=saveTaskPause(store,old.checkpoint,operation);
  await committed;
  operation.cancelled=true;
  const saved=await saveTaskPause(store,next.checkpoint,{cancelled:false});
  release();
  assert.equal(await saving,null);
  assert.equal(saved.taskId,next.checkpoint.config.taskId);
  assert.equal((await store.peek()).taskId,saved.taskId);
  const entry=await store.take(first,{taskId:saved.taskId});
  assert.equal((await next.session.resume(entry.checkpoint)).status,'completed');
  assert.deepEqual(old.calls,[1]);
  assert.deepEqual(next.calls,[1,2]);
});

test('a project switch after the metadata commit retracts the stopped pause at its original destination',async t=>{
  const old=await pauseBatch(t),next=await pauseBatch(t,second);
  const {store,committed,release,select}=delayedStore(t);
  const operation={cancelled:false};
  const saving=saveTaskPause(store,old.checkpoint,operation);
  await committed;
  operation.cancelled=true;
  select(second);
  const saved=await saveTaskPause(store,next.checkpoint,{cancelled:false});
  release();
  // The store rechecks the current project when the transaction settles.
  await assert.rejects(saving,{code:'STALE_CONTEXT'});
  assert.equal((await store.peek()).taskId,saved.taskId);
  select(first);
  assert.equal(await store.peek(),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
import {createMemoryProjectMetadata} from '../web/platform/v3/project-storage.js';
import {createTaskCheckpointStore,validateSettledTaskCheckpoint,TASK_CHECKPOINT_KIND} from '../web/platform/v3/agent/task-checkpoints.js';

const original={projectId:'checkpoint-project',revision:0,epoch:1};
let entered;const waiting=new Promise(resolve=>entered=resolve);
const seed=await createAgentSession({getContext:()=>({...original}),registry:{list:()=>[],execute:async()=>{throw new Error('No fixture tool should execute.');}},provider:{complete:(_effect,{signal})=>new Promise((_resolve,reject)=>{entered();signal.addEventListener('abort',()=>reject(new DOMException('Suspended','AbortError')),{once:true});})},wasmBytes:await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url))});
let paused;
try{const running=seed.run('Inspect the current source.',{system:'Checkpoint persistence fixture. Do not call external services.'});await waiting;paused=await seed.suspend();assert.equal((await running).status,'paused');}
finally{seed.dispose();}
function checkpoint(context=original,taskId=paused.config.taskId){
  const result=structuredClone(paused);result.config.context={...context};result.pending.context={...context};result.pending.requestId=taskId+result.pending.requestId.slice(result.config.taskId.length);result.config.taskId=taskId;return result;
}
function fixture(options={}){
  let context={...original};const metadata=createMemoryProjectMetadata({name:'task-checkpoint-test',records:new Map()});
  const store=createTaskCheckpointStore({metadata,getContext:()=>context,...options});
  return {store,metadata,context:()=>({...context}),change:next=>context={...context,...next}};
}

test('settled real WASM checkpoint is one project-local task record, consumed before replay',async()=>{
  const {store,metadata}=fixture();
  const saved=await store.save(checkpoint());assert.equal(saved.kind,TASK_CHECKPOINT_KIND);assert.equal(saved.guestSnapshot,false);assert.equal(saved.persistent,false);
  const status=await store.peek();assert.equal(status.resumable,true);assert(!('checkpoint' in status));assert(!('serialized' in status));
  const taken=await store.take();assert.equal(taken.checkpoint.status,'paused');assert.equal(await store.peek(),null);assert.equal(await store.take(),null);
  assert.equal((await metadata.read('control/agent-pauses')).value.count,0);store.close();
});

test('two competing consumers get the same saved task at most once',async()=>{
  const shared=new Map(),first=createTaskCheckpointStore({getContext:()=>original,metadata:createMemoryProjectMetadata({records:shared})}),second=createTaskCheckpointStore({getContext:()=>original,metadata:createMemoryProjectMetadata({records:shared})});
  try{await first.save(checkpoint());const results=await Promise.all([first.take(),second.take()]);assert.equal(results.filter(Boolean).length,1);assert.equal(await first.peek(),null);}
  finally{first.close();second.close();}
});

test('one point per project replaces explicitly, late clear/take cannot remove a newer task',async()=>{
  const {store,metadata}=fixture();try{
    await store.save(checkpoint(original,'task-a'));await store.save(checkpoint(original,'task-b'));
    assert.equal((await metadata.list('agent-pause/')).length,1);
    assert.equal(await store.clear(original.projectId,{taskId:'task-a'}),false);
    await assert.rejects(store.take(original,{taskId:'task-a'}),error=>error.code==='CHECKPOINT_SUPERSEDED');
    assert.equal((await store.peek()).taskId,'task-b');assert.equal((await store.take(original,{taskId:'task-b'})).taskId,'task-b');
  }finally{store.close();}
});

test('revision/epoch mismatch is visible and is never consumed or executed',async()=>{
  const f=fixture();try{
    await f.store.save(checkpoint());f.change({revision:1});const status=await f.store.peek();assert.equal(status.resumable,false);assert.equal(status.reason,'STALE_CONTEXT');
    await assert.rejects(f.store.take(),error=>error.code==='STALE_CONTEXT');await assert.rejects(f.store.save(checkpoint()),error=>error.code==='STALE_CONTEXT');
    f.change({revision:0,epoch:2});assert.equal((await f.store.peek()).resumable,false);
    f.change({epoch:1});assert.equal((await f.store.take()).checkpoint.config.context.epoch,1);
  }finally{f.store.close();}
});

test('quota retains older pause points and does not evict unfinished work',async()=>{
  const f=fixture({maxProjects:1});try{
    await f.store.save(checkpoint());f.change({projectId:'second-project'});
    await assert.rejects(f.store.save(checkpoint(f.context())),error=>error.code==='CHECKPOINT_STORAGE_QUOTA');
    assert.equal((await f.metadata.list('agent-pause/')).length,1);f.change({projectId:original.projectId});assert.equal((await f.store.peek()).resumable,true);
  }finally{f.store.close();}
});

test('credentials, guest state, running state, unsafe tool and unsupported formats are rejected before writing',async()=>{
  const {store,metadata}=fixture();try{
    const credential=checkpoint();credential.config.apiKey='not-a-real-key';await assert.rejects(store.save(credential),error=>error.code==='CHECKPOINT_FORBIDDEN_DATA');
    const guest=checkpoint();guest.cpuState={pc:1};await assert.rejects(store.save(guest),error=>error.code==='CHECKPOINT_FORBIDDEN_DATA');
    const running=checkpoint();running.status='running';await assert.rejects(store.save(running),error=>error.code==='CHECKPOINT_NOT_SETTLED');
    const flight=checkpoint();flight.toolInFlight=true;await assert.rejects(store.save(flight),error=>error.code==='CHECKPOINT_NOT_SETTLED');
    const legacy=checkpoint();legacy.format=1;await assert.rejects(store.save(legacy),error=>error.code==='UNSUPPORTED_TASK_CHECKPOINT');
    assert.equal((await metadata.list('agent-pause/')).length,0);
  }finally{store.close();}
});

test('hidden JSON hooks and accessors are never invoked',()=>{
  let invoked=false;const hidden=checkpoint();Object.defineProperty(hidden,'toJSON',{value:()=>{invoked=true;return {};}});
  assert.throws(()=>validateSettledTaskCheckpoint(hidden),error=>error.code==='INVALID_TASK_CHECKPOINT');assert.equal(invoked,false);
  const getter=checkpoint();Object.defineProperty(getter.config,'credential',{enumerable:true,get(){invoked=true;return 'not-a-real-key';}});
  assert.throws(()=>validateSettledTaskCheckpoint(getter),error=>error.code==='INVALID_TASK_CHECKPOINT');assert.equal(invoked,false);
});

test('input is captured before asynchronous storage and byte failure preserves a prior point',async()=>{
  const f=fixture({maxBytes:4096});try{
    const input=checkpoint();const saving=f.store.save(input);input.config.prompt='changed after save began';input.config.apiKey='must-not-enter-storage';await saving;
    const large=checkpoint();large.config.prompt='x'.repeat(10000);await assert.rejects(f.store.save(large),error=>error.code==='CHECKPOINT_LIMIT');
    const stored=await f.store.take();assert.notEqual(stored.checkpoint.config.prompt,input.config.prompt);assert(!JSON.stringify(stored).includes('must-not-enter-storage'));
  }finally{f.store.close();}
});

test('later storage quota failure is explicit, retains the durable record and never silently changes backend',async()=>{
  const base=createMemoryProjectMetadata({records:new Map()});let rejectWrites=false;
  const metadata={...base,backend:'test-persistent',persistent:true,batch:changes=>{if(rejectWrites)throw new DOMException('Fixture quota','QuotaExceededError');return base.batch(changes);}};
  const store=createTaskCheckpointStore({metadata,getContext:()=>original});try{
    await store.save(checkpoint(original,'old-task'));rejectWrites=true;
    await assert.rejects(store.save(checkpoint(original,'new-task')),error=>error.code==='CHECKPOINT_STORAGE_QUOTA');assert.equal(store.info().persistent,true);assert.equal((await store.peek()).taskId,'old-task');
  }finally{store.close();}
});

test('initial IndexedDB denial has a visible session-only fallback and close rejects subsequent operations',async()=>{
  const store=createTaskCheckpointStore({getContext:()=>original,name:'task-denial-fixture',indexedDB:{open(){throw new DOMException('Fixture denied','SecurityError');}}});
  const saved=await store.save(checkpoint());assert.equal(saved.persistent,false);assert.equal(saved.fallbackReason,'CHECKPOINT_STORAGE_UNAVAILABLE');assert(store.info().warning);
  store.close();await assert.rejects(store.peek(),error=>error.code==='CHECKPOINT_STORAGE_CLOSED');
});

test('a context changed while storage opens cannot write its old checkpoint',async()=>{
  const base=createMemoryProjectMetadata({records:new Map()});let release;const gate=new Promise(resolve=>release=resolve);let first=true;let context={...original};
  const metadata={...base,async read(key){if(first){first=false;await gate;}return base.read(key);}};
  const store=createTaskCheckpointStore({metadata,getContext:()=>context});
  try{const saving=store.save(checkpoint());context={...context,revision:1};release();await assert.rejects(saving,error=>error.code==='STALE_CONTEXT');assert.equal((await base.list('agent-pause/')).length,0);}
  finally{release();store.close();}
});

test('corrupt serialized data is rejected without execution and can be explicitly discarded',async()=>{
  const {store,metadata}=fixture();try{
    await store.save(checkpoint());const row=await metadata.read('agent-pause/'+original.projectId);row.value.serialized='x'+row.value.serialized.slice(1);
    await metadata.batch([{key:row.key,expectedVersion:row.version,value:row.value}]);await assert.rejects(store.peek(),error=>error.code==='CHECKPOINT_STORAGE_CORRUPT');
    assert.equal(await store.clear(original.projectId),true);assert.equal(await store.peek(),null);
  }finally{store.close();}
});

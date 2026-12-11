import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
import {normalizeControllerContext,scopeControllerCall} from '../web/platform/v3/agent/controller-scope.js';
import {validateSettledTaskCheckpoint} from '../web/platform/v3/agent/task-checkpoints.js';
import {createCommandRegistry} from '../web/platform/v3/commands.js';

const wasmBytes=await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url));
const context=()=>({projectId:'scope-fixture',revision:0,epoch:1});
const target=id=>({id,productId:id==='chassis'?'core2':'stackchan',name:id,firmwareRoot:`firmware/${id}/`,firmwareScopeId:id});
function fixture(){
  const executions=[],registry=createCommandRegistry({getContext:context});
  for(const name of ['project_context','firmware_build','run_read','run_start','controller_select'])registry.register({name,description:name,mutates:false,
    inputSchema:{type:'object',properties:{controllerId:{type:'string'}},additionalProperties:false}},args=>{executions.push({name,args});return {args};});
  return {registry,executions};
}
const calls=()=>['project_context','firmware_build','run_read','run_start'].map((name,index)=>({id:`call-${index}`,name,arguments:name==='run_read'?{controllerId:'primary'}:{}}));

test('actual agent WASM captures target once per message, keeps explicit targets and leaves omitted global controls intact',async t=>{
  const f=fixture();let viewed='chassis';const events=[];
  const provider={complete:async effect=>{
    if(effect.turn===1){viewed=viewed==='chassis'?'primary':'chassis';return {text:'',toolCalls:calls()};}
    return {text:'Completed target-scoped tools.',toolCalls:[]};
  }};
  const session=await createAgentSession({registry:f.registry,getContext:context,getControllerContext:()=>target(viewed),provider,wasmBytes,onEvent:event=>{
    events.push(structuredClone(event));
    if(event.type==='tool_start'){event.controllerContext.id='primary';event.call.arguments.controllerId='primary';}
  }});t.after(()=>session.dispose());
  assert.equal((await session.run('Inspect and build the viewed controller.')).status,'completed');
  assert.deepEqual(f.executions.map(call=>call.args),[{controllerId:'chassis'},{controllerId:'chassis'},{controllerId:'primary'},{}]);
  assert.equal(session.state.controllerContext.id,'chassis');
  assert.equal((await session.checkpoint()).config.controllerContext.id,'chassis');
  assert.match((await session.checkpoint()).config.system,/Controller scope data:.*"controllerId":"chassis"/);
  assert.equal(events.find(event=>event.type==='tool_start').call.arguments.controllerId,'chassis');
  const start=f.executions.length;
  assert.equal((await session.run('Now inspect the newly selected controller.')).status,'completed');
  assert.equal(f.executions[start].args.controllerId,'primary');
  assert.equal((await session.run('Use the explicit message target.',{controllerContext:target('chassis')})).status,'completed');
  assert.equal(f.executions.at(-4).args.controllerId,'chassis');
});

test('durable paused task restores its captured target through strict Rust checkpoint validation after viewer selection changes',async()=>{
  const f=fixture();let viewed='chassis',entered;
  const waiting=new Promise(resolve=>entered=resolve);
  const first=await createAgentSession({registry:f.registry,getContext:context,getControllerContext:()=>target(viewed),wasmBytes,
    provider:{complete:(_effect,{signal})=>new Promise((_resolve,reject)=>{entered();signal.addEventListener('abort',()=>reject(new DOMException('Paused','AbortError')),{once:true});})}});
  let saved;
  try{const running=first.run('Build Core2.');await waiting;saved=validateSettledTaskCheckpoint(await first.suspend(),{context:context()});assert.equal((await running).status,'paused');}
  finally{first.dispose();}
  assert.equal(saved.config.controllerContext.id,'chassis');viewed='primary';
  const resumed=await createAgentSession({registry:f.registry,getContext:context,getControllerContext:()=>target(viewed),wasmBytes,
    provider:{complete:async effect=>effect.turn===1?{text:'',toolCalls:[{id:'build',name:'firmware_build',arguments:{}}]}:{text:'Resumed.',toolCalls:[]}}});
  try{assert.equal((await resumed.resume(JSON.parse(JSON.stringify(saved)))).status,'completed');assert.equal(f.executions[0].args.controllerId,'chassis');assert.equal(resumed.state.controllerContext.id,'chassis');}
  finally{resumed.dispose();}
});

test('scope metadata is bounded and cannot retarget required selections or explicit null arguments',()=>{
  assert.deepEqual(normalizeControllerContext({...target('chassis'),apiKey:'private-marker'}),target('chassis'));
  assert.throws(()=>normalizeControllerContext({id:'../primary'}),{code:'INVALID_AGENT_CONTROLLER_CONTEXT'});
  assert.throws(()=>normalizeControllerContext({id:'chassis',firmwareRoot:'../primary/'}),{code:'INVALID_AGENT_CONTROLLER_CONTEXT'});
  const definitions=[{name:'controller_replace',inputSchema:{properties:{controllerId:{type:'string'}},required:['controllerId']}}];
  const required={name:'controller_replace',arguments:{}};assert.equal(scopeControllerCall(required,target('chassis'),definitions),required);
  const explicit={name:'firmware_build',arguments:{controllerId:null}};assert.equal(scopeControllerCall(explicit,target('chassis'),[{name:'firmware_build',inputSchema:{properties:{controllerId:{type:'string'}}}}]),explicit);
});

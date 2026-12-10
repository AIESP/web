import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createProvider} from '../web/platform/v3/agent/provider.js';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
const wasmBytes=await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url));
const context=()=>({projectId:'fixture-project',revision:0,epoch:1});
const request={messages:[{role:'user',content:'Use the project tool.'}],tools:[{name:'project_read',description:'Read source',inputSchema:{type:'object'}}],maxOutputTokens:100};
const jsonResponse=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
const sse=chunks=>new Response(new ReadableStream({start(controller){for(const chunk of chunks)controller.enqueue(new TextEncoder().encode(chunk));controller.close();}}),{headers:{'Content-Type':'text/event-stream'}});
const data=value=>`data: ${JSON.stringify(value)}\n\n`;

test('OpenAI SSE reconstructs tools/usage and redacts keys spanning text frames',async()=>{
  const secret='test-credential-marker';let sent;let streamed='';
  const provider=createProvider({baseURL:'http://localhost:9999/v1',model:'fixture',apiKey:secret,fetchImpl:async(_url,init)=>{
    sent=JSON.parse(init.body);assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');
    return sse([data({choices:[{delta:{content:'Result test-cred',tool_calls:[{index:0,id:'a',function:{name:'project_',arguments:'{"path":'}}]}}]}),data({choices:[{delta:{content:'ential-marker safe',tool_calls:[{index:0,function:{name:'read',arguments:'"main.cpp"}'}}]}}]}),data({choices:[{delta:{},finish_reason:'tool_calls'}],usage:{prompt_tokens:10,completion_tokens:5}}),'data: [DONE]\n\n']);
  }});
  const reply=await provider.complete(request,{onText:text=>streamed+=text});
  assert.equal(reply.text,'Result [REDACTED] safe');assert.equal(streamed,reply.text);
  assert.equal(reply.toolCalls[0].name,'project_read');assert.equal(reply.toolCalls[0].arguments,'{"path":"main.cpp"}');
  assert.equal(reply.inputTokens,10);assert.equal(sent.tools[0].function.parameters.type,'object');
  assert(!JSON.stringify(provider.describe()).includes(secret));
});

test('Anthropic adapter preserves tool results and decodes streaming tool input',async()=>{
  let sent;
  const provider=createProvider({protocol:'anthropic',baseURL:'https://example.invalid/v1',model:'fixture',apiKey:'fixture-key',fetchImpl:async(url,init)=>{
    assert(url.endsWith('/v1/messages'));sent=JSON.parse(init.body);assert.equal(init.headers['x-api-key'],'fixture-key');
    return sse([data({type:'message_start',message:{usage:{input_tokens:20}}}),data({type:'content_block_start',index:0,content_block:{type:'tool_use',id:'x',name:'project_read',input:{}}}),data({type:'content_block_delta',index:0,delta:{type:'input_json_delta',partial_json:'{"path":"main.cpp"}'}}),data({type:'message_delta',usage:{output_tokens:8}}),data({type:'message_stop'})]);
  }});
  const reply=await provider.complete({...request,messages:[{role:'system',content:'Instruction'},{role:'tool',toolCallId:'prior',content:'{"ok":false}',isError:true}]});
  assert.equal(sent.system,'Instruction');assert.equal(sent.messages[0].content[0].is_error,true);
  assert.equal(reply.toolCalls[0].arguments,'{"path":"main.cpp"}');assert.equal(reply.outputTokens,8);
});

test('HTTP errors and provider serialization never expose credentials',async()=>{
  const key='never-print-this-key';
  const provider=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',apiKey:key,fetchImpl:async()=>new Response(key,{status:401})});
  await assert.rejects(provider.complete(request),error=>error.code==='MODEL_AUTH'&&!error.message.includes(key));
  assert(!JSON.stringify(provider).includes(key));
  assert.deepEqual(provider.redact({apiKey:key,nested:{authorization:key,text:`echo ${key}`}}),{nested:{text:'echo [REDACTED]'}});
  assert.throws(()=>createProvider({baseURL:'https://user:password@example.invalid/v1',model:'fixture'}),error=>error.code==='INVALID_PROVIDER_URL');
});

function host(){
  let current=context();const files=new Map();const executions=[];
  const registry={list:()=>[{name:'project_write',description:'Write project source',inputSchema:{type:'object'},mutates:true},{name:'project_read',description:'Read project source',inputSchema:{type:'object'},mutates:false}],execute:async(name,args,{context:bound,signal,requestId})=>{
    signal.throwIfAborted();assert.deepEqual(bound,current);executions.push({name,args,requestId});
    if(name==='project_write'){files.set(args.path,args.content);current={...current,revision:current.revision+1};return {ok:true,stage:'applied',context:current,value:{path:args.path}};}
    return {ok:true,stage:'executed',context:current,value:{content:files.get(args.path)}};
  }};
  return {getContext:()=>structuredClone(current),registry,executions,files,change:changes=>current={...current,...changes}};
}

test('actual Rust WASM drives write/read tools, revision updates and final result',async()=>{
  const fixture=host();const events=[];let turns=0;
  const provider={complete:async effect=>{
    turns++;assert.equal(effect.turn,turns);
    if(turns===1)return {text:'I will write source.',toolCalls:[{id:'write',name:'project_write',arguments:{path:'main.cpp',content:'int angle = 45;'}}],inputTokens:10,outputTokens:5};
    if(turns===2){assert.equal(effect.context.revision,1);return {text:'',toolCalls:[{id:'read',name:'project_read',arguments:{path:'main.cpp'}}]};}
    assert(effect.messages.some(message=>message.role==='tool'&&message.content.includes('int angle = 45;')));return {text:'Source verified through the read tool.',toolCalls:[]};
  }};
  const agent=await createAgentSession({...fixture,provider,wasmBytes,onEvent:event=>events.push(event)});
  try{const result=await agent.run('Write and read source.');assert.equal(result.status,'completed');assert.equal(turns,3);assert.equal(fixture.executions.length,2);assert.equal(result.context.revision,1);assert(events.some(event=>event.type==='tool_result'));assert.equal((await agent.checkpoint()).format,1);}
  finally{agent.dispose();}
});

test('old model response cannot write after a project revision changed',async()=>{
  const fixture=host();
  const provider={complete:async()=>{fixture.change({revision:1});return {text:'',toolCalls:[{id:'stale',name:'project_write',arguments:{path:'main.cpp',content:'bad'}}]};}};
  const agent=await createAgentSession({...fixture,provider,wasmBytes});
  try{const result=await agent.run('Write source.');assert.equal(result.error.code,'STALE_CONTEXT');assert.equal(fixture.executions.length,0);}
  finally{agent.dispose();}
});

test('Stop aborts the owned model request and blocks its tools',async()=>{
  const fixture=host();let entered;const waiting=new Promise(resolve=>entered=resolve);
  const provider={complete:(_effect,{signal})=>new Promise((_resolve,reject)=>{entered();signal.addEventListener('abort',()=>reject(new DOMException('Stopped','AbortError')),{once:true});})};
  const agent=await createAgentSession({...fixture,provider,wasmBytes});
  try{const running=agent.run('Wait then write.');await waiting;await agent.cancel();const result=await running;assert.equal(result.status,'cancelled');assert.equal(fixture.executions.length,0);}
  finally{agent.dispose();}
});

test('Retry is bounded to two additional model requests',async()=>{
  const fixture=host();let requests=0;
  const provider={complete:async()=>{requests++;throw Object.assign(new Error('temporary'),{code:'MODEL_RATE_LIMIT',retryable:true});}};
  const agent=await createAgentSession({...fixture,provider,wasmBytes});
  try{const result=await agent.run('Read source.');assert.equal(requests,3);assert.equal(result.status,'failed');assert.equal(result.error.code,'MODEL_RATE_LIMIT');}
  finally{agent.dispose();}
});

test('Terminal checkpoint refuses an implicit retry',async()=>{
  const fixture=host();let captured;
  const first={complete:async()=>{throw Object.assign(new Error('offline'),{code:'MODEL_NETWORK_OR_CORS',retryable:false});}};
  const failed=await createAgentSession({...fixture,provider:first,wasmBytes});
  try{await failed.run('Read source.');captured=await failed.checkpoint();assert.equal(captured.status,'failed');}
  finally{failed.dispose();}
  const provider={complete:async()=>({text:'done',toolCalls:[]})};
  const second=await createAgentSession({...fixture,provider,wasmBytes});
  try{const result=await second.resume(captured);assert.equal(result.status,'failed');assert.equal(fixture.executions.length,0);}
  finally{second.dispose();}
});

test('Model-pending checkpoint resumes through real WASM with the same context',async()=>{
  const fixture=host();let entered;const waiting=new Promise(resolve=>entered=resolve);
  const first={complete:(_effect,{signal})=>new Promise((_resolve,reject)=>{entered();signal.addEventListener('abort',()=>reject(new DOMException('Stopped','AbortError')),{once:true});})};
  const agent=await createAgentSession({...fixture,provider:first,wasmBytes});
  let captured;
  try{const running=agent.run('Read source.');await waiting;captured=await agent.checkpoint();await agent.cancel();await running;}
  finally{agent.dispose();}
  const resumed=await createAgentSession({...fixture,provider:{complete:async()=>({text:'Resumed model turn.',toolCalls:[]})},wasmBytes});
  try{const result=await resumed.resume(captured);assert.equal(result.status,'completed');assert.equal(result.output,'Resumed model turn.');assert.equal(fixture.executions.length,0);}
  finally{resumed.dispose();}
});

test('Truncated model output cannot be reported as a completed reply',async()=>{
  const provider=createProvider({baseURL:'http://localhost:9999/v1',model:'fixture',fetchImpl:async()=>jsonResponse({choices:[{finish_reason:'length',message:{content:'partial'}}]})});
  await assert.rejects(provider.complete(request),error=>error.code==='MODEL_OUTPUT_TRUNCATED');
});

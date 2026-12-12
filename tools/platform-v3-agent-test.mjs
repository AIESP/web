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

test('OpenAI and Anthropic expose thinking and responding phases without disclosing reasoning',async()=>{
  const reasoning='private reasoning marker';
  const scenarios=[
    ['openai-compatible',[
      data({choices:[{delta:{role:'assistant'}}]}),
      data({choices:[{delta:{reasoning_content:reasoning}}]}),
      data({choices:[{delta:{reasoning_content:'more'}}]}),
      data({choices:[{delta:{content:'Visible result'},finish_reason:'stop'}]}),
      'data: [DONE]\n\n',
    ]],
    ['anthropic',[
      data({type:'content_block_start',index:0,content_block:{type:'thinking',thinking:''}}),
      data({type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:reasoning}}),
      data({type:'content_block_delta',index:1,delta:{type:'text_delta',text:'Visible result'}}),
      data({type:'message_stop'}),
    ]],
  ];
  for(const [protocol,chunks] of scenarios){
    const phases=[];
    const visible=[];
    const provider=createProvider({protocol,baseURL:'https://example.invalid/v1',model:'fixture',fetchImpl:async()=>sse(chunks)});
    const result=await provider.complete(request,{onActivity:event=>phases.push(event),onText:text=>visible.push(text)});
    assert.deepEqual(phases,[{phase:'waiting'},{phase:'thinking'},{phase:'responding'}]);
    assert.equal(result.text,'Visible result');
    assert.equal(visible.join(''),result.text);
    assert(!JSON.stringify({result,phases,visible}).includes(reasoning));
  }
});

test('First-response timeout bounds missing headers and SSE heartbeats with no model activity',{timeout:2000},async()=>{
  let transportSignal;
  const base={baseURL:'https://example.invalid/v1',model:'fixture',firstResponseTimeoutMs:25};
  const noHeaders=createProvider({...base,fetchImpl:(_url,{signal})=>{
    transportSignal=signal;
    return new Promise(()=>{});
  }});
  await assert.rejects(noHeaders.complete(request),error=>error.code==='MODEL_FIRST_RESPONSE_TIMEOUT'&&error.retryable);
  assert.equal(transportSignal.aborted,true);

  let cancelled=false;
  const heartbeat=new Response(new ReadableStream({
    start(controller){controller.enqueue(new TextEncoder().encode(': ping\n\n'));},
    cancel(){cancelled=true;},
  }),{headers:{'Content-Type':'text/event-stream'}});
  const noDeltas=createProvider({...base,fetchImpl:async()=>heartbeat});
  await assert.rejects(noDeltas.complete(request),error=>error.code==='MODEL_FIRST_RESPONSE_TIMEOUT'&&error.retryable);
  assert.equal(cancelled,true);
  assert.equal(heartbeat.body.locked,false);
});

test('Idle timeout aborts a stalled reader without waiting for transport cleanup',{timeout:2000},async()=>{
  let cancelled=false;
  const response=new Response(new ReadableStream({
    start(controller){controller.enqueue(new TextEncoder().encode(data({choices:[{delta:{reasoning_content:'working'}}]})));},
    cancel(){cancelled=true;return new Promise(()=>{});},
  }),{headers:{'Content-Type':'text/event-stream'}});
  const phases=[];
  const provider=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',idleTimeoutMs:25,fetchImpl:async()=>response});
  await assert.rejects(provider.complete(request,{onActivity:event=>phases.push(event.phase)}),error=>error.code==='MODEL_IDLE_TIMEOUT'&&error.retryable);
  assert.deepEqual(phases,['waiting','thinking']);
  assert.equal(cancelled,true);
  assert.equal(response.body.locked,false);
});

test('SSE terminator finishes a reply if the upstream keeps the connection open',{timeout:2000},async()=>{
  let cancelled=false;
  const response=new Response(new ReadableStream({
    start(controller){controller.enqueue(new TextEncoder().encode(data({choices:[{delta:{content:'Done'}}]})+'data: [DONE]\n\n'));},
    cancel(){cancelled=true;},
  }),{headers:{'Content-Type':'text/event-stream'}});
  const provider=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',fetchImpl:async()=>response});
  assert.equal((await provider.complete(request)).text,'Done');
  assert.equal(cancelled,true);
  assert.equal(response.body.locked,false);
});

test('Caller cancellation and safe upstream stream errors retain distinct states',async()=>{
  const controller=new AbortController();
  const secret='private provider error';
  const provider=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',fetchImpl:async()=>sse([
    data({choices:[{delta:{reasoning_content:'working'}}]}),
    data({choices:[{delta:{content:'should not arrive'}}]}),
    'data: [DONE]\n\n',
  ])});
  const text=[];
  await assert.rejects(provider.complete(request,{
    signal:controller.signal,
    onActivity:({phase})=>{if(phase==='thinking')controller.abort(new Error(secret));},
    onText:delta=>text.push(delta),
  }),error=>error.code==='CANCELLED'&&!error.retryable&&!error.message.includes(secret));
  assert.deepEqual(text,[]);
  const failed=createProvider({protocol:'anthropic',baseURL:'https://example.invalid/v1',model:'fixture',
    fetchImpl:async()=>sse([data({type:'error',error:{type:'overloaded_error',message:secret}})])});
  await assert.rejects(failed.complete(request),error=>error.code==='MODEL_OVERLOADED'&&error.retryable&&!error.message.includes(secret));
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
  try{const result=await agent.run('Write and read source.');assert.equal(result.status,'completed');assert.equal(turns,3);assert.equal(fixture.executions.length,2);assert.equal(result.context.revision,1);assert(events.some(event=>event.type==='tool_result'));assert.equal((await agent.checkpoint()).format,2);}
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

test('Agent events distinguish model activity and reset partial text before retry',async()=>{
  const fixture=host();
  const events=[];
  let requests=0;
  const provider=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',idleTimeoutMs:25,fetchImpl:async()=>{
    requests++;
    if(requests===1)return new Response(new ReadableStream({
      start(controller){controller.enqueue(new TextEncoder().encode(data({choices:[{delta:{content:'Stalled text'}}]})));},
    }),{headers:{'Content-Type':'text/event-stream'}});
    return sse([
      data({choices:[{delta:{reasoning_content:'private retry reasoning'}}]}),
      data({choices:[{delta:{content:'Recovered'},finish_reason:'stop'}]}),
      'data: [DONE]\n\n',
    ]);
  }});
  const agent=await createAgentSession({...fixture,provider,wasmBytes,onEvent:event=>events.push(event)});
  try{
    const result=await agent.run('Inspect source.');
    assert.equal(requests,2);
    assert.equal(result.status,'completed');
    assert.equal(result.output,'Recovered');
    const activity=events.filter(event=>event.type==='model_activity');
    assert.deepEqual(activity.map(event=>event.phase),['waiting','responding','waiting','thinking','responding']);
    assert(activity.every(event=>Number.isInteger(event.at)&&event.turn===1&&event.requestId===activity[0].requestId));
    assert(events.some(event=>event.type==='error'&&event.code==='MODEL_IDLE_TIMEOUT'&&event.retryable));
    assert(events.some(event=>event.type==='text_reset'&&event.reason==='retrying_model_request'&&event.requestId===activity[0].requestId));
    assert(!JSON.stringify({events,result}).includes('private retry reasoning'));
  }finally{agent.dispose();}
});

test('Cancelling in timeout retry state prevents another model request',async()=>{
  const fixture=host();
  let requests=0;
  const provider=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',firstResponseTimeoutMs:25,fetchImpl:()=>{
    requests++;
    return new Promise(()=>{});
  }});
  const agent=await createAgentSession({...fixture,provider,wasmBytes,onEvent:event=>{
    if(event.type==='error'&&event.retryable)void agent.cancel();
  }});
  try{
    assert.equal((await agent.run('Inspect source.')).status,'cancelled');
    assert.equal(requests,1);
    assert.equal(fixture.executions.length,0);
  }finally{agent.dispose();}
});

test('A rejected browser fetch stops once without leaking request details or replaying a possibly delivered POST',async()=>{
  const fixture=host(),events=[];
  let requests=0;
  const provider=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',allowBrowserDirect:true,
    fetchImpl:async()=>{requests++;throw new TypeError('private transport details');}});
  const agent=await createAgentSession({...fixture,provider,wasmBytes,onEvent:event=>events.push(event)});
  try{
    const result=await agent.run('Read source.');
    assert.equal(result.status,'failed');
    assert.equal(result.error.code,'MODEL_NETWORK_OR_CORS');
    assert.equal(requests,1);
    assert.equal(fixture.executions.length,0);
    assert(!events.some(event=>event.retryable));
    assert(!JSON.stringify({events,result}).includes('private transport details'));
  }finally{agent.dispose();}
});

test('A readable transient model HTTP response is still retryable in a browser',async()=>{
  const fixture=host();
  let requests=0;
  const provider=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',allowBrowserDirect:true,
    fetchImpl:async()=>++requests===1?new Response('',{status:503}):Response.json({choices:[{message:{content:'ready'}}]})});
  const agent=await createAgentSession({...fixture,provider,wasmBytes});
  try{
    const result=await agent.run('Check service.');
    assert.equal(result.status,'completed');
    assert.equal(result.output,'ready');
    assert.equal(requests,2);
  }finally{agent.dispose();}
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

test('Suspend aborts a model request and round-trips a redacted durable checkpoint',async()=>{
  const fixture=host();let entered;let aborted=false;const waiting=new Promise(resolve=>entered=resolve);const events=[];
  const credential='suspend-secret-marker';
  const redactor=createProvider({baseURL:'http://localhost:9999/v1',model:'fixture',apiKey:credential});
  const provider={redact:redactor.redact,complete:(_effect,{signal})=>new Promise((_resolve,reject)=>{entered();signal.addEventListener('abort',()=>{aborted=true;reject(new DOMException('Suspended','AbortError'));},{once:true});})};
  const agent=await createAgentSession({...fixture,provider,wasmBytes,onEvent:event=>events.push(event)});
  let saved;
  try{
    const running=agent.run(`Use project tools; do not expose ${credential}.`);await waiting;
    saved=JSON.parse(JSON.stringify(await agent.suspend()));
    assert(aborted);assert.equal((await running).status,'paused');assert.equal(saved.status,'paused');assert.equal(saved.pending.type,'model');assert(!JSON.stringify(saved).includes(credential));
    assert(events.some(event=>event.type==='paused'&&event.interruptedModel));assert(events.some(event=>event.type==='text_reset'));
  }finally{agent.dispose();}
  const resumed=await createAgentSession({...fixture,provider:{complete:async()=>({text:'Resumed safely.',toolCalls:[]})},wasmBytes});
  try{assert.equal((await resumed.resume(saved)).status,'completed');assert.equal(fixture.executions.length,0);}
  finally{resumed.dispose();}
});

test('Suspend settles an in-flight write then resumes the next tool exactly once',async()=>{
  const fixture=host();let entered;let release;let signal;const waiting=new Promise(resolve=>entered=resolve);const gate=new Promise(resolve=>release=resolve);const execute=fixture.registry.execute;
  fixture.registry.execute=async(name,args,options)=>{if(args.path==='a.cpp'){signal=options.signal;entered();await gate;}return execute(name,args,options);};
  const first={complete:async()=>({text:'',toolCalls:[{id:'write-a',name:'project_write',arguments:{path:'a.cpp',content:'a'}},{id:'write-b',name:'project_write',arguments:{path:'b.cpp',content:'b'}}]})};
  const agent=await createAgentSession({...fixture,provider:first,wasmBytes});let saved;
  try{
    const running=agent.run('Write both files.');await waiting;const pausing=agent.pause();
    assert.equal(agent.state.status,'pausing');assert.equal(signal.aborted,false);assert.equal(fixture.executions.length,0);
    release();saved=await pausing;assert.equal((await running).status,'paused');
    assert.equal(saved.toolInFlight,false);assert.equal(saved.pending.call.id,'write-b');assert.equal(saved.config.context.revision,1);assert.equal(saved.toolReceipts.length,1);
    assert.equal(fixture.executions.length,1);
  }finally{release();agent.dispose();}
  const resumed=await createAgentSession({...fixture,provider:{complete:async effect=>{assert.equal(effect.messages.filter(message=>message.role==='tool').length,2);return {text:'Both files were written.',toolCalls:[]};}},wasmBytes});
  try{
    const result=await resumed.resume(JSON.parse(JSON.stringify(saved)));assert.equal(result.status,'completed');assert.equal(fixture.executions.length,2);
    assert.deepEqual(fixture.executions.map(entry=>entry.args.path),['a.cpp','b.cpp']);assert.equal(fixture.getContext().revision,2);
  }finally{resumed.dispose();}
});

test('A suspended task cannot resume after project context changed',async()=>{
  const fixture=host();let entered;const waiting=new Promise(resolve=>entered=resolve);
  const first={complete:(_effect,{signal})=>new Promise((_resolve,reject)=>{entered();signal.addEventListener('abort',()=>reject(new DOMException('Suspended','AbortError')),{once:true});})};
  const agent=await createAgentSession({...fixture,provider:first,wasmBytes});let saved;
  try{const running=agent.run('Inspect source.');await waiting;saved=await agent.suspend();await running;}
  finally{agent.dispose();}
  fixture.change({revision:1});let requests=0;
  const resumed=await createAgentSession({...fixture,provider:{complete:async()=>{requests++;return {text:'bad',toolCalls:[]};}},wasmBytes});
  try{const result=await resumed.resume(saved);assert.equal(result.status,'failed');assert.equal(result.error.code,'STALE_CONTEXT');assert.equal(requests,0);assert.equal(fixture.executions.length,0);}
  finally{resumed.dispose();}
});

test('Cancel while paused writes a terminal checkpoint rather than a resumable pause',async()=>{
  const fixture=host();let entered;const waiting=new Promise(resolve=>entered=resolve);
  const first={complete:(_effect,{signal})=>new Promise((_resolve,reject)=>{entered();signal.addEventListener('abort',()=>reject(new DOMException('Suspended','AbortError')),{once:true});})};
  const agent=await createAgentSession({...fixture,provider:first,wasmBytes});let terminal;
  try{const running=agent.run('Inspect source.');await waiting;await agent.suspend();await running;await agent.cancel();terminal=await agent.checkpoint();assert.equal(terminal.status,'cancelled');}
  finally{agent.dispose();}
  const resumed=await createAgentSession({...fixture,provider:{complete:async()=>({text:'not called',toolCalls:[]})},wasmBytes});
  try{const result=await resumed.resume(terminal);assert.equal(result.status,'failed');assert.equal(result.error.code,'TERMINAL_CHECKPOINT');}
  finally{resumed.dispose();}
});

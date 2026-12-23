import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createProvider} from '../web/platform/v3/agent/provider.js';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
import {workbenchUsageOptions} from '../web/platform/v3/agent/usage.js';
import {createTaskCheckpointStore} from '../web/platform/v3/agent/task-checkpoints.js';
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

test('workbench completes beyond 96k with accurate final usage, explicit hard caps still reject side effects',async()=>{
  const defaults=workbenchUsageOptions();
  assert.equal(defaults.maxTotalTokens,null);
  assert.equal(defaults.maxTurns,12);
  assert.deepEqual(workbenchUsageOptions({maxTurns:200,pauseEveryTokens:1}),defaults);
  for(const limited of [false,true]){
    const fixture=host(),requests=[],events=[];
    const provider={complete:async({turn,maxOutputTokens})=>{
      requests.push([turn,maxOutputTokens]);
      return {text:turn===10?'Verified.':'',toolCalls:turn===10?[]:[{id:'read-'+turn,name:'project_read',arguments:{path:'x.cpp'}}],
        inputTokens:11900,outputTokens:100};
    }};
    const agent=await createAgentSession({...fixture,provider,wasmBytes,toolDiscovery:true,onEvent:event=>events.push(event)});
    try{
      const result=await agent.run('Read 9 times, then summarize.',limited?{...defaults,maxTotalTokens:96000}:defaults);
      const last=events.filter(event=>event.type==='usage').at(-1);
      assert.equal(last.usage.totalTokens,limited?96000:120000);
      assert.equal(last.turn,limited?8:10);
      assert.deepEqual(agent.state.usage,last.usage);
      assert(requests.every(([,n])=>n===4096));
      assert.equal(fixture.executions.length,limited?7:9);
      if(limited){
        assert.equal(result.error.code,'TOKEN_BUDGET');
        assert.equal(result.status,'failed');
      }else{
        assert.equal(result.status,'completed');
        assert.equal(result.output,'Verified.');
        assert.equal(result.usage.inputTokens,119000);
        assert.equal(result.usage.outputTokens,1000);
      }
    }finally{agent.dispose();}
  }
});

test('missing usage never fabricates a total and mixed reports stay marked as partial',async()=>{
  const fixture=host();
  const provider={complete:async({turn})=>turn<3
    ? {text:'',toolCalls:[{id:'usage-'+turn,name:'project_read',arguments:{path:'x.cpp'}}],...(turn===1?{}:{totalTokens:13000})}
    : {text:'Done.',inputTokens:1234,outputTokens:66}};
  const reported=[];
  const agent=await createAgentSession({...fixture,provider,wasmBytes,onEvent:event=>{
    if(event.type==='usage'&&event.received)reported.push(event.usage);
  }});
  try{
    const result=await agent.run('Read twice.',workbenchUsageOptions({pauseEveryTokens:16000}));
    assert.equal(result.status,'completed');
    assert.equal(reported.length,3);
    assert.equal(reported[0].totalTokens,null);
    assert.equal(reported[1].totalTokens,13000);
    assert.equal(reported[2].totalTokens,14300);
    assert.equal(reported[2].partial,true);
  }finally{agent.dispose();}
});

test('usage pauses persist, never replay a write, and count from the last pause after an overshoot',async()=>{
  const fixture=host(),requests=[];
  const store=createTaskCheckpointStore({getContext:fixture.getContext,indexedDB:null});
  const provider={complete:async({turn})=>{
    requests.push(turn);
    if(turn===5)return {text:'Verified.',toolCalls:[],totalTokens:40000};
    return {text:'',toolCalls:[{id:'write-'+turn,name:'project_write',arguments:{path:turn+'.cpp',content:String(turn)}}],
      inputTokens:turn===2?23990:9990,outputTokens:10};
  }};
  const open=()=>createAgentSession({...fixture,wasmBytes,toolDiscovery:true,provider});
  let session=await open();
  try{
    const options=workbenchUsageOptions({maxTurns:24,pauseEveryTokens:16000});
    let r=await session.run('Write all four files.',options);
    for(const [total,committed] of [[34000,1],[54000,3]]){
      assert.equal(r.status,'paused');
      assert.equal(r.reason,'TOKEN_BUDGET');
      assert.equal(r.interval,16000);
      assert.equal(r.usage.totalTokens,total);
      assert.equal(r.checkpoint.config.maxTurns,24);
      assert.equal(r.checkpoint.toolInFlight,false);
      assert.equal(fixture.executions.length,committed);
      await store.save(r.checkpoint);
      const record=await store.peek();
      assert.equal(r.nextTool,'project_write');
      assert.deepEqual(record.tokenPause,{turn:committed+1,maxTurns:24,nextTool:r.nextTool,interval:16000,usage:r.usage});
      session.dispose();
      session=await open();
      const taken=await store.take(fixture.getContext(),{taskId:record.taskId});
      assert.equal(await store.take(),null);
      r=await session.resume(taken.checkpoint);
    }
    assert.equal(r.status,'completed');
    assert.equal(r.usage.totalTokens,94000);
    assert.deepEqual(requests,[1,2,3,4,5]);
    assert.deepEqual(fixture.executions.map(e=>e.args.path),['1.cpp','2.cpp','3.cpp','4.cpp']);
    assert.equal(fixture.getContext().revision,4);
  }finally{session.dispose();store.close();}
});

test('a stale or cancelled usage pause cannot run a pending write',async()=>{
  for(const cancel of [false,true]){
    const f=host(),provider={complete:async()=>({text:'',toolCalls:[{id:'one',name:'project_write',arguments:{path:'new.cpp',content:'new'}}],totalTokens:16384})};
    const session=await createAgentSession({...f,provider,wasmBytes});
    try{
      const paused=await session.run('Write once',workbenchUsageOptions({pauseEveryTokens:16000}));
      assert.equal(paused.status,'paused');
      if(cancel)await session.cancel();else f.change({revision:12});
      const result=await session.resume();
      assert.equal(result.error.code,cancel?'TERMINAL_CHECKPOINT':'STALE_CONTEXT');
      assert.equal(f.executions.length,0);
    }finally{session.dispose();}
  }
});

test('OpenAI usage merging keeps split and total-only reports without accumulating SSE duplicates',async()=>{
  const chunks=[{prompt_tokens:12000},{prompt_tokens:12000},{completion_tokens:45},{total_tokens:12045}];
  const provider=createProvider({baseURL:'https://fixture.invalid',model:'fixture',fetchImpl:async()=>sse([
    data({choices:[{delta:{content:'Done.'}}]}),...chunks.map(usage=>data({choices:[],usage})),data({choices:[{finish_reason:'stop'}]}),'data: [DONE]\n\n',
  ])});
  const reply=await provider.complete(request);
  assert.equal(reply.inputTokens,12000);assert.equal(reply.outputTokens,45);assert.equal(reply.totalTokens,12045);
  const only=createProvider({baseURL:'https://fixture.invalid',model:'fixture',fetchImpl:async()=>jsonResponse({usage:{total_tokens:42000},choices:[{message:{content:'OK'}}]})});
  assert.equal((await only.complete(request)).totalTokens,42000);
});

test('stopping an agent lap targets its own request, waits for braking and skips the next model turn',async()=>{
  const fixture=host(),events=[],calls=[];
  let notify,finish,turns=0;
  const started=new Promise(resolve=>notify=resolve);
  const braking=new Promise(resolve=>finish=resolve);
  const value={stage:'interrupted',passed:false,wheelStopConfirmed:true,simulationPaused:true};
  const tools=['playground_lap_run','playground_lap_stop'];
  fixture.registry.list=()=>tools.map(name=>({name,inputSchema:{type:'object'},mutates:true}));
  fixture.registry.execute=async(name,args,options)=>{
    calls.push({name,args,options});
    if(name===tools[0])notify();
    await braking;
    return {name,ok:true,context:fixture.getContext(),stage:'executed',value:{...value,requested:name===tools[1]}};
  };
  const provider={complete:async()=>{
    turns++;
    return {text:'',toolCalls:[{id:'start',name:tools[0],arguments:{scenarioId:'circle-lap'}}]};
  }};
  const agent=await createAgentSession({...fixture,provider,wasmBytes,onEvent:event=>events.push(event)});
  try{
    const running=agent.run('Drive one lap in a circle.');
    await started;
    const stopped=agent.cancel('user'),duplicate=agent.cancel('user');
    assert.deepEqual(calls.map(c=>c.name),tools);
    assert.deepEqual(calls[1].args,{scope:'lap',runRequestId:calls[0].options.requestId});
    assert.equal(calls[0].options.signal.aborted,false);
    finish();
    await Promise.all([stopped,duplicate]);
    assert.equal((await running).status,'cancelled');
    assert.equal(turns,1);
    assert.ok(events.some(e=>e.type==='tool_result'&&e.result.value?.wheelStopConfirmed));
  }finally{finish();agent.dispose();}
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

import {displaySummary,explicitViewMode} from '../web/platform/v3/agent/visual-tools.js';
import {thinkingParameters} from '../web/platform/v3/agent/thinking.js';

test('only positive isolated display commands are local shortcuts',()=>{
  for(const phrase of ['切换到 3d','切回三维','请把设备切到3D视图','switch back to 3D','打开 ３Ｄ！'])assert.equal(explicitViewMode(phrase),'3d',phrase);
  for(const phrase of ['切到2d','请切换为二维','show the 2d view'])assert.equal(explicitViewMode(phrase),'2d',phrase);
  for(const phrase of ['不要切到2D','切换到3D？','如何切换到3D','切换到3d并截图','3D打印','open a 3D file','switch to 3d?','展示场地','切换到3D场景'])assert.equal(explicitViewMode(phrase),null,phrase);
});

test('LCD measurements use the real pixels and only describe simple solid shapes',()=>{
  const pixels=new Uint8ClampedArray(32*16*4);
  for(let i=0;i<32*16;i++)pixels.set([8,8,16,255],i*4);
  for(const x of [4,23])for(let j=2;j<6;j++)for(let k=x;k<x+4;k++)pixels.set([255,186,49,255],(j*32+k)*4);
  const value=displaySummary(pixels,32,16);
  assert.equal(value.dominantColors[0].rgb,'#080810');
  assert.equal(value.solidRects.rgb,'#ffba31');
  assert.deepEqual(value.solidRects.rects,[{x:4,y:2,width:4,height:4},{x:23,y:2,width:4,height:4}]);
  pixels[0]=55;
  assert.equal(displaySummary(pixels,32,16).solidRects,undefined);
  assert.deepEqual(displaySummary(new Uint8Array(32),4,2),{dominantColors:[]});
});

test('thinking opt-out adapts to compatible endpoints, defaults omit parameters',()=>{
  assert.deepEqual(thinkingParameters({protocol:'openai',model:'o3'}),{});
  for(const [options,expected] of [
    [{protocol:'openai'},{reasoning_effort:'none'}],
    [{protocol:'anthropic'},{thinking:{type:'disabled'}}],
    [{model:'DeepSeek-V4-Flash'},{thinking:{type:'disabled'}}],
    [{hostname:'dashscope.aliyuncs.com'},{enable_thinking:false}],
    [{model:'qwen'},{chat_template_kwargs:{enable_thinking:false}}],
    [{model:'qwen',choice:'enable'},{enable_thinking:false}],
  ])assert.deepEqual(thinkingParameters({choice:'off',...options}),expected);
  assert.throws(()=>thinkingParameters({choice:'arbitrary'}),{code:'INVALID_THINKING_MODE'});
});

test('Gemma 4 lap checks send tool calls without replaying the progress text and keep the transcript intact',async()=>{
  for(const [model,name,omit] of [
    ['gemma-4-E4B-it-MLX-4bit','playground_lap_status',true],
    ['gemma-4-E4B-it-MLX-4bit','playground_lap_run',true],
    ['another-model','playground_lap_run',false],
    ['gemma-4-E4B-it-MLX-4bit','project_read',false],
    ['another-model','playground_lap_status',false],
  ]){
    let body;
    const provider=createProvider({baseURL:'https://example.invalid/v1',model,fetchImpl:async(_url,opts)=>{
      body=JSON.parse(opts.body);
      return jsonResponse({choices:[{message:{content:'OK'}}]});
    }});
    const messages=[{role:'user',content:'能不能跑一圈？先别开车。'},
      {role:'assistant',content:'Checking.',toolCalls:[{name,id:'check',arguments:{}}]},
      {role:'tool',name,toolCallId:'check',content:JSON.stringify({value:{stage:'idle',canStart:false,block:'old-firmware'}})}];
    const original=structuredClone(messages);
    await provider.complete({...request,messages});
    assert.deepEqual(messages,original);
    assert.equal(body.messages[1].content,omit?null:'Checking.');
    assert.equal(body.messages[1].tool_calls[0].function.name,name);
    assert.equal(body.messages[2].tool_call_id,'check');
    assert.equal(body.messages[2].content.includes('尚未发车'),name==='playground_lap_status');
    assert.equal(body.messages[2].content.includes('无需编译'),name==='playground_lap_status');
  }
});

test('a confirmed lap keeps its measurement and closing instruction together without fabricating a user turn',async()=>{
  for(const protocol of ['openai-compatible','anthropic']){
    let body;
    const provider=createProvider({protocol,baseURL:'https://example.invalid/v1',model:'fixture',fetchImpl:async(_url,opts)=>{
      body=JSON.parse(opts.body);
      return jsonResponse(protocol==='anthropic'?{content:[{type:'text',text:'OK'}]}:{choices:[{message:{content:'OK'}}]});
    }});
    const complete={stage:'passed',passed:true,stopped:true,wheelStopConfirmed:true,lapTimeS:41.28,lapDistanceM:35.17,fromStartM:.32,speedMps:.023};
    for(const [name,value,hint] of [
      ['playground_lap_run',complete,true],
      ['playground_lap_run',{...complete,passed:false},false],
      ['playground_lap_run',{...complete,wheelStopConfirmed:false},false],
      ['playground_lap_run',null,false],
      ['playground_lap_status',complete,false],
    ]){
      const content=value?JSON.stringify({value}):'incomplete';
      const messages=[...request.messages,{role:'assistant',content:'Starting.',toolCalls:[{name,id:'lap',arguments:{}}]},
        {role:'tool',name,content,toolCallId:'lap'}];
      await provider.complete({...request,messages});
      assert.equal(messages.at(-1).content,content);
      assert.equal(body.messages.length,3);
      const result=body.messages.at(-1).content;
      const text=protocol==='anthropic'?result[0].content:result;
      if(hint){assert(text.startsWith(content));assert.match(text,/Do not start another run/);assert.match(text,/Mean course speed 0.852 m\/s/);}
      else assert.equal(text,content);
    }
  }
});

test('vision requests associate only two real, recent attachments with the correct tool receipts',async()=>{
  const jpeg='data:image/jpeg;base64,';
  const ids=['device-','playground-','device-'].map((prefix,i)=>prefix+'12345678-1234-4234-8234-123456789ab'+i);
  const names=['run_capture','playground_capture','workbench_capture'];
  const messages=[{role:'user',content:'请截图'}];
  for(const [start,end] of [[0,1],[1,3]]){
    const calls=names.slice(start,end).map((name,j)=>({name,id:'reuse'+j,arguments:{}}));
    messages.push({role:'assistant',content:'',toolCalls:calls},...calls.map((call,i)=>({role:'tool',toolCallId:call.id,name:call.name,content:JSON.stringify({value:{frameId:ids[start+i]}})})));
  }
  const initial=structuredClone(messages);
  for(const protocol of ['openai-compatible','anthropic']){
    let body;
    const provider=createProvider({protocol,baseURL:'https://example.invalid/v1',model:'fixture',
      getImage:id=>jpeg+['QUFB','QkJC','Q0ND'][ids.indexOf(id)],
      fetchImpl:async(_url,opts)=>{
        body=JSON.parse(opts.body);
        return jsonResponse(protocol==='anthropic'?{content:[{type:'text',text:'OK'}]}:{choices:[{message:{content:'OK'}}]});
      }});
    await provider.complete({...request,messages,tools:[]});
    assert.deepEqual(messages,initial);
    assert(!body.tools);
    assert(!JSON.stringify(body).includes('QUFB'));
    assert(JSON.stringify(body).includes('No image is attached'));
    if(protocol==='anthropic'){
      const last=body.messages.at(-1).content;
      assert.deepEqual(last.map(x=>x.tool_use_id),['reuse0','reuse1']);
      assert.deepEqual(last.map(x=>x.content[1].source.data),['QkJC','Q0ND']);
    }else{
      assert.deepEqual(body.messages.slice(-3).map(x=>x.role),['tool','tool','user']);
      assert.deepEqual(body.messages.at(-1).content.filter(x=>x.type==='image_url').map(x=>x.image_url.url),[jpeg+'QkJC',jpeg+'Q0ND']);
    }
  }
});

test('malformed, empty, refused and oversized responses remain distinct before any tool executes',async()=>{
  for(const [response,code] of [
    [jsonResponse({choices:[{message:{content:'  '}}]}),'EMPTY_MODEL_RESPONSE'],
    [jsonResponse({choices:[{message:{refusal:'no'}}]}),'MODEL_REFUSED'],
    [sse([data({choices:[{delta:{},finish_reason:'content_filter'}]}),data('[DONE]')]),'MODEL_REFUSED'],
    [jsonResponse({choices:[{message:{content:'partial'},finish_reason:'length'}]}),'MODEL_OUTPUT_TRUNCATED'],
    [jsonResponse({choices:[{message:{tool_calls:[{id:'a',function:{name:'project_write',arguments:'{"a":'}}]}}]}),'INVALID_TOOL_CALL'],
    [sse([data({choices:[{delta:{tool_calls:[{index:-1}]}}]})]),'INVALID_MODEL_STREAM'],
  ]){
    const p=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',fetchImpl:async()=>response});
    await assert.rejects(p.complete(request),{code});
  }
});

test('a repeated failed capture is stopped before a third identical execution',async()=>{
  const fixture=host();
  let executed=0;
  fixture.registry.list=()=>[{name:'run_capture',description:'Get display',inputSchema:{type:'object'},mutates:false}];
  fixture.registry.execute=async()=>{executed++;return {ok:false,stage:'rejected',context:context(),error:{code:'NO_FRAME'}};};
  const provider={complete:async({turn})=>({text:'',toolCalls:[{id:'frame'+turn,name:'run_capture',arguments:{}}]})};
  const session=await createAgentSession({...fixture,provider,wasmBytes});
  try{
    const result=await session.run('Capture the display.');
    assert.equal(result.error.code,'REPEATED_CAPTURE_FAILURE');
    assert.equal(executed,2);
  }finally{session.dispose();}
});

test('a usage pause preserves the two-attempt limit for a failed screenshot',async()=>{
  const fixture=host();
  let executed=0;
  fixture.registry.list=()=>[{name:'run_capture',description:'Get display',inputSchema:{type:'object'},mutates:false}];
  fixture.registry.execute=async()=>{executed++;return {ok:false,stage:'rejected',context:context(),error:{code:'NO_FRAME'}};};
  const provider={complete:async({turn})=>({text:'',totalTokens:8000,toolCalls:[{id:'frame'+turn,name:'run_capture',arguments:{}}]})};
  const open=()=>createAgentSession({...fixture,provider,wasmBytes});
  let session=await open();
  try{
    const paused=await session.run('Capture the display.',workbenchUsageOptions({pauseEveryTokens:16000}));
    assert.equal(paused.status,'paused');
    assert.equal(executed,1);
    session.dispose();
    session=await open();
    const finished=await session.resume(paused.checkpoint);
    assert.equal(finished.error?.code,'REPEATED_CAPTURE_FAILURE');
    assert.equal(executed,2);
  }finally{session.dispose();}
});

test('the final model turn is a text-only summary and cannot execute another action',async()=>{
  for(const discovery of [true,false]){
    const fixture=host();
    const requests=[];
    const provider={complete:async effect=>{
      requests.push([effect.turn,effect.finalTurn,effect.tools.length]);
      return {text:'',toolCalls:[{id:'read'+effect.turn,name:'project_read',arguments:{}}]};
    }};
    const session=await createAgentSession({...fixture,provider,wasmBytes,toolDiscovery:discovery});
    try{
      const result=await session.run('Read the project.',{maxTurns:3});
      assert.equal(result.error?.code,'TURN_BUDGET');
      assert.deepEqual(requests.at(-1),[3,true,0]);
      assert.equal(fixture.executions.length,2);
    }finally{session.dispose();}
  }
});

test('a trailing empty string is tolerated on read-only captures and lap status, never on mutations',async()=>{
  const provider=name=>createProvider({baseURL:'https://example.invalid/v1',model:'fixture',fetchImpl:async()=>sse([
    data({choices:[{delta:{tool_calls:[{index:0,id:'id',function:{name,arguments:'{}'}}]}}]}),
    data({choices:[{delta:{tool_calls:[{index:0,function:{arguments:'""'}}]},finish_reason:'tool_calls'}]}),
    'data: [DONE]\n\n',
  ])});
  const offered=(name,mutates,required=[])=>({...request,tools:[{name,mutates,inputSchema:{type:'object',required}}]});
  for(const name of ['workbench_capture','playground_lap_status','playground_presets','project_context']){
    const ok=await provider(name).complete(offered(name,false));
    assert.deepEqual(JSON.parse(ok.toolCalls[0].arguments),{});
  }
  for(const name of ['project_write_file','playground_lap_run','playground_lap_stop']){
    await assert.rejects(provider(name).complete(offered(name,true)),{code:'INVALID_TOOL_CALL'});
  }
  await assert.rejects(provider('project_context').complete(request),{code:'INVALID_TOOL_CALL'});
  await assert.rejects(provider('project_read_file').complete(offered('project_read_file',false,['path'])),{code:'INVALID_TOOL_CALL'});
});

test('a display capture waits for first frame, releases subscriptions on abort, and never starts a guest',async()=>{
  const {waitForDisplay}=await import('../web/platform/v3/agent/visual-tools.js');
  const listeners=new Set();
  const runtime={observe:async()=>({status:'running'}),subscribe:cb=>{listeners.add(cb);return ()=>listeners.delete(cb);}};
  const abort=new AbortController();
  const first=waitForDisplay(runtime,abort.signal);
  assert.equal(listeners.size,1);
  for(const cb of listeners)cb({type:'frame'});
  await first;
  const second=waitForDisplay(runtime,abort.signal);
  abort.abort();await second;
  await waitForDisplay({...runtime,observe:async()=>({status:'paused'})});
  await waitForDisplay(runtime,null,6);
  assert.equal(listeners.size,0);
});

test('serialized DSML is neither answer text nor permission to execute a mixed batch',async()=>{
  for(const marker of ['<｜DSML｜tool_calls>','< | DSML | invoke name="tool_search">','</∣DSML∣parameter>']){
    const content=marker+'bad response';
    const provider=createProvider({model:'fixture',baseURL:'http://localhost:9999/v1',fetchImpl:async()=>jsonResponse({
      choices:[{message:{content,tool_calls:[{id:'x',function:{name:'project_write',arguments:'{}'}}]}}]})});
    let text='';
    await assert.rejects(provider.complete(request,{onText:v=>text+=v}),{code:'MODEL_TOOL_FORMAT'});
    assert.equal(text,'');
    const streamed=createProvider({model:'fixture',baseURL:'http://localhost:9999/v1',fetchImpl:async()=>sse([
      ...Array.from(content,letter=>data({choices:[{delta:{content:letter}}]})),'data: [DONE]\n\n'])});
    await assert.rejects(streamed.complete(request,{onText:v=>text+=v}),{code:'MODEL_TOOL_FORMAT'});
    assert.equal(text,'');
  }
  const sample='if (x < 3) { /* <div> */ }\n#include <stdio.h>\n1 <';
  const provider=createProvider({model:'fixture',baseURL:'http://localhost:9999/v1',fetchImpl:async()=>sse([
    ...Array.from(sample,letter=>data({choices:[{delta:{content:letter}}]})),'data: [DONE]\n\n'])});
  let text='';
  assert.equal((await provider.complete(request,{onText:v=>text+=v})).text,sample);
  assert.equal(text,sample);
});

test('a leaked tool on the reporting turn clears the partial answer and preserves earlier receipts',async()=>{
  let calls=0,requests=0;const events=[];
  const provider=createProvider({baseURL:'http://localhost:9999/v1',model:'fixture',
    fetchImpl:async()=>++requests===1
      ?jsonResponse({choices:[{message:{tool_calls:[{id:'a',function:{name:'project_read',arguments:'{}'}}]}}]})
      :sse([data({choices:[{delta:{content:'Let me continue'}}]}),data({choices:[{delta:{content:'<｜DS'}}]}),
        data({choices:[{delta:{content:'ML｜tool_calls><｜DSML｜invoke name="project_write">'}}]}),'data: [DONE]\n\n'])});
  const registry={list:()=>request.tools,execute:async name=>{calls++;return {name,ok:true,value:{},context:context()};}};
  const session=await createAgentSession({wasmBytes,provider,registry,getContext:context,onEvent:e=>events.push(e)});
  try{
    const result=await session.run('检查项目',{maxTurns:2});
    assert.equal(result.status,'failed');
    assert.equal(result.error.code,'MODEL_TOOL_FORMAT');
    assert.equal(requests,2);assert.equal(calls,1);
    assert(events.some(e=>e.type==='tool_result'&&e.result.ok));
    assert(events.some(e=>e.type==='text_reset'&&e.reason==='invalid_tool_format'));
    assert(!events.some(e=>e.type==='complete'||e.type==='text'&&/DSML|tool_calls/.test(e.text)));
  }finally{session.dispose();}
});

test('invalid tool JSON asks for one fresh response without applying another member of the rejected batch',async()=>{
  const fixture=host(),events=[],bodies=[];
  const provider=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',fetchImpl:async(_,options)=>{
    bodies.push(JSON.parse(options.body));
    const call=(index,args)=>({index,id:'action-'+index,type:'function',function:{name:'project_write',arguments:args}});
    if(bodies.length===1)return sse([
      data({choices:[{delta:{content:'Discard this invalid reply',tool_calls:[
        call(0,'{"path":"unwanted.c","content":"bad edit"}'),call(1,'{"path":"never-replay.c","content":')
      ]},finish_reason:'tool_calls'}]}),'data: [DONE]\n\n',
    ]);
    if(bodies.length===2)return jsonResponse({choices:[{message:{tool_calls:[call(0,'{"path":"main.c","content":"ok"}')]}}]});
    return jsonResponse({choices:[{message:{content:'Done'}}]});
  }});
  const agent=await createAgentSession({...fixture,provider,wasmBytes,onEvent:event=>events.push(event)});
  try{
    const result=await agent.run('Write main.c.');
    assert.equal(result.status,'completed');
    assert.equal(bodies.length,3);
    assert.match(bodies[1].messages[0].content,/malformed JSON arguments for project_write/);
    assert(!JSON.stringify(bodies[1]).includes('never-replay.c'));
    assert(!JSON.stringify(bodies[2]).includes('malformed JSON arguments'));
    assert.deepEqual([...fixture.files],[['main.c','ok']]);
    assert.equal(fixture.executions.length,1);
    assert.equal(events.filter(e=>e.type==='text_reset').length,1);
    assert.equal(events.filter(e=>e.type==='error'&&e.code==='INVALID_TOOL_CALL'&&e.retryable).length,1);
  }finally{agent.dispose();}
});

test('a second malformed response, an unadvertised tool, or a project change during correction cannot cause a write',async()=>{
  for(const scenario of ['twice','unknown','changed','cancelled']){
    const fixture=host();let count=0;
    const provider=createProvider({baseURL:'https://example.invalid/v1',model:'fixture',fetchImpl:async()=>{
      count++;
      return jsonResponse({choices:[{message:{tool_calls:[{id:'bad',function:{
        name:scenario==='unknown'?'unadvertised':'project_write',arguments:'{}""'
      }}]}}]});
    }});
    const agent=await createAgentSession({...fixture,provider,wasmBytes,onEvent:event=>{
      if(event.type!=='error'||!event.retryable)return;
      if(scenario==='changed')fixture.change({revision:2});
      if(scenario==='cancelled')void agent.cancel();
    }});
    try{
      const result=await agent.run('Write one file.');
      assert.equal(count,scenario==='twice'?2:1,scenario);
      assert.equal(fixture.executions.length,0);
      if(scenario==='cancelled')assert.equal(result.status,'cancelled');
      else assert.equal(result.error?.code,scenario==='changed'?'STALE_CONTEXT':'INVALID_TOOL_CALL',scenario);
    }finally{agent.dispose();}
  }
});

test('tagged reasoning stays out of response text and callbacks across JSON and split SSE chunks',async()=>{
  const secret='hidden preface';
  for(const [model,raw] of [
    ['fixture','\n<think>'+secret+'</think>done'],
    ['fixture','<thinking>'+secret+'</thinking>done'],
    ['fixture','</think>done'],
    ['fixture','<think>one</think><think>two</think>done'],
    ['DeepSeek-V4-Flash',secret+' about `leg-left`</think>done'],
  ]){
    for(const stream of [false,true]){
      const resultText=[],phases=[];
      const provider=createProvider({baseURL:'https://example.invalid/v1',model,stream,fetchImpl:async()=>stream
        ?sse([...raw].map(content=>data({choices:[{delta:{content}}]})).concat('data: [DONE]\n\n'))
        :jsonResponse({choices:[{message:{content:raw},finish_reason:'stop'}]})});
      const reply=await provider.complete(request,{onText:t=>resultText.push(t),onActivity:e=>phases.push(e.phase)});
      assert.equal(reply.text,'done');
      assert.equal(resultText.join(''),'done');
      assert(phases.includes('thinking'));
      assert.equal(phases.at(-1),'responding');
      assert(!JSON.stringify(reply).includes(secret));
    }
  }
});

test('inline thinking does not replace actual tool calls, unblock DSML, or consume literal code examples',async()=>{
  const tool={id:'read',index:0,function:{name:'project_read',arguments:'{}'}};
  const make=(content,withTool=false)=>createProvider({baseURL:'https://example.invalid/v1',model:'DeepSeek-V4',
    fetchImpl:async()=>sse([data({choices:[{delta:{content,...(withTool?{tool_calls:[tool]}:{})},finish_reason:'stop'}]}),'data: [DONE]\n\n'])});
  let visible='';
  const callbacks={onText:t=>visible+=t};
  const result=await make('<think>private</think>',true).complete(request,callbacks);
  assert.equal(visible,'');assert.equal(result.text,'');assert.equal(result.toolCalls[0].name,'project_read');
  const unmarked=await make('unmarked preface',true).complete(request,callbacks);
  assert.equal(unmarked.text,'');assert.equal(unmarked.toolCalls.length,1);
  assert.equal(visible,'');
  await assert.rejects(make('<think>never ended').complete(request,callbacks),{code:'EMPTY_MODEL_RESPONSE'});
  await assert.rejects(make('<think><｜DSML｜tool_calls></think>',true).complete(request,callbacks),{code:'MODEL_TOOL_FORMAT'});
  assert.equal(visible,'');
  for(const value of ['if(a < b) return a;','Use `<think>…</think>` as an example.','Example: `</think>`','<section>answer</section>']){
    visible='';
    const reply=await make(value).complete(request,callbacks);
    assert.equal(reply.text,value);assert.equal(visible,value);
  }
});

test('a model cannot substitute another drive or repeat a hairpin across pause and resume',async()=>{
  const fixture=host(),events=[],run='playground_lap_run',status='playground_lap_status';
  fixture.registry.list=()=>[run,status].map(name=>({name,mutates:name===run,inputSchema:{type:'object'}}));
  fixture.registry.execute=async(name,args,{requestId})=>{
    fixture.executions.push([name,args.scenarioId]);
    return {name,requestId,ok:true,stage:'executed',context:fixture.getContext(),
      value:{stage:name===run?'failed':'idle',scenarioId:args.scenarioId,passed:false,reason:'drive-fault'}};
  };
  const provider={complete:async({turn})=>{
    if(turn===5)return {text:'The interrupted route was not verified.'};
    const args=[{}, {scenarioId:'circle-lap'}, {scenarioId:'hairpin-turn'}, {scenarioId:'hairpin-turn'}][turn-1];
    return {text:'',toolCalls:[{id:'tool-'+turn,name:turn===1?status:run,arguments:args}],
      inputTokens:turn===4?16500:32,outputTokens:10};
  }};
  const open=()=>createAgentSession({...fixture,provider,wasmBytes,toolDiscovery:true,onEvent:e=>events.push(e)});
  let session=await open();
  try{
    const first=await session.run('让 Stackoma 跑个平地发卡弯，检查结果',workbenchUsageOptions({pauseEveryTokens:16000}));
    assert.equal(first.status,'paused');
    assert.deepEqual(fixture.executions,[[status,'hairpin-turn'],[run,'hairpin-turn']]);
    const checkpoint=first.checkpoint;
    session.dispose();
    session=await open();
    const result=await session.resume(checkpoint);
    assert.equal(result.status,'completed');
    assert.deepEqual(fixture.executions,[[status,'hairpin-turn'],[run,'hairpin-turn']]);
    const blocked=events.filter(e=>e.type==='tool_result'&&e.result.error?.code==='DRIVE_NOT_REQUESTED');
    assert.equal(blocked.length,2);
    assert.match(blocked[0].result.error.message,/Wrong route/);
    assert.match(blocked[1].result.error.message,/already attempted/);
  }finally{session.dispose();}
});

test('readiness, previews and stop requests exclude drive tools even without discovery',async()=>{
  for(const prompt of ['能跑发卡弯吗，先别开车','只预览一下发夹弯','看看盘山公路发卡弯','停车','只检查发卡弯的准备条件',
    '上次跑发卡弯用时多少？','Preview the hairpin test','Show me the hairpin test results']){
    const fixture=host(),name='playground_lap_run';
    fixture.registry.list=()=>[{name,inputSchema:{type:'object'},mutates:true},{name:'playground_lap_status',inputSchema:{type:'object'}}];
    const provider={complete:async({tools})=>{
      assert(!tools.some(tool=>tool.name===name),prompt);
      return {toolCalls:[{id:'drive',name,arguments:{scenarioId:'hairpin'}}]};
    }};
    const agent=await createAgentSession({...fixture,provider,wasmBytes});
    try{
      const value=await agent.run(prompt);
      assert.equal(fixture.executions.length,0,prompt);
      assert.equal(value.error?.code,'UNKNOWN_TOOL_CALL',prompt);
    }finally{agent.dispose();}
  }
});

test('a starting pad request cannot switch to a different area or expose run through tool search',async()=>{
  const fixture=host(),events=[],calls=[];
  const configure='playground_configure',ground={id:'ground',scenarioId:'hairpin-turn',conditionSet:'rain'};
  const banned=['playground_lap_run','run_start','project_write_file','project_save','project_download_zip'];
  fixture.registry.list=()=>[configure,...banned].map(name=>({name,mutates:name!=='project_save',inputSchema:{type:'object'}}));
  fixture.registry.execute=async(name,args,{requestId})=>{
    calls.push([name,args]);return {name,requestId,ok:true,stage:'executed',context:fixture.getContext(),value:{configured:args}};
  };
  const provider={complete:async({turn,tools})=>{
    assert(!tools.some(t=>banned.includes(t.name)));
    if(turn===4)return {text:'已选择起点，尚未发车。'};
    const [name,args]=[['tool_search',{names:banned}],[configure,{...ground,scenarioId:'circle-lap'}],[configure,ground]][turn-1];
    return {toolCalls:[{id:'area-'+turn,name,arguments:args}]};
  }};
  const agent=await createAgentSession({...fixture,provider,wasmBytes,toolDiscovery:true,onEvent:e=>events.push(e)});
  try{
    const task=await agent.run('先设定起点为平地发卡弯，切换到雨夜湿路，不要启动。');
    assert.equal(task.status,'completed');
    assert.deepEqual(calls,[[configure,ground]]);
    assert(events.some(e=>e.type==='tool_result'&&e.result.error?.code==='WRONG_START_AREA'));
  }finally{agent.dispose();}
  // Full tool lists (without discovery) must keep the same write restriction.
  let names;
  const direct=await createAgentSession({...fixture,provider:{complete:async({tools})=>{
    names=tools.map(t=>t.name);return {text:'No drive requested.'};
  }},wasmBytes,toolDiscovery:false});
  try{
    await direct.run('Set the start at the hairpin test. Do not drive.');
    assert.deepEqual(names,[configure]);
  }finally{direct.dispose();}
});

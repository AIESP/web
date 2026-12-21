import test from 'node:test';
import assert from 'node:assert/strict';
import {createProvider} from '../web/platform/v3/agent/provider.js';
import {safeDiagnostic} from '../web/platform/v3/agent/request-diagnostic.js';
import {gatewayChecklist,networkFailureMessage} from '../web/platform/v3/agent/connection-guide.js';

const marker='discard-this-sentinel';
const baseURL='https://fixture.invalid/proxy/v1';
const effect={maxOutputTokens:4096,messages:[{role:'user',content:marker}],
  tools:[{name:'project_context',description:'Read a summary',inputSchema:{type:'object'}}]};
const fixture=(fetchImpl,options={})=>createProvider({baseURL,model:'fixture',allowBrowserDirect:true,...options,fetchImpl});
const chat=()=>Response.json({choices:[{message:{content:'ok'}}]});
const sent=['model','messages','tools','stream','stream_options','max_tokens'];

test('browser connection guidance uses only current request header names and the page origin',async()=>{
  const origin='https://workbench.invalid:8050',en=(_,english)=>english;
  for(const protocol of ['openai-compatible','openai','anthropic']){
    for(const authenticated of [true,false]){
      let calls=0,requestHeaders;
      const provider=fixture(async(_,request)=>{
        calls++;
        requestHeaders=Object.keys(request.headers);
        throw new TypeError(marker);
      },{protocol,apiKey:authenticated?marker:'',model:marker,baseURL:baseURL+'/'+marker});
      const info=provider.browserConnection(origin);
      const note=gatewayChecklist(origin,info,en);
      assert.equal(calls,0,'The guide must not probe the endpoint.');
      assert.equal(info.crossOrigin,true);
      assert.equal(info.mixedContent,false);
      assert(!JSON.stringify({info,note}).includes(marker));
      assert(!note.includes('fixture.invalid'));
      assert(note.includes('Access-Control-Allow-Origin: '+origin));
      assert(note.includes('Access-Control-Allow-Methods: POST'));
      assert.equal(note.includes('Authorization'),authenticated&&protocol!=='anthropic');
      assert.equal(note.includes('x-api-key'),authenticated&&protocol==='anthropic');
      assert.equal(note.includes('anthropic-version'),protocol==='anthropic');
      await assert.rejects(provider.complete(effect),{code:'MODEL_NETWORK_OR_CORS',retryable:false});
      assert.equal(calls,1);
      assert.deepEqual(info.headerNames,requestHeaders);
      assert(note.includes('Access-Control-Allow-Headers: '+requestHeaders.join(', ')));
    }
  }
});

test('network guidance separates same origin, cross origin, offline and possible mixed content',()=>{
  const en=(_,english)=>english,zh=chinese=>chinese;
  const info=(baseURL,origin='https://workbench.invalid')=>fixture(chat,{baseURL}).browserConnection(origin);
  const same=info('https://workbench.invalid:443/models/v1');
  assert.equal(same.crossOrigin,false);
  assert.doesNotMatch(networkFailureMessage(same,true,en),/CORS/);
  const mixed=info('http://other.invalid:8080/v1');
  assert.match(networkFailureMessage(mixed,true,en),/may be blocking/);
  assert.match(networkFailureMessage(mixed,false,en),/offline/);
  assert.match(networkFailureMessage(mixed,false,zh),/离线/);
  for(const local of ['localhost','dev.localhost','127.0.0.1','127.0.0.2','[::1]']){
    const profile=info('http://'+local+':8888/v1');
    assert.equal(profile.mixedContent,false);
    assert.match(networkFailureMessage(profile,true,zh),/可能.*跨域.*未自动重发/);
  }
  assert.equal(info('http://localhost.example/v1').mixedContent,true);
  assert.equal(info('http://other.invalid/v1','http://workbench.invalid').mixedContent,false);
  assert.equal(fixture(chat,{allowBrowserDirect:false}).browserConnection('https://host.invalid'),null);
});

async function rejected(response,options={},input=effect){
  let count=0,error;
  const provider=fixture(async()=>{count++;return response;},options);
  await assert.rejects(provider.complete(input),failure=>{error=failure;return true;});
  assert.equal(count,1);
  assert(!error.message.includes(marker)&&!JSON.stringify(error).includes(marker));
  return error;
}

test('compatible Chat accepts a base or full URL and sends only the selected options',async()=>{
  for(const path of ['', '/', '/chat/completions', '/chat/completions/']){
    let mode={},calls=0;
    const provider=fixture(async(url,init)=>{
      calls++;
      assert.equal(url,baseURL+'/chat/completions');
      const body=JSON.parse(init.body);
      assert.equal(provider.describe().stream,body.stream);
      const plain=mode.stream==='plain',off=mode.stream==='off',newLimit=mode.tokens==='max_completion_tokens';
      assert.equal(body.stream,!off);
      assert.equal(body.stream_options?.include_usage,plain||off?undefined:true);
      assert.equal(body.max_tokens,newLimit?undefined:4096);
      assert.equal(body.max_completion_tokens,newLimit?4096:undefined);
      assert.equal(body.tools.length,1);
      assert(!Object.hasOwn(body,marker));
      if(!off)return new Response('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        {headers:{'Content-Type':'text/event-stream'}});
      return chat();
    },{baseURL:baseURL+path,getCompatibility:()=>mode});
    for(const choice of [{},{stream:'plain',tokens:'max_completion_tokens'},{stream:'off',tokens:'max_tokens'},
      {stream:'usage',tokens:'max_completion_tokens'},{stream:marker,tokens:marker,[marker]:true}]){
      mode=choice;
      assert.equal((await provider.complete(effect)).text,'ok');
    }
    assert.equal(calls,5);
  }
});

test('legacy non-stream calls and native protocol choices remain independent',async()=>{
  for(const protocol of ['openai','anthropic','openai-compatible']){
    const anthropic=protocol==='anthropic',suffix=anthropic?'/messages':'/chat/completions';
    const provider=fixture(async(url,init)=>{
      assert.equal(url,baseURL+suffix);
      const body=JSON.parse(init.body);
      assert.equal(body.stream,false);
      assert(!Object.hasOwn(body,'stream_options'));
      assert.equal(body.max_tokens,4096);
      return anthropic?Response.json({content:[{type:'text',text:'ok'}]}):chat();
    },{baseURL:baseURL+suffix,protocol,stream:false,getCompatibility:()=>{
      assert.equal(protocol,'openai-compatible');
      return {};
    }});
    assert.equal((await provider.complete(effect)).text,'ok');
  }
});

test('400 and 422 expose fixed labels for explicit fields, including nested locations',async()=>{
  for(const [source,issue,param] of [
    [{error:{code:'context_length_exceeded',param:'messages'}},'context',null],
    [{error:{code:'model_not_found'}},'model','model'],
    [{error:{param:'messages/0/role'}},'messages','messages'],
    [{error:{param:'tools[0].function.parameters.'+marker}},'tools','tools'],
    [{detail:[{loc:['body','stream_options','include_usage'],input:marker}]},'stream','stream_options'],
    [{detail:[{loc:['body','messages',0,'role']}]},'messages','messages'],
    [{error:{message:"Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead."}},'tokens','max_tokens'],
    [{error:{message:"'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead."}},'tokens','max_tokens'],
    [{error:"The parameter 'max_tokens' is not supported with this model."},'tokens','max_tokens'],
    [{error:{message:'Unrecognized request argument supplied: stream_options'}},'stream','stream_options'],
    [{error:{message:"Unsupported value: 'reasoning_effort' does not support this setting."}},'thinking','reasoning_effort'],
    [{error:{message:'Please review model, messages, tools, max_tokens and stream_options.'}},'unknown',null],
    [{error:{param:marker+'.tools',code:marker,message:marker}},'unknown',null],
    [{detail:[{loc:['body',marker,'messages']}]},'unknown',null],
  ]){
    for(const status of [400,422]){
      const error=await rejected(Response.json({...source,extra:marker},{status}));
      assert.equal(error.code,'MODEL_HTTP_'+status);
      assert.equal(error.retryable,false);
      assert.deepEqual(error.diagnostic,{issue,param,sent});
    }
  }
});

test('diagnostics describe the actual request and never infer a cause from a setting',async()=>{
  const error=await rejected(Response.json({error:{param:'tools'}},{status:400}),{
    getThinkingMode:()=> 'off',getCompatibility:()=>({stream:'plain',tokens:'max_completion_tokens'}),
  });
  assert.deepEqual(error.diagnostic,{issue:'tools',param:'tools',sent:['model','messages','tools','stream','max_completion_tokens','reasoning_effort']});
  const noTools=await rejected(new Response(marker,{status:400}),{getCompatibility:()=>({stream:'off'})},{...effect,tools:[]});
  assert.deepEqual(noTools.diagnostic,{issue:'unknown',param:null,sent:['model','messages','stream','max_tokens']});
});

test('diagnostic transport rejects unknown labels, extra fields, accessors and malformed lists',()=>{
  const value={issue:'tokens',param:'max_tokens',sent:[...sent]};
  const copy=safeDiagnostic(value);
  assert.deepEqual(copy,value);
  assert.notEqual(copy.sent,value.sent);
  let read=false;
  for(const bad of [null,{},Object.create(value),{...value,extra:marker},{...value,issue:marker},
    {...value,param:marker},{...value,issue:'model'},{...value,sent:[marker]},
    {...value,sent:['model','model']},{...value,sent:new Array(2)},
    {...value,get issue(){read=true;return 'tokens';}}])assert.equal(safeDiagnostic(bad),null);
  assert.equal(read,false);
});

test('split UTF-8 and nested locations keep only the top-level field',async()=>{
  const bytes=new TextEncoder().encode(JSON.stringify({detail:[{msg:'不支持'+marker,loc:['body','tools',0,'function',marker]}]}));
  const response=new Response(new ReadableStream({start(controller){
    for(const byte of bytes)controller.enqueue(Uint8Array.of(byte));
    controller.close();
  }}),{status:422});
  const error=await rejected(response);
  assert.deepEqual(error.diagnostic,{issue:'tools',param:'tools',sent});
  assert.equal(response.body.locked,false);
});

test('body read failures and the first-response deadline cannot turn a 400 into a retry',{timeout:1500},async()=>{
  for(const fail of [true,false]){
    const response=new Response(new ReadableStream({pull(controller){if(fail)controller.error(new Error(marker));}}),{status:400});
    const error=await rejected(response,{firstResponseTimeoutMs:25});
    assert.equal(error.code,'MODEL_HTTP_400');
    assert.equal(error.retryable,false);
    assert.equal(error.diagnostic.issue,'unknown');
    assert.equal(response.body.locked,false);
  }
});

test('invalid, oversized and incomplete bodies preserve the original rejection and release the reader',{timeout:2000},async()=>{
  const encoded=new TextEncoder().encode(JSON.stringify({error:{param:'model',message:marker.repeat(600)}}));
  for(const response of [
    new Response('<html>'+marker+'</html>',{status:400}),
    new Response(encoded,{status:400}),
    new Response(new ReadableStream({start(controller){controller.enqueue(encoded.subarray(0,20));},
      cancel(){return new Promise(()=>{});}}),{status:400}),
  ]){
    const error=await rejected(response);
    assert.equal(error.code,'MODEL_HTTP_400');
    assert.equal(error.retryable,false);
    assert.deepEqual(error.diagnostic,{issue:'unknown',param:null,sent});
    assert.equal(response.body.locked,false);
  }
});

test('caller cancellation interrupts a stalled diagnostic and does not create a retry',{timeout:1500},async()=>{
  const caller=new AbortController();
  let count=0,cancelled=false;
  const response=new Response(new ReadableStream({
    pull(){caller.abort();},cancel(){cancelled=true;},
  },{highWaterMark:0}),{status:422});
  const provider=fixture(async()=>{count++;return response;});
  await assert.rejects(provider.complete(effect,{signal:caller.signal}),{code:'CANCELLED',retryable:false});
  assert.equal(count,1);
  assert.equal(cancelled,true);
  assert.equal(response.body.locked,false);
});

test('image, authentication and transient error codes keep their original priority',async()=>{
  const frameId='device-'+'0'.repeat(36);
  const captured={...effect,messages:[...effect.messages,{role:'tool',name:'run_capture',toolCallId:'frame',content:JSON.stringify({value:{frameId}})}]};
  for(const status of [400,413,415,422]){
    const error=await rejected(Response.json({error:{param:'messages'}},{status}),{getImage:()=> 'data:image/jpeg;base64,YQ=='},captured);
    assert.equal(error.code,'MODEL_IMAGE_HTTP_'+status);
    assert.equal(error.retryable,false);
  }
  for(const [status,code,retryable] of [[401,'MODEL_AUTH',false],[403,'MODEL_AUTH',false],[429,'MODEL_RATE_LIMIT',true],
    [408,'MODEL_HTTP_408',true],[500,'MODEL_HTTP_500',true]]){
    const error=await rejected(Response.json({error:{param:'tools'}},{status}));
    assert.equal(error.code,code);
    assert.equal(error.retryable,retryable);
    assert.equal(error.diagnostic,undefined);
  }
});

test('structured and plain validation errors accept only a known field in an explicit refusal',async()=>{
  for(const [source,param] of [
    ['Unsupported parameter: max_tokens. '+marker,'max_tokens'],
    ['该模型不支持参数“stream_options”。'+marker,'stream_options'],
    [JSON.stringify({detail:'无效参数：tools '+marker}),'tools'],
    ['<p>Unsupported parameter: messages</p>',null],
    ['Logs mention tools and messages '+marker,null],
    ['model does not support tools',null],
    ["Invalid value: 'stream' for 'mode'",null],
    ['Unsupported parameter: tools_internal '+marker,null],
  ]){
    const failure=await rejected(new Response(source,{status:400}));
    assert.equal(failure.diagnostic.param,param);
    assert(!JSON.stringify(failure).includes(marker));
  }
});

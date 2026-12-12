// Credentials belong to this closure, never to project documents or Rust state.
const LIMIT=2*1024*1024;
const DEFAULT_TIMEOUT_MS=45_000;
const failure=(code,retryable=false)=>Object.assign(new Error(code),{code,retryable});
export const PROVIDER_PROTOCOLS=Object.freeze(['openai','openai-compatible','anthropic']);

export function createProvider({protocol='openai-compatible',baseURL,model,apiKey='',fetchImpl=globalThis.fetch,
  stream=true,allowBrowserDirect=false,getImage,firstResponseTimeoutMs=DEFAULT_TIMEOUT_MS,idleTimeoutMs=DEFAULT_TIMEOUT_MS}={}){
  if(!PROVIDER_PROTOCOLS.includes(protocol)||typeof model!=='string'||!model.trim()||typeof apiKey!=='string'||apiKey.length>8192||typeof fetchImpl!=='function')throw failure('INVALID_PROVIDER');
  if(![firstResponseTimeoutMs,idleTimeoutMs].every(value=>Number.isSafeInteger(value)&&value>0&&value<=0x7fff_ffff))throw failure('INVALID_MODEL_TIMEOUT');
  let url;
  try{url=new URL(baseURL);}catch{throw failure('INVALID_PROVIDER_URL');}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw failure('INVALID_PROVIDER_URL');
  if(typeof window!=='undefined'&&!allowBrowserDirect)throw failure('BROWSER_DIRECT_REQUIRES_OPT_IN');
  const endpoint=url.href.replace(/\/$/,'')+(protocol==='anthropic'?'/messages':'/chat/completions');
  const redact=value=>redactValue(value,apiKey);
  return Object.freeze({
    describe:()=>({protocol,model,stream,tools:true,images:typeof getImage==='function'}),
    redact,
    async complete(effect,{signal,onText=()=>{},onActivity=()=>{}}={}){
      if(signal?.aborted)throw failure('CANCELLED');
      const headers={'Content-Type':'application/json'};
      if(protocol==='anthropic'){
        headers['anthropic-version']='2023-06-01';
        if(allowBrowserDirect)headers['anthropic-dangerous-direct-browser-access']='true';
        if(apiKey)headers['x-api-key']=apiKey;
      }else if(apiKey)headers.Authorization=`Bearer ${apiKey}`;
      const images=playgroundImages(effect.messages,getImage);
      const body=protocol==='anthropic'?anthropicRequest(effect,model,stream,images):openaiRequest(effect,model,stream,images);
      const request=createModelRequest(signal,firstResponseTimeoutMs,idleTimeoutMs);
      let phase;
      const activity=next=>{
        request.signal.throwIfAborted();
        if(next!=='waiting')request.progress();
        if(next===phase)return;
        phase=next;
        onActivity({phase});
        request.signal.throwIfAborted();
      };
      try{
        activity('waiting');
        // A browser hides CORS failures behind the same error as a lost response.
        // The POST may already have reached the model. Don't replay it blindly.
        const response=await request.wait(()=>fetchImpl(endpoint,{
          method:'POST',headers,body:JSON.stringify(body),signal:request.signal,credentials:'omit',redirect:'error',
        }),'MODEL_NETWORK_OR_CORS',!allowBrowserDirect);
        if(!response.ok){
          void response.body?.cancel().catch(()=>{});
          const {status}=response;
          const code=status===401||status===403?'MODEL_AUTH':status===429?'MODEL_RATE_LIMIT':`MODEL_HTTP_${status}`;
          throw failure(code,status===408||status===429||status>=500);
        }
        const type=response.headers.get('content-type')||'';
        if(type.includes('text/event-stream')){
          const emitter=secretSafeEmitter(apiKey,onText);
          const result=await parseStream(response,protocol,{request,onText:emitter.append,activity});
          request.signal.throwIfAborted();
          emitter.flush();
          return redact(result);
        }
        const source=await boundedText(response,request);
        let data;try{data=JSON.parse(source);}catch{throw failure('INVALID_MODEL_JSON');}
        if(data?.error)throw modelStreamError(data.error);
        const result=protocol==='anthropic'?anthropicResponse(data):openaiResponse(data);
        if(result.text||result.toolCalls.length)activity('responding');
        if(result.text)onText(redact(result.text));
        return redact(result);
      }finally{
        request.dispose();
      }
    },
  });
}

function createModelRequest(callerSignal,firstResponseTimeoutMs,idleTimeoutMs){
  const controller=new AbortController();
  const {signal}=controller;
  const abortByCaller=()=>controller.abort(failure('CANCELLED'));
  if(callerSignal?.aborted)abortByCaller();
  else callerSignal?.addEventListener('abort',abortByCaller,{once:true});
  let timer=setTimeout(()=>controller.abort(failure('MODEL_FIRST_RESPONSE_TIMEOUT',true)),firstResponseTimeoutMs);

  return {
    signal,
    progress(){
      clearTimeout(timer);
      timer=setTimeout(()=>controller.abort(failure('MODEL_IDLE_TIMEOUT',true)),idleTimeoutMs);
    },
    wait(operation,transportError,retryable=true){
      return new Promise((resolve,reject)=>{
        if(signal.aborted){reject(signal.reason);return;}
        const abort=()=>reject(signal.reason);
        const cleanup=()=>signal.removeEventListener('abort',abort);
        signal.addEventListener('abort',abort,{once:true});
        Promise.resolve().then(()=>{
          signal.throwIfAborted();
          return operation();
        }).then(value=>{
          cleanup();
          if(signal.aborted)reject(signal.reason);
          else resolve(value);
        },error=>{
          cleanup();
          if(signal.aborted)reject(signal.reason);
          else reject(error?.name==='AbortError'?failure('CANCELLED'):failure(transportError,retryable));
        });
      });
    },
    dispose(){
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort',abortByCaller);
    },
  };
}

// Retain a key-sized tail so credentials split across SSE frames cannot leak.
function secretSafeEmitter(secret,onText){
  let pending='';
  return {append(text){
    if(!secret){onText(text);return;}
    pending+=text;
    let index;
    while((index=pending.indexOf(secret))>=0){onText(pending.slice(0,index)+'[REDACTED]');pending=pending.slice(index+secret.length);}
    const available=pending.length-secret.length+1;
    if(available>0){onText(pending.slice(0,available));pending=pending.slice(available);}
  },flush(){if(pending)onText(secret?pending.split(secret).join('[REDACTED]'):pending);pending='';}};
}

function redactValue(value,secret){
  if(typeof value==='string')return secret?value.split(secret).join('[REDACTED]'):value;
  if(Array.isArray(value))return value.map(entry=>redactValue(entry,secret));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!/(?:^api[_-]?key$|^authorization$|^access[_-]?token$|^refresh[_-]?token$|^password$)/i.test(key)).map(([key,item])=>[key,redactValue(item,secret)]));
  return value;
}

function playgroundImages(messages,getImage) {
  const images=new Map();
  if (typeof getImage!=='function') return images;
  const results=messages.filter(message=>message.role==='tool'&&message.name==='playground_capture'&&!message.isError).slice(-2);
  for (const message of results) {
    try {
      const {value}=JSON.parse(message.content);
      if (!/^playground-[a-f0-9-]{36}$/.test(value?.frameId ?? '')) continue;
      const url=getImage(value.frameId);
      if (typeof url==='string' && url.length<=256*1024 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(url)) {
        images.set(message.toolCallId,{id:value.frameId,url});
      }
    } catch { /* No cached visual attachment for this receipt. */ }
  }
  return images;
}

function openaiRequest(effect,model,stream,images){
  const messages=effect.messages.map(message=>{
    if(message.role==='tool')return {role:'tool',tool_call_id:message.toolCallId,content:message.content};
    if(message.role==='assistant'&&message.toolCalls?.length)return {role:'assistant',content:message.content||null,tool_calls:message.toolCalls.map(call=>({id:call.id,type:'function',function:{name:call.name,arguments:typeof call.arguments==='string'?call.arguments:JSON.stringify(call.arguments)}}))};
    return {role:message.role,content:message.content};
  });
  // Keep all replies to the preceding tool calls together on compatible APIs.
  for (let end=messages.length-1;end>=0;end--) {
    if (messages[end].role!=='tool' || messages[end+1]?.role==='tool') continue;
    const content=[];
    for (let at=end;at>=0 && messages[at].role==='tool';at--) {
      const image=images.get(messages[at].tool_call_id);
      if (image) content.unshift({type:'text',text:'Simulation camera photo '+image.id+'.'},
        {type:'image_url',image_url:{url:image.url}});
    }
    if (content.length) messages.splice(end+1,0,{role:'user',content});
  }
  const request={model,messages,stream,max_tokens:effect.maxOutputTokens};
  if(effect.tools.length)request.tools=effect.tools.map(tool=>({type:'function',function:{name:tool.name,description:tool.description,parameters:tool.inputSchema}}));
  if(stream)request.stream_options={include_usage:true};
  return request;
}

function anthropicRequest(effect,model,stream,images){
  const system=effect.messages.filter(message=>message.role==='system').map(message=>message.content).join('\n');
  const messages=effect.messages.filter(message=>message.role!=='system').map(message=>{
    if(message.role==='tool'){
      const image=images.get(message.toolCallId);
      const content=image?[{type:'text',text:message.content},
        {type:'image',source:{type:'base64',media_type:'image/jpeg',data:image.url.split(',')[1]}}]:message.content;
      return {role:'user',content:[{type:'tool_result',tool_use_id:message.toolCallId,content,is_error:!!message.isError}]};
    }
    if(message.role==='assistant')return {role:'assistant',content:[...(message.content?[{type:'text',text:message.content}]:[]),...(message.toolCalls||[]).map(call=>({type:'tool_use',id:call.id,name:call.name,input:call.arguments}))]};
    return {role:'user',content:message.content};
  });
  return {model,system,messages,stream,max_tokens:effect.maxOutputTokens,...(effect.tools.length?{tools:effect.tools.map(tool=>({name:tool.name,description:tool.description,input_schema:tool.inputSchema}))}:{})};
}

function tokenCount(value){return Number.isSafeInteger(value)&&value>=0?value:null;}
function openaiResponse(data){
  if(data?.choices?.[0]?.finish_reason==='length')throw failure('MODEL_OUTPUT_TRUNCATED');
  const message=data?.choices?.[0]?.message;
  if(!message||typeof message!=='object')throw failure('INVALID_MODEL_RESPONSE');
  const text=typeof message.content==='string'?message.content:'';
  const toolCalls=(message.tool_calls||[]).map(call=>({id:call.id||'',name:call.function?.name||'',arguments:call.function?.arguments??{}}));
  return {text,toolCalls,inputTokens:tokenCount(data.usage?.prompt_tokens),outputTokens:tokenCount(data.usage?.completion_tokens)};
}
function anthropicResponse(data){
  if(data?.stop_reason==='max_tokens')throw failure('MODEL_OUTPUT_TRUNCATED');
  if(!Array.isArray(data?.content))throw failure('INVALID_MODEL_RESPONSE');
  return {text:data.content.filter(block=>block.type==='text').map(block=>block.text||'').join(''),toolCalls:data.content.filter(block=>block.type==='tool_use').map(block=>({id:block.id||'',name:block.name||'',arguments:block.input??{}})),inputTokens:tokenCount(data.usage?.input_tokens),outputTokens:tokenCount(data.usage?.output_tokens)};
}

async function boundedText(response,request){
  let text='';
  const decoder=new TextDecoder();
  await readBody(response,request,chunk=>{
    request.progress();
    text+=decoder.decode(chunk,{stream:true});
  });
  return text+decoder.decode();
}

function modelStreamError(error){
  const kind=error?.type;
  if(kind==='rate_limit_error'||error?.code==='rate_limit_exceeded')return failure('MODEL_RATE_LIMIT',true);
  if(kind==='overloaded_error')return failure('MODEL_OVERLOADED',true);
  return failure('MODEL_STREAM_ERROR',kind==='api_error'||kind==='server_error');
}

async function readBody(response,request,consume){
  if(!response.body)throw failure('EMPTY_MODEL_RESPONSE');
  const reader=response.body.getReader();
  let bytes=0;
  try{
    while(true){
      const part=await request.wait(()=>reader.read(),'MODEL_STREAM_INTERRUPTED');
      if(part.done)return;
      bytes+=part.value.byteLength;
      if(bytes>LIMIT)throw failure('MODEL_RESPONSE_TOO_LARGE');
      if(part.value.byteLength&&consume(part.value)===false)return;
    }
  }finally{
    // Some transports never settle cancellation. Release the read lock
    // immediately so they cannot delay a timeout or a completed SSE reply.
    void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

async function parseStream(response,protocol,{request,onText,activity}){
  const decoder=new TextDecoder();
  let buffer='';
  let ended=false;
  let terminal=false;
  const result={text:'',toolCalls:[],inputTokens:null,outputTokens:null};const calls=new Map();
  function appendText(value){
    if(typeof value!=='string'||!value)return;
    activity('responding');
    result.text+=value;
    onText(value);
  }
  function ingest(data){
    if(data==='[DONE]'){ended=true;terminal=true;return;}
    let chunk;try{chunk=JSON.parse(data);}catch{throw failure('INVALID_MODEL_STREAM');}
    if(!chunk||typeof chunk!=='object')throw failure('INVALID_MODEL_STREAM');
    if(chunk.error||chunk.type==='error')throw modelStreamError(chunk.error);
    if(protocol==='anthropic'){
      if(chunk.type==='message_start')result.inputTokens=tokenCount(chunk.message?.usage?.input_tokens);
      if(chunk.type==='content_block_start'){
        const block=chunk.content_block;
        if(block?.type==='thinking')activity('thinking');
        if(block?.type==='text')appendText(block.text);
        if(block?.type==='tool_use'){
          activity('responding');
          calls.set(chunk.index,{id:block.id||'',name:block.name||'',initial:block.input??{},arguments:''});
        }
      }
      if(chunk.type==='content_block_delta'){
        if(chunk.delta?.type==='thinking_delta')activity('thinking');
        if(chunk.delta?.type==='text_delta')appendText(chunk.delta.text);
        if(chunk.delta?.type==='input_json_delta'){
          const call=calls.get(chunk.index);
          if(!call)throw failure('INVALID_MODEL_STREAM');
          activity('responding');
          call.arguments+=chunk.delta.partial_json||'';
        }
      }
      if(chunk.type==='message_delta'){if(chunk.delta?.stop_reason==='max_tokens')throw failure('MODEL_OUTPUT_TRUNCATED');result.outputTokens=tokenCount(chunk.usage?.output_tokens);}
      if(chunk.type==='message_stop'){ended=true;terminal=true;}
    }else{
      const choice=chunk.choices?.[0];const delta=choice?.delta;
      if((typeof delta?.reasoning_content==='string'&&delta.reasoning_content)||
        (typeof delta?.reasoning==='string'&&delta.reasoning))activity('thinking');
      appendText(delta?.content);
      for(const part of delta?.tool_calls||[]){
        if(!Number.isInteger(part.index)||part.index<0||part.index>15)throw failure('INVALID_MODEL_STREAM');
        activity('responding');
        const call=calls.get(part.index)||{id:'',name:'',arguments:''};
        if(part.id)call.id=part.id;
        if(part.function?.name)call.name+=part.function.name;
        if(part.function?.arguments)call.arguments+=part.function.arguments;
        calls.set(part.index,call);
      }
      if(choice?.finish_reason==='length')throw failure('MODEL_OUTPUT_TRUNCATED');
      if(choice?.finish_reason)ended=true;
      if(chunk.usage){result.inputTokens=tokenCount(chunk.usage.prompt_tokens);result.outputTokens=tokenCount(chunk.usage.completion_tokens);}
    }
  }
  function consume(){
    let match;
    while(!terminal&&(match=/\r?\n\r?\n/.exec(buffer))){const block=buffer.slice(0,match.index);buffer=buffer.slice(match.index+match[0].length);const data=block.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');if(data)ingest(data);}
  }
  await readBody(response,request,chunk=>{
    buffer+=decoder.decode(chunk,{stream:true});
    consume();
    return !terminal;
  });
  if(!terminal){
    buffer+=decoder.decode();
    if(buffer.trim()){buffer+='\n\n';consume();}
  }
  if(!ended)throw failure('INCOMPLETE_MODEL_STREAM',true);
  result.toolCalls=[...calls.entries()].sort(([a],[b])=>a-b).map(([,call])=>({id:call.id,name:call.name,arguments:call.arguments||call.initial||{}}));
  return result;
}

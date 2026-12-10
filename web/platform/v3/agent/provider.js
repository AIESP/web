// Credentials belong to this closure, never to project documents or Rust state.
const LIMIT=2*1024*1024;
const failure=(code,retryable=false)=>Object.assign(new Error(code),{code,retryable});
export const PROVIDER_PROTOCOLS=Object.freeze(['openai','openai-compatible','anthropic']);

export function createProvider({protocol='openai-compatible',baseURL,model,apiKey='',fetchImpl=globalThis.fetch,stream=true,allowBrowserDirect=false}={}){
  if(!PROVIDER_PROTOCOLS.includes(protocol)||typeof model!=='string'||!model.trim()||typeof apiKey!=='string'||apiKey.length>8192||typeof fetchImpl!=='function')throw failure('INVALID_PROVIDER');
  let url;
  try{url=new URL(baseURL);}catch{throw failure('INVALID_PROVIDER_URL');}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw failure('INVALID_PROVIDER_URL');
  if(typeof window!=='undefined'&&!allowBrowserDirect)throw failure('BROWSER_DIRECT_REQUIRES_OPT_IN');
  const endpoint=url.href.replace(/\/$/,'')+(protocol==='anthropic'?'/messages':'/chat/completions');
  const redact=value=>redactValue(value,apiKey);
  return Object.freeze({
    describe:()=>({protocol,model,stream,tools:true,images:false}),
    redact,
    async complete(effect,{signal,onText=()=>{}}={}){
      signal?.throwIfAborted();
      const headers={'Content-Type':'application/json'};
      if(protocol==='anthropic'){
        headers['anthropic-version']='2023-06-01';
        if(allowBrowserDirect)headers['anthropic-dangerous-direct-browser-access']='true';
        if(apiKey)headers['x-api-key']=apiKey;
      }else if(apiKey)headers.Authorization=`Bearer ${apiKey}`;
      const body=protocol==='anthropic'?anthropicRequest(effect,model,stream):openaiRequest(effect,model,stream);
      let response;
      try{response=await fetchImpl(endpoint,{method:'POST',headers,body:JSON.stringify(body),signal,credentials:'omit',redirect:'error'});}
      catch(error){if(signal?.aborted||error?.name==='AbortError')throw failure('CANCELLED');throw failure('MODEL_NETWORK_OR_CORS',true);}
      if(!response.ok){try{await response.body?.cancel();}catch{}throw failure(response.status===401||response.status===403?'MODEL_AUTH':response.status===429?'MODEL_RATE_LIMIT':`MODEL_HTTP_${response.status}`,response.status===429||response.status>=500);}
      const type=response.headers.get('content-type')||'';
      if(type.includes('text/event-stream')){
        const emitter=secretSafeEmitter(apiKey,onText);
        const result=await parseStream(response,protocol,{signal,onText:emitter.append});
        emitter.flush();return redact(result);
      }
      const source=await boundedText(response,signal);
      let data;try{data=JSON.parse(source);}catch{throw failure('INVALID_MODEL_JSON');}
      const result=protocol==='anthropic'?anthropicResponse(data):openaiResponse(data);
      if(result.text)onText(redact(result.text));
      return redact(result);
    },
  });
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

function openaiRequest(effect,model,stream){
  const messages=effect.messages.map(message=>{
    if(message.role==='tool')return {role:'tool',tool_call_id:message.toolCallId,content:message.content};
    if(message.role==='assistant'&&message.toolCalls?.length)return {role:'assistant',content:message.content||null,tool_calls:message.toolCalls.map(call=>({id:call.id,type:'function',function:{name:call.name,arguments:typeof call.arguments==='string'?call.arguments:JSON.stringify(call.arguments)}}))};
    return {role:message.role,content:message.content};
  });
  const request={model,messages,stream,max_tokens:effect.maxOutputTokens};
  if(effect.tools.length)request.tools=effect.tools.map(tool=>({type:'function',function:{name:tool.name,description:tool.description,parameters:tool.inputSchema}}));
  if(stream)request.stream_options={include_usage:true};
  return request;
}

function anthropicRequest(effect,model,stream){
  const system=effect.messages.filter(message=>message.role==='system').map(message=>message.content).join('\n');
  const messages=effect.messages.filter(message=>message.role!=='system').map(message=>{
    if(message.role==='tool')return {role:'user',content:[{type:'tool_result',tool_use_id:message.toolCallId,content:message.content,is_error:!!message.isError}]};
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

async function boundedText(response,signal){
  if(!response.body)throw failure('EMPTY_MODEL_RESPONSE');
  const reader=response.body.getReader();let bytes=0;let text='';const decoder=new TextDecoder();
  try{while(true){signal?.throwIfAborted();const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>LIMIT)throw failure('MODEL_RESPONSE_TOO_LARGE');text+=decoder.decode(part.value,{stream:true});}return text+decoder.decode();}
  finally{try{await reader.cancel();}catch{}reader.releaseLock();}
}

async function parseStream(response,protocol,{signal,onText}){
  if(!response.body)throw failure('EMPTY_MODEL_RESPONSE');
  const reader=response.body.getReader();const decoder=new TextDecoder();let buffer='';let bytes=0;let ended=false;
  const result={text:'',toolCalls:[],inputTokens:null,outputTokens:null};const calls=new Map();
  function ingest(data){
    if(data==='[DONE]'){ended=true;return;}
    let chunk;try{chunk=JSON.parse(data);}catch{throw failure('INVALID_MODEL_STREAM');}
    if(chunk.error)throw failure('MODEL_STREAM_ERROR');
    if(protocol==='anthropic'){
      if(chunk.type==='message_start')result.inputTokens=tokenCount(chunk.message?.usage?.input_tokens);
      if(chunk.type==='content_block_start'&&chunk.content_block?.type==='tool_use')calls.set(chunk.index,{id:chunk.content_block.id||'',name:chunk.content_block.name||'',initial:chunk.content_block.input??{},arguments:''});
      if(chunk.type==='content_block_delta'){
        if(chunk.delta?.type==='text_delta'){const text=chunk.delta.text||'';result.text+=text;onText(text);}
        if(chunk.delta?.type==='input_json_delta'){const call=calls.get(chunk.index);if(!call)throw failure('INVALID_MODEL_STREAM');call.arguments+=chunk.delta.partial_json||'';}
      }
      if(chunk.type==='message_delta'){if(chunk.delta?.stop_reason==='max_tokens')throw failure('MODEL_OUTPUT_TRUNCATED');result.outputTokens=tokenCount(chunk.usage?.output_tokens);}
      if(chunk.type==='message_stop')ended=true;
    }else{
      const choice=chunk.choices?.[0];const delta=choice?.delta;
      if(typeof delta?.content==='string'){result.text+=delta.content;onText(delta.content);}
      for(const part of delta?.tool_calls||[]){
        if(!Number.isInteger(part.index)||part.index<0||part.index>15)throw failure('INVALID_MODEL_STREAM');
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
    while((match=/\r?\n\r?\n/.exec(buffer))){const block=buffer.slice(0,match.index);buffer=buffer.slice(match.index+match[0].length);const data=block.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');if(data)ingest(data);}
  }
  try{
    while(true){signal?.throwIfAborted();const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>LIMIT)throw failure('MODEL_RESPONSE_TOO_LARGE');buffer+=decoder.decode(part.value,{stream:true});consume();}
    buffer+=decoder.decode();if(buffer.trim()){buffer+='\n\n';consume();}
  }finally{try{await reader.cancel();}catch{}reader.releaseLock();}
  if(!ended)throw failure('INCOMPLETE_MODEL_STREAM',true);
  result.toolCalls=[...calls.entries()].sort(([a],[b])=>a-b).map(([,call])=>({id:call.id,name:call.name,arguments:call.arguments||call.initial||{}}));
  return result;
}

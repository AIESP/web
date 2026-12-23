// Credentials belong to this closure, never to project documents or Rust state.
import {lapEvidence,lapModelNote} from '../playground/lap-result.js';
import {roadScenarioIds} from '../examples/stackoma-v6/road-run-ids.js';
import {thinkingParameters} from './thinking.js';
import {requestDiagnostic} from './request-diagnostic.js';
const LIMIT=2*1024*1024;
const DEFAULT_TIMEOUT_MS=45_000;
const failure=(code,retryable=false)=>Object.assign(new Error(code),{code,retryable});
export const PROVIDER_PROTOCOLS=Object.freeze(['openai','openai-compatible','anthropic']);

export function createProvider({protocol='openai-compatible',baseURL,model,apiKey='',fetchImpl=globalThis.fetch,
  stream=true,allowBrowserDirect=false,getImage,getThinkingMode=()=> 'default',getCompatibility=()=>({}),
  firstResponseTimeoutMs=DEFAULT_TIMEOUT_MS,idleTimeoutMs=DEFAULT_TIMEOUT_MS}={}){
  if(!PROVIDER_PROTOCOLS.includes(protocol)||typeof model!=='string'||!model.trim()||typeof apiKey!=='string'||apiKey.length>8192||typeof fetchImpl!=='function')throw failure('INVALID_PROVIDER');
  if(![firstResponseTimeoutMs,idleTimeoutMs].every(value=>Number.isSafeInteger(value)&&value>0&&value<=0x7fff_ffff))throw failure('INVALID_MODEL_TIMEOUT');
  let url;
  try{url=new URL(baseURL);}catch{throw failure('INVALID_PROVIDER_URL');}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw failure('INVALID_PROVIDER_URL');
  if(typeof window!=='undefined'&&!allowBrowserDirect)throw failure('BROWSER_DIRECT_REQUIRES_OPT_IN');
  const base=url.href.replace(/\/+$/,''),suffix=protocol==='anthropic'?'/messages':'/chat/completions';
  const endpoint=base.endsWith(suffix)?base:base+suffix;
  const redact=value=>redactValue(value,apiKey);
  const headers={'Content-Type':'application/json'};
  if(protocol==='anthropic'){
    headers['anthropic-version']='2023-06-01';
    if(allowBrowserDirect)headers['anthropic-dangerous-direct-browser-access']='true';
    if(apiKey)headers['x-api-key']=apiKey;
  }else if(apiKey)headers.Authorization=`Bearer ${apiKey}`;
  function streamMode(){
    const compatibility=protocol==='openai-compatible'?getCompatibility():null;
    const mode=compatibility?.stream;
    return {compatibility,mode,streaming:mode==='off'?false:mode==='plain'||mode==='usage'?true:stream};
  }
  return Object.freeze({
    describe:()=>({protocol,model,stream:streamMode().streaming,tools:true,images:typeof getImage==='function'}),
    redact,
    // Only connection characteristics and header names may reach the help UI.
    browserConnection(origin){
      if(!allowBrowserDirect)return null;
      const loopback=/^(?:localhost\.?|.*\.localhost\.?|127(?:\.\d+){3}|\[::1\])$/i.test(url.hostname);
      return {protocol,crossOrigin:origin!==url.origin,
        mixedContent:origin.startsWith('https:')&&url.protocol==='http:'&&!loopback,
        headerNames:Object.keys(headers)};
    },
    async complete(effect,{signal,onText=()=>{},onActivity=()=>{}}={}){
      if(signal?.aborted)throw failure('CANCELLED');
      const images=capturedImages(effect.messages,getImage);
      // Only explicit compatible-Chat choices affect the wire format. Never
      // spread preferences into a request or retry a rejected POST.
      const {compatibility,mode,streaming}=streamMode();
      const body=protocol==='anthropic'?anthropicRequest(effect,model,stream,images):openaiRequest(effect,model,streaming,images);
      if(mode==='plain')delete body.stream_options;
      const choice=getThinkingMode();
      Object.assign(body,thinkingParameters({protocol,model,hostname:url.hostname,choice}));
      if((protocol==='openai'&&choice!=='default')||compatibility?.tokens==='max_completion_tokens'){
        body.max_completion_tokens=body.max_tokens;
        delete body.max_tokens;
      }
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
          method:'POST',headers:{...headers},body:JSON.stringify(body),signal:request.signal,credentials:'omit',redirect:'error',
        }),'MODEL_NETWORK_OR_CORS',!allowBrowserDirect);
        if(!response.ok){
          const {status}=response;
          const imageRejected=images.size&&[400,413,415,422].includes(status);
          if(status===400||status===422){
            const diagnostic=await requestDiagnostic(response,body,request.signal);
            if(signal?.aborted)throw failure('CANCELLED');
            throw Object.assign(failure((imageRejected?'MODEL_IMAGE_HTTP_':'MODEL_HTTP_')+status),{diagnostic});
          }
          void response.body?.cancel().catch(()=>{});
          if(imageRejected)throw failure('MODEL_IMAGE_HTTP_'+status);
          const code=status===401||status===403?'MODEL_AUTH':status===429?'MODEL_RATE_LIMIT':`MODEL_HTTP_${status}`;
          throw failure(code,status===408||status===429||status>=500);
        }
        const type=response.headers.get('content-type')||'';
        // A compatible gateway can drop only the opening <think> marker
        // on tool turns. Keep that ambiguous preamble out of the transcript.
        const ambiguous=protocol==='openai-compatible'&&/deepseek/i.test(model)&&!!effect.tools?.length;
        if(type.includes('text/event-stream')){
          const emitter=secretSafeEmitter(apiKey,onText);
          const result=validateReply(await parseStream(response,protocol,{request,onText:emitter.append,activity,ambiguous}),effect.tools,true);
          request.signal.throwIfAborted();
          emitter.flush();
          return redact(result);
        }
        const source=await boundedText(response,request);
        if(!source.trim())throw failure('EMPTY_MODEL_RESPONSE');
        let data;try{data=JSON.parse(source);}catch{throw failure('INVALID_MODEL_JSON');}
        if(data?.error)throw modelStreamError(data.error);
        if(protocol==='anthropic'?Array.isArray(data?.content)&&data.content.some(block=>block?.type==='thinking'):
          data?.choices?.[0]?.message?.reasoning_content||data?.choices?.[0]?.message?.reasoning)activity('thinking');
        const reply=protocol==='anthropic'?anthropicResponse(data):openaiResponse(data);
        if(dsmlMarker.test(reply.text))throw failure('MODEL_TOOL_FORMAT');
        const visible=replyText({activity,ambiguous});
        visible.append(reply.text);
        reply.text=visible.finish(reply.toolCalls.length>0);
        const result=validateReply(reply,effect.tools);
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

const imageTools=new Set(['playground_capture','workbench_capture','run_capture']);
function capturedImages(messages,getImage) {
  const images=new Map();
  if (typeof getImage!=='function') return images;
  const results=messages.filter(message=>message.role==='tool'&&imageTools.has(message.name)&&!message.isError).slice(-2);
  for (const message of results) {
    try {
      const {value}=JSON.parse(message.content);
      const prefix=message.name==='playground_capture'?'playground-':'device-';
      if (!/^(?:playground|device)-[a-f0-9-]{36}$/.test(value?.frameId ?? '')||!value.frameId.startsWith(prefix)) continue;
      const url=getImage(value.frameId);
      if (typeof url==='string' && url.length<=256*1024 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(url)) {
        // Compatible services sometimes reuse an ID on a later turn.
        images.set(message,{id:value.frameId,url});
      }
    } catch { /* No cached visual attachment for this receipt. */ }
  }
  return images;
}

function toolContent(message,images,chinese){
  // Some compatible local models end the turn immediately after a raw lap
  // receipt. Keep the next action with the evidence, without replaying a drive.
  if(['playground_lap_run','playground_lap_status','playground_lap_stop'].includes(message.name)&&!message.isError){
    let lap;
    try{lap=JSON.parse(message.content)?.value;}catch{/* Preserve incomplete receipts unchanged. */}
    const id=lap?.scenarioId??lap?.plannedOnStart?.scenarioId;
    if(id==='road-series'||roadScenarioIds.includes(id)){
      const note=lapModelNote(lap,chinese);
      if(note)return message.content+'\n'+note;
    }
    if(message.name==='playground_lap_status'&&lap?.stage==='idle'){
      const legacy=lap.block==='old-firmware'?lapEvidence(lap,(zh,en)=>chinese?zh:en).join('\n')+'\n':'';
      return message.content+'\n'+legacy+(chinese
        ?'检查已完成，尚未发车。若用户只问准备条件，请直接用中文说明 canStart、block 的原因和 nextStep 对应的按钮。无需再查构建记录或更改项目。'
        :'Readiness checked. No lap has started. For a readiness question, explain canStart, block and the nextStep controls directly. No build history or project changes are needed.');
    }
    const note=message.name==='playground_lap_run'&&lapModelNote(lap,chinese);
    if(note)return message.content+'\n'+note;
    if(message.name==='playground_lap_run'&&lap?.scenarioId==='hairpin-turn'){
      return message.content+'\n'+lapEvidence(lap,(zh,en)=>chinese?zh:en).join('\n')+
        (chinese?' 本次发卡弯未通过验证。说明原因，勿自行再次发车。':' The hairpin was not verified. Report the reason and do not start another drive.');
    }
  }
  if(!imageTools.has(message.name)||message.isError||images.has(message))return message.content;
  return message.content+'\nNo image is attached. Use only the measured metadata, such as sampled colors and exact solid rectangles if present. Explicitly say you received a summary, not an image. Never guess objects or text. Do not repeat a capture for a missing attachment.';
}

function usesChinese(effect){
  const original=effect.messages.find(m=>m.role==='user')?.content;
  return typeof original==='string'&&/\p{Script=Han}/u.test(original)&&!/[\u3040-\u30ff]/.test(original);
}

function openaiRequest(effect,model,stream,images){
  const chinese=usesChinese(effect);
  const messages=effect.messages.map(message=>{
    if(message.role==='tool')return {role:'tool',tool_call_id:message.toolCallId,content:toolContent(message,images,chinese)};
    if(message.role==='assistant'&&message.toolCalls?.length){
      // Gemma 4 on MLX can treat its lap progress text as the final
      // answer and emit only EOS after receiving the tool result. Omit that
      // preamble on the wire only. The transcript and other calls stay intact.
      const lapOnly=/gemma[-_ ]?4(?:\b|_)/i.test(model)&&message.toolCalls.every(call=>
        call.name==='playground_lap_status'||call.name==='playground_lap_run');
      return {role:'assistant',content:lapOnly?null:message.content||null,tool_calls:message.toolCalls.map(call=>({
        id:call.id,type:'function',function:{name:call.name,arguments:typeof call.arguments==='string'?call.arguments:JSON.stringify(call.arguments)},
      }))};
    }
    return {role:message.role,content:message.content};
  });
  // Keep all replies to the preceding tool calls together on compatible APIs.
  for (let end=messages.length-1;end>=0;end--) {
    if (messages[end].role!=='tool' || messages[end+1]?.role==='tool') continue;
    const content=[];
    for (let at=end;at>=0 && messages[at].role==='tool';at--) {
      const image=images.get(effect.messages[at]);
      if (image) content.unshift({type:'text',text:chinese?'仿真截图 '+image.id+'。请按用户原来的要求和语言回答，只描述图中能确认的内容。':'Simulation image '+image.id+'. Follow the original request and answer in the user’s language. Report only visible details.'},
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
  const chinese=usesChinese(effect);
  const system=effect.messages.filter(message=>message.role==='system').map(message=>message.content).join('\n');
  const blocks=effect.messages.filter(message=>message.role!=='system').map(message=>{
    if(message.role==='tool'){
      const image=images.get(message);
      const content=image?[{type:'text',text:message.content},
        {type:'image',source:{type:'base64',media_type:'image/jpeg',data:image.url.split(',')[1]}}]:toolContent(message,images,chinese);
      return {role:'user',content:[{type:'tool_result',tool_use_id:message.toolCallId,content,is_error:!!message.isError}]};
    }
    if(message.role==='assistant')return {role:'assistant',content:[...(message.content?[{type:'text',text:message.content}]:[]),...(message.toolCalls||[]).map(call=>({type:'tool_use',id:call.id,name:call.name,input:call.arguments}))]};
    return {role:'user',content:message.content};
  });
  // Parallel tool_use blocks must be followed by one user message containing
  // all matching tool_result blocks, even when some results include images.
  const messages=[];
  for(const block of blocks){
    const previous=messages.at(-1);
    if(block.content?.[0]?.type==='tool_result'&&previous?.content?.[0]?.type==='tool_result')previous.content.push(...block.content);
    else messages.push(block);
  }
  return {model,system,messages,stream,max_tokens:effect.maxOutputTokens,...(effect.tools.length?{tools:effect.tools.map(tool=>({name:tool.name,description:tool.description,input_schema:tool.inputSchema}))}:{})};
}

function tokenCount(value){return Number.isSafeInteger(value)&&value>=0?value:null;}
// Compatible providers may send the usage counters in separate frames,
// or only give a total. Merge fields, never add repeated cumulative frames.
function openaiUsage(result,usage){
  for(const [field,key] of [['inputTokens','prompt_tokens'],['outputTokens','completion_tokens'],['totalTokens','total_tokens']]){
    const count=tokenCount(usage?.[key]);
    if(count!==null)result[field]=count;
  }
  return result;
}
// A backend can accidentally serialize its internal tool protocol as normal
// content, notably on a last, text-only turn. Never promote markup to calls.
// Keep a possible marker across delta boundaries, but stream ordinary text
// (including C comparisons, HTML and Markdown) without waiting for the reply.
const dsmlMarker=/<\s*(?:\/\s*)?[|｜∣]\s*DSML\s*[|｜∣]/i;
function protocolGuard(onText){
  let tail='';
  return {
    append(value){
      const text=tail+value;
      if(dsmlMarker.test(text))throw failure('MODEL_TOOL_FORMAT');
      const index=text.lastIndexOf('<');
      const prefix=index>=0?text.slice(index):'';
      tail=prefix&&/^<\s*(?:\/\s*)?(?:[|｜∣]\s*(?:D(?:S(?:M(?:L\s*)?)?)?)?)?$/i.test(prefix)?prefix:'';
      if(tail.length>128)throw failure('MODEL_TOOL_FORMAT');
      if(text.length>tail.length)onText(text.slice(0,text.length-tail.length));
    },
    flush(){if(tail)onText(tail);tail='';},
  };
}
function validateReply(reply,tools=[],streamed=false){
  if(dsmlMarker.test(reply.text))throw failure('MODEL_TOOL_FORMAT');
  if(!reply.text.trim()&&!reply.toolCalls.length)throw failure('EMPTY_MODEL_RESPONSE');
  // Reject a malformed batch before any earlier valid write can be run.
  for(const call of reply.toolCalls){
    if(typeof call.id!=='string'||typeof call.name!=='string'||!call.name.trim())throw failure('INVALID_TOOL_CALL');
    const tool=tools.find(item=>item.name===call.name);
    // Reject the whole reply before dispatch. A session can request fresh
    // arguments for an advertised tool. Never echo or repair malformed JSON.
    const invalid=()=>Object.assign(failure('INVALID_TOOL_CALL'),tool?{invalidArgumentsFor:tool.name}:{});
    let args=call.arguments;
    if(typeof args==='string'){
      // A compatible streaming service sometimes appends an encoded empty
      // string to the empty object. Only tolerate this exact zero-argument
      // form when this turn explicitly advertised a read-only tool whose
      // schema accepts no arguments. Never repair an edit or a named input.
      if(streamed&&/^\s*\{\s*\}\s*""\s*$/.test(args)){
        if(tool?.mutates===false&&tool.inputSchema?.type==='object'&&!tool.inputSchema.required?.length)
          call.arguments=args='{}';
      }
      try{args=JSON.parse(args);}catch{throw invalid();}
    }
    if(!args||typeof args!=='object'||Array.isArray(args))throw invalid();
  }
  return reply;
}
function checkStop(reason){
  if(reason==='length'||reason==='max_tokens')throw failure('MODEL_OUTPUT_TRUNCATED');
  if(reason==='model_context_window_exceeded')throw failure('MODEL_CONTEXT_LIMIT');
  if(reason==='content_filter'||reason==='refusal')throw failure('MODEL_REFUSED');
}
function openaiResponse(data){
  checkStop(data?.choices?.[0]?.finish_reason);
  const message=data?.choices?.[0]?.message;
  if(!message||typeof message!=='object'||Array.isArray(message)||message.tool_calls!=null&&!Array.isArray(message.tool_calls))throw failure('INVALID_MODEL_RESPONSE');
  if(message.refusal)throw failure('MODEL_REFUSED');
  const text=typeof message.content==='string'?message.content:'';
  const toolCalls=(message.tool_calls||[]).map(call=>({id:call?.id??'',name:call?.function?.name??'',arguments:call?.function?.arguments??{}}));
  return openaiUsage({text,toolCalls,inputTokens:null,outputTokens:null},data.usage);
}
function anthropicResponse(data){
  checkStop(data?.stop_reason);
  if(!Array.isArray(data?.content)||data.content.some(block=>!block||typeof block!=='object'||block.type==='text'&&typeof block.text!=='string'))throw failure('INVALID_MODEL_RESPONSE');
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
  if(error?.code==='context_length_exceeded')return failure('MODEL_CONTEXT_LIMIT');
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

// Only a leading reasoning block is protocol syntax. Once an answer
// starts, code examples, HTML and Markdown pass through unchanged.
function replyText({activity,onText=()=>{},ambiguous=false}){
  const markers=['<think>','<thinking>','</think>','</thinking>'];
  let mode='start',pending='',text='';
  function emit(value){
    if(!value)return;
    activity('responding');
    text+=value;
    onText(value);
  }
  function append(value){
    if(typeof value!=='string'||!value)return;
    if(mode==='answer')return emit(value);
    let from=Math.max(0,pending.length-11);
    pending+=value;
    while(pending){
      if(mode==='start'){
        const prefix=pending.trimStart().slice(0,12).toLowerCase();
        if(!prefix||markers.some(tag=>tag!==prefix&&tag.startsWith(prefix)))return;
        if(markers.some(tag=>prefix.startsWith(tag)))mode='hidden';
        else if(ambiguous)mode='uncertain';
        else break;
      }
      const close=/<\/think(?:ing)?>/i.exec(pending.slice(from));
      if(!close){
        if(mode==='hidden'){
          activity('thinking');
          pending=pending.slice(-11);
        }else activity('responding');
        return;
      }
      const end=from+close.index;
      if(mode==='uncertain'){
        const before=pending.slice(0,end);
        // A marker in a fenced or inline code example is plain text.
        if((before.match(/`/g)?.length??0)%2||/<think(?:ing)?>/i.test(before))break;
      }
      activity('thinking');
      pending=pending.slice(end+close[0].length);
      mode='start';ambiguous=false;from=0;
    }
    if(pending){mode='answer';emit(pending);pending='';}
  }
  return {
    append,
    reasoning(){ambiguous=false;activity('thinking');},
    finish(hasCalls){
      // Without either boundary an unstructured tool preamble cannot
      // be distinguished from reasoning. Show the tool receipt instead.
      if(mode!=='hidden'&&!(mode==='uncertain'&&hasCalls))emit(pending);
      return text;
    },
  };
}

async function parseStream(response,protocol,{request,onText,activity,ambiguous}){
  const decoder=new TextDecoder();
  let buffer='';
  let ended=false;
  let terminal=false;
  const result={text:'',toolCalls:[],inputTokens:null,outputTokens:null};const calls=new Map();
  const visible=replyText({activity,onText,ambiguous});
  const guard=protocolGuard(visible.append);
  function appendText(value){if(typeof value==='string'&&value)guard.append(value);}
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
      if(chunk.type==='message_delta'){checkStop(chunk.delta?.stop_reason);result.outputTokens=tokenCount(chunk.usage?.output_tokens);}
      if(chunk.type==='message_stop'){ended=true;terminal=true;}
    }else{
      const choice=chunk.choices?.[0];const delta=choice?.delta;
      checkStop(choice?.finish_reason);
      if(delta?.refusal)throw failure('MODEL_REFUSED');
      if(delta?.tool_calls!=null&&!Array.isArray(delta.tool_calls))throw failure('INVALID_MODEL_STREAM');
      if((typeof delta?.reasoning_content==='string'&&delta.reasoning_content)||
        (typeof delta?.reasoning==='string'&&delta.reasoning))visible.reasoning();
      appendText(delta?.content);
      for(const part of delta?.tool_calls||[]){
        if(!Number.isInteger(part?.index)||part.index<0||part.index>15)throw failure('INVALID_MODEL_STREAM');
        activity('responding');
        const call=calls.get(part.index)||{id:'',name:'',arguments:''};
        if(part.id)call.id=part.id;
        if(part.function?.name)call.name+=part.function.name;
        if(part.function?.arguments)call.arguments+=part.function.arguments;
        calls.set(part.index,call);
      }
      if(choice?.finish_reason)ended=true;
      if(chunk.usage)openaiUsage(result,chunk.usage);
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
  guard.flush();
  result.text=visible.finish(calls.size>0);
  result.toolCalls=[...calls.entries()].sort(([a],[b])=>a-b).map(([,call])=>({id:call.id,name:call.name,arguments:call.arguments||call.initial||{}}));
  return result;
}

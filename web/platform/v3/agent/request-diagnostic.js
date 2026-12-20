// Only these literals may cross the provider boundary. A gateway can echo
// prompts, authorization data or entire request bodies in any error field.
const categories=Object.freeze({
  model:'model',messages:'messages',system:'messages',tools:'tools',
  stream:'stream',stream_options:'stream',
  max_tokens:'tokens',max_completion_tokens:'tokens',
  reasoning_effort:'thinking',thinking:'thinking',enable_thinking:'thinking',chat_template_kwargs:'thinking',
});
const fields=Object.keys(categories);
const issues=new Set(['unknown','context',...Object.values(categories)]);
const field=value=>fields.includes(value)?value:null;
const MAX_ERROR_BYTES=8192,MAX_ERROR_CHUNKS=256,ERROR_WAIT_MS=300;

// Rebuild at each boundary, including after a structured clone. Reject extra
// fields, inherited values, accessors, sparse arrays and inconsistent labels.
export function safeDiagnostic(value){
  try{
    if(!value||![null,Object.prototype].includes(Object.getPrototypeOf(value))||Reflect.ownKeys(value).length!==3)return null;
    const own=(object,key)=>Object.getOwnPropertyDescriptor(object,key)?.value;
    const issue=own(value,'issue'),param=own(value,'param'),sent=own(value,'sent');
    if(!issues.has(issue)||param!==null&&(!field(param)||categories[param]!==issue))return null;
    if(!Array.isArray(sent)||sent.length>fields.length||Reflect.ownKeys(sent).length!==sent.length+1)return null;
    const names=[];
    for(let index=0;index<sent.length;index++){
      const name=field(own(sent,index));
      if(!name||names.includes(name))return null;
      names.push(name);
    }
    return {issue,param,sent:names};
  }catch{return null;}
}

// Accept a parameter path or a validation location such as
// ["body","messages",0,"role"]. Never include a child name or a value.
function parameter(path){
  if(Array.isArray(path))return field(path[path[0]==='body'?1:0]);
  if(typeof path!=='string')return null;
  return field(/^\/?(?:body[./])?([a-z_]+)(?=$|[./\[])/.exec(path)?.[1]);
}

function rejectedParameter(message){
  if(typeof message!=='string')return null;
  // Only an explicit rejection at the start counts. In particular, the
  // suggested replacement in "Use 'max_completion_tokens' instead" does not.
  const named=/^\s*(?:unsupported|unknown|unrecognized|unexpected|invalid)\s+(?:request\s+)?(?:parameter|argument|field)\b(?:\s+supplied)?(?:\s*:)?\s*['"\x60]?([a-z_]+)(?=$|['"\x60\s:./\[])/i;
  const rejected=/^\s*(?:(?:the\s+)?parameter\s+)?['"\x60]?([a-z_]+)['"\x60]?\s+(?:is (?:not supported|unsupported|not allowed|not permitted))\b/i;
  const unsupportedValue=/^\s*unsupported value:\s*['"\x60]([a-z_]+)['"\x60]\s+does not support\b/i;
  const unsupported=/^\s*(?:(?:当前模型|此模型|该模型|服务端)?不支持(?:的)?(?:参数|字段)?|无效(?:的)?(?:参数|字段))\s*[:：]?\s*['"“\x60]?([a-z_]+)(?=$|['"”\x60\s:：，。./\[])/;
  return field(named.exec(message)?.[1]??rejected.exec(message)?.[1]??unsupportedValue.exec(message)?.[1]??unsupported.exec(message)?.[1]);
}

function classify(data){
  const error=data?.error??data;
  if([error?.code,error?.type,error].includes('context_length_exceeded'))return {issue:'context',param:null};
  if(error?.code==='model_not_found')return {issue:'model',param:'model'};
  const location=error?.detail?.[0]?.loc??data?.detail?.[0]?.loc;
  const param=parameter(error?.param)??parameter(location)??rejectedParameter(error?.message??error?.detail??error);
  return {issue:param?categories[param]:'unknown',param};
}

// A rejected request is already final. Never let a large or stalled error
// body turn it into a retryable transport failure. Bound empty chunks too.
async function errorData(response,signal){
  if(!response.body?.getReader||signal.aborted)return null;
  const reader=response.body.getReader();
  let timer,stop;
  const interrupted=new Promise(resolve=>{
    stop=()=>resolve(null);
    timer=setTimeout(stop,ERROR_WAIT_MS);
    signal.addEventListener('abort',stop,{once:true});
  });
  try{
    const bytes=new Uint8Array(MAX_ERROR_BYTES);
    let length=0;
    for(let chunks=0;chunks<MAX_ERROR_CHUNKS;chunks++){
      const part=await Promise.race([reader.read(),interrupted]);
      if(!part)return null;
      if(part.done){
        const value=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,length));
        try{return JSON.parse(value);}catch{
          // Plain-text validation errors get the same strict prefix check.
          return {param:rejectedParameter(value)};
        }
      }
      if(!(part.value instanceof Uint8Array)||part.value.byteLength>bytes.length-length)return null;
      bytes.set(part.value,length);
      length+=part.value.byteLength;
    }
    return null;
  }finally{
    clearTimeout(timer);
    signal.removeEventListener('abort',stop);
    void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

export async function requestDiagnostic(response,body,signal){
  const data=await errorData(response,signal).catch(()=>null);
  return safeDiagnostic({...classify(data),sent:fields.filter(name=>Object.hasOwn(body,name))});
}

const idPattern=/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const fields={name:160,alias:160,role:40,roleLabel:100,roleSource:80,productId:128,firmwareRoot:240,firmwareScopeId:64};
const globalRuns=new Set(['run_start','run_pause','run_restart']);

export function normalizeControllerContext(input) {
  if(input==null)return null;
  const invalid=()=>{throw Object.assign(new Error('Invalid task controller context.'),{code:'INVALID_AGENT_CONTROLLER_CONTEXT'});};
  if(typeof input!=='object'||Array.isArray(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))invalid();
  const descriptors=Object.getOwnPropertyDescriptors(input),id=descriptors.id;
  if(!id||!Object.hasOwn(id,'value')||typeof id.value!=='string'||!idPattern.test(id.value))invalid();
  const result={id:id.value};
  for(const [key,limit]of Object.entries(fields))if(Object.hasOwn(descriptors,key)){
    const item=descriptors[key];if(!Object.hasOwn(item,'value'))invalid();
    if(item.value===null){result[key]=null;continue;}
    if(typeof item.value!=='string'||item.value.length>limit)invalid();
    result[key]=item.value;
  }
  for(const key of ['primary','systemConfigured'])if(Object.hasOwn(descriptors,key)){
    if(!Object.hasOwn(descriptors[key],'value')||typeof descriptors[key].value!=='boolean')invalid();result[key]=descriptors[key].value;
  }
  if(result.firmwareScopeId!=null&&!idPattern.test(result.firmwareScopeId))invalid();
  if(result.firmwareRoot!=null&&result.firmwareRoot!==''&&!/^firmware\/[A-Za-z0-9][A-Za-z0-9_-]{0,63}\/$/.test(result.firmwareRoot))invalid();
  return result;
}

// Only optional target arguments get a task default. Required selections and
// whole-project run controls retain their public API contracts.
export function scopeControllerCall(call,context,definitions) {
  if(!context||globalRuns.has(call.name)||call.name==='controller_select')return call;
  const args=call.arguments,schema=definitions.find(tool=>tool.name===call.name)?.inputSchema;
  if(!args||typeof args!=='object'||Array.isArray(args)||Object.hasOwn(args,'controllerId')||
    !schema?.properties?.controllerId||schema.required?.includes('controllerId'))return call;
  return {...call,arguments:{...args,controllerId:context.id}};
}

export function controllerScopeInstructions(context) {
  if(!context)return '';
  const data={controllerId:context.id,productId:context.productId??null,firmwareRoot:context.firmwareRoot??null};
  return '\nThis message targets the controller captured when it was sent. Inspecting another controller in the UI does not retarget this task. '+
    'Target-aware tools use this controller unless you explicitly pass another controllerId. '+
    'Use project_context selectedFiles and the actual firmware root for source paths. File tools use explicit project paths. '+
    'run_start, run_pause and run_restart without controllerId still affect the whole project; pass controllerId to control only this controller. '+
    'Controller scope data: '+JSON.stringify(data);
}

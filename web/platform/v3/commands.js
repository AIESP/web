import {publicRuntimeError} from '../run-failure.js';
import {assertSafeJson,assertProjectContext,projectContext,projectError,isProjectError} from './project.js';

// Keep in-flight admission and the agent's history checks on the same allowlist.
const sourceTools=new Set(['project_context','project_list_files','project_read_file','project_replace_text',
  'project_write_file','project_apply_files','project_compare_source','firmware_status','firmware_build']);
const referenceTools=new Set(['controller_list','catalog_search','knowledge_read','skill_read']);
export function firmwareDependency(name){
  return sourceTools.has(name)?'source':referenceTools.has(name)?'reference':null;
}

const outcome=Symbol('aiesp-command-outcome');
const stages=new Set(['accepted','applied','executed','consumed','asserted']);
const namePattern=/^[a-zA-Z][a-zA-Z0-9_.-]{0,95}$/;
const clone=value=>structuredClone(value);
const fail=(code,message)=>{throw projectError(code,message);};
const canonical=value=>Array.isArray(value)?value.map(canonical):value!==null&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const equal=(left,right)=>JSON.stringify(canonical(left))===JSON.stringify(canonical(right));
const types=new Set(['object','array','string','number','integer','boolean','null']);

function schemaCheck(schema,depth=0) {
  if(typeof schema==='boolean')return;
  if(!schema||typeof schema!=='object'||Array.isArray(schema)||depth>20)fail('INVALID_TOOL_SCHEMA','Tool schemas must use bounded JSON Schema objects.');
  if(schema.$ref!==undefined||schema.$dynamicRef!==undefined)fail('INVALID_TOOL_SCHEMA','Resolve schema references before registering a browser tool.');
  const supported=new Set(['$schema','$id','title','description','default','examples','type','properties','required','additionalProperties','items','enum','const','minimum','maximum','exclusiveMinimum','exclusiveMaximum','minLength','maxLength','pattern','minItems','maxItems','minProperties','maxProperties','uniqueItems','anyOf','oneOf','allOf','not']);
  if(Object.keys(schema).some(key=>!supported.has(key)))fail('INVALID_TOOL_SCHEMA','An unsupported JSON Schema keyword needs an explicit validator.');
  if(schema.type!==undefined&&!(Array.isArray(schema.type)?schema.type:[schema.type]).every(type=>types.has(type)))fail('INVALID_TOOL_SCHEMA','Invalid schema type.');
  if(schema.properties!==undefined) {
    if(!schema.properties||typeof schema.properties!=='object'||Array.isArray(schema.properties))fail('INVALID_TOOL_SCHEMA','Invalid schema properties.');
    for(const child of Object.values(schema.properties))schemaCheck(child,depth+1);
  }
  if(schema.required!==undefined&&(!Array.isArray(schema.required)||schema.required.some(key=>typeof key!=='string')||new Set(schema.required).size!==schema.required.length))fail('INVALID_TOOL_SCHEMA','Invalid required-property list.');
  if(schema.items!==undefined)schemaCheck(schema.items,depth+1);
  if(schema.additionalProperties!==undefined)schemaCheck(schema.additionalProperties,depth+1);
  for(const key of ['anyOf','oneOf','allOf'])if(schema[key]!==undefined) {
    if(!Array.isArray(schema[key])||!schema[key].length||schema[key].length>32)fail('INVALID_TOOL_SCHEMA','Invalid schema alternatives.');
    for(const child of schema[key])schemaCheck(child,depth+1);
  }
  if(schema.not!==undefined)schemaCheck(schema.not,depth+1);
  if(schema.enum!==undefined&&(!Array.isArray(schema.enum)||!schema.enum.length))fail('INVALID_TOOL_SCHEMA','Invalid schema enum.');
  for(const key of ['minLength','maxLength','minItems','maxItems','minProperties','maxProperties'])if(schema[key]!==undefined&&(!Number.isSafeInteger(schema[key])||schema[key]<0))fail('INVALID_TOOL_SCHEMA','Invalid schema size bound.');
  for(const key of ['minimum','maximum','exclusiveMinimum','exclusiveMaximum'])if(schema[key]!==undefined&&!Number.isFinite(schema[key]))fail('INVALID_TOOL_SCHEMA','Invalid schema numeric bound.');
  // Input schemas are trusted code, not model-provided regexes. Bound pattern size anyway.
  if(schema.pattern!==undefined) {
    if(typeof schema.pattern!=='string'||schema.pattern.length>512)fail('INVALID_TOOL_SCHEMA','Invalid schema pattern.');
    try{new RegExp(schema.pattern,'u');}catch{fail('INVALID_TOOL_SCHEMA','Invalid schema pattern.');}
  }
}
// Keep alternative matching side-effect-free. Diagnose the first failure
// using trusted schema keys only, never user text, filenames or unknown keys.
function matches(schema,value,explain,path='arguments') {
  const reject=reason=>{if(explain)explain(path.slice(0,140)+' '+reason);return false;};
  if(typeof schema==='boolean')return schema;
  const type=value===null?'null':Array.isArray(value)?'array':typeof value;
  if(schema.type!==undefined&&!(Array.isArray(schema.type)?schema.type:[schema.type]).some(wanted=>wanted===type||(wanted==='integer'&&type==='number'&&Number.isInteger(value))))return reject('must have type '+[schema.type].flat().join(' or ')+'.');
  if(schema.enum&&!schema.enum.some(item=>equal(item,value)))return reject('must match one of the declared enum values.');
  if(Object.hasOwn(schema,'const')&&!equal(schema.const,value))return false;
  if(schema.anyOf&&!schema.anyOf.some(child=>matches(child,value)))return false;
  if(schema.oneOf&&schema.oneOf.filter(child=>matches(child,value)).length!==1)return false;
  if(schema.allOf&&!schema.allOf.every(child=>matches(child,value)))return false;
  if(schema.not&&matches(schema.not,value))return false;
  if(type==='object') {
    const missing=schema.required?.filter(key=>!Object.hasOwn(value,key));
    if(missing?.length)return reject('is missing required fields '+missing.join(', ').slice(0,160)+'.');
    const keys=Object.keys(value);
    if(keys.length<(schema.minProperties??0)||keys.length>(schema.maxProperties??Infinity))return false;
    for(const key of keys) {
      if(Object.hasOwn(schema.properties||{},key)){if(!matches(schema.properties[key],value[key],explain,path+'.'+key))return false;}
      else if(schema.additionalProperties!==undefined&&!matches(schema.additionalProperties,value[key],explain,path+'.*'))return reject('accepts only '+(Object.keys(schema.properties??{}).join(', ').slice(0,160)||'an empty object')+'.');
    }
  }
  if(type==='array') {
    if(value.length<(schema.minItems??0)||value.length>(schema.maxItems??Infinity))return reject('must have '+(schema.minItems??0)+' to '+(schema.maxItems??'unlimited')+' items.');
    if(schema.items!==undefined&&!value.every((item,i)=>matches(schema.items,item,explain,path+'['+i+']')))return false;
    if(schema.uniqueItems&&value.some((item,index)=>value.slice(0,index).some(previous=>equal(previous,item))))return reject('must have distinct items.');
  }
  if(type==='string') {
    const length=[...value].length;
    if(length<(schema.minLength??0)||length>(schema.maxLength??Infinity))return reject('must be '+(schema.minLength??0)+' to '+(schema.maxLength??'unlimited')+' characters.');
    if(schema.pattern!==undefined&&!new RegExp(schema.pattern,'u').test(value))return reject('must match the declared format.');
  }
  if(type==='number'&&(value<(schema.minimum??-Infinity)||value>(schema.maximum??Infinity)||schema.exclusiveMinimum!==undefined&&value<=schema.exclusiveMinimum||schema.exclusiveMaximum!==undefined&&value>=schema.exclusiveMaximum))return reject('is outside the allowed range '+(schema.minimum??schema.exclusiveMinimum??'-∞')+' to '+(schema.maximum??schema.exclusiveMaximum??'∞')+'.');
  return true;
}

export function commandOutcome(stage,value) {
  if(!stages.has(stage))fail('INVALID_STAGE','Unknown tool-result stage.');
  return {[outcome]:true,stage,value};
}

export function createCommandRegistry({getContext,changeSince,getCapabilities=()=>[],authorize=()=>true,maxHistory=128,maxInputBytes=256*1024,onEvent=()=>{}}={}) {
  if(typeof getContext!=='function'||!Number.isSafeInteger(maxHistory)||maxHistory<1||maxHistory>2048)fail('INVALID_REGISTRY','A command registry needs project context and a bounded history.');
  const definitions=new Map(),pending=new Map(),history=new Map();let sequence=0,closed=false;
  const current=()=>projectContext(getContext());
  const emit=event=>{try{onEvent(clone(event));}catch{/* A view observer cannot change tool execution. */}};
  function failure(name,requestId,error,context) {
    const known=isProjectError(error)&&/^[A-Z][A-Z0-9_]{0,63}$/.test(error.code);
    // Keep runtime errors useful without forwarding arbitrary native or model text.
    const runtime = !known && ['firmware_load','run_start','run_restart','run_pause','run_step'].includes(name)
      ? publicRuntimeError(error) : null;
    return {name,requestId,ok:false,stage:'rejected',context:context||null,error:runtime ??
      (known ? {code:error.code,message:error.message} : {code:'TOOL_FAILED',message:'The command failed.'})};
  }
  const aborted=signal=>{if(signal?.aborted)fail('CANCELLED','The command was cancelled.');};
  const wait=(promise,signal)=>new Promise((resolve,reject)=>{
    const cancel=()=>reject(projectError('CANCELLED','The command was cancelled.'));
    if(signal.aborted){cancel();return;}
    signal.addEventListener('abort',cancel,{once:true});
    Promise.resolve(promise).then(value=>{signal.removeEventListener('abort',cancel);resolve(value);},error=>{signal.removeEventListener('abort',cancel);reject(error);});
  });
  function trim() {for(const [key,entry] of history){if(history.size<=maxHistory)break;if(entry.complete)history.delete(key);}}
  const supported=(definition,context)=>{
    if(!definition.capabilities.length)return true;
    const capabilities=getCapabilities(context);
    return definition.capabilities.every(capability=>capabilities instanceof Set?capabilities.has(capability):
      Array.isArray(capabilities)?capabilities.includes(capability):capabilities?.[capability]===true);
  };
  const api={
    available(name){
      const entry=definitions.get(name);
      return !!entry&&supported(entry.definition,current());
    },
    register(definition,handler) {
      if(closed)fail('REGISTRY_CLOSED','The command registry is closed.');
      assertSafeJson(definition,{maxBytes:64*1024,rejectSecrets:false});
      if(!namePattern.test(definition?.name||'')||typeof definition.description!=='string'||typeof definition.mutates!=='boolean'||typeof handler!=='function'||definitions.has(definition.name))fail('INVALID_TOOL','Tool names must be unique and declare whether they mutate state.');
      if(definition.advancesEpoch!==undefined&&typeof definition.advancesEpoch!=='boolean'||definition.advancesEpoch&&!definition.mutates)fail('INVALID_TOOL','Only explicitly mutating tools can advance the running epoch.');
      const schema=definition.inputSchema??{type:'object',properties:{},additionalProperties:false};schemaCheck(schema);
      const capabilities=definition.capabilities??[];
      if(!Array.isArray(capabilities)||capabilities.some(capability=>typeof capability!=='string'||!namePattern.test(capability)))fail('INVALID_TOOL','Invalid required tool capabilities.');
      const value={...clone(definition),advancesEpoch:definition.advancesEpoch===true,inputSchema:clone(schema),capabilities:clone(capabilities)};
      definitions.set(value.name,{definition:value,handler});
      return()=>{if(definitions.get(value.name)?.handler===handler)definitions.delete(value.name);};
    },
    list(){return [...definitions.values()].map(({definition})=>clone(definition));},
    async execute(name,args={},options={}) {
      let context,requestId=options.requestId||`command-${++sequence}`;
      try {
        if(closed)fail('REGISTRY_CLOSED','The command registry is closed.');
        if(!namePattern.test(name||'')||typeof requestId!=='string'||!/^[a-zA-Z0-9_.:-]{1,128}$/.test(requestId))fail('INVALID_REQUEST','Invalid command name or request ID.');
        context=projectContext(options.context||current());
        assertSafeJson(args,{maxBytes:maxInputBytes,rejectSecrets:false});
        const key=`${context.projectId}:${context.epoch}:${requestId}`;
        const fingerprint=JSON.stringify([name,context,canonical(args)]),previous=history.get(key);
        if(previous) {
          if(previous.fingerprint!==fingerprint)fail('REQUEST_CONFLICT','A request ID cannot be reused for different arguments or revisions.');
          aborted(options.signal);
          const result=await (options.signal?wait(previous.promise,options.signal):previous.promise);
          aborted(options.signal);assertProjectContext(current(),result.context||context);
          return {...clone(result),deduplicated:true};
        }
        assertProjectContext(current(),context);aborted(options.signal);
        if(pending.size>=maxHistory)fail('TOOL_BUSY','Too many tools are already running. Wait or cancel before retrying.');
        const registered=definitions.get(name);
        if(!registered)fail('TOOL_NOT_FOUND','This command is not registered.');
        let hint;
        if(!matches(registered.definition.inputSchema,args,reason=>{hint=reason;}))fail('INVALID_ARGUMENTS',hint||'Arguments do not match the tool input schema.');
        if(!supported(registered.definition,context))fail('CAPABILITY_UNAVAILABLE',
          name==='firmware_build'?'No compatible ESP-IDF compiler is connected. Check firmware_status. Do not retry or use an older firmware to verify edited source.':'The current project does not support this tool.');
        const controller=new AbortController(),abort=()=>controller.abort();options.signal?.addEventListener('abort',abort,{once:true});
        let guard=context,committed=false;
        const assertCurrent=()=>{
          aborted(controller.signal);
          if(options.hasSourceDraft?.())fail('SOURCE_DRAFT','There is an unsaved source edit. Review it before continuing.');
          // An accepted build hashes only the source set and writes the
          // firmware receipt/resources. Leave initial admission, request
          // deduplication, runtime actions and model writes strictly versioned.
          const manualOrSourceBuild=options.sourceOnly!==false&&(name==='firmware_build'||name==='firmware_status');
          const readSource=options.sourceOnly===true&&!registered.definition.mutates&&firmwareDependency(name);
          if((manualOrSourceBuild||readSource)&&changeSince?.(guard)==='models')guard=current();
          return assertProjectContext(current(),guard);
        };
        const commit=fn=>{
          assertCurrent();
          if(!registered.definition.mutates||typeof fn!=='function'||fn.constructor?.name==='AsyncFunction')fail('INVALID_COMMIT','A mutating command needs a synchronous commit callback.');
          const result=fn();
          guard=assertProjectContext(current(),guard,{allowRevisionAdvance:true,allowEpochAdvance:registered.definition.advancesEpoch});committed=true;
          return result;
        };
        const entry={fingerprint,complete:false,promise:null};
        pending.set(key,{controller,context,owner:options.owner||null});
        const run=async()=>{
          emit({type:'started',name,requestId,context});
          try {
            aborted(controller.signal);
            if(!await wait(authorize(clone(registered.definition),clone(args),clone(context)),controller.signal))fail('COMMAND_DENIED','This command is not authorized for the current project.');
            assertCurrent();
            const output=await wait(registered.handler(clone(args),{context:clone(context),requestId,signal:controller.signal,assertCurrent,commit,
              readSource:options.readSource,newAssembly:options.newAssembly===true,createdHere:options.createdHere,presentedPart:options.presentedPart}),controller.signal);
            assertCurrent();
            if(registered.definition.mutates&&!committed)fail('UNCOMMITTED_WRITE','A mutating tool must use its guarded commit callback.');
            const stage=output?.[outcome]?output.stage:'executed',value=output?.[outcome]?output.value:output;
            const result={name,requestId,ok:true,stage,context:current(),value:value===undefined?null:clone(value)};
            emit({type:'completed',name,requestId,context:result.context,stage});return result;
          } catch(error) {
            const result=failure(name,requestId,error,current());emit({type:'rejected',name,requestId,context:result.context,code:result.error.code});return result;
          } finally {pending.delete(key);options.signal?.removeEventListener('abort',abort);entry.complete=true;trim();}
        };
        entry.promise=Promise.resolve().then(run);history.set(key,entry);trim();
        return clone(await entry.promise);
      } catch(error) {let latest;try{latest=current();}catch{latest=context;}return failure(name,requestId,error,latest);}
    },
    cancel({projectId,epoch,owner}={}) {let count=0;for(const task of pending.values())if((projectId===undefined||task.context.projectId===projectId)&&(epoch===undefined||task.context.epoch===epoch)&&(owner===undefined||task.owner===owner)){task.controller.abort();count++;}return count;},
    invalidate(){const context=current();let count=0;for(const task of pending.values())if(!equal(task.context,context)){task.controller.abort();count++;}return count;},
    status(){return {closed,pending:pending.size,history:history.size};},
    close(){closed=true;api.cancel();definitions.clear();history.clear();},
  };
  return api;
}

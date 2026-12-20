// Local agent continuation records. These are never MCU/RAM/Flash/physics snapshots.
// Call save() only with the already provider-redacted result of session.suspend().
import {assertSafeJson,projectContext,assertProjectContext} from '../project.js';
import {createIndexedDbProjectMetadata,createMemoryProjectMetadata} from '../project-storage.js';
import {normalizeControllerContext} from './controller-scope.js';

export const TASK_CHECKPOINT_KIND='aiesp-agent-pause';
export const TASK_CHECKPOINT_LIMITS=Object.freeze({bytes:512*1024,projects:16,hardBytes:2*1024*1024,hardProjects:32});
const encoder=new TextEncoder(),CONTROL='control/agent-pauses',PREFIX='agent-pause/';
const checkpointFields=new Set(['format','config','run','status','pending','failures','toolReceipts','toolInFlight','lastTokenPause']);
const recordFields=new Set(['kind','schemaVersion','context','taskId','savedAt','bytes','serialized']);
const poison=new Set(['__proto__','prototype','constructor']);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const failure=(code,message)=>Object.assign(new Error(message),{code});
const fail=(code,message)=>{throw failure(code,message);};
const clone=value=>structuredClone(value);
const version=row=>row?.version??null;
const same=(left,right)=>left.projectId===right.projectId&&left.revision===right.revision&&left.epoch===right.epoch;

// Copy ordinary JSON without invoking getters, hidden toJSON hooks or prototypes.
function jsonCopy(value,maxBytes){
  const seen=new Set();let nodes=0;
  function visit(item,depth){
    if(++nodes>150000||depth>40)fail('INVALID_TASK_CHECKPOINT','The task checkpoint is too deeply nested.');
    if(item===null||typeof item==='boolean'||typeof item==='number'&&Number.isFinite(item))return item;
    if(typeof item==='string'){if(item.length>maxBytes)fail('CHECKPOINT_LIMIT','The task checkpoint exceeds its byte budget.');return item;}
    if(typeof item!=='object'||seen.has(item)||!Array.isArray(item)&&![Object.prototype,null].includes(Object.getPrototypeOf(item))||Object.getOwnPropertySymbols(item).length)fail('INVALID_TASK_CHECKPOINT','Only plain, finite, acyclic JSON is accepted.');
    seen.add(item);const result=Array.isArray(item)?[]:{};const descriptors=Object.getOwnPropertyDescriptors(item);
    if(Array.isArray(item)&&Object.keys(item).length!==item.length)fail('INVALID_TASK_CHECKPOINT','Sparse or extended arrays are not task checkpoint data.');
    for(const [key,descriptor] of Object.entries(descriptors)){
      if(Array.isArray(item)&&key==='length')continue;
      if(poison.has(key)||!descriptor.enumerable||!Object.hasOwn(descriptor,'value'))fail('INVALID_TASK_CHECKPOINT','Accessor and hidden properties are not task checkpoint data.');
      if(Array.isArray(item)&&(!/^(0|[1-9]\d*)$/.test(key)||Number(key)>=item.length))fail('INVALID_TASK_CHECKPOINT','Extended arrays are not task checkpoint data.');
      result[key]=visit(descriptor.value,depth+1);
    }
    seen.delete(item);return result;
  }
  const result=visit(value,0);
  if(encoder.encode(JSON.stringify(result)).byteLength>maxBytes)fail('CHECKPOINT_LIMIT','The task checkpoint exceeds its byte budget.');
  try{assertSafeJson(result,{maxBytes});}
  catch(error){if(error?.code==='FORBIDDEN_DATA')fail('CHECKPOINT_FORBIDDEN_DATA','Credentials and device snapshots cannot be persisted as task pause points.');throw failure('INVALID_TASK_CHECKPOINT','The task checkpoint contains unsupported JSON.');}
  return result;
}

/** Lightweight persistence validation; session.resume still validates the full Rig state. */
export function validateSettledTaskCheckpoint(input,{context,maxBytes=TASK_CHECKPOINT_LIMITS.bytes}={}){
  if(!Number.isSafeInteger(maxBytes)||maxBytes<4096||maxBytes>TASK_CHECKPOINT_LIMITS.hardBytes)fail('INVALID_CHECKPOINT_LIMIT','Use a task checkpoint limit from 4 KiB to 2 MiB.');
  const checkpoint=jsonCopy(input,maxBytes);
  if(!object(checkpoint)||Object.keys(checkpoint).some(key=>!checkpointFields.has(key))||checkpoint.format!==2||!object(checkpoint.config)||!object(checkpoint.run)||checkpoint.run.format!==7)fail('UNSUPPORTED_TASK_CHECKPOINT','This is not a supported AIESP agent checkpoint.');
  if(checkpoint.status!=='paused'||checkpoint.toolInFlight!==false)fail('CHECKPOINT_NOT_SETTLED','Persist only an agent task that has safely paused after its tool receipt.');
  if(Object.hasOwn(checkpoint,'lastTokenPause')){
    const {lastTokenPause:pause,config,run}=checkpoint;
    if(!object(pause)||!Number.isSafeInteger(config.pauseEveryTokens)||config.pauseEveryTokens<1||
      !Number.isSafeInteger(pause.total)||pause.total<config.pauseEveryTokens||!Number.isSafeInteger(run.usage?.total_tokens)||pause.total>run.usage.total_tokens||
      !Number.isSafeInteger(pause.turn)||pause.turn<1||pause.turn>config.maxTurns||
      (pause.nextTool!==null&&(typeof pause.nextTool!=='string'||!Array.isArray(config.tools)||!config.tools.some(t=>t?.name===pause.nextTool))))
      fail('INVALID_TASK_CHECKPOINT','The usage pause does not match the task.');
  }
  const bound=projectContext(checkpoint.config.context);
  if(Object.keys(checkpoint.config.context).length!==3||typeof checkpoint.config.taskId!=='string'||!checkpoint.config.taskId||checkpoint.config.taskId.length>128||!Number.isSafeInteger(checkpoint.failures)||checkpoint.failures<0||!Array.isArray(checkpoint.toolReceipts))fail('INVALID_TASK_CHECKPOINT','The task identity or context is invalid.');
  if(Object.hasOwn(checkpoint.config,'controllerContext'))checkpoint.config.controllerContext=normalizeControllerContext(checkpoint.config.controllerContext);
  if(checkpoint.pending!==null){
    if(!object(checkpoint.pending)||!['model','tool'].includes(checkpoint.pending.type)||typeof checkpoint.pending.requestId!=='string'||checkpoint.pending.requestId.length>512||!checkpoint.pending.requestId.startsWith(checkpoint.config.taskId+':')||!same(projectContext(checkpoint.pending.context),bound))fail('INVALID_TASK_CHECKPOINT','The pending task effect does not match its project context.');
  }
  if(context)assertProjectContext(projectContext(context),bound);
  return checkpoint;
}

/**
 * One bounded pause point per project, outside portable project/share documents.
 * peek() returns only metadata. take() atomically consumes before returning the
 * checkpoint, so a reload/double click cannot replay the same accepted tools.
 * Clear an older pause point before starting a new task and after Stop.
 */
export function createTaskCheckpointStore(options={}){
  const {getContext,name='aiesp-agent-pauses-v1',maxBytes=TASK_CHECKPOINT_LIMITS.bytes,maxProjects=TASK_CHECKPOINT_LIMITS.projects,allowFallback=true,now=()=>new Date().toISOString()}=options;
  if(typeof getContext!=='function'||typeof name!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(name)||!Number.isSafeInteger(maxBytes)||maxBytes<4096||maxBytes>TASK_CHECKPOINT_LIMITS.hardBytes||!Number.isSafeInteger(maxProjects)||maxProjects<1||maxProjects>TASK_CHECKPOINT_LIMITS.hardProjects)fail('INVALID_CHECKPOINT_STORE','Supply a context reader and bounded checkpoint-store options.');
  let metadata=options.metadata,ownsMetadata=!metadata,ready=false,closed=false,opening=null,fallbackReason=null;
  if(!metadata){
    let indexedDB;
    try{indexedDB=Object.hasOwn(options,'indexedDB')?options.indexedDB:globalThis.indexedDB;}catch{}
    if(indexedDB)metadata=createIndexedDbProjectMetadata({indexedDB,name,openTimeoutMs:options.openTimeoutMs??3000});
    else if(allowFallback){metadata=createMemoryProjectMetadata({name});fallbackReason='CHECKPOINT_STORAGE_UNAVAILABLE';}
    else fail('CHECKPOINT_STORAGE_UNAVAILABLE','Persistent task checkpoints are not available.');
  }
  if(typeof metadata.read!=='function'||typeof metadata.batch!=='function'||typeof metadata.close!=='function')fail('INVALID_CHECKPOINT_STORE','The checkpoint metadata adapter is invalid.');
  const alive=()=>{if(closed)fail('CHECKPOINT_STORAGE_CLOSED','The task checkpoint store is closed.');};
  const info=()=>({backend:metadata.backend||'custom',persistent:!!metadata.persistent,maxBytes,maxProjects,warning:metadata.persistent?null:'Task pause points survive only this page session. Exported projects do not include them.',fallbackReason});
  const current=()=>projectContext(getContext());
  const expected=value=>{const wanted=value===undefined?current():projectContext(value);assertProjectContext(current(),wanted);return wanted;};
  const checkCurrent=wanted=>{alive();assertProjectContext(current(),wanted);};
  const keyFor=id=>PREFIX+projectContext({projectId:id,revision:0,epoch:0}).projectId;
  const storageError=error=>failure(error?.name==='QuotaExceededError'||error?.code==='STORAGE_QUOTA'?'CHECKPOINT_STORAGE_QUOTA':'CHECKPOINT_STORAGE_FAILED','Task checkpoint storage failed; the previous saved record was retained.');
  async function storage(operation){try{return await operation();}catch(error){if(error?.code==='STORAGE_CONFLICT')throw error;throw storageError(error);}}
  async function ensure(){
    alive();if(ready)return;
    if(!opening)opening=(async()=>{
      try{await metadata.read(CONTROL);ready=true;}
      catch(error){
        if(!allowFallback||!ownsMetadata||!metadata.persistent)throw storageError(error);
        try{metadata.close();}catch{}
        metadata=createMemoryProjectMetadata({name});fallbackReason='CHECKPOINT_STORAGE_UNAVAILABLE';ready=true;
      }
    })();
    try{await opening;alive();}finally{if(!ready)opening=null;}
  }
  function control(row){
    const value=row?.value||{count:0,bytes:0};
    if(!object(value)||!Number.isSafeInteger(value.count)||value.count<0||!Number.isSafeInteger(value.bytes)||value.bytes<0)fail('CHECKPOINT_STORAGE_CORRUPT','The task checkpoint inventory is invalid.');
    return value;
  }
  function readRecord(row){
    if(!row)return null;
    const value=jsonCopy(row.value,maxBytes+4096);
    if(!object(value)||Object.keys(value).some(key=>!recordFields.has(key))||value.kind!==TASK_CHECKPOINT_KIND||value.schemaVersion!==1||typeof value.serialized!=='string'||typeof value.savedAt!=='string'||!Number.isFinite(Date.parse(value.savedAt))||!Number.isSafeInteger(value.bytes)||value.bytes<1||value.bytes>maxBytes||encoder.encode(value.serialized).byteLength!==value.bytes)fail('CHECKPOINT_STORAGE_CORRUPT','The saved task pause point is invalid.');
    let checkpoint;try{checkpoint=JSON.parse(value.serialized);}catch{fail('CHECKPOINT_STORAGE_CORRUPT','The saved task pause point cannot be parsed.');}
    checkpoint=validateSettledTaskCheckpoint(checkpoint,{context:value.context,maxBytes});
    if(row.key!==keyFor(value.context.projectId)||value.taskId!==checkpoint.config.taskId)fail('CHECKPOINT_STORAGE_CORRUPT','The saved task identity is inconsistent.');
    return {value,checkpoint};
  }
  async function readPair(key){
    const inventory=await storage(()=>metadata.read(CONTROL)),row=await storage(()=>metadata.read(key));
    const confirmed=await storage(()=>metadata.read(CONTROL));
    if(version(inventory)!==version(confirmed))throw failure('STORAGE_CONFLICT','The task checkpoint inventory changed.');
    return {inventory,row};
  }
  const describe=(value,wanted)=>({kind:TASK_CHECKPOINT_KIND,checkpointKind:'agent-task',guestSnapshot:false,context:clone(value.context),taskId:value.taskId,savedAt:value.savedAt,bytes:value.bytes,resumable:same(value.context,wanted),reason:same(value.context,wanted)?null:'STALE_CONTEXT',...info()});
  async function mutate(action){
    await ensure();
    for(let attempt=0;attempt<5;attempt++){
      alive();
      try{return await action();}
      catch(error){if(error?.code!=='STORAGE_CONFLICT')throw error;}
    }
    fail('CHECKPOINT_STORAGE_CONFLICT','The pause point changed in another tab. Refresh its status before retrying.');
  }
  const api={
    info,
    async save(input,{context}={}){
      alive();const wanted=expected(context),checkpoint=validateSettledTaskCheckpoint(input,{context:wanted,maxBytes});
      const serialized=JSON.stringify(checkpoint),stamp=now();
      const savedAt=stamp instanceof Date?stamp.toISOString():stamp;
      if(typeof savedAt!=='string'||savedAt.length>64||!Number.isFinite(Date.parse(savedAt)))fail('INVALID_CHECKPOINT_TIME','The checkpoint timestamp is invalid.');
      const value={kind:TASK_CHECKPOINT_KIND,schemaVersion:1,context:wanted,taskId:checkpoint.config.taskId,savedAt,bytes:encoder.encode(serialized).byteLength,serialized};
      return mutate(async()=>{
        checkCurrent(wanted);const {inventory,row:previous}=await readPair(keyFor(wanted.projectId));checkCurrent(wanted);
        const before=control(inventory);if(previous)readRecord(previous);
        const count=before.count+(previous?0:1),bytes=before.bytes-(previous?.value.bytes||0)+value.bytes;
        if(count>maxProjects||bytes>maxBytes*maxProjects)fail('CHECKPOINT_STORAGE_QUOTA','The pause-point budget is full. Existing pause points were preserved.');
        if(count<1||bytes<value.bytes)fail('CHECKPOINT_STORAGE_CORRUPT','The task checkpoint inventory is inconsistent.');
        await storage(()=>metadata.batch([{key:keyFor(wanted.projectId),expectedVersion:version(previous),value},{key:CONTROL,expectedVersion:version(inventory),value:{count,bytes}}]));
        checkCurrent(wanted);return describe(value,wanted);
      });
    },
    async peek(context){
      alive();const wanted=expected(context);await ensure();
      const found=readRecord(await storage(()=>metadata.read(keyFor(wanted.projectId))));checkCurrent(wanted);
      if(!found)return null;
      const status=describe(found.value,wanted),{lastTokenPause,pending,config}=found.checkpoint;
      // A manual pause always has a pending request. Never show the previous
      // budget message on a later manual pause or after a project change.
      if(status.resumable&&lastTokenPause&&pending===null){
        const {total,turn,nextTool}=lastTokenPause;
        const {input_tokens,output_tokens,incomplete_tokens}=found.checkpoint.run.usage;
        status.tokenPause={turn,maxTurns:config.maxTurns,interval:config.pauseEveryTokens,nextTool,
          usage:{totalTokens:total,inputTokens:input_tokens??null,outputTokens:output_tokens??null,partial:!!incomplete_tokens}};
      }
      return status;
    },
    async take(context,{taskId}={}){
      alive();const wanted=expected(context);
      if(taskId!==undefined&&(typeof taskId!=='string'||!taskId||taskId.length>128))fail('INVALID_TASK_CHECKPOINT','The task identity is invalid.');
      return mutate(async()=>{
        checkCurrent(wanted);const {inventory,row}=await readPair(keyFor(wanted.projectId));checkCurrent(wanted);
        const found=readRecord(row);if(!found)return null;
        if(taskId!==undefined&&found.value.taskId!==taskId)fail('CHECKPOINT_SUPERSEDED','A newer task replaced the displayed pause point. Refresh its status.');
        assertProjectContext(wanted,found.value.context);
        const before=control(inventory),count=before.count-1,bytes=before.bytes-found.value.bytes;
        if(count<0||bytes<0)fail('CHECKPOINT_STORAGE_CORRUPT','The task checkpoint inventory is inconsistent.');
        await storage(()=>metadata.batch([{key:row.key,expectedVersion:row.version,delete:true},{key:CONTROL,expectedVersion:version(inventory),value:{count,bytes}}]));
        checkCurrent(wanted);return {...describe(found.value,wanted),checkpoint:found.checkpoint};
      });
    },
    async clear(projectId=current().projectId,{taskId}={}){
      alive();const key=keyFor(projectId);
      if(taskId!==undefined&&(typeof taskId!=='string'||!taskId||taskId.length>128))fail('INVALID_TASK_CHECKPOINT','The task identity is invalid.');
      return mutate(async()=>{
        const {inventory,row}=await readPair(key);if(!row||taskId!==undefined&&row.value.taskId!==taskId)return false;
        const before=control(inventory),count=before.count-1,bytes=before.bytes-row.value.bytes;
        if(count<0||!Number.isSafeInteger(bytes)||bytes<0)fail('CHECKPOINT_STORAGE_CORRUPT','The task checkpoint inventory is inconsistent.');
        await storage(()=>metadata.batch([{key,expectedVersion:row.version,delete:true},{key:CONTROL,expectedVersion:version(inventory),value:{count,bytes}}]));return true;
      });
    },
    close(){if(closed)return;closed=true;if(ownsMetadata)metadata.close();},
  };
  api.load=context=>api.peek(context);
  return api;
}

// Stop can arrive during the metadata transaction, after the UI has already
// left the model request. Retract only this task, even if another project or a
// newer pause is active by the time storage settles.
export async function saveTaskPause(store,checkpoint,operation){
  if(operation.cancelled)return null;
  const {context,taskId}=checkpoint.config;
  try{
    const receipt=await store.save(checkpoint);
    return operation.cancelled?null:receipt;
  }finally{
    if(operation.cancelled&&context?.projectId&&taskId)
      await store.clear(context.projectId,{taskId});
  }
}

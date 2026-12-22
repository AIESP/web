import {firmwareDependency} from '../commands.js';
import {createCoreClient} from './core-client.js';
import {normalizeControllerContext,scopeControllerCall,controllerScopeInstructions} from './controller-scope.js';
import {createToolDiscovery,taskFocus,requestsSketchStl} from './tool-discovery.js';
import {taskInstructions} from './task-instructions.js';
import {safeDiagnostic} from './request-diagnostic.js';
import {hasPartRead} from './model-steps.js';
import {createPartReview,partAdvice} from './part-review.js';
const errorFor=code=>Object.assign(new Error(code),{code});
const errorCode=(error,fallback='AGENT_FAILED')=>{const value=typeof error==='string'?error:error?.code;return typeof value==='string'&&/^[A-Z][A-Z0-9_]{1,95}$/.test(value)?value:fallback;};
const copy=value=>structuredClone(value);
// Do not spend the entire run repeating a failed read against an unchanged
// setup. Camera state may legitimately change, so allow a second observation,
// a changed argument, or any intervening successful operation.
const captureTools=new Set(['run_capture','workbench_capture','playground_capture']);
function parseArguments(args){
  if(typeof args==='string')try{return JSON.parse(args);}catch{return null;}
  return args;
}
// For a filtered search, keep every result on the requested page. The
// unrelated area directory is available on an unfiltered call. The public
// API and tool log retain the complete receipt, including standards.
export function courseSearchPage(call,result){
  if(call.name!=='playground_course'||!result?.ok)return result;
  const {query,category,zoneId}=call.arguments??{},v=result.value;
  if(!(typeof query==='string'&&query.trim()||category||zoneId)||!Array.isArray(v?.scenarios)||!v.scenarios.length||
      !Array.isArray(v.zones)||!Array.isArray(v.groups))return result;
  const {groups,zones,standards,...page}=v;
  return {...result,value:{...page,
    groups:groups.filter(g=>v.scenarios.some(s=>s.category===g.id)),
    zones:zones.filter(z=>v.scenarios.some(s=>s.zoneId===z.id)),
    directoryHint:'This page only. Omit search filters for all groups, zones and standards.'}};
}
function repeatKey(call,context){
  if(!captureTools.has(call?.name)&&call?.name!=='run_start')return null;
  const args=call.arguments;
  return JSON.stringify([context.projectId,context.revision,context.epoch,call.name,args?.controllerId,args?.cameraId]);
}
// Only these tools can continue across a live model-only transaction.
// Check the entire batch before the first call, including prior observations.
// An unknown tool, a geometry read or any runtime action closes this path.
const conflicts=new Set(['STALE_CONTEXT','STALE_TARGET_CONTEXT','SOURCE_DRAFT','FILE_CONFLICT']);
function trackDependencies(task,calls){
  for(const call of calls){
    const dependency=firmwareDependency(call?.name);
    if(dependency==='source')task.sawSource=true;
    else if(!dependency&&call?.name!==task.discovery?.searchName)task.sourceOnly=false;
  }
}
export async function createAgentSession({registry,getContext,getControllerContext,changeSince,hasSourceDraft,provider,toolDiscovery=false,onEvent=()=>{},wasmBytes,worker}={}){
  if(typeof registry?.list!=='function'||typeof registry?.execute!=='function'||typeof getContext!=='function'||typeof provider?.complete!=='function'||typeof toolDiscovery!=='boolean')throw errorFor('INVALID_AGENT_HOST');
  const core=await createCoreClient({wasmBytes,worker});
  const emptyState=()=>({status:'idle',phase:'idle',output:'',usage:null,context:copy(getContext()),controllerContext:null});
  let state=emptyState();
  let disposed=false;let active=null;let lastCheckpoint=null;let taskCounter=0;let started=false;
  const redact=value=>provider.redact?provider.redact(value):value;
  // Optional UI correlation stays out of prompts, tool inputs and checkpoints.
  const emit=event=>{try{
    const message=redact(event);
    onEvent(active?.eventScope===undefined?message:{...message,eventScope:active.eventScope});
  }catch{}};
  const setState=next=>{state={...state,...redact(next)};emit({type:'state',state:copy(state)});};
  async function snapshot(){
    const saved=await core.snapshot();
    if(active?.controllerContextProvided)saved.config.controllerContext=copy(active.controllerContext);
    if(active?.discovery)saved.config.toolDiscovery=active.discovery.snapshot();
    if(saved.status==='paused'&&active?.failedRead)saved.config.failedRead=copy(active.failedRead);
    if(saved.status==='paused'&&active?.retryRevision)saved.config.retryRevision=true;
    lastCheckpoint=redact(saved);return lastCheckpoint;
  }
  async function dispatch(event){
    const envelope=await core.dispatch(redact(event));
    if(!envelope.ok)throw errorFor(envelope.error?.code||'AGENT_CORE_FAILED');
    const status=envelope.status==='running'&&active?.pauseRequested?'pausing':envelope.status;
    setState({status,context:envelope.context,usage:envelope.usage});
    if(event.type==='model_result'||event.type==='resume'&&envelope.effect.type==='tool')emit({type:'usage',usage:envelope.usage,turn:envelope.turn,maxTurns:envelope.maxTurns,received:true});
    await snapshot();return envelope.effect;
  }
  function checkSource(task){
    if(task.sawSource&&hasSourceDraft?.())throw errorFor('SOURCE_DRAFT');
  }
  function independent(task,context){
    return task.sourceOnly&&task.sawSource&&changeSince?.(context)==='models';
  }
  // Host-only event. No new provider request, action replay or stale restore.
  // Both the Rust core and command registry still check the live context.
  async function followModels(task,effect){
    checkSource(task);
    if(!independent(task,effect.context))return;
    const currentContext=copy(getContext());
    await dispatch({type:'model_revision',context:effect.context,currentContext,requestId:effect.requestId});
    effect.context=currentContext;
    if(effect.type==='model'&&task.retrying)task.retryRevision=true;
    if(!task.notified){emit({type:'model_revision',context:currentContext});task.notified=true;}
    checkSource(task);
  }
  async function cancelled(){
    if(started)await dispatch({type:'cancel',reason:'cancelled'});
    setState({status:'cancelled',phase:'idle'});
    return {...copy(state),checkpoint:lastCheckpoint};
  }
  async function paused(task,effect){
    // A budget pause has already settled in Rust before its next effect.
    if(!effect)await dispatch({type:'pause',context:copy(getContext())});
    setState({status:'paused',phase:'idle'});
    const checkpoint=copy(lastCheckpoint);
    const pause=effect?.reason?{reason:effect.reason,interval:effect.interval,nextTool:effect.nextTool}:{};
    emit({type:'paused',checkpoint,context:copy(state.context),interruptedModel:task.interruptedModel,...pause});
    return {...copy(state),checkpoint,...pause};
  }
  function finish(effect){
    setState({status:'completed',phase:'idle',output:effect.output,usage:effect.usage});
    emit({type:'complete',output:effect.output,usage:effect.usage,toolReceipts:effect.toolReceipts});
    return {...copy(state),toolReceipts:effect.toolReceipts,checkpoint:lastCheckpoint};
  }
  async function drive(effect,task){
    while(!disposed&&active===task){
      if(task.cancelController.signal.aborted||task.stoppingLap)return cancelled();
      if(effect.type==='complete'){
        checkSource(task);
        const current=getContext();
        if(['projectId','epoch','revision'].some(key=>state.context[key]!==current[key])&&!independent(task,state.context))throw errorFor('STALE_CONTEXT');
        return finish(effect);
      }
      if(effect.type==='paused')return paused(task,effect);
      if(task.pauseRequested&&(effect.type!=='error'||effect.retryable))return paused(task);
      if(effect.type==='error'){
        setState({status:effect.retryable?'waiting_retry':'failed',phase:'idle'});
        const error={code:effect.code};
        if(task.diagnostic&&task.diagnostic.code===effect.code)error.diagnostic=task.diagnostic.value;
        emit({type:'error',...error,retryable:!!effect.retryable});
        return {...copy(state),error,checkpoint:lastCheckpoint};
      }
      if(effect.type==='model'){
        const model=effect;
        const operation=new AbortController();task.operation=operation;task.phase='model';
        task.modelRequestId=model.requestId;
        const abort=()=>operation.abort();task.cancelController.signal.addEventListener('abort',abort,{once:true});
        const canEmit=()=>!disposed&&active===task&&!task.pauseRequested&&!operation.signal.aborted;
        let phase;
        let emittedText=false,request;
        function modelActivity({phase:next}){
          if(!canEmit()||next===phase||!['waiting','thinking','responding'].includes(next))return;
          phase=next;
          emit({type:'model_activity',phase,turn:model.turn,requestId:model.requestId,at:Date.now()});
        }
        setState({phase:'model'});emit({type:'usage',usage:model.usage,turn:model.turn,maxTurns:model.maxTurns,finalTurn:model.finalTurn});
        try{
          modelActivity({phase:'waiting'});
          request=task.discovery?task.discovery.providerRequest(model):model;
          if(task.correction?.requestId===model.requestId){
            const hint='The last response had malformed JSON arguments for '+task.correction.name+
              '. That entire response was discarded without running any tool. Use the receipts already in history. Send one fresh structured call with a single valid JSON object matching the advertised schema, or explain why you cannot proceed. Do not repeat completed edits.';
            request={...request,messages:request.messages.map((item,index)=>index===0&&item.role==='system'?{...item,content:item.content+'\n'+hint}:item)};
          }
          if(task.discovery){
            request=partAdvice(request,task.parts);
            // Count the real shortlist (including a correction hint), not
            // the untransmitted local directory. Never truncate a receipt.
            if(new TextEncoder().encode(JSON.stringify(request)).byteLength>task.maxContextBytes)throw errorFor('CONTEXT_BUDGET');
          }
          if(task.discovery)emit({type:'tool_discovery',turn:model.turn,searchName:task.discovery.searchName,...task.discovery.stats(),providerTools:request.tools.length,at:Date.now()});
          // A read issued in the same response as a write was never seen by
          // the model. Only a later model turn may rely on the read receipt.
          for(const [path,content] of task.pendingReads)task.reads.set(path,content);
          task.pendingReads.clear();
          // Measure the actual provider call, including transport and streaming,
          // not a retry delay, validation, UI time or an earlier tool.
          const started=performance.now();
          let response;
          try{
            response=await provider.complete(request,{
              signal:operation.signal,
              onActivity:modelActivity,
              onText(text){
                if(!canEmit()||!text)return;
                emittedText=true;
                emit({type:'text',text,turn:model.turn,requestId:model.requestId});
              },
            });
          }finally{
            if(!disposed)emit({type:'model_timing',turn:model.turn,elapsedMs:Math.round(performance.now()-started)});
          }
          if(task.cancelController.signal.aborted||task.pauseRequested)continue;
          if(!model.finalTurn&&task.failedRead?.count>=2&&response.toolCalls?.length===1){
            const next=scopeControllerCall({...response.toolCalls[0],arguments:parseArguments(response.toolCalls[0].arguments)},task.controllerContext,registry.list());
            if(repeatKey(next,model.context)===task.failedRead.key)
              throw errorFor(next.name==='run_start'?'REPEATED_START_FAILURE':'REPEATED_CAPTURE_FAILURE');
          }
          if(Array.isArray(response.toolCalls))trackDependencies(task,response.toolCalls);
          // A retried model request has not observed a concurrent model edit.
          if(task.retryRevision&&response.toolCalls?.some(call=>!firmwareDependency(call.name)&&call.name!==task.discovery?.searchName))throw errorFor('STALE_CONTEXT');
          task.retryRevision=false;task.retrying=false;
          await followModels(task,model);
          effect=await dispatch({type:'model_result',context:copy(getContext()),requestId:model.requestId,response:redact(response)});
        }catch(error){
          if(task.cancelController.signal.aborted||task.pauseRequested)continue;
          const code=errorCode(error,'MODEL_FAILED');
          // A fixed vocabulary of HTTP hints stays on this JS turn only.
          // No provider response, request value or hint goes into checkpoints.
          const value=/^MODEL_(?:IMAGE_)?HTTP_(400|422)$/.test(code)&&safeDiagnostic(error?.diagnostic);
          task.diagnostic=value?{code,value}:null;
          // One correction per task, only for pre-dispatch argument failures.
          // Keep the core's existing retry, context, cancellation and pause checks.
          const correct=code==='INVALID_TOOL_CALL'&&!task.correction&&!model.finalTurn&&
            request?.tools.some(tool=>tool.name===error?.invalidArgumentsFor);
          if(correct)task.correction={requestId:model.requestId,name:error.invalidArgumentsFor};
          const malformed=code==='MODEL_TOOL_FORMAT'||code==='INVALID_TOOL_CALL';
          if(malformed&&emittedText)emit({type:'text_reset',reason:'invalid_tool_format',requestId:model.requestId});
          if(conflicts.has(code)&&emittedText)emit({type:'text_reset',reason:'context_changed',requestId:model.requestId});
          if(conflicts.has(code)||['STALE_REQUEST','TERMINAL_TASK','TASK_PAUSED'].includes(code))throw error;
          task.retrying=true;
          // Reconcile only known geometry-only revisions, just as on success.
          // Never replay the preceding tool, even if its receipt was a write.
          await followModels(task,model);
          effect=await dispatch({type:'failure',context:copy(getContext()),requestId:model.requestId,code,retryable:!!(correct||error?.retryable)});
          if(effect.retryable){
            if(emittedText&&!malformed)emit({type:'text_reset',reason:'retrying_model_request',requestId:model.requestId});
            emit({type:'error',code:effect.code,retryable:true,turn:model.turn,requestId:model.requestId,at:Date.now()});
            task.phase='retry';setState({phase:'retry'});
            await new Promise(resolve=>setTimeout(resolve,250));
            if(task.pauseRequested||task.cancelController.signal.aborted)continue;
            await followModels(task,model);
            effect=await dispatch({type:'retry',context:copy(getContext())});
          }
        }finally{task.cancelController.signal.removeEventListener('abort',abort);task.operation=null;task.modelRequestId=null;task.phase='ready';}
      }else if(effect.type==='tool'){
        task.phase='tool';setState({phase:'tool'});
        let call=scopeControllerCall(effect.call,task.controllerContext,registry.list());
        const route=task.route;
        // Scope an omitted read argument to the explicit hairpin request,
        // including it in the visible log. Never infer a drive argument.
        if(call.name==='playground_lap_status'&&route.routeId==='hairpin-turn'&&call.arguments?.scenarioId===undefined){
          call={...call,arguments:{...call.arguments,scenarioId:route.routeId}};
        }
        trackDependencies(task,[call]);
        await followModels(task,effect);
        task.discovery?.include(call.name);
        emit({type:'tool_start',requestId:effect.requestId,call:copy(call),context:copy(effect.context),controllerContext:copy(task.controllerContext),at:Date.now()});
        // A pause requested before acceptance need not start a new side effect.
        if(task.pauseRequested)continue;
        await dispatch({type:'tool_started',context:copy(getContext()),requestId:effect.requestId});
        await followModels(task,effect);
        const operation=new AbortController();task.operation=operation;
        // A tool-shaped response is not permission to drive another route
        // or replay a long-running action, including after a pause/resume.
        const drive=call.name==='playground_lap_run';
        const denyDrive=drive&&(!route.driveRequested||task.drove||
          call.arguments?.scenarioId!==route.routeId);
        if(drive&&!denyDrive){
          task.drove=true;
          task.lapRequest={id:effect.requestId,projectId:effect.context.projectId};
        }
        const abort=()=>operation.abort();task.cancelController.signal.addEventListener('abort',abort,{once:true});
        if(task.cancelController.signal.aborted)operation.abort();
        let result;
        try{
          if(route.setupOnly&&call.name==='playground_configure'&&
              (call.arguments?.id!=='ground'||call.arguments?.scenarioId!==route.routeId)){
            result={name:call.name,requestId:effect.requestId,ok:false,stage:'rejected',context:copy(effect.context),
              error:{code:'WRONG_START_AREA',message:'No change made. Set id="ground" and scenarioId="'+route.routeId+'".'}};
          }else if(denyDrive){
            const message=task.drove?'This task already attempted a drive. Use its receipt. Do not retry.':
              !route.driveRequested?'This request does not authorize a drive. Do not start the vehicle.':
              'Wrong route. No drive started. The requested scenarioId is '+route.routeId+'.';
            result={name:call.name,requestId:effect.requestId,ok:false,stage:'rejected',context:copy(effect.context),
              error:{code:'DRIVE_NOT_REQUESTED',message}};
          }else if(task.discovery&&call.name===task.discovery.searchName){
            const current=copy(getContext());
            if(['projectId','revision','epoch'].some(key=>current[key]!==effect.context[key]))throw errorFor('STALE_CONTEXT');
            try{result={name:call.name,requestId:effect.requestId,ok:true,stage:'executed',context:current,value:task.discovery.search(call.arguments)};}
            catch(error){result={name:call.name,requestId:effect.requestId,ok:false,stage:'rejected',context:current,error:{code:errorCode(error,'INVALID_ARGUMENTS'),message:String(error.message).slice(0,300)}};}
          } else result=await registry.execute(call.name,call.arguments,{context:effect.context,signal:operation.signal,requestId:effect.requestId,
            hasSourceDraft:task.sawSource?hasSourceDraft:undefined,sourceOnly:task.sawSource&&task.sourceOnly,
            readSource:path=>task.reads.get(path),newAssembly:task.parts?.creating===true,createdHere:task.parts?.createdHere,
            presentedPart:task.discovery?(id,partId)=>hasPartRead(lastCheckpoint,effect.requestId,id,partId):null});
        }
        catch{result={ok:false,context:effect.context,error:{code:'TOOL_FAILED'},stage:'accepted'};}
        finally{task.cancelController.signal.removeEventListener('abort',abort);task.operation=null;task.lapRequest=null;}
        // Keep only the target of a failed verification for resume/review.
        // An unrelated successful check cannot erase this failure.
        if(!result.ok&&['firmware_build','run_assert_serial'].includes(call.name)){
          const {controllerId='primary',port,includes,fromNow}=call.arguments??{};
          result={...result,attempt:call.name==='firmware_build'?{controllerId}:{controllerId,port,includes,fromNow}};
        }
        if(!result.ok&&['project_write_file','project_replace_text','project_apply_files'].includes(call.name)){
          const edits=call.name==='project_apply_files'?call.arguments?.changes:[call.arguments];
          if(Array.isArray(edits))result={...result,attempt:{paths:edits.slice(0,32).map(edit=>edit?.path).filter(path=>typeof path==='string')}};
        }
        if(!result.ok&&call.name==='run_start'&&['TOOL_FAILED','CONTROLLER_FIRMWARE_REQUIRED'].includes(result.error?.code)){
          task.discovery?.include('firmware_load');
          task.discovery?.include('run_read');
          result={...result,error:{...result.error,message:result.error.message+
            ' Check run_read. If configured, load the requested image with firmware_load (source "build" for the current build) before starting. Do not repeat run_start without a change.'}};
        }
        result=redact(result);
        if(result.ok){
          const value=result.value;
          if(call.name==='project_read_file'&&value?.startLine===1&&value.truncated===false&&typeof value.content==='string')task.pendingReads.set(value.path,value.content);
          if(result.stage==='applied'&&Array.isArray(value?.files)){
            for(const file of value.files){
              const previous=task.reads.get(file.path);
              task.reads.delete(file.path);
              task.pendingReads.delete(file.path);
              if(!file.readBack||file.path!==call.arguments.path)continue;
              // Retain only text already visible to this model. A patch on a
              // partial read must never grant full overwrite authority.
              const {oldText,newText,content}=call.arguments;
              if(call.name==='project_write_file')task.pendingReads.set(file.path,content);
              if(call.name==='project_replace_text'&&typeof previous==='string'&&previous.includes(oldText))
                task.pendingReads.set(file.path,previous.replace(oldText,()=>newText));
            }
          }
        }
        task.parts?.record(result);
        emit({type:'tool_result',requestId:effect.requestId,result,at:Date.now()});
        if(!result.ok&&conflicts.has(result.error?.code))throw errorFor(result.error.code);
        if(independent(task,effect.context)){
          await followModels(task,effect);
          result.context=copy(effect.context);
        }
        const key=!result.ok&&(call.name!=='run_start'||['TOOL_FAILED','CONTROLLER_FIRMWARE_REQUIRED'].includes(result.error?.code))&&repeatKey(call,effect.context);
        const count=task.failedRead?.key===key&&task.failedRead?.code===result.error?.code?task.failedRead.count+1:1;
        task.failedRead=key?{key,code:result.error?.code,count}:null;
        if(task.discovery)result=courseSearchPage(call,result);
        // Settle the receipt before pausing, including its new revision.
        effect=await dispatch({type:'tool_result',context:result.context||effect.context,currentContext:copy(getContext()),requestId:effect.requestId,result});
        task.phase='ready';
      }else throw errorFor('INVALID_AGENT_EFFECT');
    }
    return {...copy(state),status:disposed?'disposed':'cancelled',checkpoint:lastCheckpoint};
  }
  async function taskFrom(first){
    if(disposed)throw errorFor('AGENT_DISPOSED');if(active)throw errorFor('AGENT_BUSY');
    const task={cancelController:new AbortController(),operation:null,phase:'starting',pauseRequested:false,interruptedModel:false,controllerContext:null,controllerContextProvided:false,discovery:null,sourceOnly:true,sawSource:false,reads:new Map(),pendingReads:new Map()};
    // Publish only this operation while WASM starts or validates a resume.
    // Either can fail without replacing the previous core snapshot.
    state={...emptyState(),status:'running',phase:'starting'};
    lastCheckpoint=null;started=false;
    task.done=new Promise(resolve=>task.settle=resolve);active=task;
    let outcome;
    try{outcome=await drive(await first(task),task);return outcome;}
    catch(error){
      if(disposed){outcome={...copy(state),status:'disposed'};return outcome;}
      if(task.cancelController.signal.aborted){outcome=await cancelled();return outcome;}
      const code=errorCode(error),kind=conflicts.has(code)?changeSince?.(state.context):null;
      setState({status:'failed',phase:'idle'});emit({type:'error',code,retryable:false});
      outcome={...copy(state),error:kind?{code,kind}:{code},checkpoint:lastCheckpoint};return outcome;
    }finally{if(active===task)active=null;task.settle(outcome);}
  }
  async function suspend(){
    if(disposed)throw errorFor('AGENT_DISPOSED');
    const task=active;
    if(!task){if(state.status==='paused')return copy(lastCheckpoint);throw errorFor('AGENT_NOT_RUNNING');}
    if(!task.pauseRequested){
      task.pauseRequested=true;setState({status:'pausing'});
      if(task.phase==='model'){
        task.interruptedModel=true;task.operation?.abort();
        emit({type:'text_reset',reason:'suspended_model_request',requestId:task.modelRequestId});
      }
    }
    const outcome=await task.done;
    if(outcome?.status!=='paused'&&outcome?.status!=='completed')throw errorFor(outcome?.error?.code||'SUSPEND_NOT_AVAILABLE');
    return copy(outcome.checkpoint);
  }
  return {
    get state(){return disposed||state.context?.projectId===getContext().projectId?copy(state):emptyState();},
    run(prompt,options={}){
      return taskFrom(async task=>{
        task.eventScope=options.eventScope;
        const context=copy(getContext());
        task.controllerContextProvided=Object.hasOwn(options,'controllerContext')||typeof getControllerContext==='function';
        task.controllerContext=normalizeControllerContext(Object.hasOwn(options,'controllerContext')?options.controllerContext:getControllerContext?.());
        const discover=options.toolDiscovery??toolDiscovery;
        if(typeof discover!=='boolean')throw errorFor('INVALID_TOOL_DISCOVERY');
        // Keep the public registry intact. A web session can have a working
        // LLM relay but no compiler. Do not advertise a build it cannot run.
        const text=String(prompt);
        task.route=taskFocus(text);
        const focus=task.route,inspection=focus.setupOnly||discover&&(focus.readOnly||focus.ready&&!focus.source);
        // Remove unrequested downloads from the full list, including tool search.
        const stl=!inspection&&(!discover||!focus.source&&requestsSketchStl(text));
        // An explicit stand-alone “只读” also limits the Rust allowlist.
        // Tool search and a resumed checkpoint must not restore a write.
        // A request to place the start may configure that pad only. Keep
        // all other writes (including run_start) out of search and resume.
        const registered=registry.list().filter(t=>t.name==='model_part_stl'?stl:!inspection||
          (focus.setupOnly&&t.name==='playground_configure')||(!t.mutates&&
          !['project_save','project_download_zip','project_export_manual'].includes(t.name)));
        const noBuilder=discover&&registered.some(t=>t.name==='firmware_build')&&registry.available?.('firmware_build')===false;
        const definitions=registered.filter(t=>!noBuilder||t.name!=='firmware_build')
          .map(({name,description,inputSchema,mutates})=>({name,description:description||'',inputSchema,mutates:!!mutates}));
        task.discovery=discover?createToolDiscovery(definitions,{prompt:text}):null;
        task.parts=discover?createPartReview(text,task.controllerContext):null;
        task.maxContextBytes=options.maxContextBytes??131072;
        const system=taskInstructions(text,task.discovery,!noBuilder,options.system)+controllerScopeInstructions(task.controllerContext);
        const taskId=`agent-${globalThis.crypto?.randomUUID?.()||`${Date.now().toString(36)}-${++taskCounter}`}`;
        const config={taskId,context,prompt:text,system,...(discover?{hostToolSelection:true}:{}),tools:task.discovery?task.discovery.fullTools():definitions,maxTurns:options.maxTurns??12,maxContextBytes:task.maxContextBytes,maxTotalTokens:options.maxTotalTokens,pauseEveryTokens:options.pauseEveryTokens,maxOutputTokens:options.maxOutputTokens??4096};
        await core.start(redact(config));started=true;setState({status:'running',phase:'starting',output:'',usage:null,context,controllerContext:copy(task.controllerContext)});return dispatch({type:'next',context});
      });
    },
    suspend,pause:suspend,
    async cancel(reason='cancelled'){
      if(active){
        const task=active,lap=task.lapRequest;
        if(task.stoppingLap)return task.stoppingLap;
        if(lap&&lap.projectId===getContext().projectId&&['user','cancelled','controller-changed','project-changed'].includes(reason)){
          // Aborting the command immediately would also cancel the transaction
          // needed to brake a paused vehicle. Keep it alive just for the stop
          // and never issue another model turn while waiting for its receipt.
          task.stoppingLap=(async()=>{
            try{
              const result=await registry.execute('playground_lap_stop',{scope:'lap',runRequestId:lap.id},{context:copy(getContext())});
              if(result.ok&&result.value?.requested)return;
            }catch{/* Fall back to cancellation if the run has not started. */}
            task.cancelController.abort();task.operation?.abort();
          })();
          return task.stoppingLap;
        }
        task.cancelController.abort();task.operation?.abort();
      }
      else{if(started){await dispatch({type:'cancel',reason:String(reason).slice(0,256)});}setState({status:'cancelled',phase:'idle'});}
    },
    async checkpoint(){return lastCheckpoint&&lastCheckpoint.config?.context?.projectId===getContext().projectId?copy(lastCheckpoint):null;},
    resume(saved=lastCheckpoint,options={}){return taskFrom(async task=>{
      task.eventScope=options.eventScope;
      if(!saved)throw errorFor('AGENT_NO_CHECKPOINT');
      const coreSaved=copy(saved);
      // An interrupted batch can include tools that do not yet have receipts.
      // Remain strict on restored tasks, even when a new edit is model-only.
      task.sourceOnly=false;
      task.route=taskFocus(coreSaved.config?.prompt??'');
      task.drove=(saved.toolReceipts||[]).some(({result})=>
        result?.name==='playground_lap_run'&&result.error?.code!=='DRIVE_NOT_REQUESTED');
      trackDependencies(task,(saved.toolReceipts||[]).map(item=>item.result));
      const captured=coreSaved.config&&Object.hasOwn(coreSaved.config,'controllerContext');
      task.controllerContextProvided=!!captured||typeof getControllerContext==='function';
      task.controllerContext=normalizeControllerContext(captured?coreSaved.config.controllerContext:getControllerContext?{id:'primary'}:null);
      if(coreSaved.config)delete coreSaved.config.controllerContext;
      if(coreSaved.config&&Object.hasOwn(coreSaved.config,'retryRevision')){
        if(coreSaved.config.retryRevision!==true)throw errorFor('INVALID_CHECKPOINT');
        task.retryRevision=true;
        delete coreSaved.config.retryRevision;
      }
      if(coreSaved.config&&Object.hasOwn(coreSaved.config,'failedRead')){
        // A pause between two failed captures must not buy another retry.
        const {key,code,count}=coreSaved.config.failedRead??{};
        if(typeof key!=='string'||!Number.isSafeInteger(count)||count<1||
          (code!==undefined&&typeof code!=='string'))throw errorFor('INVALID_CHECKPOINT');
        task.failedRead={key,code,count};
        delete coreSaved.config.failedRead;
      }
      if(coreSaved.config&&Object.hasOwn(coreSaved.config,'toolDiscovery')){
        const savedDiscovery=coreSaved.config.toolDiscovery;
        const definitions=coreSaved.config.tools;
        if(!Array.isArray(definitions)||definitions.filter(tool=>tool.name===savedDiscovery?.searchName).length!==1||registry.list().some(tool=>tool.name===savedDiscovery?.searchName))throw errorFor('INVALID_TOOL_DISCOVERY');
        task.discovery=createToolDiscovery(definitions.filter(tool=>tool.name!==savedDiscovery.searchName),{saved:savedDiscovery});
        task.maxContextBytes=coreSaved.config.maxContextBytes;
        task.parts=createPartReview(coreSaved.config.prompt,task.controllerContext);
        for(const step of coreSaved.toolReceipts||[])task.parts?.record(step.result);
        delete coreSaved.config.toolDiscovery;
      }
      if(coreSaved.config?.hostToolSelection&&!task.discovery)throw errorFor('INVALID_TOOL_DISCOVERY');
      await core.restore(redact(coreSaved),copy(getContext()));started=true;
      setState({status:'running',phase:'starting',output:'',context:copy(getContext()),controllerContext:copy(task.controllerContext)});
      return dispatch({type:'resume',context:copy(getContext())});
    });},
    dispose(){if(disposed)return;disposed=true;active?.cancelController.abort();active?.operation?.abort();core.dispose();setState({status:'disposed',phase:'idle'});},
  };
}

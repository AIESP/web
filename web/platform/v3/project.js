import {validateProjectModels} from './models/parametric-model.js';
import {validateImportedMeshModel,IMPORTED_MESH_KIND,MODEL_MESH_MIME,MODEL_MESH_RESOURCE_TYPE,MODEL_MESH_SOURCE_RESOURCE_TYPE,MAX_GLB_BYTES} from './models/imported-mesh-schema.js';
import {validateProjectControllers,reconcileProjectControllers,advanceProjectTargetGeneration,beginProjectTargetEpoch,applyProjectTargetChanges,resolveProjectTarget,projectTargetContext} from './project-targets.js';
import {normalizePlayground} from './playground/presets.js';
import {validateModelProductBindingReferences} from './model-electronics.js';

// Portable project documents contain configuration/source, never a running CPU or BYOK credentials.
export const PROJECT_VERSION = 1;
export const PROJECT_KIND = 'aiesp-project';
export const PROJECT_LIMITS = Object.freeze({bytes:16*1024*1024,files:256,fileBytes:1024*1024,resources:2048,checkpoints:32});
const encoder = new TextEncoder();
const poison = new Set(['__proto__','prototype','constructor']);
const privateKeys = new Set(['apikey','token','bearertoken','accesstoken','refreshtoken','authorization','credentials','credential','password','secret','clientsecret','secretkey','llmkey','modelkey','providerkey','openaikey','anthropickey','flashimage','flashpages','sdimage','ramdump','cpustate']);
const privateField=key=>{const normalized=key.replace(/[-_.\s]/g,'').toLowerCase();return privateKeys.has(normalized)||normalized.endsWith('apikey');};
const fields = new Set(['kind','schemaVersion','projectId','name','revision','epoch','createdAt','updatedAt','scene','files','build','system','models','controllers','resources','workspace','checkpoints']);
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/;
export const isProjectId = value => typeof value==='string' && idPattern.test(value);
const hashPattern = /^[a-f0-9]{64}$/;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clone = value => structuredClone(value);
const projectErrors = new WeakSet();
export const projectError = (code,message) => {const error=Object.assign(new Error(message),{code});projectErrors.add(error);return error;};
export const isProjectError = error => error instanceof Error&&projectErrors.has(error);
const fail = (code,message) => {throw projectError(code,message);};

export function assertSafeJson(value,{maxBytes=PROJECT_LIMITS.bytes,rejectSecrets=true}={}) {
  const seen=new Set(); let nodes=0;
  function check(item,depth) {
    if(++nodes>150000||depth>40)fail('PROJECT_LIMIT','Project JSON is too deeply nested or contains too many values.');
    if(item===null||typeof item==='string'||typeof item==='boolean'||(typeof item==='number'&&Number.isFinite(item)))return;
    if(typeof item!=='object'||seen.has(item))fail('INVALID_JSON','Only finite, acyclic JSON values are accepted.');
    if(!Array.isArray(item)&&![Object.prototype,null].includes(Object.getPrototypeOf(item)))fail('INVALID_JSON','Only plain JSON objects are accepted.');
    if(Object.getOwnPropertySymbols(item).length)fail('INVALID_JSON','Symbol properties are not part of a project document.');
    seen.add(item);
    for(const [key,descriptor] of Object.entries(Object.getOwnPropertyDescriptors(item))) {
      if(!descriptor.enumerable)continue;
      if(!Object.hasOwn(descriptor,'value'))fail('INVALID_JSON','Accessor properties are not accepted.');
      if(poison.has(key))fail('UNSAFE_KEY','Unsafe JSON property.');
      if(rejectSecrets&&privateField(key))fail('FORBIDDEN_DATA','Credentials and private device snapshots are not project fields.');
      if(rejectSecrets&&typeof descriptor.value==='string'&&/(?:url|endpoint|source)$/i.test(key)) {
        let url;try{url=new URL(descriptor.value,'https://aiesp.invalid/web/platform/');}catch{}
        if(url&&(url.username||url.password||[...url.searchParams.keys()].some(privateField)))fail('FORBIDDEN_DATA','Project metadata URLs cannot contain credentials.');
      }
      check(descriptor.value,depth+1);
    }
    seen.delete(item);
  }
  check(value,0);
  if(encoder.encode(JSON.stringify(value)).byteLength>maxBytes)fail('PROJECT_LIMIT','Project JSON exceeds its byte budget.');
  return value;
}

export function safeProjectPath(path) {
  if(typeof path!=='string'||path.length>240||path!==path.trim()||path.startsWith('/')||path.includes('\\')||/[\u0000-\u001f\u007f]/.test(path))fail('INVALID_FILE_PATH','Use a relative project file path.');
  const parts=path.split('/');
  if(parts.some(part=>!part||part==='.'||part==='..'||poison.has(part)||part.includes(':')||['.git','.ssh'].includes(part.toLowerCase())))fail('INVALID_FILE_PATH','Project paths cannot escape their source directory.');
  if(parts.some(part=>/^\.env(?:\.|$)/i.test(part)||/^(?:credentials|auth)\.json$/i.test(part)))fail('FORBIDDEN_DATA','Credential files require a separate private credential store.');
  return path;
}

function timestamp(now) {
  const value=typeof now==='function'?now():now;
  const result=value instanceof Date?value.toISOString():value||new Date().toISOString();
  if(typeof result!=='string'||!Number.isFinite(Date.parse(result)))fail('INVALID_PROJECT','Invalid project timestamp.');
  return new Date(result).toISOString();
}
function integer(value,label) {if(!Number.isSafeInteger(value)||value<0)fail('INVALID_PROJECT',`Invalid ${label}.`);}
function next(value) {integer(value,'revision');if(value===Number.MAX_SAFE_INTEGER)fail('REVISION_LIMIT','The project revision limit was reached.');return value+1;}
function sceneShape(scene) {
  if(scene===null)return;
  if(!record(scene)||scene.schemaVersion!=='1'||typeof scene.productId!=='string'||!idPattern.test(scene.productId))fail('INVALID_SCENE','A project scene must retain a scene v1 product identity.');
}

export function projectContext(project) {
  if(!record(project)||!isProjectId(project.projectId))fail('INVALID_CONTEXT','Invalid project identity.');
  integer(project.revision,'context revision'); integer(project.epoch,'context epoch');
  return {projectId:project.projectId,revision:project.revision,epoch:project.epoch};
}
export function assertProjectContext(current,expected,{allowRevisionAdvance=false,allowEpochAdvance=false}={}) {
  const actual=projectContext(current), wanted=projectContext(expected);
  if(actual.projectId!==wanted.projectId||(!allowEpochAdvance&&actual.epoch!==wanted.epoch)||actual.epoch<wanted.epoch||(!allowRevisionAdvance&&actual.revision!==wanted.revision)||actual.revision<wanted.revision)fail('STALE_CONTEXT','The project, revision or running session changed. Read the current state before retrying.');
  return actual;
}

export function validateProject(project,{validateScene,forbiddenValues=[]}={}) {
  assertSafeJson(project);
  if(!record(project)||project.kind!==PROJECT_KIND)fail('INVALID_PROJECT','This is not an AIESP project document.');
  if(project.schemaVersion!==PROJECT_VERSION)fail('UNSUPPORTED_PROJECT_VERSION','This project format is not supported; keep the original file.');
  if(Object.keys(project).some(key=>!fields.has(key)))fail('INVALID_PROJECT','Unknown project field.');
  projectContext(project);
  if(typeof project.name!=='string'||!project.name.trim()||project.name.length>160)fail('INVALID_PROJECT','Supply a project name of 1–160 characters.');
  if(typeof project.createdAt!=='string'||typeof project.updatedAt!=='string')fail('INVALID_PROJECT','Project timestamps must be explicit.');
  if(timestamp(project.createdAt)!==project.createdAt||timestamp(project.updatedAt)!==project.updatedAt)fail('INVALID_PROJECT','Use canonical UTC project timestamps.');
  sceneShape(project.scene);
  if(validateScene&&project.scene!==null) {
    const result=validateScene(clone(project.scene));
    if(result?.then||result===false||result?.valid===false)fail('INVALID_SCENE','The selected product does not accept this scene. Use a synchronous scene validator.');
  }
  if(!record(project.files)||Object.keys(project.files).length>PROJECT_LIMITS.files)fail('PROJECT_LIMIT','Invalid or excessive project source files.');
  for(const [path,content] of Object.entries(project.files)) {
    safeProjectPath(path);
    if(typeof content!=='string'||encoder.encode(content).byteLength>PROJECT_LIMITS.fileBytes)fail('PROJECT_LIMIT','A source file is invalid or exceeds its byte budget.');
  }
  for(const key of ['build','system','workspace'])if(!record(project[key]))fail('INVALID_PROJECT',`Invalid ${key} description.`);
  try { normalizePlayground(project.workspace.playground); }
  catch (error) { fail('INVALID_PLAYGROUND',error.message); }
  if(Object.hasOwn(project,'models')) {
    try {
      if(!Array.isArray(project.models)||project.models.length>24)fail('INVALID_PARAMETRIC_MODEL','A project can have up to 24 models.');
      validateProjectModels(project.models.filter(model=>model?.kind!==IMPORTED_MESH_KIND));
      const ids=new Set();for(const model of project.models){if(model?.kind===IMPORTED_MESH_KIND)validateImportedMeshModel(model);if(ids.has(model.id))fail('INVALID_PARAMETRIC_MODEL','Project model IDs must be unique across all model types.');ids.add(model.id);}
    }
    catch (error) { fail(error.code || 'INVALID_PARAMETRIC_MODEL',error.message); }
  }
  if(!Array.isArray(project.resources)||project.resources.length>PROJECT_LIMITS.resources)fail('PROJECT_LIMIT','Invalid project resource list.');
  const resourceIds=new Set();
  for(const resource of project.resources) {
    if(!record(resource)||!idPattern.test(resource.id||'')||resourceIds.has(resource.id)||!['local','remote'].includes(resource.storage))fail('INVALID_RESOURCE','Resources need unique IDs and an explicit storage type.');
    resourceIds.add(resource.id);
    if(resource.sha256!==undefined&&!hashPattern.test(resource.sha256))fail('INVALID_RESOURCE','Invalid resource content digest.');
    if(resource.storage==='local'&&!hashPattern.test(resource.sha256||''))fail('INVALID_RESOURCE','Local resources need a SHA-256 digest.');
    if(resource.storage==='remote') {
      if(typeof resource.url!=='string'||resource.url.length>4096)fail('INVALID_RESOURCE','Remote resources need an explicit source URL.');
      let url;try{url=new URL(resource.url,'https://aiesp.invalid/web/platform/');}catch{fail('INVALID_RESOURCE','Invalid resource URL.');}
      if(url.username||url.password||!(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))||[...url.searchParams.keys()].some(privateField))fail('FORBIDDEN_DATA','Resource URLs cannot contain credentials or unsafe protocols.');
    }
    if(resource.bytes!==undefined&&(!Number.isSafeInteger(resource.bytes)||resource.bytes<0))fail('INVALID_RESOURCE','Invalid resource size.');
  }
  for(const model of project.models??[])if(model.kind===IMPORTED_MESH_KIND) {
    const resource=project.resources.find(item=>item.id===model.assetId);
    if(!resource||resource.type!==MODEL_MESH_RESOURCE_TYPE||resource.storage!=='local'||resource.mime!==MODEL_MESH_MIME||!Number.isSafeInteger(resource.bytes)||resource.bytes<28||resource.bytes>MAX_GLB_BYTES)fail('INVALID_RESOURCE','An imported mesh must reference a bounded local GLB original asset.');
    let originalBytes=0;const originals=new Set();
    for(const file of model.source.original?.files??[]) {
      const input=project.resources.find(item=>item.id===file.assetId);
      if(!input||input.type!==MODEL_MESH_SOURCE_RESOURCE_TYPE||input.storage!=='local'||!['model/gltf-binary','model/gltf+json','model/stl','text/plain','application/octet-stream'].includes(input.mime)||!Number.isSafeInteger(input.bytes)||input.bytes<1||input.bytes>MAX_GLB_BYTES)fail('INVALID_RESOURCE','Original mesh inputs must reference bounded local source resources.');
      if(!originals.has(input.sha256)){originals.add(input.sha256);originalBytes+=input.bytes;}
    }
    if(originalBytes>MAX_GLB_BYTES)fail('INVALID_RESOURCE','Original mesh inputs exceed the 64 MiB source budget.');
  }
  if(!Array.isArray(project.checkpoints)||project.checkpoints.length>PROJECT_LIMITS.checkpoints)fail('PROJECT_LIMIT','Invalid or excessive task checkpoints.');
  const checkpointIds=new Set();
  for(const checkpoint of project.checkpoints) {
    if(!record(checkpoint)||!idPattern.test(checkpoint.taskId||'')||checkpointIds.has(checkpoint.taskId)||checkpoint.projectId!==project.projectId)fail('INVALID_CHECKPOINT','Task checkpoints must belong to this project.');
    checkpointIds.add(checkpoint.taskId); integer(checkpoint.revision,'checkpoint revision');integer(checkpoint.epoch,'checkpoint epoch');
    if(checkpoint.revision>project.revision||checkpoint.epoch>project.epoch)fail('INVALID_CHECKPOINT','A task checkpoint cannot refer to a future revision or session.');
    assertSafeJson(checkpoint,{maxBytes:256*1024});
  }
  validateProjectControllers(project,{validateScene});
  try { validateModelProductBindingReferences(project); }
  catch(error) { fail(error.code || 'INVALID_IMPORTED_MESH',error.message); }
  for(const value of forbiddenValues)if(typeof value==='string'&&value.length>=8&&JSON.stringify(project).includes(value))fail('FORBIDDEN_DATA','The project contains a configured private value.');
  return project;
}

export function createProject({projectId=globalThis.crypto?.randomUUID?.()||`project-${Date.now()}-${Math.random().toString(36).slice(2)}`,name='未命名项目',scene=null,files={},build={},system={},models,controllers,resources=[],workspace={},now}={}) {
  const time=timestamp(now);
  const project={kind:PROJECT_KIND,schemaVersion:PROJECT_VERSION,projectId,name,revision:0,epoch:0,createdAt:time,updatedAt:time,scene,files,build,system,...(models===undefined?{}:{models}),...(controllers===undefined?{}:{controllers}),resources,workspace,checkpoints:[]};
  return clone(validateProject(project));
}

export function importProject(input,options={}) {
  let value=input;
  if(typeof input==='string') {
    if(encoder.encode(input).byteLength>PROJECT_LIMITS.bytes)fail('PROJECT_LIMIT','The imported project exceeds its byte budget.');
    try{value=JSON.parse(input);}catch{fail('INVALID_JSON','Cannot parse the imported project.');}
  }
  assertSafeJson(value);
  if(record(value)&&value.schemaVersion==='1'&&typeof value.productId==='string'&&!value.kind)value=createProject({...options,scene:value});
  return clone(validateProject(value,options));
}
export function exportProject(project,options={}) {return JSON.stringify(validateProject(project,options),null,2)+'\n';}

export function forkProjectDocument(input,{projectId,name,now}={}) {
  const source=importProject(input),identity=createProject({projectId,name:name??source.name,now});
  return importProject({...source,projectId:identity.projectId,name:identity.name,createdAt:identity.createdAt,updatedAt:identity.updatedAt,
    checkpoints:source.checkpoints.map(item=>({...item,projectId:identity.projectId,...(record(item.target)&&item.target.targetId!==undefined?{target:{...item.target,projectId:identity.projectId}}:{})})),
  });
}

export function diffProjectFiles(before,after) {
  const changes=[];
  for(const path of [...new Set([...Object.keys(before.files),...Object.keys(after.files)])].sort()) {
    const previous=before.files[path]??null,current=after.files[path]??null;
    if(previous===current)continue;
    const old=previous===null?[]:previous.split('\n'),fresh=current===null?[]:current.split('\n');
    let start=0,end=0;
    while(start<old.length&&start<fresh.length&&old[start]===fresh[start])start++;
    while(end<old.length-start&&end<fresh.length-start&&old[old.length-end-1]===fresh[fresh.length-end-1])end++;
    changes.push({path,before:previous,after:current,addedLines:fresh.length-start-end,removedLines:old.length-start-end,startLine:start+1});
  }
  return changes;
}

export function applyProjectChanges(project,operations,{expected=projectContext(project),now,validateScene}={}) {
  validateProject(project);assertProjectContext(project,expected);
  if(!Array.isArray(operations)||!operations.length||operations.length>512)fail('INVALID_CHANGESET','Supply 1–512 project operations.');
  assertSafeJson(operations);
  const draft=clone(project);
  for(const operation of operations) {
    if(!record(operation))fail('INVALID_CHANGESET','Invalid project operation.');
    if(operation.type==='writeFile'||operation.type==='deleteFile') {
      const path=safeProjectPath(operation.path),previous=draft.files[path]??null;
      if(Object.hasOwn(operation,'expectedContent')&&operation.expectedContent!==previous)fail('FILE_CONFLICT','The source file changed after the proposed edit.');
      if(operation.type==='writeFile') {
        if(typeof operation.content!=='string')fail('INVALID_CHANGESET','Source content must be text.');
        draft.files[path]=operation.content;
      } else {
        if(previous===null)fail('FILE_NOT_FOUND','The source file does not exist.');
        delete draft.files[path];
      }
    } else if(operation.type==='rename')draft.name=operation.name;
    else if(operation.type==='set'&&['scene','build','system','models','controllers','resources','workspace'].includes(operation.field))draft[operation.field]=clone(operation.value);
    else if(operation.type==='checkpoint') {
      const checkpoint={...clone(operation.checkpoint),...projectContext(project)};
      if(!idPattern.test(checkpoint.taskId||''))fail('INVALID_CHECKPOINT','A task checkpoint needs a stable task ID.');
      draft.checkpoints=draft.checkpoints.filter(item=>item.taskId!==checkpoint.taskId);
      draft.checkpoints.push(checkpoint);
      if(draft.checkpoints.length>PROJECT_LIMITS.checkpoints)fail('PROJECT_LIMIT','Remove an old task checkpoint explicitly before adding another.');
    } else if(operation.type==='removeCheckpoint')draft.checkpoints=draft.checkpoints.filter(item=>item.taskId!==operation.taskId);
    else fail('INVALID_CHANGESET','Unknown project operation.');
  }
  draft.revision=next(project.revision);draft.updatedAt=timestamp(now);
  if(draft.controllers)validateProject(draft,{validateScene});
  reconcileProjectControllers(project,draft);
  validateProject(draft,{validateScene});
  return {project:draft,files:diffProjectFiles(project,draft),previousContext:projectContext(project),context:projectContext(draft)};
}

export function createProjectController(initial,{onChange=()=>{},now,validateScene}={}) {
  let project=importProject(initial,{validateScene});const listeners=new Set();
  // This fence is local to one live controller. Only a consecutive run of
  // model-only transactions is separable from source work. A write followed
  // by a revert still trips the fence. Never infer this from equal file text.
  let lastOther=project.revision,lastSource=-1,lastNonFirmware=project.revision;
  function canKeepModelDraft(expected){
    return expected?.projectId===project.projectId&&expected.epoch===project.epoch&&
      Number.isSafeInteger(expected.revision)&&expected.revision>=lastNonFirmware&&expected.revision<=project.revision;
  }
  function changeSince(expected) {
    if(!expected||project.projectId!==expected.projectId)return 'project';
    if(project.epoch!==expected.epoch)return 'session';
    if(project.revision===expected.revision)return 'current';
    if(!Number.isSafeInteger(expected.revision)||expected.revision<0||expected.revision>project.revision)return 'other';
    if(expected.revision>=lastOther)return 'models';
    return expected.revision<lastSource?'source':'other';
  }
  const emit=(change,onlyModels=false,onlyFirmware=false)=>{
    if(change.type!=='presentation'){
      if(!onlyModels)lastOther=project.revision;
      if(!onlyFirmware)lastNonFirmware=project.revision;
    }
    if(change.type==='activate')lastSource=-1;
    else if(change.files?.length)lastSource=project.revision;
    try{onChange(clone(change));}catch{}for(const listener of listeners)try{listener(clone(change));}catch{}
  };
  return {
    get:()=>clone(project),getContext:()=>projectContext(project),changeSince,canKeepModelDraft,
    // The error boundary must not copy a potentially large project to label a dialog.
    getIdentity:()=>({id:project.projectId,name:project.name}),
    getTarget:(id='primary')=>resolveProjectTarget(project,id),getTargetContext:(id='primary')=>projectTargetContext(project,id),
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
    apply(operations,options={}) {
      const result=applyProjectChanges(project,operations,{now,validateScene,...options});project=result.project;
      emit({type:'change',...result},operations.every(op=>op.type==='set'&&op.field==='models'),
        operations.every(op=>op.type==='writeFile'||op.type==='deleteFile'||op.type==='set'&&op.field==='build'));
      return clone(result);
    },
    applyTargets(operations,options={}) {
      const result=applyProjectTargetChanges(project,operations,{now,validateScene,...options});project=result.project;
      emit({type:'change',...result},false,operations.every(op=>op.type==='setFirmware'));return clone(result);
    },
    setPresentation(workspace,{expected=projectContext(project)}={}) {
      const previousContext=assertProjectContext(project,expected);
      assertSafeJson(workspace);
      const candidate={...project,workspace:clone(workspace),updatedAt:timestamp(now)};validateProject(candidate,{validateScene});project=candidate;
      const change={type:'presentation',project:clone(project),files:[],previousContext,context:projectContext(project)};emit(change);return clone(change);
    },
    activate(input) {
      const previous=project,previousContext=projectContext(project),candidate=importProject(input,{validateScene});
      candidate.epoch=next(Math.max(project.epoch,candidate.epoch));advanceProjectTargetGeneration(previous,candidate);project=candidate;
      const change={type:'activate',project:clone(project),previousContext,context:projectContext(project)};emit(change);return clone(change);
    },
    beginEpoch({external=false}={}) {
      const previousContext=projectContext(project);project=beginProjectTargetEpoch(project,'primary',{now});
      const change={type:'epoch',external,project:clone(project),previousContext,context:projectContext(project)};emit(change);return clone(change);
    },
    beginTargetEpoch(targetId,{external=false,expected}={}) {
      const previousContext=projectTargetContext(project,targetId);project=beginProjectTargetEpoch(project,targetId,{now,...(expected?{expected}:{})});
      const change={type:'target-epoch',targetId,external,project:clone(project),previousContext,context:projectTargetContext(project,targetId)};emit(change);return clone(change);
    },
  };
}

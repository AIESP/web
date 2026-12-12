import {assertSafeJson,assertProjectContext,projectContext,projectError,validateProject,applyProjectChanges,safeProjectPath} from './project.js';

export const PRIMARY_PROJECT_TARGET='primary';
export const PROJECT_CONTROLLER_LIMITS=Object.freeze({targets:16,firmwareScopes:16,links:16});
const clone=value=>structuredClone(value);
const canonical=value=>Array.isArray(value)?value.map(canonical):value!==null&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const ID=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const fail=(code,message)=>{throw projectError(code,message);};
const exact=(value,allowed,label)=>{if(!record(value)||Object.keys(value).some(key=>!allowed.includes(key)))fail('INVALID_PROJECT_TARGETS',`Invalid ${label} fields.`);};
const identifier=(value,label)=>{if(typeof value!=='string'||!ID.test(value)||['constructor','prototype','__proto__'].includes(value.toLowerCase()))fail('INVALID_PROJECT_TARGETS',`Use a stable ${label} ID.`);return value;};
const integer=(value,label)=>{if(!Number.isSafeInteger(value)||value<0)fail('INVALID_PROJECT_TARGETS',`Invalid ${label}.`);};
const increment=value=>{integer(value,'version');if(value===Number.MAX_SAFE_INTEGER)fail('REVISION_LIMIT','The controller version limit was reached.');return value+1;};
const time=value=>{const result=typeof value==='function'?value():value;const date=result instanceof Date?result:new Date(result??Date.now());if(!Number.isFinite(date.getTime()))fail('INVALID_PROJECT_TARGETS','Invalid controller timestamp.');return date.toISOString();};
const stamp=value=>{integer(value.revision,'revision');if(typeof value.createdAt!=='string'||typeof value.updatedAt!=='string'||time(value.createdAt)!==value.createdAt||time(value.updatedAt)!==value.updatedAt||value.updatedAt<value.createdAt)fail('INVALID_PROJECT_TARGETS','Use ordered canonical UTC controller timestamps.');};
const primaryMeta=project=>({id:'primary',name:'Primary',firmwareScopeId:'primary',revision:project.revision,epoch:project.epoch,createdAt:project.createdAt,updatedAt:project.updatedAt});
const primaryScope=project=>({id:'primary',root:'',revision:project.revision,createdAt:project.createdAt,updatedAt:project.updatedAt});
const targets=project=>project.controllers?.targets??[primaryMeta(project)];
const scopes=project=>project.controllers?.firmwareScopes??[primaryScope(project)];
const targetOf=(project,id)=>{const value=targets(project).find(item=>item.id===id);if(!value)fail('PROJECT_TARGET_NOT_FOUND','The project controller was removed or does not exist.');return value;};
const scopeOf=(project,id)=>{const value=scopes(project).find(item=>item.id===id);if(!value)fail('FIRMWARE_SCOPE_NOT_FOUND','The firmware scope was removed or does not exist.');return value;};
const scopeFiles=(project,scope)=>Object.fromEntries(Object.entries(project.files).filter(([path])=>scope.root?path.startsWith(scope.root):!scopes(project).some(item=>item.root&&path.startsWith(item.root))).map(([path,text])=>[scope.root?path.slice(scope.root.length):path,text]));
const scopeResources=(project,id)=>project.resources.filter(item=>item.firmwareScopeId===id||id==='primary'&&item.type==='firmware-file'&&item.firmwareScopeId===undefined);
const scopeBuild=(project,scope)=>scope.id==='primary'?project.build:scope.build;
const outputOf=(scope,id)=>scope.outputs?.find(item=>item.targetId===id);
const targetBuild=(project,scope,id)=>id===scope.id?scopeBuild(project,scope):outputOf(scope,id)?.build??{};
const targetResources=(project,scope,id)=>scopeResources(project,scope.id).filter(item=>item.firmwareTargetId===id||id===scope.id&&item.firmwareTargetId===undefined);
const splitOutputs=(project,scope)=>scope.outputs!==undefined||targets(project).filter(item=>item.firmwareScopeId===scope.id).length>1;
const ensureOutput=(scope,id,at)=>{scope.outputs??=[];let value=outputOf(scope,id);if(!value){value={targetId:id,...(id===scope.id?{}:{build:{}}),revision:0,createdAt:at,updatedAt:at};scope.outputs.push(value);}return value;};
const scopeSource=(project,scope)=>[scope.root,scopeFiles(project,scope)];
const scopeLegacyOutput=(project,scope)=>[scopeBuild(project,scope),targetResources(project,scope,scope.id)];
const boundOutput=(project,scope,id)=>[targetBuild(project,scope,id),targetResources(project,scope,id)];

export function validateProjectControllers(project,{validateScene}={}) {
  if(project.controllers===undefined){if(project.resources.some(resource=>resource.firmwareScopeId!==undefined&&resource.firmwareScopeId!=='primary'||resource.firmwareTargetId!==undefined&&resource.firmwareTargetId!=='primary'))fail('INVALID_RESOURCE','An asset references an unknown firmware scope or controller.');return;}
  const value=project.controllers;exact(value,['schemaVersion','primaryId','generation','targets','firmwareScopes','links'],'controller collection');
  if(value.schemaVersion!==1||value.primaryId!=='primary'||!Array.isArray(value.targets)||!value.targets.length||value.targets.length>16||!Array.isArray(value.firmwareScopes)||!value.firmwareScopes.length||value.firmwareScopes.length>16||!Array.isArray(value.links)||value.links.length>16)fail('INVALID_PROJECT_TARGETS','Invalid or excessive project controllers.');
  integer(value.generation,'controller generation');
  const ids=new Set(),folded=new Set(),scopeIds=new Set(),scopeFolded=new Set();
  for(const scope of value.firmwareScopes) {
    exact(scope,['id','root','revision','createdAt','updatedAt','outputs',...(scope?.id==='primary'?[]:['build'])],'firmware scope');identifier(scope.id,'firmware scope');stamp(scope);
    if(scopeIds.has(scope.id)||scopeFolded.has(scope.id.toLowerCase())||(scope.id==='primary'?!['','firmware/primary/'].includes(scope.root):scope.root!==`firmware/${scope.id}/`)||scope.id!=='primary'&&!record(scope.build))fail('INVALID_PROJECT_TARGETS','Firmware scopes need unique IDs and explicit project-relative source roots.');
    scopeIds.add(scope.id);scopeFolded.add(scope.id.toLowerCase());
    if(scope.outputs!==undefined) {
      if(!Array.isArray(scope.outputs)||scope.outputs.length>16)fail('INVALID_PROJECT_TARGETS','Too many bound controller firmware outputs.');
      const outputIds=new Set();for(const output of scope.outputs){exact(output,['targetId','revision','createdAt','updatedAt',...(output?.targetId===scope.id?[]:['build'])],'controller firmware output');identifier(output.targetId,'output controller');stamp(output);if(outputIds.has(output.targetId)||output.targetId!==scope.id&&!record(output.build))fail('INVALID_PROJECT_TARGETS','Firmware outputs need unique bound controllers and explicit build records.');outputIds.add(output.targetId);}
    }
  }
  if(!scopeIds.has('primary'))fail('INVALID_PROJECT_TARGETS','The primary firmware scope must remain present.');
  for(const target of value.targets) {
    exact(target,['id','name','firmwareScopeId','revision','epoch','createdAt','updatedAt',...(target?.id==='primary'?[]:['scene','system'])],'controller');identifier(target.id,'controller');stamp(target);integer(target.epoch,'controller epoch');
    if(ids.has(target.id)||folded.has(target.id.toLowerCase())||typeof target.name!=='string'||!target.name.trim()||target.name.length>160||!scopeIds.has(target.firmwareScopeId)||target.id==='primary'&&target.firmwareScopeId!=='primary')fail('INVALID_PROJECT_TARGETS','Controllers need unique IDs, names and existing explicit firmware scopes.');
    ids.add(target.id);folded.add(target.id.toLowerCase());
    if(target.id!=='primary') {
      if(!record(target.scene)||target.scene.schemaVersion!=='1'||typeof target.scene.productId!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(target.scene.productId)||!record(target.system))fail('INVALID_PROJECT_TARGETS','Secondary controllers need their own product scene and system.');
      if(validateScene){const result=validateScene(clone(target.scene));if(result?.then||result===false||result?.valid===false)fail('INVALID_SCENE','A secondary controller scene is invalid.');}
    }
  }
  if(!ids.has('primary'))fail('INVALID_PROJECT_TARGETS','The primary controller must remain present.');
  const linkIds=new Set(),linked=new Set();
  for(const link of value.links) {
    exact(link,['id','kind','a','b'],'controller link');identifier(link.id,'link');
    if(linkIds.has(link.id)||link.kind!=='esp-now-logical'||!ids.has(link.a)||!ids.has(link.b)||link.a===link.b||linked.has(link.a)||linked.has(link.b))fail('INVALID_PROJECT_TARGETS','Logical point-to-point links need unique IDs and unoccupied distinct controller endpoints.');
    linkIds.add(link.id);linked.add(link.a);linked.add(link.b);
  }
  for(const resource of project.resources) {
    if(resource.firmwareScopeId!==undefined&&!scopeIds.has(resource.firmwareScopeId))fail('INVALID_RESOURCE','An asset references an unknown firmware scope.');
    if(resource.firmwareTargetId!==undefined){identifier(resource.firmwareTargetId,'asset controller');const scope=value.firmwareScopes.find(item=>item.id===(resource.firmwareScopeId??'primary'));if(!scope||resource.firmwareTargetId!==scope.id&&!outputOf(scope,resource.firmwareTargetId))fail('INVALID_RESOURCE','An asset references an unknown bound controller output.');}
  }
  for(const scope of value.firmwareScopes)for(const output of scope.outputs??[]) {
    const available=new Set(targetResources(project,scope,output.targetId).filter(resource=>resource.type==='firmware-file'&&resource.storage==='local').map(resource=>resource.id)),build=targetBuild(project,scope,output.targetId);
    for(const key of ['imported','lastBuild'])if(build[key]?.paths!==undefined){const paths=build[key].paths;if(!Array.isArray(paths)||!paths.length||new Set(paths).size!==paths.length||paths.some(id=>typeof id!=='string'||!available.has(id)))fail('FIRMWARE_OUTPUT_RESOURCE','A controller output must reference only its own local firmware assets.');}
  }
  for(const checkpoint of project.checkpoints)if(record(checkpoint.target)&&(checkpoint.target.targetId!==undefined||checkpoint.target.firmwareScopeId!==undefined)) {
    const context=checkpoint.target;exact(context,['projectId','generation','targetId','revision','epoch','firmwareScopeId','firmwareRevision','outputRevision'],'checkpoint target');
    identifier(context.targetId,'checkpoint controller');identifier(context.firmwareScopeId,'checkpoint firmware scope');
    for(const key of ['generation','revision','epoch','firmwareRevision'])integer(context[key],`checkpoint ${key}`);
    if(context.outputRevision!==undefined)integer(context.outputRevision,'checkpoint output revision');
    if(context.projectId!==project.projectId||context.generation>value.generation)fail('INVALID_CHECKPOINT','The controller checkpoint has a different project or future generation.');
    const target=value.targets.find(item=>item.id===context.targetId),scope=value.firmwareScopes.find(item=>item.id===context.firmwareScopeId);
    if(context.generation===value.generation&&(target&&(context.revision>target.revision||context.epoch>target.epoch)||scope&&(context.firmwareRevision>scope.revision||(context.outputRevision??0)>(outputOf(scope,context.targetId)?.revision??0))))fail('INVALID_CHECKPOINT','A controller checkpoint refers to a future target version.');
  }
}

export function listProjectTargets(project) {
  validateProject(project);
  return targets(project).map(value=>({id:value.id,name:value.name,primary:value.id==='primary',productId:(value.id==='primary'?project.scene:value.scene)?.productId??null,firmwareScopeId:value.firmwareScopeId,revision:value.revision,epoch:value.epoch,createdAt:value.createdAt,updatedAt:value.updatedAt}));
}

export function resolveProjectTarget(project,targetId='primary') {
  validateProject(project);const value=targetOf(project,targetId),scope=scopeOf(project,value.firmwareScopeId),primary=value.id==='primary';
  return clone({...value,primary,scene:primary?project.scene:value.scene,system:primary?project.system:value.system,files:scopeFiles(project,scope),build:targetBuild(project,scope,targetId),resources:targetResources(project,scope,targetId),
    firmware:{scopeId:scope.id,root:scope.root,files:scopeFiles(project,scope),build:targetBuild(project,scope,targetId),resources:targetResources(project,scope,targetId),revision:scope.revision,outputRevision:outputOf(scope,targetId)?.revision??0,createdAt:scope.createdAt,updatedAt:scope.updatedAt}});
}

export function projectTargetContext(project,targetId='primary') {
  validateProject(project);const target=targetOf(project,targetId),scope=scopeOf(project,target.firmwareScopeId);
  return {projectId:project.projectId,generation:project.controllers?.generation??project.epoch,targetId,revision:target.revision,epoch:target.epoch,firmwareScopeId:scope.id,firmwareRevision:scope.revision,outputRevision:outputOf(scope,targetId)?.revision??0};
}

export function assertProjectTargetContext(project,expected,{allowEpochAdvance=false}={}) {
  assertSafeJson(expected);const actual=projectTargetContext(project,expected?.targetId);
  if(['projectId','generation','targetId','revision','firmwareScopeId','firmwareRevision'].some(key=>actual[key]!==expected[key])||actual.outputRevision!==(expected.outputRevision??0)||(!allowEpochAdvance&&actual.epoch!==expected.epoch)||actual.epoch<expected.epoch)fail('STALE_TARGET_CONTEXT','The controller, firmware or project session changed. Read its current target context.');
  return actual;
}

export function projectTargetStorageIdentity(project,targetId='primary',{legacyPrimary=false}={}) {
  validateProject(project);targetOf(project,targetId);
  if(typeof legacyPrimary!=='boolean')fail('INVALID_PROJECT_TARGETS','Use an explicit legacy-primary storage decision.');
  // The caller hashes this exact identity before passing it as the runtime scope.
  // Primary compatibility preserves old Flash/TF; members never share writable media.
  return targetId==='primary'?(legacyPrimary?null:project.projectId):`${project.projectId}/controller/${targetId}`;
}

export function projectFirmwareResourceId(scopeId,id,controllerId=scopeId) {
  identifier(scopeId,'firmware scope');if(typeof id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(id))fail('INVALID_RESOURCE','Use a stable firmware asset ID.');
  identifier(controllerId,'output controller');const value=controllerId!==scopeId?`fwt:${scopeId}:${controllerId}:${id}`:scopeId==='primary'?id:`fw:${scopeId}:${id}`;
  if(value.length<=128)return value;
  // This bounded label is not a content checksum. Actual assets always retain
  // their verified SHA-256, and duplicate project resource IDs fail atomically.
  let hash=0xcbf29ce484222325n;for(const byte of new TextEncoder().encode(value)){hash^=BigInt(byte);hash=BigInt.asUintN(64,hash*0x100000001b3n);}
  return `${value.slice(0,96)}:${hash.toString(16).padStart(16,'0')}`;
}

function promote(project) {
  if(!project.controllers)project.controllers={schemaVersion:1,primaryId:'primary',generation:project.epoch,targets:[primaryMeta(project)],firmwareScopes:[primaryScope(project)],links:[]};
  return project.controllers;
}
function touch(value,at) {value.revision=increment(value.revision);value.updatedAt=at;}
const contentTarget=(project,target)=>target.id==='primary'?[target.name,target.firmwareScopeId,project.scene,project.system,project.models]:[target.name,target.firmwareScopeId,target.scene,target.system];

// Root source tools remain valid: changing a file under one declared firmware
// root updates only that firmware version, and never copies it to another root.
export function reconcileProjectControllers(before,after) {
  if(!after.controllers)return after;
  const generation=before.controllers?.generation??before.epoch;if(after.controllers.generation===generation&&targets(before).some(target=>!after.controllers.targets.some(item=>item.id===target.id)))after.controllers.generation=increment(generation);
  for(const scope of after.controllers.firmwareScopes) {
    const old=scopes(before).find(item=>item.id===scope.id);if(!old)continue;
    const sourceChanged=!same(scopeSource(before,old),scopeSource(after,scope)),legacyChanged=!same(scopeLegacyOutput(before,old),scopeLegacyOutput(after,scope));
    if(splitOutputs(after,scope)) {
      if(scope.revision===old.revision&&sourceChanged)touch(scope,after.updatedAt);
      if(legacyChanged)ensureOutput(scope,scope.id,after.updatedAt);
      for(const output of scope.outputs??[]){const previous=outputOf(old,output.targetId);if(output.revision===(previous?.revision??0)&&!same(boundOutput(before,old,output.targetId),boundOutput(after,scope,output.targetId)))touch(output,after.updatedAt);}
    } else if(scope.revision===old.revision&&(sourceChanged||legacyChanged))touch(scope,after.updatedAt);
  }
  for(const target of after.controllers.targets) {
    const old=targets(before).find(item=>item.id===target.id);if(old&&target.revision===old.revision&&!same(contentTarget(before,old),contentTarget(after,target)))touch(target,after.updatedAt);
  }
  return after;
}

export function projectControllerContent(project) {
  if(!project.controllers)return undefined;
  const value=clone(project.controllers);value.generation=0;
  for(const target of value.targets){target.epoch=0;target.updatedAt='';}
  for(const scope of value.firmwareScopes){scope.updatedAt='';for(const output of scope.outputs??[])output.updatedAt='';}
  return value;
}

export function assertStoredControllerVersions(before,after) {
  if(!after.controllers){if(before.controllers)fail('PROJECT_CONTROLLER_ROLLBACK','An existing multi-controller project cannot be replaced with a single-target projection.');return;}
  if(after.controllers.generation<(before.controllers?.generation??before.epoch))fail('PROJECT_ROLLBACK','The project controller generation cannot move backwards.');
  for(const target of after.controllers.targets) {
    const old=targets(before).find(item=>item.id===target.id);if(!old)continue;
    if(target.createdAt!==old.createdAt||target.revision<old.revision||target.epoch<old.epoch)fail('PROJECT_ROLLBACK','A controller identity or version moved backwards.');
    if(target.revision===old.revision&&!same(contentTarget(before,old),contentTarget(after,target)))fail('TARGET_REVISION_REQUIRED','Controller configuration changes need a target revision.');
  }
  for(const scope of after.controllers.firmwareScopes) {
    const old=scopes(before).find(item=>item.id===scope.id);if(!old)continue;
    if(scope.createdAt!==old.createdAt||scope.revision<old.revision)fail('PROJECT_ROLLBACK','A firmware scope identity or version moved backwards.');
    const sourceChanged=!same(scopeSource(before,old),scopeSource(after,scope)),legacyChanged=!same(scopeLegacyOutput(before,old),scopeLegacyOutput(after,scope));
    if(scope.revision===old.revision&&(sourceChanged||!splitOutputs(after,scope)&&legacyChanged))fail('FIRMWARE_REVISION_REQUIRED','Firmware source and build changes need their scope revision.');
    for(const previous of old.outputs??[])if(!outputOf(scope,previous.targetId)&&targets(after).some(target=>target.id===previous.targetId&&target.firmwareScopeId===scope.id))fail('FIRMWARE_OUTPUT_REQUIRED','An active controller output cannot be removed by replacing its source scope.');
    for(const output of scope.outputs??[]) {
      const previous=outputOf(old,output.targetId);
      if(previous&&(output.createdAt!==previous.createdAt||output.revision<previous.revision))fail('PROJECT_ROLLBACK','A controller output identity or version moved backwards.');
      if(output.revision===(previous?.revision??0)&&!same(boundOutput(before,old,output.targetId),boundOutput(after,scope,output.targetId)))fail('OUTPUT_REVISION_REQUIRED','Controller artifacts and selection changes need their own output revision.');
    }
    if(splitOutputs(after,scope)&&legacyChanged&&scope.revision===old.revision&&!outputOf(scope,scope.id))fail('OUTPUT_REVISION_REQUIRED','A shared source owner needs its own artifact revision.');
  }
}

export function advanceProjectTargetGeneration(before,after) {
  if(after.controllers)after.controllers.generation=increment(Math.max(before.controllers?.generation??before.epoch,after.controllers.generation));
  return after;
}

export function beginProjectTargetEpoch(project,targetId='primary',{expected=projectTargetContext(project,targetId),now}={}) {
  assertProjectTargetContext(project,expected);const draft=clone(project),at=time(now);
  if(targetId==='primary')draft.epoch=increment(draft.epoch);
  if(draft.controllers){const target=targetOf(draft,targetId);target.epoch=increment(target.epoch);target.updatedAt=at;}
  draft.updatedAt=at;validateProject(draft);return draft;
}

export function applyProjectTargetChanges(project,operations,{expected=projectContext(project),expectedTarget,now,validateScene}={}) {
  validateProject(project,{validateScene});assertProjectContext(project,expected);if(expectedTarget)assertProjectTargetContext(project,expectedTarget);
  assertSafeJson(operations);if(!Array.isArray(operations)||!operations.length||operations.length>128)fail('INVALID_CHANGESET','Supply 1–128 explicit controller operations.');
  const at=time(now),draft=clone(project),collection=promote(draft),extra=[];
  const write=(path,content,expectedContent,hasExpected=false)=>{safeProjectPath(path);if(hasExpected&&(draft.files[path]??null)!==expectedContent)fail('FILE_CONFLICT','The firmware source changed after this edit was prepared.');if(typeof content!=='string')fail('INVALID_CHANGESET','Firmware source content must be text.');draft.files[path]=content;};
  for(const operation of operations) {
    const targetId=operation.targetId??'primary';
    if(operation.type==='add') {
      exact(operation,['type','target','firmware'],'add controller');const input=operation.target;exact(input,['id','name','scene','system','firmwareScopeId'],'new controller');identifier(input.id,'controller');
      if(collection.targets.some(item=>item.id.toLowerCase()===input.id.toLowerCase()))fail('PROJECT_TARGET_EXISTS','Use a new explicit controller ID.');
      let scopeId=input.firmwareScopeId;
      if(scopeId!==undefined){scopeOf(draft,scopeId);if(operation.firmware!==undefined)fail('FIRMWARE_SCOPE_CONFLICT','Shared firmware must reference an existing scope without copying source.');}
      else {
        scopeId=input.id;if(collection.firmwareScopes.some(item=>item.id.toLowerCase()===scopeId.toLowerCase()))fail('FIRMWARE_SCOPE_CONFLICT','This retained firmware scope already exists; reference it explicitly.');
        const root=`firmware/${scopeId}/`;if(Object.keys(draft.files).some(path=>path.startsWith(root)))fail('FIRMWARE_SCOPE_CONFLICT','The new firmware directory already contains unscoped source; choose another ID.');
        const firmware=operation.firmware??{};exact(firmware,['files','build'],'new firmware scope');if(firmware.files!==undefined&&!record(firmware.files))fail('INVALID_CHANGESET','Firmware source files must be a path-to-text object.');
        collection.firmwareScopes.push({id:scopeId,root,build:clone(firmware.build??{}),revision:0,createdAt:at,updatedAt:at});
        for(const [path,content] of Object.entries(firmware.files??{})){safeProjectPath(path);write(root+path,content,null,true);}
      }
      const retired=targets(project).find(item=>item.id===input.id);
      collection.targets.push({id:input.id,name:input.name,scene:clone(input.scene),system:clone(input.system??{}),firmwareScopeId:scopeId,revision:retired?increment(retired.revision):0,epoch:retired?increment(retired.epoch):0,createdAt:retired?.createdAt??at,updatedAt:at});
    } else if(operation.type==='configure') {
      exact(operation,['type','targetId','name','scene','system','firmwareScopeId'],'controller configuration');const target=targetOf(draft,targetId);
      if(operation.firmwareScopeId!==undefined){scopeOf(draft,operation.firmwareScopeId);if(targetId==='primary'&&operation.firmwareScopeId!=='primary')fail('FIRMWARE_SCOPE_CONFLICT','The primary controller retains the legacy firmware scope.');target.firmwareScopeId=operation.firmwareScopeId;}
      if(operation.name!==undefined)target.name=operation.name;
      const beforeScene=targetId==='primary'?draft.scene:target.scene;
      if(operation.scene!==undefined){if(targetId==='primary')draft.scene=clone(operation.scene);else target.scene=clone(operation.scene);}
      if(operation.system!==undefined||operation.scene&&beforeScene?.productId!==operation.scene.productId){const system=clone(operation.system??{});if(targetId==='primary')draft.system=system;else target.system=system;}
      touch(target,at);
    } else if(operation.type==='remove') {
      if(Array.isArray(draft.workspace?.serialCommands)){
        draft.workspace.serialCommands=draft.workspace.serialCommands.filter(row=>row?.controllerId!==targetId);
        extra.push({type:'set',field:'workspace',value:clone(draft.workspace)});
      }
      exact(operation,['type','targetId','removeFirmware','models'],'remove controller');if(targetId==='primary')fail('PRIMARY_TARGET_REQUIRED','The primary controller cannot be removed.');
      const target=targetOf(draft,targetId),scope=scopeOf(draft,target.firmwareScopeId);
      if(operation.models!==undefined){if(!Array.isArray(operation.models))fail('INVALID_CHANGESET','Prepared detached models must be an array.');draft.models=clone(operation.models);}
      collection.targets=collection.targets.filter(item=>item.id!==targetId);collection.links=collection.links.filter(link=>link.a!==targetId&&link.b!==targetId);
      collection.generation=increment(collection.generation);
      if(operation.removeFirmware===true){if(scope.id==='primary'||collection.targets.some(item=>item.firmwareScopeId===scope.id))fail('FIRMWARE_SCOPE_IN_USE','Other controllers still use this firmware scope.');collection.firmwareScopes=collection.firmwareScopes.filter(item=>item.id!==scope.id);for(const path of Object.keys(draft.files))if(path.startsWith(scope.root))delete draft.files[path];draft.resources=draft.resources.filter(item=>item.firmwareScopeId!==scope.id);}
      else if(operation.removeFirmware!==undefined&&operation.removeFirmware!==false)fail('INVALID_CHANGESET','Use an explicit boolean firmware removal decision.');
    } else if(operation.type==='removeFirmwareScope') {
      exact(operation,['type','scopeId'],'remove firmware scope');const scope=scopeOf(draft,operation.scopeId);
      if(scope.id==='primary'||collection.targets.some(item=>item.firmwareScopeId===scope.id))fail('FIRMWARE_SCOPE_IN_USE','Only an explicitly unused secondary firmware scope can be removed.');
      collection.firmwareScopes=collection.firmwareScopes.filter(item=>item.id!==scope.id);for(const path of Object.keys(draft.files))if(path.startsWith(scope.root))delete draft.files[path];draft.resources=draft.resources.filter(item=>item.firmwareScopeId!==scope.id);
    } else if(operation.type==='setLinks') {
      exact(operation,['type','links'],'controller links');collection.links=clone(operation.links);
    } else if(operation.type==='setFirmwareRoot') {
      exact(operation,['type','targetId','root'],'primary firmware directory');if(targetId!=='primary'||!['','firmware/primary/'].includes(operation.root))fail('FIRMWARE_SCOPE_CONFLICT','Only the explicit primary firmware directory can be relocated.');
      const scope=scopeOf(draft,'primary'),files=scopeFiles(draft,scope),oldRoot=scope.root;
      if(oldRoot!==operation.root){for(const path of Object.keys(files))delete draft.files[oldRoot+path];scope.root=operation.root;for(const [path,content] of Object.entries(files)){const next=scope.root+path;if(Object.hasOwn(draft.files,next))fail('FIRMWARE_SCOPE_CONFLICT','The destination firmware directory contains another file.');draft.files[next]=content;}touch(scope,at);}
    } else if(operation.type==='writeFile'||operation.type==='deleteFile') {
      exact(operation,['type','targetId','path','content','expectedContent'],'firmware file');const target=targetOf(draft,targetId),scope=scopeOf(draft,target.firmwareScopeId);
      if(typeof operation.path!=='string')fail('INVALID_FILE_PATH','Use a relative firmware source path.');
      if(!scope.root&&collection.firmwareScopes.some(item=>item.root&&operation.path.startsWith(item.root)))fail('FIRMWARE_SCOPE_ESCAPE','A source edit cannot enter a different firmware scope.');
      safeProjectPath(operation.path);const path=scope.root+operation.path;
      if(operation.type==='writeFile')write(path,operation.content,operation.expectedContent,Object.hasOwn(operation,'expectedContent'));
      else {if(!Object.hasOwn(draft.files,path))fail('FILE_NOT_FOUND','The firmware source does not exist.');if(Object.hasOwn(operation,'expectedContent')&&draft.files[path]!==operation.expectedContent)fail('FILE_CONFLICT','The firmware source changed before removal.');delete draft.files[path];}
    } else if(operation.type==='setFirmware') {
      exact(operation,['type','targetId','build','resources'],'firmware update');const target=targetOf(draft,targetId),scope=scopeOf(draft,target.firmwareScopeId);
      const bound=splitOutputs(draft,scope)||targetId!==scope.id,output=bound?ensureOutput(scope,targetId,at):null;
      if(operation.build!==undefined){if(targetId!==scope.id)output.build=clone(operation.build);else if(scope.id==='primary')draft.build=clone(operation.build);else scope.build=clone(operation.build);}
      if(operation.resources!==undefined){if(!Array.isArray(operation.resources))fail('INVALID_RESOURCE','Supply a firmware resource list.');const retired=new Set(targetResources(draft,scope,targetId));draft.resources=draft.resources.filter(item=>!retired.has(item));for(const resource of operation.resources){if(resource.firmwareScopeId!==undefined&&resource.firmwareScopeId!==scope.id||resource.firmwareTargetId!==undefined&&resource.firmwareTargetId!==targetId)fail('FIRMWARE_SCOPE_CONFLICT','A firmware asset belongs to another controller output.');draft.resources.push({...clone(resource),firmwareScopeId:scope.id,...(bound?{firmwareTargetId:targetId}:{})});}}
      touch(output??scope,at);
    } else if(operation.type==='checkpoint') {
      exact(operation,['type','targetId','checkpoint'],'controller checkpoint');extra.push({type:'checkpoint',checkpoint:{...clone(operation.checkpoint),target:projectTargetContext(draft,targetId)}});
    } else fail('INVALID_CHANGESET','Unknown controller operation.');
  }
  // One ordinary project revision and one validation/commit boundary. No other
  // controller source tree is copied, and failed operations mutate no input.
  const files=[];for(const path of new Set([...Object.keys(project.files),...Object.keys(draft.files)])){if(project.files[path]===draft.files[path])continue;files.push(Object.hasOwn(draft.files,path)?{type:'writeFile',path,content:draft.files[path],expectedContent:project.files[path]??null}:{type:'deleteFile',path,expectedContent:project.files[path]});}
  const result=applyProjectChanges(project,[{type:'set',field:'controllers',value:collection},{type:'set',field:'scene',value:draft.scene},{type:'set',field:'system',value:draft.system},{type:'set',field:'build',value:draft.build},{type:'set',field:'resources',value:draft.resources},
    ...(draft.models===undefined?[]:[{type:'set',field:'models',value:draft.models}]),...files,...extra],{expected,now:at,validateScene});
  return result;
}

import {createFirmwareClient, FIRMWARE_BUILD_PROFILES} from './client.js';
import {commandOutcome} from '../commands.js';
import {assertProjectContext,projectContext,projectError, safeProjectPath} from '../project.js';
import {hashProjectBytes} from '../project-storage.js';
import {firmwaresForProduct} from '../../firmware-target.js';
import {chipForBoard} from '../../app-image.js';

const notify = (listener, value) => {
  try { listener(value); } catch { /* Presentation errors do not change a build. */ }
};
const digestFiles = files => hashProjectBytes(JSON.stringify(Object.entries(files).sort(([a],[b]) => a.localeCompare(b))));
const resourceId = (group,index,sha256) => `firmware-${group}-${index}-${sha256.slice(0,16)}`;

export function firmwareBuildTarget(product) {
  const {chip,id:productId,runtime} = product ?? {};
  const profile = Object.hasOwn(FIRMWARE_BUILD_PROFILES,chip) ? FIRMWARE_BUILD_PROFILES[chip] : null;
  if (!profile || !productId || !runtime?.board || chipForBoard(runtime.board)!==chip ||
    !['partial','diagnostic','supported'].includes(runtime.status) ||
    !(runtime.flashMb*1024*1024>=profile.flashBytes)) return null;
  return {profile:profile.profile,device:{productId,board:runtime.board,chip}};
}

export function validateBuildDevice(product,receipt) {
  if (!receipt?.device && !receipt?.profile && !receipt?.target) return;
  const expected = firmwareBuildTarget(product);
  const device = receipt.device;
  if (!expected || receipt.profile!==expected.profile || receipt.target!==expected.device.chip ||
    (device ? device.productId!==expected.device.productId || device.board!==expected.device.board || device.chip!==expected.device.chip
      : receipt.target!=='esp32s3')) {
    throw projectError('BUILD_TARGET_MISMATCH','This firmware build belongs to a different controller. Build again for the selected controller.');
  }
}

// An imported binary or a catalog image has no verified correspondence to the
// editable files. Check the exact source scope used by build() and load().
export async function inspectFirmwareBuild(target,product) {
  const {files,build,scene}=target;
  const artifact=build.lastBuild;
  const sourceFingerprint=await digestFiles(files);
  const selected=build.selection?.type??(scene.firmware?'scene':build.imported?'import':artifact?'build':null);
  let state=build.unavailableBuild?'unavailable':'missing';
  if(artifact){
    state=sourceFingerprint===artifact.sourceFingerprint?'current':'stale';
    try{validateBuildDevice(product,artifact.receipt);}
    catch(error){if(error.code!=='BUILD_TARGET_MISMATCH')throw error;state='mismatch';}
  }
  return {controllerId:target.id??'primary',productId:scene.productId,root:target.firmware?.root??'',
    files:Object.keys(files).length,sourceFingerprint,selected,buildState:state,
    hasImport:!!build.imported,
    builtTickHz:Number.isSafeInteger(artifact?.receipt?.freertosTickHz)?artifact.receipt.freertosTickHz:null,
    builtFingerprint:artifact?.sourceFingerprint??null,profile:firmwareBuildTarget(product)?.profile??null};
}

function fileWithPath(bytes,path,manifestPath) {
  safeProjectPath(path);
  const file = new File([bytes],path.split('/').at(-1));
  // A loose multi-file picker provides basenames only. Setting a synthetic
  // directory path on those files disables ESP-IDF's unique basename match
  // after save/reopen. Directory imports and build manifests stay strict.
  if(manifestPath||path.includes('/'))Object.defineProperty(file,'webkitRelativePath',{value:path});
  return file;
}

export async function preserveFirmwareSource(store,source,{group='import',kind='source',scopeId,controllerId,firmwareResourceId}={}) {
  if(source?.bootMode!==undefined&&!['app-direct','rom'].includes(source.bootMode))throw projectError('INVALID_FIRMWARE_SOURCE','Unsupported local firmware boot mode.');
  if (scopeId!==undefined && typeof firmwareResourceId!=='function') throw projectError('FIRMWARE_ROUTE_UNAVAILABLE','The requested firmware scope does not have a resource allocator.');
  const files = source?.files ?? (source?.file ? [source.file] : []);
  if (!files.length) return null;
  const resources = [];
  for (const [index,file] of files.entries()) {
    const path = safeProjectPath(file.webkitRelativePath || file.name);
    const value = await store.putAsset(await file.arrayBuffer(),{kind,mime:file.type || 'application/octet-stream'});
    const id = resourceId(group,index,value.sha256);
    resources.push({
      id:scopeId ? firmwareResourceId(scopeId,id,controllerId) : id, type:'firmware-file', group,
      storage:'local', path, sha256:value.sha256, bytes:value.bytes,
    });
  }
  const fingerprint=await hashProjectBytes(JSON.stringify({format:source.files?'build':'image',bootMode:source.bootMode??null,
    files:resources.map(({path,sha256,bytes})=>({path,sha256,bytes})).sort((a,b)=>a.path.localeCompare(b.path))}));
  return {format:source.files ? 'build' : 'image', paths:resources.map(value=>value.id),
    ...(source.bootMode?{bootMode:source.bootMode}:{}),fingerprint,resources};
}

export async function restoreFirmwareSource(store,project,selection) {
  if (!selection?.paths?.length || !['build','image'].includes(selection.format)) {
    throw projectError('NO_FIRMWARE_SOURCE','Select a project firmware source or build its source files.');
  }
  const manifest = selection.receipt?.device ? selection.receipt.artifacts : null;
  if (selection.receipt?.device && (!Array.isArray(manifest) || manifest.length!==selection.paths.length)) {
    throw projectError('BUILD_LAYOUT_MISMATCH','The stored firmware files do not match the build manifest.');
  }
  const items = new Map(project.resources.map(resource=>[resource.id,resource]));
  const files = [];
  for (const [index,id] of selection.paths.entries()) {
    const resource = items.get(id);
    if (resource?.type !== 'firmware-file' || resource.storage!=='local') {
      throw projectError('MISSING_FIRMWARE_RESOURCE','A local firmware file is missing from this project.');
    }
    const artifact = manifest?.[index];
    if (manifest && (!artifact || artifact.path!==resource.path || artifact.sha256!==resource.sha256 || artifact.bytes!==resource.bytes)) {
      throw projectError('BUILD_LAYOUT_MISMATCH','The stored firmware files do not match the build manifest.');
    }
    const bytes = await store.getAsset(resource.sha256);
    if (!bytes || bytes.byteLength !== resource.bytes) {
      throw projectError('MISSING_FIRMWARE_RESOURCE','A local firmware file is missing or has the wrong size.');
    }
    files.push(fileWithPath(bytes,resource.path,!!manifest));
  }
  if (selection.format === 'image') {
    if (files.length !== 1) throw projectError('INVALID_FIRMWARE_SOURCE','A merged image uses exactly one file.');
    return {file:files[0],...(selection.bootMode?{bootMode:selection.bootMode}:{})};
  }
  return {format:'build',files};
}

export function createFirmwareBuildService({controller,store,api,catalog,configureProject,emit=()=>{},
  getTarget=controller.getTarget,getTargetContext=controller.getTargetContext,runtimeFor,configureTarget,applyTargetBuild,firmwareResourceId,
  prepareDownloadSource,recoverDownloadSource,
}) {
  let client = null;
  let profiles = [],hostTickHz=null;
  let deviceBinding = false;
  let receipt = null;
  let projectId = null;
  const pendingSelections = new Map();
  const routeEnabled = controllerId => controllerId!==undefined;
  const targetUnavailable = () => projectError('FIRMWARE_ROUTE_UNAVAILABLE','The requested controller does not have a firmware route.');
  const targetView = controllerId => {
    if (!routeEnabled(controllerId)) return controller.get();
    const target = getTarget?.(controllerId);
    if (!target || target.id!==controllerId || !target.firmware?.scopeId) throw targetUnavailable();
    return target;
  };
  const contextFor = controllerId => {
    if (!routeEnabled(controllerId)) return controller.getContext();
    const context = getTargetContext?.(controllerId);
    if (!context || context.targetId!==controllerId) throw targetUnavailable();
    return context;
  };
  const assertRouteContext = (actual,expected,controllerId) => {
    if (!routeEnabled(controllerId)) return assertProjectContext(actual,expected);
    if (!actual || Object.keys(expected).some(key=>actual[key]!==expected[key])) {
      throw projectError('STALE_TARGET_CONTEXT','The controller, firmware or project session changed. Read its current target context.');
    }
    return actual;
  };
  const assertRouteCurrent = (controllerId,expected) => {
    let actual;
    try { actual=contextFor(controllerId); }
    catch (error) { if (!routeEnabled(controllerId)) throw error; }
    return assertRouteContext(actual,expected,controllerId);
  };
  // A model-only commit also bumps the primary target's revision. Refresh
  // those counters only when the controller can account for every intervening
  // operation. Keep the target, firmware scope, generation and session pinned.
  const sourceGuard = controllerId => {
    const before=controller.getContext(),initial=contextFor(controllerId);
    // In legacy single-board projects firmwareRevision aliases revision.
    const inherited=routeEnabled(controllerId)&&!controller.get().controllers;
    return ()=>{
      if(controller.changeSince?.(before)!=='models'){
        assertRouteCurrent(controllerId,initial);
        return initial;
      }
      const current=contextFor(controllerId);
      const expected={...initial,revision:current.revision};
      if(inherited)expected.firmwareRevision=current.revision;
      if(!routeEnabled(controllerId))assertProjectContext(current,expected);
      else assertRouteContext(current,expected,controllerId);
      return current;
    };
  };
  const sourceScope = view => {
    if (!view.firmware) return {};
    if (typeof firmwareResourceId!=='function') throw targetUnavailable();
    return {scopeId:view.firmware.scopeId,controllerId:view.id,firmwareResourceId};
  };
  const productFor = project => catalog.products.find(item => item.id===project.scene?.productId);
  const supportsProduct = (product = productFor(controller.get()), {controllerId}={}) => {
    const target = firmwareBuildTarget(product);
    return !!client && !!target && profiles.includes(target.profile) &&
      (deviceBinding || controllerId===undefined || controllerId==='primary');
  };
  const configure = configureProject || (async (scene,project) => api.configureProject
    ? api.configureProject(scene,await hashProjectBytes(project.projectId),{system:project.system?.type==='aiesp-system'?project.system:null})
    : api.configure(scene));
  const resolveSource = async (project,{source='project',firmwareId,remoteSource,verifyBuild=true}={}) => {
    const selection = project.build.selection;
    if (source==='project') source=selection?.type==='build'?'build':selection?.type==='import'?'import':selection?.type==='scene'?'scene':project.scene?.firmware?'scene':project.build.imported?'import':'build';
    if (source==='build') {
      if(!project.build.lastBuild&&project.build.unavailableBuild)throw projectError('BUILD_UNAVAILABLE','The saved build is unavailable. Rebuild or explicitly select an imported firmware.');
      if (!project.build.lastBuild) throw projectError('NO_BUILD','Build the project firmware first.');
      const {receipt} = project.build.lastBuild;
      if (project.primary===false && !receipt?.device) {
        throw projectError('BUILD_TARGET_MISMATCH','Build firmware for this controller before loading it.');
      }
      validateBuildDevice(productFor(project),receipt);
      if (verifyBuild&&project.build.lastBuild.sourceFingerprint!==await digestFiles(project.files)) throw projectError('STALE_BUILD','The source files changed. Build again before testing.');
      return {source:await restoreFirmwareSource(store,project,project.build.lastBuild),selection:{type:'build'}};
    }
    if (source==='import') return {source:await restoreFirmwareSource(store,project,project.build.imported),selection:{type:'import'}};
    if (source==='catalog') {
      const item=firmwaresForProduct(catalog.firmwares,productFor(project)).find(item=>item.id===firmwareId);
      if (!item||['unavailable','unverified'].includes(item.status)||!item.source) throw projectError('UNKNOWN_FIRMWARE','Select a compatible, runnable catalog firmware.');
      return {source:item.source,selection:{type:'scene',firmwareId}};
    }
    if (source==='remote') {
      if (!remoteSource || Object.keys(remoteSource).some(key=>!['url','manifestUrl','sha256','bootMode'].includes(key)) ||
          Number(typeof remoteSource.url==='string')+Number(typeof remoteSource.manifestUrl==='string')!==1 ||
          remoteSource.sha256!==undefined&&!/^[a-f0-9]{64}$/i.test(remoteSource.sha256) ||
          remoteSource.bootMode!==undefined&&!['rom','app-direct'].includes(remoteSource.bootMode)) {
        throw projectError('INVALID_FIRMWARE_SOURCE','Use one remote BIN or manifest URL with an optional SHA-256.');
      }
      let url;
      try { url=new URL(remoteSource.url ?? remoteSource.manifestUrl); } catch { /* Report a bounded source error below. */ }
      if (!url || !['https:','http:'].includes(url.protocol) || url.username || url.password) {
        throw projectError('INVALID_FIRMWARE_SOURCE','Use an HTTP or HTTPS firmware URL without credentials.');
      }
      return {source:{...remoteSource},selection:{type:'scene'}};
    }
    if (!project.scene?.firmware) throw projectError('NO_FIRMWARE_SOURCE','Select a project firmware source or build its source files.');
    return {source:project.scene.firmware,selection:{type:'scene'}};
  };
  const service = {
    describe(controllerId) {
      const project = targetView(controllerId), derived = project.build, target = firmwareBuildTarget(productFor(project));
      return {connected:!!client, profile:target?.profile ?? null, profiles:[...profiles], device:target?.device ?? null,
        artifact:derived.lastBuild ?? null, localFirmware:!!derived.imported,selection:derived.selection??null};
    },
    async inspect(controllerId){
      const project=targetView(controllerId),check=sourceGuard(controllerId),product=productFor(project);
      const info=await inspectFirmwareBuild(project,product);
      check();
      return {...info,hostTickHz,connected:!!client,canBuild:supportsProduct(product,{controllerId})};
    },
    attached:() => !!client,
    tickHz:()=>hostTickHz,
    supportsProduct,
    async connect(options) {
      const candidate = createFirmwareClient(options);
      const health = await candidate.health();
      client = health.buildAvailable===false ? null : candidate;
      hostTickHz=client&&Number.isSafeInteger(health.freertosTickHz)&&health.freertosTickHz>0&&health.freertosTickHz<=1000?health.freertosTickHz:null;
      deviceBinding = !!client && Array.isArray(health.profiles);
      profiles = !client ? [] : deviceBinding ? health.profiles.map(profile=>profile.profile) : [health.profile];
      notify(emit,{type:'build-connection',connected:!!client,profile:health.profile,profiles:[...profiles]});
      return {connected:!!client,profile:health.profile,profiles:[...profiles],llm:health.llm ?? null};
    },
    disconnect() {
      client = null;
      profiles = [];
      hostTickHz=null;
      deviceBinding = false;
      notify(emit,{type:'build-connection',connected:false});
    },
    async build(transaction,{controllerId}={}) {
      const actualClient = client;
      if (!actualClient) throw projectError('BUILD_HOST_NOT_CONNECTED','Connect the ESP-IDF build host.');
      const scoped = routeEnabled(controllerId);
      if (scoped && typeof applyTargetBuild!=='function') throw targetUnavailable();
      const source = targetView(controllerId);
      const checkSource=sourceGuard(controllerId);
      const scope = sourceScope(source);
      const assertCurrent = () => {
        transaction.assertCurrent();
        return checkSource();
      };
      const emitBuild = value => notify(emit,scoped ? {...value,controllerId} : value);
      const product = productFor(source), target = firmwareBuildTarget(product);
      if (!target || !supportsProduct(product,{controllerId})) {
        throw projectError('BUILD_TARGET_UNAVAILABLE','The connected build host does not offer a profile for this controller.');
      }
      const binding = deviceBinding ? target : {};
      const sourceFingerprint = await digestFiles(source.files);
      assertCurrent();
      let result;
      try {
        result = await actualClient.build({files:source.files,...binding},{
          signal:transaction.signal,
          onProgress:value => emitBuild({type:'build-progress',value}),
          onLog:line => emitBuild({type:'build-log',line}),
        });
      } catch (cause) {
        transaction.signal?.throwIfAborted();
        const diagnostics = (cause.details?.diagnostics || []).slice(0,40).map(({path,line,column,severity,message}) =>
          ({path,line,column,severity,message}));
        emitBuild({type:'build-diagnostics',diagnostics});
        const primary = diagnostics.find(item=>item.severity==='error');
        const code = /^[A-Z][A-Z0-9_]{0,63}$/.test(cause.code || '') ? cause.code : 'BUILD_FAILED';
        throw projectError(code, primary
          ? `${primary.path}:${primary.line} ${String(primary.message).slice(0,400)}`
          : 'The firmware host could not complete compilation. See the build log.');
      }
      validateBuildDevice(product,result.receipt);
      assertCurrent();
      const encoded = await preserveFirmwareSource(store,result.source,{group:'build',kind:'derived',...scope});
      const context=assertCurrent();
      const {resources,...selection} = encoded;
      const current = targetView(controllerId);
      const lastBuild = {...selection,sourceFingerprint,receipt:result.receipt};
      const nextBuild = {...current.build,lastBuild};
      delete nextBuild.unavailableBuild;
      const nextResources = [...current.resources.filter(item => item.type!=='firmware-file' || item.group!=='build'), ...resources];
      if (scoped) {
        await applyTargetBuild(controllerId,nextBuild,nextResources,{
          ...transaction,targetContext:context,assertCurrent,commit:operation=>{assertCurrent();return transaction.commit(operation);},
        });
      } else {
        transaction.commit(() => controller.apply([
          {type:'set',field:'build',value:nextBuild},
          {type:'set',field:'resources',value:nextResources},
        ]));
      }
      if (!scoped) {
        receipt = result.receipt;
        projectId = context.projectId;
      }
      emitBuild({type:'build-diagnostics',diagnostics:[]});
      emitBuild({type:'build-complete',receipt:result.receipt});
      return commandOutcome('executed',{
        ...result.receipt, sourceFingerprint, sourceFiles:Object.keys(source.files).length,...(scoped ? {controllerId,firmwareScopeId:scope.scopeId} : {}),
      });
    },
    async load({source,firmwareId,remoteSource,controllerId,prepareSource=prepareDownloadSource,recoverSource=recoverDownloadSource},signal) {
      try {
        const scoped = routeEnabled(controllerId);
        if (scoped && (typeof runtimeFor!=='function' || typeof configureTarget!=='function')) throw targetUnavailable();
        const project = targetView(controllerId);
        const context = scoped ? contextFor(controllerId) : projectContext(project);
        const assertCurrent = () => {
          signal?.throwIfAborted();
          assertRouteCurrent(controllerId,context);
        };
        pendingSelections.delete(controllerId);
        assertCurrent();
        const resolved=await resolveSource(project,{source,firmwareId,remoteSource});
        // Browser hosts can offer the publisher's human verification/recovery UI
        // for both human and model loads. Unassisted APIs get structured errors.
        const selected=prepareSource ? await prepareSource(resolved.source,{signal,controllerId}) : resolved.source;
        assertCurrent();
        const targetApi = scoped ? await runtimeFor(controllerId) : api;
        if (!targetApi) throw targetUnavailable();
        assertCurrent();
        const local = !!(selected.file || selected.files);
        const candidate = {...project.scene,firmware:local ? null : selected};
        if (scoped) await configureTarget(candidate,project,signal);
        else await configure(candidate,project,signal);
        assertCurrent();
        const cancel = () => { void targetApi.cancelPendingLoad().catch(()=>{}); };
        signal?.addEventListener('abort',cancel,{once:true});
        try {
          let result;
          const recovered=new Set();
          for (;;) {
            try { result=await targetApi.loadFirmware(selected);break; }
            catch(error) {
              assertCurrent();
              const key=JSON.stringify(error.details?.manifestRecovery?.artifact ?? {code:error.code,url:error.details?.url});
              if (!recoverSource || recovered.has(key) || recovered.size>=32 || !await recoverSource(error,selected,{signal,controllerId})) throw error;
              recovered.add(key);assertCurrent();
            }
          }
          assertCurrent();
          pendingSelections.set(controllerId,{context,selection:resolved.selection});
          return result;
        } finally {
          signal?.removeEventListener('abort',cancel);
        }
      } catch(error) {
        const messages={
          FIRMWARE_AUTH_REQUIRED:'Firmware download requires publisher verification. Open this controller’s Firmware panel and choose Load to complete verification, then retry.',
          FETCH_ABORTED:'Firmware download or verification was cancelled. The firmware was not loaded; retry from this controller’s Firmware panel.',
          RECOVERY_CANCELLED:'Firmware download recovery was cancelled. Retry from this controller’s Firmware panel.',
        };
        if (Object.hasOwn(messages,error.code)) throw projectError(error.code,messages[error.code]);
        if (typeof error.code==='string'&&error.code.startsWith('CAPTCHA_')) throw projectError(error.code,
          'Publisher verification could not finish. Open this controller’s Firmware panel to retry verification or use the publisher’s download page and import the exact firmware.');
        throw error;
      }
    },
    takeSelection(context,{controllerId}={}) {
      const value = pendingSelections.get(controllerId);
      pendingSelections.delete(controllerId);
      if (!value) return null;
      try {
        assertRouteCurrent(controllerId,value.context);
        if (context!==undefined) assertRouteContext(context,value.context,controllerId);
      } catch { return null; }
      return value.selection;
    },
    async selectedLocalSource(project=controller.get()) {
      if (project.scene?.firmware||project.build.selection?.type==='scene') return null;
      if (!project.build.imported&&!project.build.lastBuild) return null;
      try {
        const resolved=await resolveSource(project,{verifyBuild:false});
        return resolved.source.file||resolved.source.files?resolved.source:null;
      } catch (error) {
        if (error.code==='BUILD_TARGET_MISMATCH'||error.code==='BUILD_UNAVAILABLE') return null;
        throw error;
      }
    },
    recordImport(project,source) {
      return preserveFirmwareSource(store,source,sourceScope(project)).then(value => {
        if (!value) return project;
        const {resources,...imported} = value;
        if(project.build.imported?.fingerprint===imported.fingerprint&&project.build.selection?.type==='import'&&!project.scene?.firmware)return project;
        return {...project,scene:project.scene?{...project.scene,firmware:null}:project.scene,build:{...project.build,imported,selection:{type:'import'}},resources:[
          ...project.resources.filter(item=>item.type!=='firmware-file'||item.group!=='import'), ...resources,
        ]};
      });
    },
    lastReceipt(controllerId) {
      if (routeEnabled(controllerId)) return targetView(controllerId).build.lastBuild?.receipt ?? null;
      return controller.getContext().projectId===projectId ? receipt : null;
    },
  };
  return service;
}

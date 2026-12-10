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

function fileWithPath(bytes,path) {
  safeProjectPath(path);
  const file = new File([bytes],path.split('/').at(-1));
  Object.defineProperty(file,'webkitRelativePath',{value:path});
  return file;
}

export async function preserveFirmwareSource(store,source,{group='import',kind='source'}={}) {
  if(source?.bootMode!==undefined&&!['app-direct','rom'].includes(source.bootMode))throw projectError('INVALID_FIRMWARE_SOURCE','Unsupported local firmware boot mode.');
  const files = source?.files ?? (source?.file ? [source.file] : []);
  if (!files.length) return null;
  const resources = [];
  for (const [index,file] of files.entries()) {
    const path = safeProjectPath(file.webkitRelativePath || file.name);
    const value = await store.putAsset(await file.arrayBuffer(),{kind,mime:file.type || 'application/octet-stream'});
    resources.push({
      id:resourceId(group,index,value.sha256), type:'firmware-file', group,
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
    files.push(fileWithPath(bytes,resource.path));
  }
  if (selection.format === 'image') {
    if (files.length !== 1) throw projectError('INVALID_FIRMWARE_SOURCE','A merged image uses exactly one file.');
    return {file:files[0],...(selection.bootMode?{bootMode:selection.bootMode}:{})};
  }
  return {format:'build',files};
}

export function createFirmwareBuildService({controller,store,api,catalog,configureProject,emit=()=>{}}) {
  let client = null;
  let profiles = [];
  let deviceBinding = false;
  let receipt = null;
  let projectId = null;
  let pendingSelection = null;
  const productFor = project => catalog.products.find(item => item.id===project.scene?.productId);
  const supportsProduct = (product = productFor(controller.get())) => {
    const target = firmwareBuildTarget(product);
    return !!client && !!target && profiles.includes(target.profile);
  };
  const configure = configureProject || (async (scene,project) => api.configureProject
    ? api.configureProject(scene,await hashProjectBytes(project.projectId),{system:project.system?.type==='aiesp-system'?project.system:null})
    : api.configure(scene));
  const resolveSource = async (project,{source='project',firmwareId,verifyBuild=true}={}) => {
    const selection = project.build.selection;
    if (source==='project') source=selection?.type==='build'?'build':selection?.type==='import'?'import':selection?.type==='scene'?'scene':project.scene?.firmware?'scene':project.build.imported?'import':'build';
    if (source==='build') {
      if (!project.build.lastBuild) throw projectError('NO_BUILD','Build the project firmware first.');
      validateBuildDevice(productFor(project),project.build.lastBuild.receipt);
      if (verifyBuild&&project.build.lastBuild.sourceFingerprint!==await digestFiles(project.files)) throw projectError('STALE_BUILD','The source files changed. Build again before testing.');
      return {source:await restoreFirmwareSource(store,project,project.build.lastBuild),selection:{type:'build'}};
    }
    if (source==='import') return {source:await restoreFirmwareSource(store,project,project.build.imported),selection:{type:'import'}};
    if (source==='catalog') {
      const item=firmwaresForProduct(catalog.firmwares,productFor(project)).find(item=>item.id===firmwareId);
      if (!item||['unavailable','unverified'].includes(item.status)||!item.source) throw projectError('UNKNOWN_FIRMWARE','Select a compatible, runnable catalog firmware.');
      return {source:item.source,selection:{type:'scene',firmwareId}};
    }
    if (!project.scene?.firmware) throw projectError('NO_FIRMWARE_SOURCE','Select a project firmware source or build its source files.');
    return {source:project.scene.firmware,selection:{type:'scene'}};
  };
  const service = {
    describe() {
      const project = controller.get(), derived = project.build, target = firmwareBuildTarget(productFor(project));
      return {connected:!!client, profile:target?.profile ?? null, profiles:[...profiles], device:target?.device ?? null,
        artifact:derived.lastBuild ?? null, localFirmware:!!derived.imported,selection:derived.selection??null};
    },
    attached:() => !!client,
    supportsProduct,
    async connect(options) {
      const candidate = createFirmwareClient(options);
      const health = await candidate.health();
      client = health.buildAvailable===false ? null : candidate;
      deviceBinding = !!client && Array.isArray(health.profiles);
      profiles = !client ? [] : deviceBinding ? health.profiles.map(profile=>profile.profile) : [health.profile];
      notify(emit,{type:'build-connection',connected:!!client,profile:health.profile,profiles:[...profiles]});
      return {connected:!!client,profile:health.profile,profiles:[...profiles],llm:health.llm ?? null};
    },
    disconnect() {
      client = null;
      profiles = [];
      deviceBinding = false;
      notify(emit,{type:'build-connection',connected:false});
    },
    async build(transaction) {
      const actualClient = client;
      if (!actualClient) throw projectError('BUILD_HOST_NOT_CONNECTED','Connect the ESP-IDF build host.');
      const source = controller.get();
      const product = productFor(source), target = firmwareBuildTarget(product);
      if (!target || !supportsProduct(product)) {
        throw projectError('BUILD_TARGET_UNAVAILABLE','The connected build host does not offer a profile for this controller.');
      }
      const binding = deviceBinding ? target : {};
      const sourceFingerprint = await digestFiles(source.files);
      transaction.assertCurrent();
      let result;
      try {
        result = await actualClient.build({files:source.files,...binding},{
          signal:transaction.signal,
          onProgress:value => notify(emit,{type:'build-progress',value}),
          onLog:line => notify(emit,{type:'build-log',line}),
        });
      } catch (cause) {
        const diagnostics = (cause.details?.diagnostics || []).slice(0,40).map(({path,line,column,severity,message}) =>
          ({path,line,column,severity,message}));
        notify(emit,{type:'build-diagnostics',diagnostics});
        const primary = diagnostics.find(item=>item.severity==='error');
        const code = /^[A-Z][A-Z0-9_]{0,63}$/.test(cause.code || '') ? cause.code : 'BUILD_FAILED';
        throw projectError(code, primary
          ? `${primary.path}:${primary.line} ${String(primary.message).slice(0,400)}`
          : 'The firmware host could not complete compilation. See the build log.');
      }
      validateBuildDevice(product,result.receipt);
      transaction.assertCurrent();
      const encoded = await preserveFirmwareSource(store,result.source,{group:'build',kind:'derived'});
      transaction.assertCurrent();
      const {resources,...selection} = encoded;
      const current = controller.get();
      const lastBuild = {...selection,sourceFingerprint,receipt:result.receipt};
      transaction.commit(() => controller.apply([
        {type:'set',field:'build',value:{...current.build,lastBuild}},
        {type:'set',field:'resources',value:[
          ...current.resources.filter(item => item.type!=='firmware-file' || item.group!=='build'), ...resources,
        ]},
      ]));
      receipt = result.receipt;
      projectId = source.projectId;
      notify(emit,{type:'build-diagnostics',diagnostics:[]});
      notify(emit,{type:'build-complete',receipt});
      return commandOutcome('executed',{
        ...receipt, sourceFiles:Object.keys(source.files).length,
      });
    },
    async load({source,firmwareId},signal) {
      const project = controller.get();
      const context=projectContext(project);pendingSelection=null;
      const resolved=await resolveSource(project,{source,firmwareId}),selected=resolved.source;
      signal?.throwIfAborted();
      assertProjectContext(controller.getContext(),context);
      const local = !!(selected.file || selected.files);
      const candidate = {...project.scene,firmware:local ? null : selected};
      await configure(candidate,project,signal);
      signal?.throwIfAborted();
      assertProjectContext(controller.getContext(),context);
      const cancel = () => { void api.cancelPendingLoad().catch(()=>{}); };
      signal?.addEventListener('abort',cancel,{once:true});
      try {
        const result = await api.loadFirmware(selected);
        signal?.throwIfAborted();
        assertProjectContext(controller.getContext(),context);
        pendingSelection={context,selection:resolved.selection};
        return result;
      } finally {
        signal?.removeEventListener('abort',cancel);
      }
    },
    takeSelection(context) {
      const value=pendingSelection;pendingSelection=null;
      if (!value) return null;
      try{assertProjectContext(context,value.context);}catch{return null;}
      return value.selection;
    },
    async selectedLocalSource(project=controller.get()) {
      if (project.scene?.firmware||project.build.selection?.type==='scene') return null;
      if (!project.build.imported&&!project.build.lastBuild) return null;
      try {
        const resolved=await resolveSource(project,{verifyBuild:false});
        return resolved.source.file||resolved.source.files?resolved.source:null;
      } catch (error) {
        if (error.code==='BUILD_TARGET_MISMATCH') return null;
        throw error;
      }
    },
    recordImport(project,source) {
      return preserveFirmwareSource(store,source).then(value => {
        if (!value) return project;
        const {resources,...imported} = value;
        if(project.build.imported?.fingerprint===imported.fingerprint&&project.build.selection?.type==='import'&&!project.scene?.firmware)return project;
        return {...project,scene:project.scene?{...project.scene,firmware:null}:project.scene,build:{...project.build,imported,selection:{type:'import'}},resources:[
          ...project.resources.filter(item=>item.type!=='firmware-file'||item.group!=='import'), ...resources,
        ]};
      });
    },
    lastReceipt() { return controller.getContext().projectId===projectId ? receipt : null; },
  };
  return service;
}

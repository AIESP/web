import {createDefaultScene,validateScene} from '../catalog.js';
import {firstFirmware} from '../catalog-selection.js';
import {stackomaDemoId,workbenchEntry} from '../shared-startup.js';
import {lapTitle} from './examples/stackoma-v6/road-ui-results.js';
import {readProLocation} from './navigation.js';
import {chipForBoard} from '../app-image.js';
import {commandOutcome, createCommandRegistry} from './commands.js';
import {assertProjectContext,projectContext,applyProjectChanges,createProject, createProjectController, importProject, exportProject, projectError} from './project.js';
import {createOpfsProjectBlobs, createProjectStore, hashProjectBytes} from './project-storage.js';
import {createWorkspaceController} from './workspace.js';
import {createProjectFromStarter} from './project-starters.js';
import {recoverMissingBuilds} from './firmware/build-recovery.js';
import {createFirmwareBuildService} from './firmware/build-service.js';
import {updateSerialCommands} from './serial-commands.js';
import {actuatorControlExample} from './system/actuator-firmware.js';
import {DEFAULT_FIRMWARE_TEMPLATE} from './firmware/client.js';
import {registerWorkbenchTools, summarizeRun} from './project-tools.js';
import {registerModelEditorTools} from './models/editor-tools.js';
import {projectControllerBindings,stackomaControllerConflicts,controllerMechanicalReferences,ownsControllerRoster,describeControllerContext} from './controller-identity.js';
import {buildProjectShare, readProjectShare} from './project-sharing.js';
import {createRunTimeline} from './timeline.js';
import {createControllerRuntimes} from './controller-runtimes.js';
import {applyProjectTargetChanges,assertProjectTargetContext,listProjectTargets,resolveProjectTarget,projectFirmwareResourceId,projectTargetStorageIdentity} from './project-targets.js';
import {forkProjectDocument} from './project.js';

const same = (left,right) => JSON.stringify(left)===JSON.stringify(right);
const reports = (callback,value) => {
  try { callback(value); } catch { /* Observers do not write project state. */ }
};

function coreScene(scene) {
  if (!scene) return null;
  const {view,...runtime} = scene;
  return runtime;
}
const uiScene = project => project.scene && {...project.scene,view:project.workspace.sceneView || project.scene.view};
const runtimeConfiguration = value => [coreScene(value.scene),value.product?.id,value.firmware,value.storage?.scope,
  !!value.productSystem,...['scope','slot','supported','present','mounted','bytes','format'].map(key=>value.sdCard?.[key]),
];
const knowledgeEncoder = new TextEncoder();
const KNOWLEDGE_FACT_BYTES = 4500;

function createBrowserStore() {
  const hasOpfs = typeof globalThis.navigator?.storage?.getDirectory==='function' &&
    typeof globalThis.navigator?.locks?.request==='function' && !!globalThis.indexedDB;
  return createProjectStore({blobs:hasOpfs ? createOpfsProjectBlobs() : null});
}

export async function createWorkbenchServices({
  api,catalog,getScene,getAccessoryPreview,legacyFirmware=null,releaseInputs=async()=>{},applyAssemblyGraph,createTargetRuntime,defaultExample=false,
  pageUrl=globalThis.location?.href,viewportWidth=()=>globalThis.innerWidth || 1440,
  storage,store,
  browserFetch=globalThis.fetch,onStartupProgress,deferDemoModel=false,onError=()=>{},onProjectFirmware=()=>{},prepareFirmwareSource,recoverFirmwareSource,
  replacePageUrl=url=>globalThis.history?.replaceState(null,'',url),
}) {
  if (!pageUrl) throw projectError('NO_PAGE_URL','The project workbench requires a page URL.');
  const location = new URL(pageUrl);
  const {demo,view}=readProLocation(pageUrl);
  const ownsStore=!store;
  if(storage===undefined){try{storage=globalThis.localStorage;}catch{storage=null;}}
  if(demo)store=createProjectStore({indexedDB:null,name:'aiesp-demo-'+demo.id});
  else store??=createBrowserStore();
  const activeKey = `aiesp:v3:active:${new URL('.',location).pathname}`;
  const memoryGet = key => { if(demo)return null; try { return storage?.getItem(key); } catch { return null; } };
  const memorySet = (key,value) => { if(demo)return; try { storage?.setItem(key,value); } catch {} };
  const fragment = new URLSearchParams(location.hash.slice(1));
  const catalogValidator = scene => validateScene(scene,catalog);
  const openExample = async () => {
    const {openStackomaV6Example}=await import('./examples/stackoma-v6/starter.js');
    return openStackomaV6Example({store,validateScene:catalogValidator,fetchImpl:browserFetch,onProgress:onStartupProgress});
  };
  const legacyKey = activeKey + ':legacy';
  let legacyProjectId = memoryGet(legacyKey);
  let loaded = null;
  let initial = null,modelDownload;
  if(demo){
    // Do not use openExample(): it can return a previously modified project.
    // Never recover from a failed preset by launching an arbitrary local file.
    const english=globalThis.document?.documentElement?.lang?.startsWith('en');
    const name=demo.runLap?'Stackoma · '+lapTitle({scenarioId:demo.scenarioId??'circle-lap'},(zh,en)=>english?en:zh):'XIAO Robot Kit';
    const options={validateScene:catalogValidator,fetchImpl:browserFetch};
    if(deferDemoModel&&demo.starter==='seeed-xiao-robot-kit'){
      const [{prepareDemoModel},{prepareXiaoRobotDemo}]=await Promise.all([
        import('./examples/demo-model.js'),import('./examples/seeed-xiao-robot-kit/starter.js'),
      ]);
      ({initial,download:modelDownload}=await prepareDemoModel({
        template:await prepareXiaoRobotDemo(options),name,store,onError:error=>reports(onError,error),
        whenPreviewReady:()=>workbench?.projectModels?.initialViewReady,
      }));
    }else{
      const receipt=await createProjectFromStarter({starter:demo.starter,name},{store,...options,onProgress:onStartupProgress});
      initial=loaded=receipt.project;
    }
    if(initial.scene.productId!==demo.productId||initial.workspace.guestNetwork!=='offline'){
      throw projectError('INVALID_EXAMPLE','The demo must use the expected controller and an offline guest.');
    }
  } else if (fragment.has('project')) initial = readProjectShare(fragment.get('project'),pageUrl);
  else if(view.projectId){
    // A direct link must not activate a different project, import a legacy
    // page, or create a replacement project when the requested ID is absent.
    try{
      initial=loaded=await store.load(view.projectId);
      if(!loaded)throw projectError('LOCAL_PROJECT_NOT_FOUND','The linked project is not saved in this browser.');
    }catch(error){
      if(ownsStore)store.close();
      throw error;
    }
  }
  if (!initial && !fragment.has('scene') && memoryGet(activeKey)) {
    loaded = await store.load(memoryGet(activeKey));
    initial = loaded;
  }
  if (!initial && defaultExample && !fragment.has('scene') && !fragment.has('recording') && !legacyProjectId && !legacyFirmware) {
    try { initial=loaded=await openExample(); }
    catch(error) { reports(onError,error); }
  }
  const fresh = (options={}) => {
    const selected=options.productId?createDefaultScene(catalog,options.productId):options.scene||createDefaultScene(catalog,getScene()?.productId);
    if(options.productId){const entry=firstFirmware(catalog.firmwares,catalog.products.find(item=>item.id===options.productId));if(entry?.source)selected.firmware=structuredClone(entry.source);}
    return createProject({...options,scene:selected,files:{...DEFAULT_FIRMWARE_TEMPLATE,...options.files}});
  };
  // Old page logs have no project identity. Only the first import of the
  // page itself can adopt them, never a selected, restored or shared project.
  const importingPage=!initial&&!legacyProjectId&&!fragment.has('scene')&&!fragment.has('project');
  if (!initial) {
    initial = fresh({name:'设备实验台',scene:getScene()});
    if (!legacyProjectId && !fragment.has('scene')) {
      legacyProjectId=initial.projectId;
    }
  }
  onStartupProgress?.({phase:'configure'});
  if(loaded)initial=await recoverMissingBuilds(initial,store,catalogValidator);
  const controller = createProjectController(initial,{validateScene:catalogValidator});
  modelDownload?.watchProject(controller);
  const listeners = new Set();
  const publish = event => { for (const listener of listeners) reports(listener,event); };
  const runtimes = createControllerRuntimes({primary:api,createRuntime:createTargetRuntime,onEvent:publish,onError});
  const firmware = createFirmwareBuildService({controller,store,api,catalog,emit:publish,
    prepareDownloadSource:prepareFirmwareSource,recoverDownloadSource:recoverFirmwareSource,
    configureProject:async (next,value,signal)=>{
      signal?.throwIfAborted();assertProjectContext(controller.getContext(),projectContext(value));
      return api.configureProject(next,await namespace(value),{system:systemOf(value)});
    },
    firmwareResourceId:projectFirmwareResourceId,
    runtimeFor:targetId=>runtimes.get(targetId),
    async configureTarget(scene,target,signal) {
      const value=controller.get();
      const expected=controller.getTargetContext(target.id);
      if (target.primary) await releaseInputs();
      const identity=projectTargetStorageIdentity(value,target.id,{legacyPrimary:value.projectId===legacyProjectId});
      const scope=identity===null ? null : await hashProjectBytes(identity);
      signal?.throwIfAborted();
      assertProjectTargetContext(controller.get(),expected);
      await runtimes.suspendLinks();
      signal?.throwIfAborted();assertProjectTargetContext(controller.get(),expected);
      runtimes.rememberTargetConfiguration(target.id);
      return runtimes.get(target.id).configureProject(scene,scope,{system:systemOf(target)});
    },
    applyTargetBuild(id,build,resources,transaction) {
      return transaction.commit(()=>controller.applyTargets([{type:'setFirmware',targetId:id,build,resources}],{
        expectedTarget:transaction.targetContext,
      }));
    },
  });
  const timeline = createRunTimeline(api,{runtimes});
  const layout = createWorkspaceController(initial.workspace.layout,{
    width:viewportWidth(), onChange:event => publish({type:'workspace',state:event.state}),
  });
  let revisionSaved = loaded?.revision ?? null;
  let managed = 0, workbench = null, queue = Promise.resolve(),selectedControllerId=null;
  let state = await api.observe(), capabilities = await api.capabilities();
  let previousNetworkEnabled;

  const exclusive = fn => {
    const job = queue.then(fn);
    queue = job.catch(()=>{});
    return job;
  };
  const namespace = value => value.projectId===legacyProjectId ? null : hashProjectBytes(value.projectId);
  const systemOf = value => value.system?.type==='aiesp-system' ? value.system : null;
  const offline = value => value.workspace.guestNetwork==='offline' || value.projectId==='example-stackoma-v6';
  const recoveringSources = new Map();
  let sourceRecovery = null;
  const recoverProjectSources = async (value,error) => {
    if(!['STORAGE_CORRUPT','STORAGE_UNAVAILABLE'].includes(error?.code)||error.assetKind!=='source')return false;
    const {canRestoreStackomaV6Asset,restoreStackomaV6Assets}=await import('./examples/stackoma-v6/starter.js');
    if(!canRestoreStackomaV6Asset(value,error))return false;
    let pending=recoveringSources.get(value.projectId);
    if(!pending) {
      pending=(async()=>{
        // Recover the saved baseline only. A planned controller/mechanical edit
        // must not be persisted while its runtime admission is still pending.
        const saved=await store.load(value.projectId);
        if(!saved||!canRestoreStackomaV6Asset(saved,error))return false;
        try {if(await store.getAsset(error.assetSha256))return true;} catch(current) {if(!['STORAGE_CORRUPT','STORAGE_UNAVAILABLE'].includes(current.code))throw current;}
        const receipt=await restoreStackomaV6Assets(saved,{store,validateScene:catalogValidator,fetchImpl:browserFetch,error,expectedRevision:saved.revision});
        if(!receipt)return false;
        const english=globalThis.document?.documentElement?.lang?.startsWith('en');
        const message=english
          ? 'Missing built-in source files were restored from the verified example package. Your project edits and device Flash/TF data were retained.'
          : '缺失的内置源文件已从校验通过的示例包恢复。你的项目修改以及设备 Flash / TF 数据均已保留。';
        sourceRecovery={type:'source-assets-recovered',projectId:saved.projectId,assetCount:receipt.recoveredAssetCount,message};
        publish(sourceRecovery);
        return true;
      })();
      recoveringSources.set(value.projectId,pending);
      void pending.finally(()=>{if(recoveringSources.get(value.projectId)===pending)recoveringSources.delete(value.projectId);}).catch(()=>{});
    }
    return pending;
  };
  const withSourceRecovery = async (value,action) => {
    try {return await action();}
    catch(error) {if(!await recoverProjectSources(value,error))throw error;return action();}
  };
  const setPrimaryNetwork = async isolated => {
    if (!api.readNetwork || !api.configureNetwork) return;
    if (isolated) {
      previousNetworkEnabled ??= (await api.readNetwork()).enabled;
      await api.configureNetwork({enabled:false});
    } else if (previousNetworkEnabled!==undefined) {
      await api.configureNetwork({enabled:previousNetworkEnabled});
      previousNetworkEnabled=undefined;
    }
  };
  const targetSignature = (value,target) => JSON.stringify([coreScene(target.scene),target.system,offline(value),target.build.selection,
    target.build.imported?.fingerprint,target.build.lastBuild?.fingerprint]);
  const prepareTargets = async value => {
    if (!value.controllers) return {id:value.projectId};
    const {primaryId, links} = value.controllers;
    const targets = await Promise.all(value.controllers.targets.filter(({id})=>id!==primaryId).map(async ({id})=>{
      const target=resolveProjectTarget(value,id);
      const source=await withSourceRecovery(value,()=>firmware.selectedLocalSource(target));
      const signature=targetSignature(value,target);
      return {id,scene:target.scene,system:systemOf(target),source,signature,
        namespace:await hashProjectBytes(projectTargetStorageIdentity(value,id)),offline:offline(value)};
    }));
    return {id:value.projectId,primaryId,links,targets};
  };
  const syncScene = (operations,next,current) => {
    if (next && !same(coreScene(next),coreScene(current.scene))) {
      operations.push({type:'set',field:'scene',value:next});
      if (next.productId!==current.scene?.productId && !operations.some(item=>item.field==='system')) {
        operations.push({type:'set',field:'system',value:{}});
      }
    }
  };
  const sceneOperations = (next,current) => {
    const operations=[];syncScene(operations,next,current);
    if(next.productId!==current.scene?.productId||next.firmware)operations.push({type:'set',field:'build',value:{...current.build,selection:{type:'scene'}}});
    return operations;
  };
  const prepareScene = async value => {
    const desired=uiScene(value);
    if (!desired) throw projectError('NO_SCENE','Select a controller for this project.');
    const [localSource, preparedNamespace, targets]=await Promise.all([
      withSourceRecovery(value,()=>firmware.selectedLocalSource(value)),namespace(value),prepareTargets(value),
    ]);
    return {desired,localSource,namespace:preparedNamespace,system:systemOf(value),targets,offline:offline(value)};
  };
  const applyPreparedScene = async (prepared,signal,assertCurrent=()=>{},onChanged=()=>{}) => {
    await releaseInputs();
    signal?.throwIfAborted();
    const before=await api.observe();
    assertCurrent();
    try {
      const result=await api.configureProject(prepared.desired,prepared.namespace,{system:prepared.system});
      onChanged();
      await setPrimaryNetwork(prepared.offline);
      return result;
    } catch(error) {
      // Runtime preparation can reject after replacing the scene or detaching
      // firmware. Observe actual identity; advancing guest stats alone is safe.
      try {const actual=await api.observe();state=actual;if(!same(runtimeConfiguration(actual),runtimeConfiguration(before)))onChanged();}
      catch(observeError){reports(onError,observeError);}
      throw error;
    }
  };
  const applyScene = async (value,signal) => {
    const prepared=await prepareScene(value),result=await applyPreparedScene(prepared,signal);
    if(!same(coreScene(result.scene),coreScene(prepared.desired)))throw projectError('PROJECT_CONFIGURATION_CHANGED','The configured device changed while opening the project.');
    await runtimes.configure(prepared.targets,{signal});
    return {localSource:prepared.localSource,state:result};
  };
  const reflectFirmware = async (source,value=controller.get()) => {
    try{await onProjectFirmware(source,{projectId:value.projectId,productId:value.scene?.productId,context:controller.getContext()});}catch(error){reports(onError,error);}
  };
  const restoreAfterConfiguration = async expected => {
    // Restore only a configuration this operation actually changed, and only
    // while its old project/session still owns the controller. A validation
    // rejection must never reset a guest that is still running unchanged.
    try {
      assertProjectContext(controller.getContext(),expected,{allowRevisionAdvance:true});
      const current=controller.get(),guard=controller.getContext(),prepared=await prepareScene(current);
      assertProjectContext(controller.getContext(),guard);
      state=await applyPreparedScene(prepared,undefined,()=>assertProjectContext(controller.getContext(),guard));
      await runtimes.configure(prepared.targets);
      const nextCapabilities=await api.capabilities();assertProjectContext(controller.getContext(),guard);
      capabilities=nextCapabilities;controller.beginEpoch({external:true});await reflectFirmware(prepared.localSource);
    } catch(error) { reports(onError,error); }
  };
  const configureSceneNow = async (next,transaction) => {
    transaction?.assertCurrent();
    const validation=catalogValidator(next);if(!validation.valid)throw projectError('INVALID_SCENE','The selected device configuration is invalid.');
    const current=controller.get(),expected=controller.getContext(),operations=sceneOperations(next,current);
    if(next.productId!==current.scene?.productId&&ownsControllerRoster(current))throw projectError('PROJECT_CONTROLLER_REQUIRED','Replace one explicit project controller with configureTarget instead of changing the assembled project primary scene.');
    const candidate=operations.length?applyProjectChanges(current,operations,{validateScene:catalogValidator}).project:current;
    let changed=false;managed++;
    try {
      const scope=await namespace(candidate);assertProjectContext(controller.getContext(),expected);
      const result=await applyPreparedScene({desired:next,namespace:scope,system:systemOf(candidate),offline:offline(candidate)},transaction?.signal,()=>{
        assertProjectContext(controller.getContext(),expected);transaction?.assertCurrent();
      },()=>{changed=true;});
      if(!same(coreScene(result.scene),coreScene(next)))throw projectError('PROJECT_CONFIGURATION_CHANGED','The configured device changed while updating the project.');
      const nextCapabilities=await api.capabilities();
      const commit=()=>{
        const latest=controller.get();assertProjectContext(latest,expected,{allowRevisionAdvance:!transaction});
        // Normal source edits can continue while the runtime configures. They
        // must not be overwritten by a draft made before the asynchronous call.
        if(!same([latest.scene,latest.build,latest.system],[current.scene,current.build,current.system]))throw projectError('STALE_CONTEXT','The executable project configuration changed before this device update.');
        if(operations.length)controller.apply(operations,{expected:controller.getContext()});
        controller.beginEpoch({external:!transaction});
      };
      if(transaction)transaction.commit(commit);else commit();
      state=result;capabilities=nextCapabilities;return result;
    } catch(error) {
      if(changed)await restoreAfterConfiguration(expected);
      throw error;
    } finally {managed--;}
  };
  const changeTargets = (changes,transaction) => {
    const expected=controller.getContext();
    return exclusive(async()=>{
      assertProjectContext(controller.getContext(),expected);transaction?.assertCurrent();
      const current=controller.get();
      const planned=applyProjectTargetChanges(current,changes,{expected,validateScene:catalogValidator}).project;
      try {
        await runtimes.configure(await prepareTargets(planned),{signal:transaction?.signal});
        assertProjectContext(controller.getContext(),expected);transaction?.assertCurrent();
        const commit=()=>controller.applyTargets(changes,{expected,now:planned.updatedAt});
        const result=transaction ? transaction.commit(commit) : commit();
        return listProjectTargets(result.project);
      } catch(error) {
        try { await runtimes.configure(await prepareTargets(controller.get())); }
        catch(restoreError) { reports(onError,restoreError); }
        throw error;
      }
    });
  };
  const addTarget = ({id,name,productId,firmware='separate'},transaction) => {
    const product=catalog.products.find(item=>item.id===productId);
    if (!product?.runtime?.board) throw projectError('INVALID_CONTROLLER','Choose a controller with a supported runtime.');
    const scene=createDefaultScene(catalog,productId);
    const separate=firmware==='separate';
    const target={id,name:name||product.name,scene,...(separate?{}:{firmwareScopeId:'primary'})};
    const changes=[{type:'add',target,...(separate?{firmware:{files:DEFAULT_FIRMWARE_TEMPLATE}}:{})}];
    if (separate && controller.getTarget('primary').firmware.root==='') changes.unshift({type:'setFirmwareRoot',root:'firmware/primary/',targetId:'primary'});
    return changeTargets(changes,transaction);
  };
  const configureTarget = (id,input={},transaction) => {
    const {scene:nextScene,system:nextSystem,name,expected=controller.getTargetContext(id)}=structuredClone(input);
    return exclusive(async()=>{
      const assertCurrent=()=>{
        const current=controller.get();
        if(expected.targetId)assertProjectTargetContext(current,expected);else assertProjectContext(controller.getContext(),expected);
        transaction?.assertCurrent();
      };
      assertCurrent();
      const current=controller.get(),target=controller.getTarget(id),scene=nextScene ?? target.scene;
      if(scene.productId!==target.scene.productId && projectControllerBindings(current,id).some(binding=>binding.productId!==scene.productId)) {
        throw projectError('CONTROLLER_BOUND','This controller is mounted in the mechanical assembly. Detach or update its bindings before replacing it.');
      }
      let system=nextSystem;
      if (system?.type==='aiesp-system') {
        const {validateSystemSpec}=await import('./system/system-spec.js');
        const board=catalog.products.find(item=>item.id===scene.productId)?.runtime?.board;
        try { system=validateSystemSpec(system,board,{productId:scene.productId,accessoryIds:(scene.accessories??[]).map(item=>item.id)}); }
        catch(cause) { throw projectError('INVALID_SYSTEM_SPEC',cause.message); }
      } else if (system!==undefined && (!system || Object.keys(system).length)) {
        throw projectError('INVALID_SYSTEM_SPEC','Use a validated system description or an empty object.');
      }
      const changes=[{type:'configure',targetId:id,...(nextScene===undefined?{}:{scene}),
        ...(system===undefined?{}:{system}),...(name===undefined?{}:{name})}];
      const planned=applyProjectTargetChanges(current,changes,{validateScene:catalogValidator}).project;
      const plannedTarget=resolveProjectTarget(planned,id);
      const runtimeChanged=targetSignature(current,target)!==targetSignature(planned,plannedTarget);
      const preparedTargets=runtimeChanged ? await prepareTargets(planned) : null;
      const prepared=id==='primary'&&runtimeChanged ? await prepareScene(planned) : null;
      let primaryChanged=false;
      managed++;
      try {
        assertCurrent();
        let result=state,nextCapabilities=capabilities;
        if(prepared) {
          result=await applyPreparedScene(prepared,transaction?.signal,assertCurrent,()=>{primaryChanged=true;});
          if(!same(coreScene(result.scene),coreScene(prepared.desired)))throw projectError('PROJECT_CONFIGURATION_CHANGED','The configured controller changed during this update.');
          nextCapabilities=await api.capabilities();
        }
        if(preparedTargets)await runtimes.configure(preparedTargets,{signal:transaction?.signal});
        assertCurrent();
        const commit=()=>{
          controller.applyTargets(changes,{expected:controller.getContext(),expectedTarget:expected.targetId?expected:undefined});
          if(runtimeChanged)controller.beginTargetEpoch(id);
        };
        if(transaction)transaction.commit(commit);else commit();
        if(prepared){state=result;capabilities=nextCapabilities;await reflectFirmware(prepared.localSource);}
        publish({type:'controller-configured',controllerId:id});
        return controller.getTarget(id);
      } catch(error) {
        if(primaryChanged)await restoreAfterConfiguration(projectContext(current));
        else if(runtimeChanged) {
          try { await runtimes.configure(await prepareTargets(controller.get())); }
          catch(restoreError) { reports(onError,restoreError); }
        }
        throw error;
      } finally {managed--;}
    });
  };
  const removeTarget = (id,{detachBindings=false,expected=controller.getContext()}={},transaction) => exclusive(async()=>{
    const assertCurrent=()=>{assertProjectContext(controller.getContext(),expected);transaction?.assertCurrent();};
    assertCurrent();
    if(id==='primary')throw projectError('PRIMARY_TARGET_REQUIRED','The project primary instance cannot be removed.');
    if(typeof detachBindings!=='boolean')throw projectError('INVALID_ARGUMENTS','Choose explicitly whether to detach mechanical bindings.');
    const current=controller.get();controller.getTarget(id);
    const {plant,bodyIds,attached}=controllerMechanicalReferences(current,id);
    const bindings=projectControllerBindings(current,id);
    if((bindings.length||attached.length||plant)&&!detachBindings)throw projectError('CONTROLLER_BOUND','This controller owns mechanical bindings or a physical system. Explicitly detach these bindings when removing it.');
    const otherBodies=new Set(listProjectTargets(current).filter(other=>other.id!==id).flatMap(other=>resolveProjectTarget(current,other.id).system?.plant?.bodies?.map(body=>body.id) ?? []));
    if(attached.some(binding=>otherBodies.has(binding.bodyId)))throw projectError('AMBIGUOUS_BODY_BINDING','Mechanical body IDs overlap between controllers. Assign distinct body IDs before detaching this controller.');
    await runtimes.removeTarget(id,{signal:transaction?.signal,
      async prepare(){
        try {
          assertCurrent();
          let preparedProject=current;
          if(detachBindings&&attached.length){
            const editor=workbench?.projectModels;
            if(!editor?.prepareDetachBodies)throw projectError('MODEL_DETACH_UNAVAILABLE','Open Models before detaching this controller so current mechanical poses can be preserved.');
            const prepared=await editor.prepareDetachBodies(bodyIds,{project:current,controllerId:id});
            assertCurrent();
            if(prepared.context)assertProjectContext(controller.getContext(),prepared.context);
            if(!Array.isArray(prepared.models))throw projectError('INVALID_MODEL_DETACH','The model editor did not return prepared detached models.');
            preparedProject={...current,models:prepared.models};
          }
          if(detachBindings){
            const {detachModelProductBindings}=await import('./model-electronics.js');
            assertCurrent();
            const detached=detachModelProductBindings(preparedProject,id,{hideSource:true});
            preparedProject={...preparedProject,models:detached.models};
          }
          const changes=[{type:'remove',targetId:id,...(detachBindings&&preparedProject.models!==undefined?{models:preparedProject.models}:{})}];
          const planned=applyProjectTargetChanges(current,changes,{expected,validateScene:catalogValidator}).project;
          assertCurrent();return {changes,now:planned.updatedAt};
        } catch(error) {modelFailure(error);}
      },
      commit(prepared){assertCurrent();const commit=()=>controller.applyTargets(prepared.changes,{expected,now:prepared.now});if(transaction)transaction.commit(commit);else commit();},
    });
    return listProjectTargets(controller.get());
  });
  const restoreExampleControllers = async () => {
    const before=controller.get(),expected=controller.getContext();
    if(!stackomaControllerConflicts(before).length)throw projectError('EXAMPLE_RESTORE_NOT_NEEDED','The built-in controller identities already match this assembly.');
    const {readStackomaV6ControllerDefinitions}=await import('./examples/stackoma-v6/starter.js');
    const definitions=await readStackomaV6ControllerDefinitions({validateScene:catalogValidator,fetchImpl:browserFetch});
    assertProjectContext(controller.getContext(),expected);
    // Restore only controller definitions. User model assets, source scopes,
    // binary resources and persistent Flash/TF are never replaced or cleared.
    for(const definition of definitions) {
      if(!listProjectTargets(controller.get()).some(target=>target.id===definition.id)) {
        const retained=controller.get().controllers?.firmwareScopes.find(scope=>scope.id===definition.id);
        if(retained)await changeTargets([{type:'add',target:{...definition,firmwareScopeId:retained.id}}]);
        else await addTarget({id:definition.id,name:definition.name,productId:definition.scene.productId,firmware:'separate'});
      }
      const current=controller.getTarget(definition.id);
      if(current.scene.productId===definition.scene.productId && (!definition.system?.type || current.system?.type==='aiesp-system'))continue;
      const scene={...definition.scene,firmware:current.scene.firmware,view:current.scene.view};
      await configureTarget(definition.id,{scene,system:definition.system ?? {},name:definition.name,
        expected:controller.getTargetContext(definition.id)});
    }
    return listProjectTargets(controller.get());
  };
  const getControllerContext = (id,options={}) => {
    const current=controller.get();
    const selected=id ?? (listProjectTargets(current).some(target=>target.id===selectedControllerId)?selectedControllerId:'primary');
    return describeControllerContext(current,controller.getTarget(selected),id=>catalog.products.find(product=>product.id===id),{locale:globalThis.document?.documentElement?.lang??'zh-CN',...options});
  };
  const selectController = (id,{focus=true,active=true}={}) => {
    const target=controller.getTarget(id);
    selectedControllerId=id;
    publish({type:'controller-selected',controllerId:id,focus,active});
    return {controllerId:id,productId:target.scene.productId,name:catalog.products.find(item=>item.id===target.scene.productId)?.name ?? target.scene.productId};
  };
  const modelFailure=error=>{throw typeof error.code==='string'&&/^[A-Z_]+$/.test(error.code) ? projectError(error.code,error.message) : error;};
  const editMesh = async (command,input,transaction) => {
    try {
      const mesh=await import('./models/imported-mesh.js');
      transaction?.assertCurrent();
      const current=controller.get(),expected=controller.getContext();
      const result=command==='remove' ? mesh.removeImportedMesh(current,input.id) : mesh.editImportedMesh(current,input);
      const commit=()=>controller.apply(result.operations,{expected});
      if(transaction)transaction.commit(commit);else commit();
      return result.model ?? {id:input.id};
    } catch(error) { modelFailure(error); }
  };
  const meshTools = {
    download:id=>modelDownload?.pending&&id===modelDownload.modelId?modelDownload.state:null,
    async inspect(input,transaction) {
      try {
        if(modelDownload?.modelId===input.id)modelDownload.assertReady();
        const {readImportedMesh}=await import('./models/imported-mesh.js');
        const value=await readImportedMesh({...input,project:controller.get(),store,signal:transaction?.signal});
        transaction?.assertCurrent();
        return value;
      } catch(error) { modelFailure(error); }
    },
    edit:(input,transaction)=>editMesh('edit',input,transaction),
    remove:(id,transaction)=>editMesh('remove',{id},transaction),
  };
  const consumeSharedLocation = () => {
    // The Pro shell records the new project after successful activation.
    // Standalone callers without navigation still consume one-shot URLs.
    if(!replacePageUrl)return;
    for(const key of ['project','scene','recording','autostart','autoplay'])fragment.delete(key);
    location.hash=fragment.toString();replacePageUrl(location.href);
  };
  const saveProjectNow = async ({scene,layout:ui}={}) => {
    modelDownload?.assertReady();
    const current = controller.get();
    const actual = scene ?? state.scene;
    const updates = [];
    if (!managed) syncScene(updates,actual,current);
    if (updates.length) controller.apply(updates);
    const workspace = {...controller.get().workspace,layout:layout.get(),
      ...(actual?.view ? {sceneView:actual.view} : {}), ...(ui ? {ui} : {}),
    };
    if (!same(workspace,controller.get().workspace)) controller.setPresentation(workspace);
    const value = controller.get();
    const result = await withSourceRecovery(value,()=>store.save(value,{expectedRevision:revisionSaved}));
    if (controller.getContext().projectId===value.projectId) {
      revisionSaved = value.revision;
      memorySet(activeKey,value.projectId);
      if(value.projectId===legacyProjectId)memorySet(legacyKey,legacyProjectId);
    }
    return result;
  };
  const saveProject = (options={}) => {
    const expected=controller.getContext();
    return exclusive(async()=>{
      const current=controller.getContext();
      if (options.background && (modelDownload?.pending || expected.projectId!==current.projectId || expected.epoch!==current.epoch)) return null;
      assertProjectContext(current,expected,{allowRevisionAdvance:true});
      if (options.scene&&!same(coreScene(options.scene),coreScene(state.scene))) {
        if (options.background) return null;
        throw projectError('STALE_SCENE','The device changed before this save. Save its current state instead.');
      }
      return saveProjectNow({...options,scene:state.scene||options.scene});
    });
  };
  const registryCapabilities = () => ({
    builder:firmware.attached() && listProjectTargets(controller.get()).some(target=>{
      const product=catalog.products.find(item=>item.id===target.productId);
      return firmware.supportsProduct?.(product,{controllerId:target.id}) ?? chipForBoard(product?.runtime?.board)==='esp32s3';
    }),
    imu:!!capabilities.controlledStep?.rawImu, assembly:typeof api.assemblyObserve==='function',
    system:!!state.productSystem || !!controller.get().controllers?.targets.some(target=>target.system?.type==='aiesp-system'),
    plant:!!state.productSystem?.plant || !!controller.get().controllers?.targets.some(target=>target.system?.plant),
    workbench:!!workbench, multicontroller:runtimes.multiple,
  });
  const registry = createCommandRegistry({
    getContext:controller.getContext, changeSince:controller.changeSince, getCapabilities:registryCapabilities,
    onEvent:event=>publish({...event,type:'command',commandEvent:event.type}),
  });
  const executeRegistered = registry.execute;
  registry.execute = async (name,args={},options={}) => {
    const result = await executeRegistered(name,args,options);
    if (result.ok && result.context.projectId===controller.getContext().projectId) {
      const time = result.value?.time ?? result.value?.guestTime ?? state.stats?.time;
      if (name.startsWith('run_') || name.startsWith('system_') || name==='firmware_load') {
        const tapeArgs=name==='system_environment'||name==='system_device_fault' ? {controllerId:system.targetId(),...args} : args;
        timeline.capture(name,tapeArgs,result.value);
      }
      if (name.startsWith('system_') || name.startsWith('run_') || name.startsWith('firmware_')) {
        timeline.note(name,time,{stage:result.stage});
      }
    }
    return result;
  };
  const execute = async (name,args={},options={}) => {
    const result = await registry.execute(name,args,options);
    if (!result.ok) {
      const error=projectError(result.error.code,result.error.message);
      if (result.error.details) error.details=result.error.details;
      throw error;
    }
    return result.value;
  };
  const runtimeAction = (transaction,effect,{advancesEpoch=false,operations=[],firmwareControllerId,resetControllers=false}={}) => exclusive(async()=>{
    transaction.assertCurrent();
    managed++;
    try {
      const result = await effect();
      transaction.assertCurrent();
      state = await api.observe();
      capabilities = await api.capabilities();
      transaction.assertCurrent();
      transaction.commit(()=>{
        let current = controller.get();
        const selected=firmwareControllerId===undefined ? firmware.takeSelection(transaction.context) :
          firmware.takeSelection(undefined,{controllerId:firmwareControllerId});
        if (selected && firmwareControllerId!==undefined) {
          const target=controller.getTarget(firmwareControllerId);
          controller.applyTargets([
            {type:'configure',targetId:firmwareControllerId,scene:result.scene},
            {type:'setFirmware',targetId:firmwareControllerId,build:{...target.build,selection:selected}},
          ]);
          current=controller.get();
        } else if(selected)operations.push({type:'set',field:'build',value:{...current.build,selection:selected}});
        syncScene(operations,state.scene,current);
        if (operations.length) controller.apply(operations);
        if (advancesEpoch) {
          if (firmwareControllerId && firmwareControllerId!=='primary') controller.beginTargetEpoch(firmwareControllerId);
          else controller.beginEpoch();
          if (resetControllers && runtimes.multiple) {
            for (const target of listProjectTargets(controller.get())) if (!target.primary) controller.beginTargetEpoch(target.id);
          }
        }
      });
      if (firmwareControllerId && firmwareControllerId!=='primary') {
        const value=controller.get();
        runtimes.rememberTargetConfiguration(firmwareControllerId,targetSignature(value,controller.getTarget(firmwareControllerId)));
      }
      if (result?.status) return commandOutcome('executed',summarizeRun(result));
      if (result?.accepted) return commandOutcome('accepted',result);
      return commandOutcome('executed',result);
    } finally { managed--; }
  });
  const system = {
    targetId:()=>selectedControllerId && listProjectTargets(controller.get()).some(target=>target.id===selectedControllerId) ? selectedControllerId :
      systemOf(controller.get()) ? 'primary' : controller.get().controllers?.targets.find(target=>!!systemOf(target))?.id ?? 'primary',
    selectTarget:selectController,
    describe(controllerId=this.targetId()) {
      const value=controller.getTarget(controllerId);
      return {controllerId:value.id,configured:!!systemOf(value),active:value.primary ? !!state.productSystem : null,
        available:value.primary ? !!capabilities.productSystem?.configurable : !!systemOf(value)};
    },
    async example(mechanics,controllerId=this.targetId(),actuatorPreset) {
      const {scene}=controller.getTarget(controllerId);
      const board=catalog.products.find(item=>item.id===scene?.productId)?.runtime?.board;
      const {benchBus}=await import('./system/electronics.js');
      if (!benchBus(board)) throw projectError('UNSUPPORTED_SYSTEM_BOARD',
        globalThis.document?.documentElement?.lang?.startsWith('en')
          ? 'This controller has no simulated PCA9685 bus. Select Core2 v1.1 or StopWatch, or create a Servo and wheel project.'
          : '当前主控还不支持 PCA9685 总线仿真。请切换到 Core2 v1.1 或 StopWatch，也可以新建「舵机与车轮」项目。');
      const {createBenchSystemSpec}=await import('./system/system-spec.js');
      try {return createBenchSystemSpec({board,mechanics,actuatorPreset});}
      catch (cause) {throw projectError('INVALID_SYSTEM_SPEC',cause.message);}
    },
    async controlExample(controllerId=this.targetId(),transaction) {
      const target=controller.getTarget(controllerId);
      const spec=await this.validate(systemOf(target),controllerId);
      const example=actuatorControlExample(spec);
      const current=controller.get(), path='main/main.c', expectedContent=DEFAULT_FIRMWARE_TEMPLATE[path];
      const canInstall=controllerId==='primary' && !current.controllers && !current.scene.firmware &&
        !Object.keys(current.build??{}).length && Object.keys(current.files).length===1 &&
        current.files[path]===expectedContent && !workbench?.sourceSelection?.dirty &&
        current.workspace.serialCommands===undefined;
      if (!transaction) return {...example,controllerId,canInstall};
      transaction.assertCurrent();
      if (!canInstall) throw projectError('SOURCE_NOT_BLANK','Only a blank, unmodified single-controller template can be initialized.');
      const workspace=updateSerialCommands(current.workspace,target,example.commands);
      const changes=transaction.commit(()=>controller.apply([
        {type:'writeFile',path,expectedContent,content:example.source},
        {type:'set',field:'workspace',value:workspace},
      ],{expected:controller.getContext()}));
      return commandOutcome('applied',{controllerId,path,commands:example.commands.length,
        files:changes.files.map(({path,addedLines,removedLines,startLine})=>({path,addedLines,removedLines,startLine}))});
    },
    async validate(spec,controllerId=this.targetId()) {
      const {validateSystemSpec} = await import('./system/system-spec.js');
      const {scene}=controller.getTarget(controllerId);
      const board=catalog.products.find(item=>item.id===scene?.productId)?.runtime?.board;
      try {
        return validateSystemSpec(spec,board,{
          productId:scene?.productId,accessoryIds:(scene?.accessories ?? []).map(item=>item.id),
        });
      }
      catch (cause) { throw projectError('INVALID_SYSTEM_SPEC',cause.message); }
    },
    async selectScene(next) {
      await releaseInputs();
      return api.configureProject(next,await namespace(controller.get()),{system:null});
    },
    async apply(spec,transaction,controllerId=this.targetId()) {
      const selected = spec===null ? null : await this.validate(spec,controllerId);
      if (controllerId!=='primary') {
        await changeTargets([{type:'configure',targetId:controllerId,system:selected||{}}],transaction);
        return commandOutcome('applied',{controllerId,configured:!!selected});
      }
      return runtimeAction(transaction,async()=>{
        await releaseInputs();
        transaction.assertCurrent();
        return api.configureSystem(selected);
      },{advancesEpoch:true,operations:[{type:'set',field:'system',value:selected||{}}]});
    },
    async setMounts({base='project',mounts,controllerId=this.targetId()},transaction) {
      const systemSpec=base==='example' ? await this.example(true,controllerId) : systemOf(controller.getTarget(controllerId));
      if (!systemSpec?.plant) {
        throw projectError('NO_MECHANICAL_SYSTEM','Apply a mechanical system first or explicitly choose the example base.');
      }
      await this.apply({...systemSpec,plant:{...systemSpec.plant,mounts}},transaction,controllerId);
      return commandOutcome('applied',{base,controllerId,mounts:controller.getTarget(controllerId).system.plant.mounts,requiresFirmwareLoad:controllerId==='primary'});
    },
  };
  const unsub = api.subscribe(event=>{
    if (event.type==='product-system') state={...state,productSystem:event.system};
    if (event.type==='stats') state={...state,stats:event.stats};
    if (event.type!=='state') return;
    const previous = state; state=event.state;
    if (managed) return;
    try {
      const updated = [];
      syncScene(updated,state.scene,controller.get());
      if (updated.length) controller.apply(updated);
      if (state.status!==previous.status && ['configured','loading'].includes(state.status)) controller.beginEpoch({external:true});
      void api.capabilities().then(value=>{capabilities=value;},onError);
    } catch (error) { onError(error); }
  });

  async function fetchStoredText(path,signal) {
    const response=await browserFetch(path,{signal,credentials:'omit',redirect:'error'});
    if (!response.ok) throw projectError('KNOWLEDGE_UNAVAILABLE','The versioned project reference is unavailable.');
    const input=await response.text();
    if (input.length>512_000) throw projectError('KNOWLEDGE_LIMIT','The selected catalog entry exceeds the reference budget.');
    return input;
  }
  async function getKnowledge(id,{query,limit,signal}) {
    const item=[...catalog.products,...catalog.accessories].find(entry=>entry.id===id);
    if (!item?.knowledgeUrl) throw projectError('KNOWLEDGE_UNAVAILABLE','No product knowledge is published for this ID.');
    const base=new URL('../knowledge/',import.meta.url);
    const url=new URL(item.knowledgeUrl,new URL('../',import.meta.url));
    if (!url.href.startsWith(base.href) || !url.pathname.endsWith('.json')) {
      throw projectError('KNOWLEDGE_UNAVAILABLE','This catalog entry needs a locally published knowledge file.');
    }
    const value=JSON.parse(await fetchStoredText(url,signal));
    const tokens=query.toLowerCase().trim().split(/\s+/u).filter(Boolean);
    const matched=(value.facts || []).filter(fact=>{
      const content=JSON.stringify(fact).toLowerCase();
      return tokens.every(token=>content.includes(token));
    });
    const facts=[];
    let byteCount=0;
    for (const fact of matched) {
      const size=knowledgeEncoder.encode(JSON.stringify(fact)).byteLength;
      if (byteCount+size>KNOWLEDGE_FACT_BYTES) continue;
      facts.push(fact);
      byteCount+=size;
      if (facts.length>=limit) break;
    }
    const sourceIds=new Set([...(value.summarySourceIds||[]),...facts.flatMap(fact=>fact.sourceIds||[])]);
    const sources=(value.sources || []).filter(source=>sourceIds.has(source.id)).slice(0,8)
      .map(({id,title,url})=>({id,title:title?.slice(0,160),url:url?.slice(0,500)}));
    const limitations=(value.limitations ?? value.unknowns ?? []).slice(0,6)
      .map(item=>String(item?.value ?? item).slice(0,240));
    return {id,summary:value.summary?.slice(0,500),revision:value.hardwareRevision,facts,sources,
      matchedFacts:matched.length,omittedFacts:matched.length-facts.length,limitations,updatedAt:value.updatedAt};
  }
  const createStarter=(args,tx)=>{
    if(args.starter==='copy')modelDownload?.assertReady();
    return createProjectFromStarter(args,{
      controller,fresh,catalog,store,validateScene:catalogValidator,fetchImpl:browserFetch,
      ...(tx?{checkCurrent:()=>tx.assertCurrent(),commit:operation=>tx.commit(operation)}:{}),
    });
  };
  const unbindTools = registerWorkbenchTools({registry,controller,api,catalog,runtimeAction,firmware,system,timeline,runtimes,getAccessoryPreview,
    targets:{list:()=>listProjectTargets(controller.get()),add:addTarget,remove:removeTarget,configure:configureTarget,
      select:(id,options)=>workbench?.selectController ? workbench.selectController(id,options) : selectController(id,options)},
    meshTools,
    applyAssembly:applyAssemblyGraph ? transaction=>applyAssemblyGraph(next=>exclusive(()=>configureSceneNow(next,transaction))) : undefined,
    getSelection:()=>layout.get().selection,getControllerContext,
    openPanel:id=>!!workbench?.openPanel(id),inspectObject:selection=>workbench?.inspectObject?.(selection),
    setWorkbenchSpace:async space=>{await workbench.setSpace(space);return {space:workbench.space,panel:workbench.stage,deviceView:state.scene?.view?.deviceView};},
    viewDevice:options=>workbench.viewDevice(options),
    captureDevice:options=>{
      if(!options?.runtime)modelDownload?.assertReady();
      return workbench.captureDevice(options);
    },
    createStarter,saveLocalProject:()=>workbench.saveProject(),
    downloadProject:checkCurrent=>workbench.downloadProject({zipOnly:true,checkCurrent}),
    downloadManual:checkCurrent=>workbench.downloadManual({checkCurrent,flushSource:false}),
    getModelPresentation:()=>workbench?.modelPresentation?.() ?? null,
    independentPositionM:sizeM=>workbench?.projectModels?.independentPositionM?.(sizeM),
    // The model panel is already mounted. Fit it without dismissing chat
    // on layouts that display the AI inspector as an overlay.
    fitModelAssembly:()=>workbench?.projectModels?.focusSelection?.({whole:true,reveal:false}),
    getStickerService:()=>workbench?.projectStickers ?? null,
    getPlayground:()=>workbench?.playground ?? null,
    getKnowledge,getSkill:(id,signal)=>fetchStoredText(new URL(`./skills/${id}.md`,import.meta.url),signal),
  });
  const noArgs={type:'object',properties:{},additionalProperties:false};
  const unbindEditorTools=registerModelEditorTools({registry,controller,store,system,catalog,configureTarget,
    getModelDownload:meshTools.download,
    getTargetScene:id=>id==='primary'?getScene():controller.getTarget(id).scene,
    openPanel:id=>!!workbench?.openPanel(id),getModelEditor:()=>workbench?.projectModels??null,
    getObserverCamera:()=>workbench?.observerCamera??null});
  for (const [name,description,handler,advancesEpoch] of [
    ['timeline_record','Start recording from the loaded firmware paused at a fixed RTC epoch.',(_,tx)=>runtimeAction(tx,()=>timeline.start(tx.context),{advancesEpoch:true}),true],
    ['timeline_stop','Stop recording controlled inputs and steps.',(_args,tx)=>tx.commit(()=>timeline.stop()),false],
    ['timeline_replay','Re-execute recorded input and steps from initial state with matching firmware and clean storage.',(_,tx)=>runtimeAction(tx,()=>timeline.replay(tx.context,tx.signal),{advancesEpoch:true}),true],
  ]) registry.register({name,description,inputSchema:noArgs,mutates:true,advancesEpoch},handler);

  const project = {
    controller,store,modelDownload,createProject:fresh,createStarter,importProject,exportProject,openExample,
    listTargets:()=>listProjectTargets(controller.get()),
    addTarget,
    configureTarget,
    restoreExampleControllers,
    selectController,
    getControllerContext,
    selectedControllerId:()=>selectedControllerId,
    removeTarget,
    async importTargetFirmware(id,input) {
      const expected=controller.getTargetContext(id),target=controller.getTarget(id);
      const source=typeof input?.arrayBuffer==='function'?{file:input,bootMode:'rom'}:input;
      const prepared=await firmware.recordImport(target,source);
      return exclusive(()=>{
        assertProjectTargetContext(controller.get(),expected);
        // Selecting a binary stages project data only. The running guest keeps
        // its worker, clock and media until the user explicitly loads it.
        return controller.applyTargets([{type:'configure',targetId:id,scene:prepared.scene},
          {type:'setFirmware',targetId:id,build:prepared.build,resources:prepared.resources}],{expectedTarget:expected});
      });
    },
    async loadTargetFirmware(input,{signal,prepareSource,recoverSource}={}) {
      const controllerId=input.controllerId ?? 'primary',context=controller.getContext(),targetContext=controller.getTargetContext(controllerId);
      const assertCurrent=()=>{signal?.throwIfAborted();assertProjectContext(controller.getContext(),context);assertProjectTargetContext(controller.get(),targetContext);};
      const transaction={context,signal,assertCurrent,commit(action){assertCurrent();return action();}};
      // The same target loader and runtime transaction as firmware_load, with
      // optional human verification hooks kept out of model tool arguments.
      await runtimeAction(transaction,()=>firmware.load({...input,controllerId,prepareSource,recoverSource},signal),
        {advancesEpoch:true,firmwareControllerId:controllerId});
      publish({type:'controller-firmware-loaded',controllerId});
      return runtimes.get(controllerId).observe();
    },
    async importMesh(file,options={}) {
      const {expected=controller.getContext(),...input}=options;
      try {
        const {prepareImportedMesh}=await import('./models/imported-mesh.js');
        assertProjectContext(controller.getContext(),expected);
        const prepared=await prepareImportedMesh({...input,file,project:controller.get(),store});
        assertProjectContext(controller.getContext(),expected);
        controller.apply(prepared.operations,{expected});
        return prepared.model;
      } catch(error) { modelFailure(error); }
    },
    editMesh(input,{expected=controller.getContext()}={}) {
      return editMesh('edit',input,{assertCurrent:()=>assertProjectContext(controller.getContext(),expected),
        commit:effect=>{assertProjectContext(controller.getContext(),expected);return effect();}});
    },
    removeMesh(id,{expected=controller.getContext()}={}) {
      return editMesh('remove',{id},{assertCurrent:()=>assertProjectContext(controller.getContext(),expected),
        commit:effect=>{assertProjectContext(controller.getContext(),expected);return effect();}});
    },
    get savedRevision() { return revisionSaved; },
    saveProject,
    async configureScene(next) {
      const expected=controller.getContext();
      return exclusive(async()=>{
        assertProjectContext(controller.getContext(),expected,{allowRevisionAdvance:true});
        return configureSceneNow(next);
      });
    },
    async recordLocalFirmware(source,{productId,context=controller.getContext(),isCurrent=()=>true}={}) {
      return exclusive(async()=>{
        assertProjectContext(controller.getContext(),context,{allowRevisionAdvance:true});
        const current=controller.get();
        if(!isCurrent()||productId&&productId!==current.scene?.productId)throw projectError('STALE_LOCAL_SOURCE','The local firmware selection changed.');
        const recorded=await firmware.recordImport(current,source);
        assertProjectContext(controller.getContext(),context,{allowRevisionAdvance:true});
        if(!isCurrent()||productId&&productId!==controller.get().scene?.productId)throw projectError('STALE_LOCAL_SOURCE','The local firmware selection changed.');
        managed++;
        try {
          if(recorded!==current){
            const latest=controller.get();
            controller.apply([
              {type:'set',field:'scene',value:{...latest.scene,firmware:null}},
              {type:'set',field:'build',value:{...latest.build,imported:recorded.build.imported,selection:{type:'import'}}},
              {type:'set',field:'resources',value:[...latest.resources.filter(item=>item.type!=='firmware-file'||item.group!=='import'),...recorded.resources.filter(item=>item.type==='firmware-file'&&item.group==='import')]},
            ]);
            controller.beginEpoch({external:true});
            if(!modelDownload?.pending)await saveProjectNow({scene:controller.get().scene});
            await releaseInputs();
            await api.configureProject(uiScene(controller.get()),await namespace(controller.get()),{system:systemOf(controller.get())});
            state=await api.observe();capabilities=await api.capabilities();
          }
          if(isCurrent())await reflectFirmware(source);
          return modelDownload?.pending ? null : await saveProjectNow({scene:state.scene});
        } finally {managed--;}
      });
    },
    async activateProject(value,{savedRevision=null,reason='open'}={}) {
      const origin=controller.getContext();
      registry.cancel({projectId:controller.getContext().projectId});
      return exclusive(async()=>{
        assertProjectContext(controller.getContext(),origin,{allowRevisionAdvance:true,allowEpochAdvance:true});
        const previousReceipt=await saveProjectNow();
        assertProjectContext(controller.getContext(),previousReceipt.project);
        const previous=controller.get(),expected=controller.getContext();
        const assertCurrent=()=>assertProjectContext(controller.getContext(),expected);
        let candidate=importProject(value,{validateScene:catalogValidator});
        if(savedRevision!==null){candidate=await store.load(candidate.projectId);if(!candidate)throw projectError('PROJECT_NOT_FOUND','This stored project was removed before it could be opened.');savedRevision=candidate.revision;}
        assertCurrent();
        if(candidate.projectId===previous.projectId) {
          if(savedRevision===null)throw projectError('PROJECT_CONFLICT','This project already exists. Open its latest saved version.');
          // The current project was just saved above. Reopening it needs no
          // runtime reset or speculative stored epoch ahead of the live guest.
          consumeSharedLocation();publish({type:'project-open',projectId:candidate.projectId,reason});return previousReceipt;
        }
        if(savedRevision!==null)candidate=await recoverMissingBuilds(candidate,store,catalogValidator);
        assertCurrent();
        const candidateLayout=createWorkspaceController(undefined,{width:viewportWidth()}).restore(candidate.workspace.layout,{width:viewportWidth()});
        const prepared=await prepareScene(candidate);assertCurrent();
        candidate={...candidate,workspace:{...candidate.workspace,layout:candidateLayout,...(prepared.desired.view?{sceneView:prepared.desired.view}:{})}};
        // Compute the exact activation epoch without changing the live controller.
        // Admission (including quota/assets/layout) finishes before the old guest
        // or active project is touched. A rejected runtime may leave a valid draft.
        const activation=createProjectController(previous,{validateScene:catalogValidator}).activate(candidate).project;
        const receipt=await withSourceRecovery(candidate,()=>store.save(activation,{expectedRevision:savedRevision}));assertCurrent();
        let changed=false,applied=false;
        managed++;
        try {
          const configured=await applyPreparedScene(prepared,undefined,assertCurrent,()=>{changed=true;});
          if(!same(coreScene(configured.scene),coreScene(prepared.desired)))throw projectError('PROJECT_CONFIGURATION_CHANGED','The configured device changed while opening the project.');
          await runtimes.configure(prepared.targets);assertCurrent();
          const nextCapabilities=await api.capabilities();assertCurrent();
          controller.activate(candidate);
          applied=true;
          layout.restore(candidateLayout,{width:viewportWidth()});
          timeline.clear();
          revisionSaved=receipt.project.revision;
          memorySet(activeKey,candidate.projectId);
          state=configured;capabilities=nextCapabilities;
          await reflectFirmware(prepared.localSource);
          consumeSharedLocation();
          publish({type:'project-open',projectId:candidate.projectId,reason});
          return receipt;
        } catch(error) {
          if(changed&&!applied)await restoreAfterConfiguration(expected);
          throw error;
        } finally { managed--; }
      });
    },
    async exportBundle(value) { modelDownload?.assertReady();return store.exportBundle(value); },
    async exportZip(value=controller.get()) {
      const {createProjectZip}=await import('./project-zip.js');
      modelDownload?.assertReady();
      return createProjectZip(importProject(value,{validateScene:catalogValidator}),{getAsset:hash=>store.getAsset(hash)});
    },
    async importArchive(input) {
      const {isProjectZip,readProjectZip}=await import('./project-zip.js');
      const options={validateScene:catalogValidator,expectedRevision:null};
      const fork=value=>forkProjectDocument(importProject(value,{validateScene:catalogValidator}));
      if(typeof input!=='string'&&await isProjectZip(input)){
        const archive=await readProjectZip(input,{validateScene:catalogValidator});
        return store.importArchive(fork(archive.project),archive.assets,options);
      }
      let value=input;
      if(typeof Blob!=='undefined'&&value instanceof Blob){if(value.size>128*1024*1024)throw projectError('BUNDLE_LIMIT','The project import exceeds its byte budget.');value=await value.text();}
      else if(value instanceof Uint8Array||value instanceof ArrayBuffer)value=new TextDecoder().decode(value);
      if(typeof value==='string'){if(new TextEncoder().encode(value).byteLength>128*1024*1024)throw projectError('BUNDLE_LIMIT','The project import exceeds its byte budget.');try{value=JSON.parse(value);}catch{throw projectError('INVALID_JSON','Cannot parse the project import.');}}
      if(value?.kind==='aiesp-project-bundle'){
        const imported=fork(value.project),supplied=new Set((value.assets||[]).map(asset=>asset.sha256));
        if(imported.resources.some(resource=>resource.storage==='local'&&!supplied.has(resource.sha256)))throw projectError('MISSING_ASSET','Import a complete project archive containing its original local files.');
        return store.importBundle({...value,project:imported},options);
      }
      if(value?.resources?.some(resource=>resource.storage==='local'))throw projectError('MISSING_ASSET','This project document references local files. Import its complete ZIP or JSON bundle.');
      return store.save(fork(value),options);
    },
    async importBundle(value) { return project.importArchive(value); },
    demo,
    ...(demo?{
      async saveDemoCopy(name){
        modelDownload?.assertReady();
        if(!storage)throw projectError('STORAGE_UNAVAILABLE','Cannot open a saved copy. Download a project ZIP instead.');
        const value=forkProjectDocument({...controller.get(),checkpoints:[]},{name});
        const assets=new Map();
        for(const {storage:kind,sha256,bytes,mime} of value.resources){
          if(kind==='local'&&!assets.has(sha256)){
            assets.set(sha256,{sha256,bytes,mime,data:await store.getAsset(sha256)});
          }
        }
        const destination=createBrowserStore();
        try{
          const saved=await destination.importArchive(value,[...assets.values()],{validateScene:catalogValidator,expectedRevision:null});
          if(!saved.persistent)throw projectError('STORAGE_UNAVAILABLE','Cannot save a persistent copy. Download a project ZIP instead.');
          storage.setItem(activeKey,saved.project.projectId);
          return saved;
        }finally{destination.close();}
      },
    }:{}),
    share:()=>{
      if(!demo)return buildProjectShare({...controller.get(),scene:getScene()},pageUrl);
      // After switching from the result bar, share the most recent guided
      // route. Never put local edits, controller IDs or agent input in a demo.
      const last=demo.runLap?workbench?.playground?.lap?.status():null;
      const route=last?.stage==='idle'?null:stackomaDemoId(last?.scenarioId);
      return workbenchEntry(pageUrl,{demo:route??demo.id});
    },
  };

  managed++;
  try {
    if (!loaded && initial.projectId===legacyProjectId && legacyFirmware && !fragment.has('scene') && !fragment.has('project')) {
      const recorded = await firmware.recordImport(initial,legacyFirmware);
      if (recorded!==initial) { controller.activate(recorded); initial=recorded; }
    }
    let configured;
    if (loaded || fragment.has('project') || initial.projectId!==legacyProjectId || !same(coreScene(initial.scene),coreScene(state.scene))) {
      configured=await withSourceRecovery(initial,()=>applyScene(initial));
    }
    state=await api.observe(); capabilities=await api.capabilities();
    await reflectFirmware(configured?.localSource??await firmware.selectedLocalSource(controller.get()));
    if(!modelDownload)await saveProjectNow();
  } finally { managed--; }

  return {
    project, registry, firmware, workspace:layout, system, timeline, runtimes, execute, importingPage,
    setWorkbench(value) { workbench=value;if(controller.get().workspace.ui)workbench?.restoreLayout?.(controller.get().workspace.ui); },
    subscribe(listener) { listeners.add(listener); return ()=>listeners.delete(listener); },
    get sourceRecovery() { return sourceRecovery ? {...sourceRecovery} : null; },
    dispose() { modelDownload?.dispose();unsub(); unbindEditorTools();unbindTools(); registry.close(); timeline.dispose(); store.close(); listeners.clear(); return runtimes.dispose(); },
  };
}

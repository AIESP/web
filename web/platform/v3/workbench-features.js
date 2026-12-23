import {createLocalModelProviderOptions, DEFAULT_FIRMWARE_HOST} from './firmware/client.js';
import {sourceBinding} from './firmware/source-navigation.js';
import {inspectFirmwareBuild} from './firmware/build-service.js';
import {firmwareRunContext,projectFirmwareType} from './firmware/run-context.js';
import {accessoryTestProject} from './accessory-tests.js';
import {mountAccessoryTests} from './accessory-tests-panel.js';
import {mountProjectModels} from './models/model-preview.js';
import {createProjectStickerService} from './project-stickers.js';
import {mountActuatorCatalog} from './system/actuator-catalog-ui.js';
import {benchBus} from './system/electronics.js';
import {mountModelProducts} from './model-products.js';
import {mountStackomaDrives} from './examples/stackoma-v6/drive-ui.js';
import {hasStackomaV6Assembly} from './examples/stackoma-v6/products.js';
import {projectModelProductBindings} from './model-electronics.js';
import {mountPlayground} from './playground/workbench.js';
import {mountTargetFirmware} from './firmware/target-panel.js';
import {controllerIdentity,projectControllerBindings,stackomaControllerConflicts,projectPlantBodies,controllerMechanicalReferences,ownsControllerRoster} from './controller-identity.js';
import {mechanicalPartsByBody} from './models/mechanical-models.js';
import {mechanicalDisplayName} from './models/mechanical-model-ui.js';
import {mountSerialCommands} from './serial-command-bar.js';
import {controllerDialog} from './controller-dialogs.js';
import {actuatorControlRoute} from './system/actuator-firmware.js';
import {mountInstruments} from './instruments.js';
import {mountObjectActions,confirmObjectAction} from './object-actions.js';

export function mountWorkbenchFeatures({workbench,services,api,sceneView,getProduct,getFirmwares=()=>[],onError}) {
  const {project,execute,firmware,timeline,runtimes,system} = services;
  const doc = workbench.mounts.buildOutput.ownerDocument;
  const english=doc.documentElement.lang.toLowerCase().startsWith('en');
  const tr=(zh,en)=>english ? en : zh;
  const cleanups = [];
  let firmwareController='primary',systemPanel,systemPending,systemPanelTarget,disposed=false;
  let refreshSystemSelection=()=>{};
  const firmwareArgs=id=>project.controller.get().controllers ? {controllerId:id} : {};
  let testPanel,testOwner,testRuntime;
  workbench.inspectRunSerial=(port,batch)=>showSerial('primary',port,batch);
  function showSerial(id,port,batch){
    if(!instruments.inspectSerial?.(id,port,batch)){
      if(batch){
        workbench.announce(tr('此批在该端口没有可查看的记录。可能没有输出、已清空或超出保留范围。','No retained output for this run on this port. It may have been silent, cleared or outside the buffer.'),true);
        return;
      }
      workbench.announce(tr('串口已变化，请重新测试。','Serial source changed. Run the check again.'),true);
      return;
    }
    showPanel('serial');
    doc.getElementById('serial-port')?.focus({preventScroll:true});
  }
  function bindTests(id,identity){
    if(!workbench.mounts.tests)return;
    const guest=runtimes.get(id);
    const key=JSON.stringify([project.controller.get().projectId,id,identity.name]);
    if(testOwner===key&&testRuntime===guest)return;
    testPanel?.();
    testOwner=key;testRuntime=guest;
    testPanel=mountAccessoryTests({container:workbench.mounts.tests,api:guest,
      project:accessoryTestProject(project.controller,id),controllerId:id,controllerName:identity.name,onError,
      serialRun:id==='primary'?()=>workbench.consoleView?.runs?.active:null,
      openSerial:workbench.consoleView?(port,batch)=>{
        if(disposed||firmwareController!==id||testRuntime!==guest)return;
        showSerial(id,port,batch);
      }:null});
  }
  cleanups.push(()=>testPanel?.());
  const create = (tag,label,style) => {
    const element = doc.createElement(tag);
    if (label) element.textContent=label;
    if (style) element.className=style;
    return element;
  };
  const button = (label,callback,style='v3-button') => {
    const node=create('button',label,style);
    node.type='button';
    node.addEventListener('click',()=>void Promise.resolve().then(callback).catch(onError));
    return node;
  };
  const labelInput = (label,type,value='') => {
    const field=create('label',null,'v3-field');
    const input=create('input');
    input.type=type; input.value=value; input.required=true; input.autocomplete='off';
    field.append(create('span',label),input);
    return {field,input};
  };
  const status = create('output',tr('编译宿主未连接',"Compiler host not connected"),'v3-muted');
  status.setAttribute('role','status');
  const host = create('details',null,'v3-model-connection');
  host.open=true;
  const form = create('form');
  const address=labelInput(tr('本机宿主地址','Local host address'),'url',DEFAULT_FIRMWARE_HOST);
  const pairing=labelInput(tr('当前配对令牌','Pairing token'),'password');
  pairing.input.setAttribute('data-private','true');
  const pairFile=create('input');
  pairFile.type='file'; pairFile.accept='.json,application/json';
  const uploadPair=create('label',null,'v3-field');
  uploadPair.append(create('span',tr('导入本机配对文件','Import local pairing file')),pairFile);
  const result=create('p',null,'v3-muted');
  const connect=button(tr('连接','Connect'),()=>{},'v3-button v3-primary');
  connect.type='submit';
  const hostActions=create('div',null,'v3-dialog-actions');
  hostActions.append(connect);
  form.append(address.field,pairing.field,uploadPair,create('p',
    tr('导入本机宿主生成的 pairing.json，可连接模型和 ESP-IDF。','Import pairing.json from the local host to connect the model and ESP-IDF.'),'helper'),result,hostActions);
  const hostGuide=create('a',tr('首次使用：安装、启动与配对指南','First use: installation, startup and pairing guide'),'helper');
  hostGuide.href='https://github.com/AIESP/web/blob/main/docs/platform/aiesp-3.0-build-host.md';hostGuide.target='_blank';hostGuide.rel='noopener noreferrer';form.append(hostGuide);
  result.setAttribute('role','status');
  host.append(create('summary',tr('本机宿主','Local host')),form);
  const thinking=workbench.mounts.modelSettings.querySelector('.v3-model-thinking');
  if(thinking)thinking.after(host);else workbench.mounts.modelSettings.prepend(host);
  async function connectLocal({baseUrl,token}) {
    const health=await firmware.connect({baseUrl,token});
    address.input.value=baseUrl;
    if (health.llm?.available && health.llm.model) {
      const [{createProvider},{createAgentSession}]=await Promise.all([import('./agent/provider.js'),import('./agent/session.js')]);
      const provider=createProvider({...createLocalModelProviderOptions({baseUrl,token,...health.llm}),apiKey:token,
        getImage:workbench.getImage,getThinkingMode:workbench.getThinkingMode});
      const agentSession=await createAgentSession({toolDiscovery:true,registry:services.registry,getContext:project.controller.getContext,
        changeSince:project.controller.changeSince,hasSourceDraft:()=>workbench.sourceSelection?.dirty,getControllerContext:()=>workbench.getControllerContext(),
        provider,onEvent:workbench.onAgentEvent});
      workbench.setAgentSession(agentSession,health.llm.model);
      result.textContent=tr('模型与宿主已配置。','Model and host configured.');
    } else {
      result.textContent=tr('构建宿主已连接，未配置模型转发。','Compiler connected. No model relay is configured.');
    }
    return health;
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    connect.disabled=true;
    try {
      const config={mode:'local',baseUrl:address.input.value.trim(),token:pairing.input.value.trim()};
      await connectLocal(config);
      workbench.closeSettings();
      await workbench.rememberModelConnection(config);
    } catch (error) { result.textContent=error.message; }
    finally { pairing.input.value=''; connect.disabled=false; }
  });
  pairFile.addEventListener('change',async()=>{
    const selected=pairFile.files?.[0];
    if (!selected) return;
    try {
      if (selected.size>16_384) throw new Error(tr('配对文件太大。',"The pairing file is too large."));
      const data=JSON.parse(await selected.text());
      if (typeof data.baseUrl!=='string' || !/^[a-f0-9]{64}$/.test(data.token || '')) throw new Error(tr('配对文件格式有误。',"Invalid pairing file."));
      address.input.value=data.baseUrl;
      pairing.input.value=data.token;
    } catch (error) { result.textContent=error.message; }
    finally { pairFile.value=''; }
  });
  const clearPairing=()=>{pairing.input.value='';pairFile.value='';};
  workbench.mounts.settings.addEventListener('close',clearPairing);
  cleanups.push(()=>workbench.mounts.settings.removeEventListener('close',clearPairing));
  void workbench.restoreModelConnection(connectLocal);
  const controls=create('div',null,'v3-code-toolbar');
  const targetCaption=create('strong',null,'v3-build-controller');
  const buildInfo=create('div',null,'v3-build-info');
  const freshness=create('output',null,'v3-build-freshness');
  const problems=create('div',null,'v3-build-problems');
  problems.setAttribute('aria-label',tr('编译诊断','Compiler diagnostics'));
  const sourceInfo=create('span',null,'v3-muted');
  const reviewSelected=button(tr('查看项目固件','Project firmware'),()=>workbench.showResource('firmware'),'v3-button v3-quiet');
  const sourceUse=create('div',null,'v3-source-use'),sourceHint=create('span');
  const reviewSource=button(tr('查看固件','Review firmware'),()=>workbench.showResource('firmware'),'v3-button v3-quiet');
  sourceHint.setAttribute('role','status');
  sourceUse.append(sourceHint,reviewSource);
  workbench.mounts.editor.before(sourceUse);
  const firmwareUse=create('p',null,'v3-firmware-use');
  workbench.mounts.resources.firmware.prepend(firmwareUse);
  const changedScopes=new Set();
  let guest,observedRuntime,stopObserving,updateUse=()=>{};
  function observeFirmware(id) {
    const runtime=runtimes.get(id);
    if(runtime===observedRuntime)return;
    stopObserving?.();observedRuntime=runtime;guest=null;
    let active=true,received=false;
    const inspect=state=>{
      if(!active)return;
      guest={productId:state.scene?.productId,status:state.status,firmware:state.firmware};
      updateUse();
    };
    const off=runtime.subscribe(event=>{if(event.type==='state'){received=true;inspect(event.state);}});
    stopObserving=()=>{active=false;off();};
    void runtime.observe().then(state=>{if(!received)inspect(state);},()=>{});
  }
  cleanups.push(()=>{stopObserving?.();sourceUse.remove();firmwareUse.remove();});
  let showMotionFeedback;
  const feedback=button(tr('查看机构反馈','Inspect motion'),()=>showMotionFeedback?.(),'v3-button v3-quiet');
  buildInfo.append(freshness,sourceInfo,reviewSelected,feedback);
  let buildVersion=0;
  function ownsEditorFile(id){
    const path=workbench.sourceSelection?.path;
    return !path||sourceBinding(project.controller.get(),path,id).controllerId===id;
  }
  const ownsVisibleFile=id=>workbench.space!=='program'||ownsEditorFile(id);
  const buildStates=new Map();
  const buildState=id=>{if(!buildStates.has(id))buildStates.set(id,{log:'',diagnostics:[],status:''});return buildStates.get(id);};
  const setBuildStatus=(id,message)=>{buildState(id).status=message;if(id===firmwareController)status.textContent=message;};
  function paintBuild() {
    const id=firmwareController,version=++buildVersion;
    const target=project.controller.getTarget(id),product=getProduct(target.scene.productId),saved=buildState(id);
    const ownsSource=ownsEditorFile(id),bound=workbench.space!=='program'||ownsSource,connected=firmware.attached();
    feedback.hidden=!workbench.mounts.motion || !target.system?.plant?.joints?.some(item=>item.kind==='revolute');
    const supported=firmware.supportsProduct(product,firmwareArgs(id));
    const dirty=ownsSource&&workbench.sourceSelection?.dirty;
    targetCaption.textContent=controllerIdentity(target,getProduct).name;
    targetCaption.title=target.firmware.root||'./';
    status.textContent=saved.status||(!connected?tr('编译宿主未连接','Compiler offline')
      :supported?tr('ESP-IDF 已连接','ESP-IDF connected'):tr('宿主缺少此主控的编译配置','No compiler profile for this board'));
    workbench.mounts.buildLog.textContent=saved.log;
    const root=target.firmware.root;
    const diagnostics=saved.diagnostics.map(item=>({...item,path:item.path?.startsWith(root)?item.path:root+(item.path??'')}));
    workbench.setBuildDiagnostics?.(diagnostics);
    problems.replaceChildren();
    for(const item of diagnostics){
      const action=button(`${item.path}:${item.line}:${item.column||1} · ${item.message}`,()=>workbench.goToSourceLocation(item),'v3-button v3-build-diagnostic');
      action.dataset.severity=item.severity;
      action.disabled=!Object.hasOwn(target.files,item.path?.slice(root.length));
      problems.append(action);
    }
    build.disabled=busy||!bound||!supported||!Object.keys(target.files).length;
    build.title=!bound?tr('请打开与主控关联的文件','Open a file bound to the controller')
      :!connected?tr('请先连接本机 ESP-IDF 宿主','Connect an ESP-IDF host first')
      :!supported?tr('宿主不支持此芯片','Unsupported chip'):targetCaption.textContent;
    stop.hidden=!activeBuild;
    connectHost.hidden=connected&&supported;
    load.disabled=true;
    load.textContent=runtimes.multiple?tr('装载构建产物','Load build'):tr('装载并运行','Load and run');
    const source=projectFirmwareType(target);
    const rate=firmware.tickHz();
    const timing=connected&&supported?(rate?`FreeRTOS ${rate} Hz`:tr('宿主未报告节拍','Host tick rate unknown')):null;
    observeFirmware(id);
    updateUse=()=>{
      const context=firmwareRunContext({target,guest,buildState:freshness.dataset.state,edited:changedScopes.has(target.firmware.scopeId),tr});
      sourceInfo.textContent=[product?.chip?.toUpperCase(),timing,context.selection,context.active].filter(Boolean).join(' · ');
      sourceUse.hidden=!context.showEditor||!workbench.sourceSelection?.path||!ownsSource;
      const line=[targetCaption.textContent,context.active||context.selection,context.hint].join(' · ');
      if(!sourceUse.hidden&&sourceHint.textContent!==line)sourceHint.textContent=line;
      firmwareUse.hidden=runtimes.multiple;
      if(!firmwareUse.hidden)firmwareUse.textContent=[targetCaption.textContent,context.selection,context.active,context.hint].filter(Boolean).join(' · ');
      targetFirmware?.setRunContext(context,target);
    };
    sourceInfo.title=timing&&!rate?tr('更新本机宿主并重新构建，以确认毫秒级定时。','Update the host and rebuild to verify millisecond timing.'):'';
    reviewSelected.textContent=source?tr('查看项目固件','Project firmware'):tr('选择固件','Choose firmware');
    function indicate(state,label){
      freshness.dataset.state=state;freshness.textContent=label;load.title=label;
      updateUse();
    }
    if(!bound)return indicate('unassigned',tr('当前文件未关联此主控，不能构建','This file is outside the controller scope'));
    if(dirty)return indicate('dirty',tr('源码有改动，构建时将保存','Edits will be saved on build'));
    if(target.build.unavailableBuild&&!target.build.lastBuild)return indicate('unavailable',tr('构建文件缺失，请重新构建','Missing build files. Rebuild to recover.'));
    if(!target.build.lastBuild)return indicate('missing',source==='import'||source==='scene'
      ?tr('固件与源码未核对','Firmware and source unverified'):tr('当前源码尚未构建','No build for these sources'));
    indicate('checking',tr('校验源码中…','Checking source…'));
    void inspectFirmwareBuild(target,product).then(info=>{
      if(version!==buildVersion||disposed)return;
      if(info.buildState==='current'){
        const builtRate=info.builtTickHz?`${info.builtTickHz} Hz`:tr('构建时节拍未知','Build tick unknown');
        indicate('current',[tr('构建与源码一致','Build matches source'),info.sourceFingerprint.slice(0,10),
          info.builtTickHz&&rate===info.builtTickHz?null:builtRate].filter(Boolean).join(' · '));
        load.disabled=busy;
      }else if(info.buildState==='mismatch')indicate('mismatch',tr('产物属于其他设备，请重新构建','Wrong device. Rebuild for this controller.'));
      else indicate('stale',tr('源码已变化，请重新构建','Source changed. Rebuild to load.'));
    }).catch(()=>{if(version===buildVersion)indicate('unknown',tr('无法校验产物，请重新构建','Cannot verify build. Rebuild to load.'));});
  }
  let activeBuild = null;
  let busy = false;
  const build=button(tr('构建',"Build"),async()=>{
    if (busy) return;
    const id=firmwareController;
    await workbench.flushSource?.();
    if(id!==firmwareController||!ownsVisibleFile(id)||busy)return;
    const pending=new AbortController();
    activeBuild=pending;busy=true; stop.disabled=false; build.disabled=true;
    buildState(id).log='';buildState(id).diagnostics=[];paintBuild();
    try {
      const receipt=await execute('firmware_build',project.controller.get().controllers?{controllerId:id}:{}, {signal:pending.signal});
      setBuildStatus(id,`${tr('构建完成','Build complete')} · ${receipt.target}`);
    } catch(error) {
      setBuildStatus(id,`${tr('构建失败','Build failed')} · ${error.message}`);
      // Compiler diagnostics already give a direct route to the offending line.
      if(!buildState(id).diagnostics.length)throw error;
    } finally {
      if (activeBuild===pending) activeBuild=null;
      busy=false;stop.disabled=true;paintBuild();
    }
  },'v3-button v3-primary');
  build.disabled=!firmware.attached();
  const stop=button(tr('停止构建',"Stop build"),()=>activeBuild?.abort());
  stop.disabled=true;
  const load=button(tr('装载并运行','Load and run'),async()=>{
    if(busy)return;
    const id=firmwareController;
    await workbench.flushSource?.();
    if(busy||id!==firmwareController||!ownsVisibleFile(id))return;
    busy=true;paintBuild();
    try{
      await execute('firmware_load',{source:'build',...firmwareArgs(id)});
      if(!runtimes.multiple)await execute('run_start');
      setBuildStatus(id,runtimes.multiple?tr('已装载，启动整机后运行','Loaded. Start the project to run.'):tr('已装载并启动','Loaded and started'));
    }finally{busy=false;paintBuild();}
  });
  const connectHost=button(tr('连接本机宿主','Connect local host'),()=>{
    host.open=true;
    workbench.openSettings('model');
    address.input.focus();
  });
  controls.append(targetCaption,connectHost,build,stop,load,status);
  workbench.mounts.buildOutput.prepend(controls,buildInfo,problems);
  workbench.refreshBuild=paintBuild;
  const targets=workbench.mounts.resources.controller;
  const pane=create('section',null,'v3-controller-project');
  cleanups.push(()=>pane.remove());
  const targetList=create('ul',null,'v3-controller-list');
  targetList.setAttribute('aria-label',tr('项目主控','Project controllers'));
  const selectedDetails=create('section',null,'v3-controller-details');
  const keyboardSection=targets.querySelector('.keyboard-section'),keyboardCaption=create('p',null,'helper v3-keyboard-target');
  keyboardCaption.dataset.keyboardController='primary';keyboardSection?.querySelector('.section-label')?.after(keyboardCaption);
  cleanups.push(()=>keyboardCaption.remove());
  selectedDetails.setAttribute('aria-label',tr('所选主控信息','Selected controller information'));
  const controllerActions=create('div',null,'v3-controller-project-actions');
  const addController=button(tr('添加主控','Add controller'),()=>workbench.openControllerCatalog({action:'add'}),'v3-button v3-primary');
  const controllerMenus=[];
  const disposeControllerMenus=()=>{for(const menu of controllerMenus)menu.dispose();controllerMenus.length=0;};
  cleanups.push(disposeControllerMenus);
  const controllerDependencies=(current,id)=>{
    const bindings=projectControllerBindings(current,id);
    const {plant,attached}=controllerMechanicalReferences(current,id);
    const links=(current.controllers?.links ?? []).filter(link=>link.a===id||link.b===id);
    const details=[];
    if(bindings.length)details.push({label:tr('机械安装关联','Mechanical bindings'),items:bindings.map(binding=>binding.kind==='model'
      ? `${tr('模型','Model')} ${current.models?.find(model=>model.id===binding.id)?.name || binding.id} · ${binding.id} / ${binding.nodeId}`
      : `${tr('安装点','Mount')} ${binding.id} → ${tr('刚体','Body')} ${binding.bodyId}`)});
    if(links.length)details.push({label:tr('将断开的通信连接','Communication links to disconnect'),items:links.map(link=>`${link.id} · ${link.a} ↔ ${link.b}`)});
    if(attached.length)details.push({label:tr('将保留当前姿态的机械部件','Mechanical parts to keep at their current pose'),items:attached.map(binding=>`${binding.modelId}${binding.nodeId?' / '+binding.nodeId:''} → ${binding.bodyId}`)});
    if(plant)details.push({label:tr('将停止的机电仿真','Physical simulation to stop'),items:[
      `${(plant.bodies??[]).length} ${tr('个刚体','bodies')} · ${(plant.joints??[]).length} ${tr('个关节','joints')} · ${(plant.actuators??[]).length} ${tr('个驱动','actuators')}`,
      tr('此主控负责的机械部件将保持当前姿态，不再接受这块主控驱动。','Mechanical parts owned by this controller retain their current pose and stop following this controller.'),
    ]});
    return {bindings,details,plant};
  };
  const bindingActions=(id,bindings)=>{
    const actions=[];
    if(bindings.some(binding=>binding.kind==='model'))actions.push({label:tr('前往模型','Open Models'),onSelect:()=>{
      workbench.selectController(id,{focus:false});workbench.showResource('models');workbench.openPanel('models');workbench.showWorkspace();
      const binding=bindings.find(binding=>binding.kind==='model');workbench.projectModels?.select?.({kind:'imported',modelId:binding.id});
    }});
    if(bindings.some(binding=>binding.kind==='mount'))actions.push({label:tr('前往机械结构','Open Mechanics'),onSelect:()=>{
      workbench.selectController(id,{focus:false});workbench.openPanel(workbench.mounts.mechanics?'mechanics':'environment');workbench.showWorkspace();
    }});
    return actions;
  };
  const replaceProjectController=async id=>{
    const current=project.controller.get(),identity=controllerIdentity(project.controller.getTarget(id),getProduct),{bindings,details}=controllerDependencies(current,id);
    if(bindings.length){
      await confirmObjectAction({document:doc,title:tr(`更换 ${identity.name}`,`Replace ${identity.name}`),
        description:tr('此主控仍与以下机械结构关联。解除安装关联后，才能更换主控型号。','This controller is still mounted in the following mechanical assembly. Detach it before replacing its hardware.'),
        details,confirmLabel:tr('更换主控','Replace controller'),cancelLabel:tr('返回','Back'),confirmDisabled:true,extraActions:bindingActions(id,bindings)});return;
    }
    workbench.openControllerCatalog({action:'replace',controllerId:id});
  };
  const removeProjectController=async id=>{
    const current=project.controller.get(),target=project.controller.getTarget(id),expected=project.controller.getTargetContext(id);
    const identity=controllerIdentity(target,getProduct);
    const {bindings,details,plant}=controllerDependencies(current,id),detachBindings=bindings.length>0||!!plant;
    details.push({label:tr('保留的固件目录','Firmware folder to keep'),items:[target.firmware.root||'./']});
    const confirmed=await confirmObjectAction({document:doc,title:tr(`移除 ${identity.name}？`,`Remove ${identity.name}?`),
      description:detachBindings
        ? tr('将停止这块主控及其机电仿真，解除列出的安装关联。机械模型按当前姿态保留，源码、已导入固件和保存的 Flash / TF 数据会保留。','Stop this controller and its physical simulation, and detach the listed mounts. Keep mechanical geometry at its current pose, source folders, imported firmware and saved Flash / TF data.')
        : tr('此主控的运行实例和通信连接将停止。源码目录、已导入固件和保存的 Flash / TF 数据会保留。','Its runtime and communication links will stop. Source folders, imported firmware and saved Flash / TF data are retained.'),
      details,confirmLabel:detachBindings?tr('解除关联并移除','Detach and remove'):tr('移除主控','Remove controller'),cancelLabel:tr('取消','Cancel'),confirmDisabled:target.primary,extraActions:bindingActions(id,bindings)});
    if(!confirmed || !await workbench.confirmTargetChange(identity.name))return;
    if(project.controller.get().projectId!==current.projectId)return;
    const latest=project.controller.getTargetContext(id);
    if(JSON.stringify(latest)!==JSON.stringify(expected))throw new Error(tr('主控配置已变化，请重新打开移除确认。','The controller changed. Open its removal confirmation again.'));
    const selected=firmwareController;
    await workbench.flushSource?.();await project.removeTarget(id,{detachBindings});
    workbench.selectController(selected===id?'primary':selected,{focus:false});
  };
  controllerActions.append(addController);
  const conflict=create('section',null,'v3-controller-warning');
  conflict.setAttribute('role','status');
  conflict.append(create('p',tr('当前主控型号与 Stackoma 装配绑定不一致。下方显示实际配置的型号。可恢复示例主控定义；自建模型和固件会保留。','The configured hardware differs from the Stackoma assembly bindings. Actual hardware is shown below. Restore example controller definitions while keeping custom models and firmware.')),
    button(tr('恢复示例主控定义','Restore example controller definitions'),async()=>{
      const current=project.controller.get();
      const confirmed=await controllerDialog(doc,{title:tr('恢复 Stackoma 主控定义？','Restore Stackoma controller definitions?'),
        description:tr('恢复 StackChan 与 Core2 的型号、接线和机电配置。保留当前模型、源码、已导入固件及 Flash / TF 数据；当前运行会停止，固件需重新装载。','Restore the StackChan and Core2 hardware, wiring and system configuration. Keep current models, source, imported firmware and Flash / TF data. Execution stops; reload firmware explicitly.'),
        choices:[{label:tr('恢复主控定义','Restore controllers'),value:true,primary:true}]});
      if(!confirmed || !await workbench.confirmTargetChange('Stackoma V6') || current.projectId!==project.controller.get().projectId)return;
      await workbench.flushSource?.();await project.restoreExampleControllers();workbench.selectController('primary',{focus:true});
    },'v3-button'));
  pane.append(targetList,selectedDetails,controllerActions,conflict);
  const viewContext=create('p',null,'v3-controller-context');
  (workbench.mounts.viewportTitle ?? workbench.mounts.stageActions ?? workbench.mounts.device).append(viewContext);
  cleanups.push(()=>viewContext.remove());
  const scopeLabel=create('label',null,'v3-field');
  const scopeSelect=create('select');
  scopeLabel.append(create('span',tr('固件目标','Firmware target')),scopeSelect);
  scopeSelect.setAttribute('aria-label',tr('固件目标','Firmware target'));
  workbench.mounts.resources.firmware.prepend(scopeLabel);
  targets.prepend(pane);
  let targetFirmware,reportedMissing='';
  const unavailable=create('div',null,'v3-build-unavailable');
  unavailable.setAttribute('role','status');targets.prepend(unavailable);cleanups.push(()=>unavailable.remove());
  function paintControllerSelection({focus=false,updateView=false,selectObject=false}={}) {
    const target=project.controller.getTarget(firmwareController),identity=controllerIdentity(target,getProduct),current=project.controller.get();
    const multiple=project.listTargets().length>1;
    for(const choose of targetList.querySelectorAll('[data-controller-id]'))choose.setAttribute('aria-pressed',String(choose.dataset.controllerId===firmwareController));
    scopeSelect.value=firmwareController;
    selectedDetails.hidden=!ownsControllerRoster(current);
    selectedDetails.replaceChildren(create('strong',identity.name));
    if(identity.alias)selectedDetails.append(create('p',`${tr('项目名称','Project alias')}：${identity.alias}`,'helper'));
    const product=identity.product;
    if(product) {
      selectedDetails.append(create('p',[product.manufacturer,product.sku,product.chip?.toUpperCase(),product.runtime?.board].filter(Boolean).join(' · '),'helper'));
      const source=product.sources?.[0];
      if(source){const link=create('a',tr('产品资料 ↗','Product reference ↗'),'text-link');link.href=source.url;link.target='_blank';link.rel='noopener noreferrer';selectedDetails.append(link);}
      const adaptation=create('a',tr('查看设备适配完成度 ↗','Device adaptation status ↗'),'text-link');adaptation.href=`./adaptation.html?id=${encodeURIComponent(product.id)}`;adaptation.target='_blank';adaptation.rel='noopener noreferrer';selectedDetails.append(adaptation);
    }
    const waiting=project.modelDownload?.pending;
    const wholeDevice=!waiting&&(current.models?.length ?? 0)>0;
    viewContext.hidden=!multiple&&!wholeDevice&&!waiting;
    viewContext.replaceChildren(create('span',waiting?tr('主控预览','Controller preview'):wholeDevice?tr('整机视图','Whole-device view'):tr('设备视图','Device view')),
      create('strong',`${tr('所选主控','Selected controller')}：${identity.name}`));
    const title=doc.getElementById('stage-title');if(title)title.textContent=wholeDevice?`${current.name} · ${tr('整机','Assembly')}`:controllerIdentity(project.controller.getTarget('primary'),getProduct).name;
    const primary=workbench.getControllerContext('primary');
    keyboardCaption.textContent=`${tr('键盘控制','Keyboard controls')}：${primary.name} · ${primary.roleLabel}${target.id!=='primary'?`。${tr('当前查看','Viewing')}：${identity.name}`:''}`;
    if(updateView)sceneView?.selectProjectController?.({controllerId:target.id,productId:identity.productId,focus,selectObject});
    workbench.refreshControllerContext?.();
    paintBuild();targetFirmware?.refresh();refreshSystemSelection();bindTests(target.id,identity);
  }
  const instruments=mountInstruments({workbench,create,tr,button,project,runtimes,execute,onError});
  cleanups.push(()=>instruments.dispose());
  function refreshInstruments(){
    const targets=project.listTargets().map(target=>{
      const {name,productId}=controllerIdentity(target,getProduct);
      return {id:target.id,name,productId,board:getProduct(productId)?.runtime?.board};
    });
    instruments.update(targets,firmwareController,project.controller.get().projectId);
  }
  function applyControllerSelection(id,options={}) {
    firmwareController=id;
    paintControllerSelection(options);
    refreshInstruments();
  }
  workbench.selectController=(id,options={})=>project.selectController(id,options);
  workbench.getControllerContext=(id)=>project.getControllerContext(id,{locale:doc.documentElement.lang});
  Object.defineProperty(workbench,'selectedControllerId',{configurable:true,get:()=>firmwareController});
  workbench.refreshControllerSelection=()=>paintControllerSelection({focus:false});
  if(project.modelDownload)cleanups.push(project.modelDownload.subscribe(({phase})=>{
    if(phase==='ready')paintControllerSelection();
  }));
  function refreshFirmwareTargets(change) {
    if(change?.type==='activate')changedScopes.clear();
    for(const {path} of change?.files??[]){
      const scope=sourceBinding(change.project,path).scopeId;
      if(scope)changedScopes.add(scope);
    }
    const current=project.listTargets();
    const roster=ownsControllerRoster(project.controller.get());
    const missing=current.filter(({id})=>project.controller.getTarget(id).build.unavailableBuild);
    unavailable.hidden=!missing.length;
    const names=missing.map(target=>controllerIdentity(target,getProduct).name).join(' · ');
    const message=names+' · '+tr('构建文件缺失，源码已保留。请重新构建或手动选择其他固件。','Build files missing. Sources retained. Rebuild or choose firmware.');
    if(names&&reportedMissing!==names)workbench.announce(message,true);
    reportedMissing=names;
    unavailable.replaceChildren(...missing.map(target=>button(controllerIdentity(target,getProduct).name+' · '+tr('构建文件缺失，查看固件','Missing build · Review firmware'),()=>{
      workbench.selectController(target.id,{focus:false,active:false});workbench.showResource('firmware');
    })));
    scopeLabel.hidden=current.length<2;
    targetList.hidden=!roster;
    if (!current.some(target=>target.id===firmwareController)){firmwareController='primary';project.selectController('primary',{focus:false,active:false});}
    const legacy=targets.querySelector(':scope > .panel-section:not(.keyboard-section)');
    legacy?.classList.toggle('v3-controller-catalog-hidden',roster);
    const search=doc.getElementById('search-devices');
    search?.closest('.v3-controller-search')?.classList.toggle('v3-controller-catalog-hidden',roster);
    if(search){const label=search.querySelector('span');if(label)label.textContent=roster?tr('添加主控','Add controller'):tr('搜索所有设备','Search devices');search.setAttribute('aria-label',roster?tr('添加主控','Add controller'):tr('搜索所有设备','Search devices'));}
    conflict.hidden=stackomaControllerConflicts(project.controller.get()).length===0;
    scopeSelect.replaceChildren(...current.map(target=>new Option(controllerIdentity(target,getProduct).name,target.id)));
    disposeControllerMenus();
    targetList.replaceChildren(...current.map(target=>{
      const identity=controllerIdentity(target,getProduct);
      const context=workbench.getControllerContext(target.id);
      const row=create('li',null,'v3-controller-item');
      const choose=button('',()=>{
        workbench.selectController(target.id,{focus:true});
        workbench.openPanel('device');
      },'v3-controller-card');
      choose.dataset.controllerId=target.id;
      choose.setAttribute('aria-pressed',String(target.id===firmwareController));
      const shared=current.filter(other=>other.firmwareScopeId===target.firmwareScopeId).length>1;
      const meta=create('span',null,'v3-controller-meta');
      meta.append(create('small',context.roleLabel,'v3-controller-role'),
        create('small',shared?tr('共用源码','Shared source'):tr('独立固件','Separate firmware'),'v3-controller-firmware'));
      choose.append(create('span',identity.name,'v3-controller-name'),meta);
      if(identity.alias)choose.append(create('span',`${tr('项目名称','Alias')}：${identity.alias}`,'v3-controller-alias'));
      const actions=create('div',null,'v3-controller-row-actions');
      controllerMenus.push(mountObjectActions({container:actions,label:identity.name,locale:doc.documentElement.lang,onError,items:[
        {id:'replace',label:tr('更换主控','Replace controller'),onSelect:()=>replaceProjectController(target.id)},
        {id:'remove',label:tr('移除','Remove'),danger:true,disabled:target.primary,
          reason:target.primary?tr('此主控是项目主实例，当前版本暂不支持移除。可在解除安装关联后更换型号。','This is the project primary instance. Removal is not supported yet. Detach its bindings to replace its hardware.'):undefined,
          onSelect:()=>removeProjectController(target.id)},
      ]}));
      row.append(choose,actions);
      return row;
    }));
    applyControllerSelection(firmwareController);
  }
  scopeSelect.addEventListener('change',()=>workbench.selectController(scopeSelect.value,{focus:false}));
  cleanups.push(services.subscribe(event=>{if(event.type==='controller-selected')applyControllerSelection(event.controllerId,{focus:event.focus,updateView:true,selectObject:event.active!==false});}));
  cleanups.push(project.controller.subscribe(refreshFirmwareTargets));
  cleanups.push(services.subscribe(event=>{if(event.type==='controllers-changed')refreshInstruments();}));
  project.selectController(firmwareController,{focus:false,active:false});
  refreshFirmwareTargets();
  targetFirmware=mountTargetFirmware({container:workbench.mounts.resources.firmware,project,firmware,runtimes,api,execute,getProduct,getFirmwares,
    workbench,selected:()=>firmwareController,onError,onBuild:async()=>{
      if(!firmware.attached())return connectHost.click();
      await workbench.setSpace('program');
      workbench.openPanel('build-output');workbench.showWorkspace();
      build.click();
    }});
  updateUse();
  cleanups.push(()=>{activeBuild?.abort();targetFirmware.dispose();});
  cleanups.push(services.subscribe(event=>{
    const id=event.controllerId??'primary';
    if (event.type==='build-log') {
      const state=buildState(id),line=event.line.text??event.line.message??String(event.line);
      state.log=(state.log+(state.log?'\n':'')+line).slice(-65536);
      if(id===firmwareController)workbench.mounts.buildLog.textContent=state.log;
    } else if (event.type==='build-diagnostics') {buildState(id).diagnostics=event.diagnostics;if(id===firmwareController)paintBuild();}
    else if (event.type==='build-progress') setBuildStatus(id,{queued:tr('构建排队中',"Build queued"),running:tr('正在本机编译',"Compiling locally"),cancelling:tr('正在停止构建',"Stopping build"),cancelled:tr('构建已停止',"Build stopped"),failed:tr('构建失败',"Build failed"),succeeded:tr('编译完成',"Build complete")}[event.value.phase] || event.value.phase);
    else if (event.type==='build-connection') {
      paintBuild();targetFirmware.refresh();
    } else if (event.type==='project-open') {
      activeBuild?.abort();
      buildStates.clear();refreshFirmwareTargets();
    }
  }));

  if (workbench.mounts.timeline) {
    const bar=create('div',null,'v3-code-toolbar');
    const detail=create('output',null,'v3-muted');
    const run = (name,args={}) => async ()=>{
      const value=await execute(name,args);
      if (name==='timeline_replay') {
        detail.textContent=tr(`重放 ${value.events} 项 · 时钟差异 ${value.discrepancies.length} 项`,`Replayed ${value.events} events · ${value.discrepancies.length} clock discrepancies`);
      } else if (name==='run_step') detail.textContent=tr(`推进 ${value.advancedCycles} 周期`,`Advanced ${value.advancedCycles} cycles`);
      else detail.textContent=timeline.read().recording?tr('记录受控步进与输入中',"Recording controlled steps and inputs"):tr('已停止记录',"Recording stopped");
    };
    bar.append(button(tr('单步 500 万周期',"Step 5M cycles"),run('run_step',{cycles:5_000_000})),
      button(tr('从初态记录',"Record from initial state"),run('timeline_record')),button(tr('停止记录',"Stop recording"),run('timeline_stop')),
      button(tr('重放记录',"Replay recording"),run('timeline_replay')),detail);
    workbench.mounts.timeline.prepend(bar);
  }
  const systemMount=workbench.mounts.mechanics || workbench.mounts.environment;
  const modelResource=workbench.mounts.resources.models;
  const showPanel=id=>{workbench.openPanel(id); workbench.showWorkspace();};
  workbench.openAccessoryTest=async(id,target)=>{
    if(!testPanel||disposed)return;
    const unavailable=()=>workbench.announce(tr('当前测试忙或外设暂不可用','Test is busy or peripheral is unavailable'),true);
    if(testPanel.busy())return unavailable();
    try{
      if(firmwareController!==id)workbench.selectController(id,{focus:false,active:false});
      if(firmwareController!==id)return unavailable();
      const owner=testPanel;
      const selected=await owner.selectTarget(target);
      if(disposed||owner!==testPanel||firmwareController!==id)return;
      if(!selected)return unavailable();
      showPanel('tests');
      const pane=workbench.mounts.tests;
      pane.scrollTop=0;
      pane.querySelector('select')?.focus({preventScroll:true});
    }catch(error){onError(error);}
  };
  cleanups.push(()=>{delete workbench.openAccessoryTest;});
  if (sceneView && modelResource) {
    const subscribeBodies=listener=>{
      const states=new Map();let active=true,refreshId=0,specSignature='';
      const emit=()=>listener(projectPlantBodies(project.controller.get(),states));
      const refresh=()=>{
        const id=++refreshId,current=project.listTargets();
        specSignature=JSON.stringify(current.map(target=>[target.id,project.controller.getTarget(target.id).system]));
        states.clear();emit();
        void Promise.all(current.map(async target=>{
          try{return [target.id,(await runtimes.get(target.id).observe()).productSystem];}catch{return [target.id,null];}
        })).then(values=>{if(!active||id!==refreshId)return;states.clear();for(const [id,state]of values)states.set(id,state);emit();}).catch(onError);
      };
      const offPrimary=api.subscribe(event=>{if(event.type==='product-system'){states.set('primary',event.system);emit();}});
      const offSecondary=services.subscribe(event=>{
        if (event.type==='controller-system'){states.set(event.controllerId,event.system);emit();}
        if (event.type==='controllers-changed'||event.type==='project-open') refresh();
      });
      const offProject=project.controller.subscribe(()=>{
        const next=JSON.stringify(project.listTargets().map(target=>[target.id,project.controller.getTarget(target.id).system]));
        if(next!==specSignature)refresh();
      });
      refresh();
      return ()=>{active=false;refreshId++;offPrimary();offSecondary();offProject();};
    };
    const models=mountProjectModels({container:modelResource,controller:project.controller,sceneView,store:project.store,
      onViewChange:workbench.viewChanged,
      modelDownload:project.modelDownload,
      inspectPeripheral:workbench.inspectObject,
      controllerLabel:id=>{
        const target=workbench.getControllerContext(id);
        return target?.role==='primary'||target?.role==='additional'?target.name:target?.roleLabel;
      },
      showPreview:(kind,{reveal=true}={})=>{
        const id=kind==='models'?'models':'device';
        if(reveal)showPanel(id);else workbench.openPanel(id);
      },locale:doc.documentElement.lang,onError,subscribeBodies,
      getBindings:()=>projectModelProductBindings(project.controller.get()),
      applySystem:(spec,{controllerId,expected})=>project.configureTarget(controllerId,{system:spec,expected}),
      importMesh:project.importMesh,editMesh:project.editMesh,removeMesh:project.removeMesh});
    sceneView.setModelEditor?.(models);
    workbench.projectModels=models;
    const liveDisplays=mountModelProducts({models,runtimes,getProduct,onError,
      getBindings:()=>projectModelProductBindings(project.controller.get()),
      subscribe:services.subscribe,redraw:()=>sceneView.refreshOverlayLayout()});
    workbench.observeModelDisplays=liveDisplays.observe;
    workbench.modelPresentation=models.getPresentation;
    const artwork=create('section',null,'v3-model-info');
    const artworkList=create('ul',null,'v3-object-list');
    artwork.hidden=true;
    artwork.append(create('h3',tr('项目贴纸','Project stickers')),artworkList);
    modelResource.append(artwork);
    const stickers=createProjectStickerService({sceneView,controller:project.controller,store:project.store,onChange(items){
      artwork.hidden=items.length===0;
      artworkList.replaceChildren(...items.map(item=>{
        const row=create('li');
        const state=item.error ? tr('素材读取失败','Artwork unavailable') : item.rendered
          ? tr('已贴上','Placed') : tr('等待模型','Waiting for the model');
        const name=create('span',`${item.name} · ${state}`);
        if (item.error) name.title=item.error;
        row.append(name,button(tr('移除','Remove'),()=>execute('sticker_remove',{id:item.id}),'v3-button v3-quiet'));
        return row;
      }));
    }});
    workbench.projectStickers=stickers;
    // The assembly already contains the mounted board. Do not draw a second
    // standalone board or fit the camera to loose accessory placeholders.
    let previewKey=null;
    const previewAssembly=()=>{
      const value=project.controller.get();
      const primary=projectModelProductBindings(value).find(binding=>binding.controllerId==='primary');
      const kit=value.models?.find(model=>model.bindingPresets?.length);
      const anchor=primary??(kit?{modelId:kit.id,nodeId:kit.bindingPresets[0].nodeId}:
        hasStackomaV6Assembly(value)?{modelId:'stackoma-v6',nodeId:'chassis'}:null);
      if(!anchor) {
        if(previewKey && sceneView.importedMeshPreview)sceneView.setImportedMeshPreview(false);
        previewKey=null;
        return;
      }
      const key=JSON.stringify([value.projectId,anchor.modelId,anchor.nodeId]);
      if(key!==previewKey && models.getMeshNode(anchor) && sceneView.setImportedMeshPreview(true))previewKey=key;
    };
    cleanups.push(models.subscribeMeshNodes(previewAssembly));
    cleanups.push(()=>liveDisplays.dispose(),()=>{sceneView.setModelEditor?.(null);models.dispose();},()=>stickers.dispose());
  }
  if (systemMount) {
    const motion=workbench.mounts.motion;
    const openMotion=()=>{showPanel('motion');void ensureSystemPanel().catch(onError);};
    const hint=workbench.mounts.device?.querySelector('#screen-empty');
    if(hint&&workbench.consoleView){
      const actions=create('div',null,'v3-bench-actions');
      actions.append(button(tr('查看串口','View serial'),()=>showSerial('primary','uart0')),
        button(tr('机构运动','Mechanism'),openMotion,'v3-button v3-bench-motion'));
      hint.append(actions);
      cleanups.push(()=>actions.remove());
    }
    const container=create('div',null,'v3-product-system-mount');
    const targetRow=create('div',null,'v3-system-target');
    let codeDialog;
    cleanups.push(()=>codeDialog?.close());
    async function showControlCode() {
      const controllerId=firmwareController,context=project.controller.getContext();
      const {route,commands,source,canInstall}=await execute('system_control_example',{controllerId},{context});
      if(disposed || firmwareController!==controllerId || codeDialog)return;
      const dialog=create('dialog',null,'v3-dialog v3-control-example');
      const title=tr('控制代码示例','Control code example');
      dialog.setAttribute('aria-label',title);
      const heading=create('div',null,'v3-dialog-heading');
      const close=button(tr('关闭','Close'),()=>dialog.close(),'v3-button v3-quiet');
      heading.append(create('h2',title),close);
      const hex=n=>'0x'+n.toString(16).toUpperCase();
      const channel='CH'+route.channel+(route.reverse===null?'':' / CH'+route.reverse);
      const wiring=`${route.name} · ${route.port.toUpperCase()} · SDA ${route.sda} / SCL ${route.scl} → PCA9685 ${hex(route.address)} · ${channel}`+
        (route.encoder===null?'':` · AS5600 ${hex(route.encoder)}`);
      const commandList=commands.map(item=>item.data+' '+tr(item.label,item.labelEn)).join('   /   ');
      const code=create('textarea');
      code.setAttribute('aria-label','main/main.c');code.readOnly=true;code.spellcheck=false;
      code.value=source;code.wrap='off';
      const status=create('div',null,'v3-muted');
      status.setAttribute('role','status');
      status.textContent=canInstall
        ? tr('写入空白的 main/main.c，并添加三个串口按钮。构建并运行后，在「机构运动」里控制和观察。',
          'Fills the empty main/main.c template and adds three serial buttons. After building and running, open Mechanism.')
        : tr('仅供预览。项目已有内容或包含多个主控，请复制需要的代码。',
          'Preview only. This project has existing work or multiple controllers. Copy the code you need.');
      const actions=create('div',null,'v3-dialog-actions');
      const copy=button(tr('复制代码','Copy code'),async()=>{
        try {await doc.defaultView.navigator.clipboard.writeText(source);copy.textContent=tr('已复制','Copied');}
        catch {code.select();status.textContent=tr('已选中源码，请使用系统复制快捷键。','Source selected. Use the system copy shortcut.');}
      });
      actions.append(copy);
      if(canInstall) {
        const install=button(tr('写入并打开源码','Use and open source'),async()=>{
          if(!dialog.open || install.disabled)return;
          install.disabled=true;
          try {
            if(controllerId!==firmwareController)throw new Error(tr('请重新选择主控。','Select the controller again.'));
            const result=await execute('system_control_install',{controllerId},{context});
            dialog.close();
            if(disposed || context.projectId!==project.controller.getContext().projectId)return;
            await workbench.setSpace('program');
            if(workbench.band!=='mobile')workbench.openPanel('build-output');
            await workbench.openProjectFile(result.path,{reveal:true});
            workbench.showWorkspace();
          } catch(error) {
            if(dialog.open)status.textContent=error?.message ?? String(error);
            else onError(error);
          }
        },'v3-button v3-primary');
        actions.append(install);
      }
      dialog.append(heading,create('strong',wiring),create('div','UART0 · '+commandList),code,status,actions);
      dialog.addEventListener('close',()=>{dialog.remove();codeDialog=undefined;},{once:true});
      doc.body.append(dialog);
      dialog.showModal();codeDialog=dialog;
    }
    const draftStore=new Map();
    workbench.focusPeripheral=async (id,instanceId,jointId)=>{
      const panel=await ensureSystemPanel();
      if(disposed||firmwareController!==id||systemPanelTarget!==id)return false;
      return panel?.inspectPeripheral(instanceId,jointId)??false;
    };
    workbench.focusMotionObject=async (selection,{locate=false}={})=>{
      const id=selection.controllerId;
      if(locate)workbench.selectController(id,{focus:false,active:false});
      const panel=await ensureSystemPanel();
      if(disposed||firmwareController!==id||systemPanelTarget!==id)return false;
      const selected=panel?.selectMotionObject(selection,{locate,notify:false});
      if(locate&&selected)showPanel('motion');
      else if(locate)workbench.announce(tr('当前预览与已保存的机构不一致。','The current preview differs from the saved mechanism.'));
      return !!selected;
    };
    const ensureSystemPanel=()=>{
      if (systemPanel && systemPanelTarget===firmwareController) return Promise.resolve(systemPanel);
      systemPending??=import('./system/system-panel.js').then(module=>{
        if (disposed) return null;
        if(systemPanel)systemPanel.dispose();
        const id=firmwareController;systemPanelTarget=id;
        const systemProject={get(){
          const current=project.controller.get(),target=project.controller.getTarget(id);
          return {...current,scene:target.scene,system:target.system};
        },subscribe(listener){return project.controller.subscribe(change=>listener({...change,project:this.get()}));}};
        systemPanel=module.mountProductSystemPanel({container,api:runtimes.get(id),project:systemProject,controllerId:id,execute,onError,locale:doc.documentElement.lang,draftStore,motion,
          onCopyBench:id==='primary'?workbench.copyGuardedBench:null,
          partsForBody:bodyId=>{
            const current=project.controller.get();
            const bindings=projectModelProductBindings(current);
            return (mechanicalPartsByBody(current,id,{bindings}).get(bodyId)??[])
              .map(part=>({...part,label:mechanicalDisplayName(part,doc.documentElement.lang)}));
          },
          locatePart:workbench.projectModels?selection=>{
            const selected=workbench.projectModels.select(selection);
            if(!selected)return;
            workbench.showResource('models');
            if(workbench.band==='mobile')workbench.showWorkspace();
          }:null,
          attachCommands:container=>mountSerialCommands({container,project,controllerId:id,guest:runtimes.get(id),execute,create,tr,button,compact:true}),
          showPanel,onJointPick:(jointId,options)=>instruments.followJoint(id,jointId,options),
          onMotionPick:selection=>workbench.focusMotionConnection?.({controllerId:id,...selection}),
          onJointSignal:jointId=>{instruments.inspect(id,jointId,'joint');showPanel('sensors');},
          onPeripheral:instanceId=>workbench.highlightObject(id,instanceId),
          onSignal:instanceId=>{instruments.inspect(id,instanceId);showPanel('sensors');},
          onTest:instanceId=>firmwareController===id&&workbench.openAccessoryTest(id,'system:'+instanceId)});
        open.remove();
        return systemPanel;
      }).finally(()=>systemPending=null);
      return systemPending;
    };
    showMotionFeedback=async()=>{
      const id=firmwareController;
      await workbench.setSpace('build');
      if(disposed||firmwareController!==id)return;
      const panel=await ensureSystemPanel();
      if(!panel||disposed||firmwareController!==id)return;
      const jointId=panel.motionJointId();
      if(jointId && workbench.band!=='mobile'){
        instruments.inspect(id,jointId,'joint');
        showPanel('sensors');
      }
      showPanel('motion');
    };
    const open=button(tr('打开结构、供电与驱动配置','Open mechanics, power and actuator settings'),ensureSystemPanel);
    systemMount.prepend(targetRow,open,container);
    refreshSystemSelection=()=>{
      const target=project.controller.getTarget(firmwareController),identity=controllerIdentity(target,getProduct);
      targetRow.replaceChildren(create('strong',`${tr('所选主控','Selected controller')}：${identity.name}`));
      if(motion&&target.system?.plant)targetRow.append(button(tr('查看机构运动','View mechanism'),openMotion));
      if(actuatorControlRoute(target.system))targetRow.append(button(tr('控制代码示例','Control code example'),showControlCode));
      if(target.system?.type!=='aiesp-system') {
        targetRow.append(create('p',tr('此主控尚未配置机电系统。','This controller has no configured electromechanical system.'),'helper'));
        for(const other of project.listTargets())if(other.id!==target.id && project.controller.getTarget(other.id).system?.type==='aiesp-system') {
          targetRow.append(button(tr(`查看 ${controllerIdentity(other,getProduct).name} 的机电系统`,`Inspect ${controllerIdentity(other,getProduct).name} system`),()=>workbench.selectController(other.id,{focus:false}),'v3-button v3-quiet'));
        }
      }
      if(systemPanel && systemPanelTarget!==firmwareController){systemPanel.dispose();systemPanel=null;void ensureSystemPanel().catch(onError);}
    };
    refreshSystemSelection();
    cleanups.push(services.subscribe(event=>{
      if (event.type!=='project-open' && event.type!=='controllers-changed' && event.type!=='controller-configured' || !systemPanel) return;
      systemPanel.dispose();
      systemPanel=null;
      void ensureSystemPanel().catch(onError);
    }));
    if (modelResource) {
      const entry=button(tr('关节与驱动','Joints and drive'),async()=>{
        showPanel(workbench.mounts.mechanics?'mechanics':'environment');
        await ensureSystemPanel();
      },'v3-button v3-quiet v3-mechanics-entry');
      modelResource.append(entry);
    }
    const accessoryResource=workbench.mounts.resources.accessories;
    if (accessoryResource) {
      const catalog=mountActuatorCatalog({container:accessoryResource,locale:doc.documentElement.lang,configure:async id=>{
        showPanel(workbench.mounts.mechanics?'mechanics':'environment');
        const panel=await ensureSystemPanel();
        return panel?.configureActuator(id);
      }});
      workbench.actuatorCatalog={...catalog,target(){
        const {name,productId}=controllerIdentity(project.controller.getTarget(firmwareController),getProduct);
        return {name,bus:benchBus(getProduct(productId)?.runtime?.board)};
      }};
      cleanups.push(()=>{delete workbench.actuatorCatalog;catalog.dispose();});
    }
    if (typeof IntersectionObserver==='function') {
      const observer=new IntersectionObserver(entries=>{
        if (entries.some(entry=>entry.isIntersecting)) {
          observer.disconnect();
          void ensureSystemPanel().catch(onError);
        }
      });
      observer.observe(open);
      if(motion)observer.observe(motion);
      cleanups.push(()=>observer.disconnect());
    }
  }
  if (sceneView && workbench.mounts.resources.playground) {
    const playground=mountPlayground({workbench,services,api,sceneView,create,button,tr,onError,
      inspect:(controllerId,bodyId)=>{instruments.inspect(controllerId,bodyId,'motion');showPanel('sensors');}});
    workbench.playground=playground;
    cleanups.push(()=>playground.dispose());
  }
  if (workbench.mounts.device && workbench.mounts.environment) {
    cleanups.push(mountStackomaDrives({workbench,project:project.controller,runtimes,api,execute,subscribe:services.subscribe,create,button,tr}));
  }
  return () => {
    disposed=true;
    activeBuild?.abort();
    systemPanel?.dispose();
    firmware.disconnect();
    host.remove();
    for (const dispose of cleanups) dispose();
  };
}

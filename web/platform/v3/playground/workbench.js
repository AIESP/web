import {isTrafficStop,roadScenarioIds} from '../examples/stackoma-v6/road-run-ids.js';
import {roadRoute} from '../examples/stackoma-v6/road-run.js';
import {gateName} from '../examples/stackoma-v6/road-ui-results.js';
import {roadOverview,groundFogFactor} from './road-overview.js';
import {roadStopLabel} from '../examples/stackoma-v6/road-titles.js';
import * as THREE from '../../vendor/three.module.min.js';
import {createPlaygroundScene} from './scene.js';
import {createPlaygroundCameras,playgroundCameraRole} from './cameras.js';
import {mountConditionSets} from './condition-sets.js';
import {mountEnvironmentFields} from './environment-fields.js';
import {mountSensorRig} from './rig-ui.js';
import {scaleVehiclePose,vehicleObserverView,vehicleStartView,vehicleYaw} from './vehicle-scale.js';
import {projectError} from '../project.js';
import {createCourseTrials,trialControllerEvidence,trialSample} from './trial.js';
import {mountTrialPanel} from './trial-panel.js';
import {vehicleReadouts} from './trial-readouts.js';
import {mountGroundCourse} from './course-ui.js';
import {courseScenarioGroups,listCourseScenarios,resolveCourseScenario} from './scenario-catalog.js';
import {sampleCourseObject} from './object-motion.js';
import {PLAYGROUND_CAMERAS,PLAYGROUND_IDS,normalizePlayground,playgroundPreset,playgroundWind,waterSample} from './presets.js';
import {mountCoursePicker} from './course-picker.js';
import {createCourseFeedback} from './runtime-feedback.js';

function defaultBody(specs) {
  return specs.find(body=>body.id==='chassis'&&body.kind==='dynamic') ?? specs.find(body=>body.kind==='dynamic');
}

export function mountPlayground({workbench,services,api,sceneView,create,button,tr,onError,inspect}) {
  const {controller}=services.project;
  const container=workbench.mounts.resources.playground;
  const doc=container.ownerDocument, win=doc.defaultView;
  const stylesheet=new URL('./workbench-ui.css',import.meta.url).href;
  if(![...doc.querySelectorAll('link[rel="stylesheet"]')].some(link=>link.href===stylesheet)){
    const link=doc.createElement('link');link.rel='stylesheet';link.href=stylesheet;doc.head.append(link);
  }
  const state={config:null,projectId:null,key:null,layer:null,body:null,vehicleControllerId:null,vehicleBodyId:null,simTimeS:null,receipts:[]};
  const feedback=createCourseFeedback({state,runtimes:services.runtimes,ingestSystem,ingestFlight,tr,
    onChange:reportState,onDisconnect:()=>clearVehicle('runtime')});
  const trials=createCourseTrials();
  const vehicleListeners=new Set();
  function publishVehicle(){
    // Judge each published physics sample, including motion while a firmware
    // acknowledgement is pending. No animation or wall-clock interpolation.
    if(!vehicleListeners.size)return;
    const sample=vehicleSample();
    for(const listener of vehicleListeners)listener(sample);
  }
  let lapActive=false,lapStopAction='',pickTest;
  let trialPanel,trialVersion=0,trialContext=null,tracked=null;
  const cameraService=createPlaygroundCameras({document:doc,sceneView,state,vehiclePose,runtimes:services.runtimes,onError});
  let disposed=false,previewStream=null,previewImage=null,previewEpoch=0,feeds=[];

  function targetList() {
    const value=controller.get(),targets=value.controllers?.targets ?? [{id:'primary',name:value.scene?.productId ?? 'ESP32'}];
    return targets.map(({id,name})=>({id,name,bodies:(controller.getTarget(id).system?.plant?.bodies ?? [])
      .filter(body=>body.kind==='dynamic').map(body=>({id:body.id,name:body.id}))}));
  }
  function nativeVehiclePose(mount,live=false) {
    if (!mount || mount.type!=='vehicle') return null;
    const id=mount.controllerId ?? 'primary';
    let target;
    try {target=controller.getTarget(id);}
    catch {return null;}
    const specification=target.system?.plant?.bodies ?? [];
    const published=feedback.poses.get(id);
    const bodyId=mount.bodyId ?? defaultBody(specification)?.id;
    const pose=bodyId?published?.find(body=>body.id===bodyId):published?.[0];
    // The mount editor can pick points on an unstarted model. A live scan
    // must never use the authored pose as a substitute for missing feedback.
    if (pose || live) return pose ?? null;
    return bodyId?specification.find(body=>body.id===bodyId)??null:{positionM:[0,0,0],rotation:[0,0,0,1]};
  }
  function vehiclePose(mount) {
    const body=nativeVehiclePose(mount,true);
    return body ? scaleVehiclePose(body,state.config?.vehicleScale ?? 1) : null;
  }
  function applySettings(changes) {
    if (!state.config) return Promise.resolve();
    return services.execute('playground_configure',{id:state.config.id,...changes});
  }

  const presetSelect=create('select');
  presetSelect.setAttribute('aria-label',tr('预设场地','Playground preset'));
  const presetLabel=create('label',null,'v3-field');
  presetLabel.append(create('span',tr('预设场地','Playground preset')),presetSelect);
  presetSelect.append(new Option(tr('无场地','No playground'),'none'));
  for (const id of PLAYGROUND_IDS) presetSelect.append(new Option(tr(...playgroundPreset(id).name),id));
  const status=create('output',null,'v3-muted');
  const emptyGuide=create('p',tr('选择地面、空中或水域场地，再设置测试起点、机位和环境。设备装配在「模型」中编辑。',
    'Choose a ground, air or water playground, then configure a test start, sensor mounts and conditions. Edit the device assembly in Models.'),'v3-playground-empty-guide');
  status.setAttribute('role','status');
  status.classList.add('v3-playground-readiness');
  status.setAttribute('aria-label',tr('场地接入状态','Playground readiness'));
  const updatePicker=mountCoursePicker({root:workbench.mounts.sceneEmpty,create,tr,activate:chooseVenue});
  const fields=create('div',null,'v3-playground-settings'),rigMount=create('div'),courseMount=create('div');
  const environmentBox=create('details',null,'v3-playground-disclosure v3-playground-environment');
  const environmentSummary=create('summary'),environmentNote=create('small',null,'v3-muted');
  environmentSummary.append(create('span',tr('环境与光照','Environment and lighting')),environmentNote);
  const conditionHost=create('div');
  environmentBox.append(environmentSummary,conditionHost,fields);
  const conditionSets=mountConditionSets({container:conditionHost,create,button,tr,onError,
    read:()=>({projectId:state.projectId,config:state.config,recording:trials.recording||services.timeline?.recording,
      guided:lapActive||trials.guided,phase:state.phase}),apply:applySettings});
  const openTrials=()=>{workbench.openPanel('course-trials');workbench.showWorkspace();trialPanel?.render();};
  const course=mountGroundCourse({container:courseMount,create,button,tr,onError,network:playgroundPreset('ground'),
    onView:(view,item)=>showCourseView(view,item.id),
    onChange:updateCourseBadge,
    onPickTest(id){
      if(!pickTest||lapActive)return false;
      workbench.openPanel('scene');workbench.showWorkspace();
      return pickTest(id);
    },
    onReset:resetFromUi,
    onTrials:openTrials,
    onSelect:async(item,overrides)=>{
      const projectId=state.projectId,venue=state.config.id;
      await applySettings({scenarioId:item.id,...overrides});
      if(disposed||state.projectId!==projectId||state.config?.id!==venue||state.config?.scenarioId!==item.id)return;
      if(workbench.band!=='mobile'&&state.vehicleControllerId)workbench.openPanel('course-trials');
      await showCourseView(item.view,item.id);
    }});
  function publishTrial(){
    course.runtime(state.phase,trials.ready,trials.recording,lapStopAction||trials.guided,!!services.timeline?.recording);
    conditionSets.update();
    trialPanel?.schedule();
  }
  function interruptTrial(reason){
    trialVersion++;
    trials.invalidate(reason);
    publishTrial();
  }
  async function resetFromUi(){
    if(trials.recording)throw Error(tr('请先结束当前记录。','Finish recording first.'));
    if(services.timeline?.recording)throw Error(tr('请先在事件时间轴停止记录。','Stop recording in the Timeline first.'));
    const version=trialVersion;
    if(state.phase==='running')await services.execute('run_pause');
    if(disposed||version!==trialVersion)throw projectError('TRIAL_CHANGED',tr('场地或载具已变，未重置。','The course or vehicle changed. No reset was made.'));
    return services.execute('playground_reset_start');
  }
  let repositioning=false;
  async function resetStart(assertCurrent,trafficProfile){
    if(trials.recording)throw projectError('TRIAL_IN_PROGRESS',tr('请先结束当前记录。','Finish recording first.'));
    if(repositioning)throw projectError('TRIAL_BUSY',tr('载具正在回到起点。','Returning to start.'));
    repositioning=true;
    try{return await reposition(assertCurrent,trafficProfile);}
    finally{repositioning=false;}
  }
  async function reposition(assertCurrent,trafficProfile){
    const {config,vehicleControllerId:id}=state;
    if(!config?.scenarioId||!id||!trials.ready)throw projectError('TRIAL_NOT_READY',tr('请先设置起点并装载载具固件。','Set a start and load vehicle firmware.'));
    const runtime=services.runtimes.get(id),version=trialVersion;
    const check=()=>{
      assertCurrent?.();
      if(version!==trialVersion||runtime!==services.runtimes.get(id))throw projectError('TRIAL_CHANGED',tr('载具或场地已变化。','Vehicle or course changed.'));
    };
    const expected={id:config.id,scenarioId:config.scenarioId};
    if(trafficProfile!==undefined)expected.trafficProfile=trafficProfile;
    const receipt=await services.runtimes.resetPlaygroundStart(id,expected,check);
    check();
    interruptTrial('reposition');
    if(receipt.source==='rigid-body-course')ingestSystem(await runtime.readProductSystem(),id);
    else ingestFlight((await runtime.observe()).flight);
    if(!trials.ready)throw projectError('TRIAL_NOT_READY',tr('未收到新的载具位置。','The vehicle did not report a new pose.'));
    return {controllerId:id,playgroundId:config.id,scenarioId:config.scenarioId,
      source:receipt.source,vehicleScale:config.vehicleScale,simTimeS:state.simTimeS,coursePositionM:state.body.positionM};
  }
  async function startTrial(rule,assertCurrent,measurement){
    const id=state.vehicleControllerId,info=trialContext,version=trialVersion;
    if(!id||!info||!trials.ready)throw projectError('TRIAL_NOT_READY',tr('等待载具物理读数。','Waiting for vehicle physics.'));
    if(repositioning)throw projectError('TRIAL_BUSY',tr('载具正在回到起点。','Returning to start.'));
    const snapshots=await services.runtimes.snapshots();
    const guest=snapshots.find(entry=>entry.id===id)?.state;
    assertCurrent?.();
    if(repositioning||version!==trialVersion||!['ready','running','paused'].includes(guest?.status)){
      throw projectError('TRIAL_CHANGED',tr('请重新确认载具与场地。','Check the vehicle and course again.'));
    }
    // A second controller can change vehicle behaviour without changing
    // the chassis image. Include evidence for each guest, never its raw state.
    const controllers=snapshots.map(({id,state})=>trialControllerEvidence(id,state));
    const firmware=controllers.find(entry=>entry.id===id).firmware;
    const result=trials.start(rule,{...info,firmware,controllers,...(measurement?{measurement}:{})});
    publishTrial();return result;
  }
  function finishTrial(){
    if(trials.guided)throw projectError('LAP_IN_PROGRESS',tr('请从画面下方的驾驶栏中止本次测试。','Use the driving bar below the view to end this test.'));
    const result=trials.finish();
    publishTrial();return result;
  }
  function readTrial({id,offset,limit}={}){
    return id!==undefined?trials.read(id,{offset,limit}):{...trials.status(),vehicle:trialContext,status:state.phase};
  }
  if(workbench.mounts.trials){
    trialPanel=mountTrialPanel({container:workbench.mounts.trials,create,button,tr,trials,
      context:()=>trialContext&&{...trialContext,...trialContext.conditions,status:state.phase,timeline:!!services.timeline?.recording},inspect,locate:()=>frameVehicle(false),
      execute:services.execute,reset:resetFromUi,openCourse:()=>{workbench.openPanel('scene');workbench.showWorkspace();}});
  }
  let viewRequest=0;
  async function showCourseView(view,scenarioId=null) {
    if(view===undefined)throw new Error(tr('此测试区域没有可用视角。','The test area has no available viewpoint.'));
    const request=++viewRequest,layer=state.layer;
    if(workbench.space!=='simulate')await workbench.setSpace('simulate');
    if(disposed||state.layer!==layer||request!==viewRequest)
      throw projectError('TRIAL_CHANGED',tr('场地或观察目标已变，未移动相机。','Course or viewpoint changed. Camera not moved.'));
    // The last stage can remain "scene" while another tab covers it.
    if(workbench.band==='mobile'||workbench.stage!=='scene'||
        !workbench.mounts.scene.checkVisibility?.({visibilityProperty:true}))workbench.openPanel('scene');
    if(workbench.band==='mobile'||doc.body?.dataset?.workbenchOverlay==='resources')workbench.showWorkspace();
    if(sceneView.mode!=='3d')sceneView.setMode('3d');
    if(state.config?.id==='ground'&&roadScenarioIds.includes(scenarioId)){
      view=roadOverview(roadRoute(scenarioId),sceneView.getPlaygroundPresentation().observerFovDeg);
      view.markers.forEach((mark,i)=>{
        mark.number=i?String(i):tr('起点','Start');
        mark.label=i?gateName(mark.id,scenarioId,tr):'';
      });
    }
    stopTracking();
    sceneView.setPlaygroundView(view);
    if(view===null)display();
    const pose=sceneView.getPlaygroundViewPose?.();
    if(!pose)
      throw projectError('INVALID_VIEW',tr('请先打开场景的 3D 视图。','Open the 3D scene first.'));
    course.markView(scenarioId);
    return view?.fitAspect?{eyeM:pose.positionM,targetM:view.targetM}:view;
  }
  const scaleBox=create('details',null,'v3-playground-disclosure v3-playground-scale-box');
  const scaleSummary=create('summary'),scaleSummaryValue=create('small');
  scaleSummary.append(create('span',tr('载具比例','Vehicle scale')),scaleSummaryValue);
  const scaleField=create('div',null,'v3-field v3-playground-scale');
  const scaleRange=create('input'),scaleNumber=create('input'),scaleValue=create('output');
  Object.assign(scaleRange,{type:'range',min:'1',max:'30',step:'.5'});
  Object.assign(scaleNumber,{type:'number',min:'1',max:'30',step:'.5',inputMode:'decimal'});
  scaleRange.setAttribute('aria-label',tr('载具放大比例','Vehicle magnification'));
  scaleNumber.setAttribute('aria-label',tr('载具比例数值','Vehicle scale value'));
  const scaleHeading=create('span',null,'v3-playground-scale-heading');
  scaleHeading.append(create('span',tr('载具放大比例','Vehicle magnification')),scaleValue);
  scaleField.append(scaleHeading,scaleRange,scaleNumber,
    create('span',tr('同步模型、场地接触与车载机位。','Applies to model, road contacts and mounted sensors.'),'v3-muted'));
  scaleBox.append(scaleSummary,scaleField);
  const paintScale=value=>{
    scaleRange.value=scaleNumber.value=String(value);
    scaleValue.value=value+'×';
    scaleSummaryValue.textContent=value+'×';
    scaleRange.setAttribute('aria-valuetext',value+'×');
  };
  scaleRange.addEventListener('input',()=>paintScale(scaleRange.valueAsNumber));
  const changeScale=input=>void applySettings({vehicleScale:input.valueAsNumber}).catch(error=>{
    paintScale(state.config?.vehicleScale ?? 1);onError(error);
  });
  scaleRange.addEventListener('change',()=>changeScale(scaleRange));
  scaleNumber.addEventListener('change',()=>changeScale(scaleNumber));
  const environment=mountEnvironmentFields({container:fields,create,button,tr,onApply:applySettings});
  const rig=mountSensorRig({container:rigMount,create,button,tr,onApply:sensors=>applySettings({sensors}),
    onPick:pickVehiclePoint,onUseView:()=>sceneView.getPlaygroundViewPose(),onPreview:showFeeds,onScan:cameraService.scan});
  const camera=create('select');
  camera.setAttribute('aria-label',tr('照片与视频来源','Photo and video source'));
  const cameraLabel=create('label',null,'v3-field');
  cameraLabel.append(create('span',tr('拍摄来源','Capture source')),camera);
  const sourceHelp=create('p',null,'v3-playground-source-help v3-muted');
  const captureInfo=create('output',null,'v3-playground-capture-info v3-muted');
  captureInfo.hidden=true;
  const image=create('img');
  image.alt=tr('仿真相机照片','Simulation camera still');image.hidden=true;
  const video=create('video');
  video.autoplay=true;video.muted=true;video.playsInline=true;video.controls=true;video.hidden=true;
  // Share the current stream or snapshot. A larger view must not consume
  // another camera slot, capture a later frame or request camera access.
  const viewer=create('dialog',null,'v3-dialog v3-camera-preview');
  const viewerHeader=create('header'),viewerTitle=create('h2');
  viewerTitle.id='v3-camera-preview-title';
  viewer.setAttribute('aria-labelledby',viewerTitle.id);
  const shrink=button(tr('收起预览','Back to preview'),()=>viewer.close());
  const stopVideo=button(tr('关闭视频','Close video'),closePreview);
  viewerHeader.append(viewerTitle,shrink,stopVideo);
  viewer.append(viewerHeader);
  doc.body.append(viewer);
  const enlarge=button(tr('放大预览','Enlarge preview'),()=>{
    if(viewer.open||(!previewStream&&!previewImage))return;
    viewerTitle.textContent=previewImage?captureInfo.textContent:cameraName(camera.value);
    stopVideo.hidden=!previewStream;
    const media=create(previewStream?'video':'img');
    if(previewStream){
      media.autoplay=true;media.muted=true;media.playsInline=true;media.controls=true;
      media.srcObject=previewStream.mediaStream;
    } else {
      media.src=previewImage;media.alt=image.alt;
    }
    viewer.replaceChildren(viewerHeader,media);
    viewer.showModal();
  });
  enlarge.setAttribute('aria-haspopup','dialog');
  enlarge.hidden=true;
  viewer.addEventListener('close',()=>{
    if(viewer.open)return;
    const media=viewer.querySelector('video');
    if(media)media.srcObject=null;
    viewer.replaceChildren(viewerHeader);
  });
  const snapshot=button(tr('拍照','Take photo'),async()=>{
    closePreview();
    const epoch=previewEpoch,key=state.key;
    snapshot.disabled=true;
    snapshot.textContent=tr('正在拍照…','Taking photo…');
    try{
      const shot=await cameraService.capture({cameraId:camera.value});
      if(epoch!==previewEpoch||key!==state.key)return;
      previewImage=URL.createObjectURL(shot.blob);
      image.src=previewImage;image.hidden=false;
      captureInfo.textContent=cameraName(shot.id)+' · '+(Number.isFinite(shot.simTimeS)
        ? tr('仿真时刻 ','Simulation time ')+shot.simTimeS.toFixed(3)+' s'
        : tr('仿真尚未开始','Simulation not started'));
      captureInfo.hidden=enlarge.hidden=false;
    }catch(error){if(epoch===previewEpoch&&key===state.key)throw error;}
    finally{snapshot.disabled=false;snapshot.textContent=tr('拍照','Take photo');}
  });
  const play=button(tr('预览视频','Preview video'),()=>{
    if (previewStream) {closePreview();return;}
    closePreview();closeFeeds();
    previewStream=cameraService.stream({cameraId:camera.value,width:480,height:270,fps:8});
    video.srcObject=previewStream.mediaStream;video.hidden=enlarge.hidden=false;
    play.textContent=tr('关闭视频','Close video');
    const epoch=previewEpoch;
    void video.play().catch(error=>{if(epoch===previewEpoch){closePreview();onError(error);}});
  });
  const cameraBox=create('details',null,'v3-playground-disclosure v3-playground-camera');
  const cameraBody=create('div',null,'v3-playground-preview-body');
  const cameraActions=create('div',null,'v3-playground-commands');
  cameraActions.append(snapshot,play,enlarge);
  cameraBody.append(cameraLabel,sourceHelp,cameraActions,captureInfo,video,image);
  cameraBox.append(create('summary',tr('照片与视频','Photos and video')),cameraBody);
  const gallery=create('section',null,'v3-playground-feeds');
  gallery.hidden=true;
  workbench.mounts.sensors?.prepend(gallery);
  const lapNotice=create('p',tr('路测时可自由观察。更换场地、比例或传感器安装位置前，请先中止测试。','You can move the observer. Stop the test before changing the course, scale or sensor mounts.'),'v3-muted v3-lap-notice');
  lapNotice.hidden=true;
  container.append(presetLabel,lapNotice,emptyGuide,status,courseMount,scaleBox,rigMount,cameraBox,environmentBox);
  function setGuidedLapStage(stage,scenarioId){
    const label=stage?roadStopLabel(stage,scenarioId,tr):'';
    if(lapStopAction===label)return;
    lapStopAction=label;
    lapActive=!!stage;
    lapNotice.hidden=!lapActive;
    presetSelect.disabled=scaleRange.disabled=scaleNumber.disabled=lapActive;
    for(const node of [fields,rigMount])node.inert=lapActive;
    publishTrial();
  }

  const stageTools=create('div',null,'v3-playground-commands');
  function stopTracking(){
    tracked=null;
    follow.setAttribute('aria-pressed','false');
    chase.setAttribute('aria-pressed','false');
  }
  function updateTrackedVehicle(){
    const point=state.body?.positionM;
    locate.disabled=follow.disabled=chase.disabled=!point||!trials.ready;
    if(!tracked||!point)return;
    const yaw=tracked.chasing?vehicleYaw(state.body):null;
    const turn=yaw===null||tracked.yaw===null?0:yaw-tracked.yaw;
    if(!sceneView.translatePlaygroundView(tracked.point,point,turn))stopTracking();
    else {tracked.point=[...point];tracked.yaw=yaw;}
  }
  function framing(){
    if(state.vehicleBodyId==='flight')return {spanM:.13,centerYM:0};
    const bodies=controller.getTarget(state.vehicleControllerId).system?.plant?.bodies??[];
    const origin=bodies.find(b=>b.id===state.vehicleBodyId);
    if(!origin)return {};
    const box=new THREE.Box3();
    for(const body of bodies){
      if(body.kind!=='dynamic'||!body.collision)continue;
      const shape=body.collision,d=2*(shape.radiusM??.01);
      const size=shape.sizeM??[d,shape.heightM??d,d];
      const center=new THREE.Vector3(...body.positionM);
      const rotation=new THREE.Quaternion(...(body.rotation??[0,0,0,1]));
      center.add(new THREE.Vector3(...(shape.positionM??[0,0,0])).applyQuaternion(rotation));
      rotation.multiply(new THREE.Quaternion(...(shape.rotation??[0,0,0,1])));
      const transform=new THREE.Matrix4().makeRotationFromQuaternion(rotation).setPosition(center);
      box.union(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(),new THREE.Vector3(...size)).applyMatrix4(transform));
    }
    if(box.isEmpty())return {};
    return {spanM:Math.max(...box.getSize(new THREE.Vector3()).toArray()),centerYM:box.getCenter(new THREE.Vector3()).y-origin.positionM[1]};
  }
  async function frameVehicle(continuous,chasing=false){
    if(chasing&&state.config?.id!=='ground')throw projectError('INVALID_VIEW',tr('随车转向只用于地面场地。','Chase view is available on the ground course.'));
    if(!state.body||!trials.ready)throw projectError('TRIAL_NOT_READY',tr('先装载载具并等待物理读数。','Load a vehicle and wait for a physics sample.'));
    const view=vehicleObserverView(state.body,state.config.vehicleScale,{...framing(),chase:chasing,
      tunnel:state.config.scenarioId?.includes('tunnel'),traffic:isTrafficStop(state.config.scenarioId)});
    const version=trialVersion;
    await showCourseView(view);
    if(version!==trialVersion||!state.body)throw projectError('TRIAL_CHANGED',tr('载具或场地已变化。','Vehicle or course changed.'));
    tracked=continuous?{point:[...state.body.positionM],chasing,yaw:vehicleYaw(state.body)}:null;
    chase.setAttribute('aria-pressed',String(chasing));
    follow.setAttribute('aria-pressed',String(continuous));
    return {view,controllerId:state.vehicleControllerId,bodyId:state.vehicleBodyId,following:continuous,chasing};
  }
  const locate=button(tr('定位载具','Locate vehicle'),()=>frameVehicle(false));
  const follow=button(tr('跟随载具','Follow vehicle'),()=>tracked?stopTracking():frameVehicle(true));
  const chase=button(tr('随车转向','Chase view'),()=>{
    if(!tracked?.chasing)return frameVehicle(true,true);
    tracked.chasing=false;
    chase.setAttribute('aria-pressed','false');
  });
  chase.title=tr('开启后相机随车转弯，关闭后只跟随位置。拖动画面仍可调整观察角度。','Turn with the vehicle. Turn off to follow position only. Drag to adjust the angle.');
  chase.setAttribute('aria-pressed','false');
  locate.disabled=follow.disabled=chase.disabled=true;
  follow.setAttribute('aria-pressed','false');
  follow.title=tr('跟随载具平移，保留当前旋转和缩放。','Track vehicle translation while keeping orbit and zoom.');
  const badge=button('',()=>{
    if(badge.dataset.state==='applied'&&state.config?.scenarioId)course.select(state.config.scenarioId);
    workbench.showResource('playground');
    const control=courseMount.querySelector(badge.dataset.state==='choose'?'.v3-browse-course':'.v3-course-actions .v3-primary');
    control?.scrollIntoView({block:'nearest'});
    (control?.disabled?courseMount.querySelector('.v3-browse-course'):control)?.focus({preventScroll:true});
  },'v3-button v3-course-badge');
  function updateCourseBadge(info){
    badge.hidden=!info;
    if(!info)return;
    const {selected,applied,previewId,active,busy}=info;
    const viewing=!!previewId&&!active&&previewId===selected.id;
    badge.dataset.state=viewing?'preview':applied?'applied':'choose';
    badge.textContent=viewing?tr('预览 · ','Preview · ')+tr(...selected.name)
      :applied?tr('起点 · ','Start · ')+tr(...applied.name):tr('选择测试项目','Choose test');
    const start=viewing?(applied?tr(' · 起点仍在',' · Start remains at ')+tr(...applied.name)
      :tr(' · 尚未设置起点',' · No start set')):'';
    badge.title=badge.textContent+start+' · '+tr('打开场地设置','Open course settings');
    badge.setAttribute('aria-label',badge.title);
    badge.disabled=busy;
  }
  const overview=button(tr('场地全景','Course overview'),()=>showCourseView(null));
  const testView=button('',()=>viewCourse({mode:'course'}));
  // The viewer owns a single navigation strip. Venue actions here resolve
  // meaningful targets without coupling the renderer to project or UI state.
  const unbindCourse=sceneView.bindCourseControls?.({
    async enterFlight(){
      const layer=state.layer;
      await workbench.releaseViewInputs?.();
      if(disposed||!layer||state.layer!==layer||workbench.stage!=='scene')return false;
      if(!sceneView.startPlaygroundFlight())return false;
      stopTracking();course.markView(null);
      setCameraSource('free');
      return true;
    },
    leftFlight(){if(camera.value==='free')setCameraSource('overview');},
    fit(){
      if(tracked&&trials.ready)return frameVehicle(true,tracked.chasing);
      const id=course.state().previewId??state.config?.scenarioId;
      return id?viewCourse({scenarioId:id}):showCourseView(null);
    },
  });
  const clarityLabel=create('label',null,'v3-playground-observer-clarity');
  const clarity=create('input');clarity.type='checkbox';clarity.checked=true;
  clarityLabel.style.cssText='display:flex;align-items:center;gap:6px;white-space:nowrap;font-size:12px';
  clarity.style.cssText='width:16px;min-height:16px;margin:0;accent-color:var(--green)';
  const clarityName=create('span');
  clarityLabel.append(clarity,clarityName);
  clarity.addEventListener('change',()=>sceneView.setPlaygroundPresentation({observerClarity:clarity.checked}));
  const mobileTrials=button(tr('场地测试','Course tests'),openTrials,'v3-button v3-mobile-trials');
  const views=button(tr('视角 ⌄','Views ⌄'),()=>toggleViews(views.getAttribute('aria-expanded')!=='true'),'v3-button v3-more-views');
  const extraViews=create('div',null,'v3-other-views');
  function toggleViews(open){
    views.setAttribute('aria-expanded',String(open));
    stageTools.classList.toggle('show-views',open);
  }
  toggleViews(false);
  extraViews.append(chase,overview,testView,locate,clarityLabel);
  extraViews.addEventListener('click',event=>{
    if(event.target.closest('button'))toggleViews(false);
  });
  stageTools.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&views.getAttribute('aria-expanded')==='true'){toggleViews(false);views.focus();}
  });
  stageTools.append(badge,follow,views,mobileTrials,extraViews);
  workbench.mounts.sceneActions?.append(stageTools);

  function closePreview() {
    previewEpoch++;
    if(viewer.open)viewer.close();
    enlarge.hidden=true;
    previewStream?.close();previewStream=null;
    video.srcObject=null;video.hidden=true;
    play.textContent=tr('预览视频','Preview video');
    if (previewImage) URL.revokeObjectURL(previewImage);
    previewImage=null;image.removeAttribute('src');image.hidden=true;
    captureInfo.hidden=true;
  }
  function setCameraSource(id){
    if(camera.value===id)return;
    camera.value=id;
    closePreview();updateCameraHelp();
  }
  function cameraName(id){
    const custom=state.config?.sensors.find(sensor=>sensor.type==='camera'&&sensor.id===id);
    if(custom)return custom.name+' · '+(custom.mount.type==='vehicle'?tr('车载机位','Vehicle mount'):tr('场地机位','World mount'));
    const area=state.config?.scenarioId==='circle-lap'?tr('旁观：整圈视角','Observer: lap overview')
      :state.config?.scenarioId==='hairpin-turn'?tr('旁观：发卡弯全程','Observer: full hairpin')
      :state.config?.scenarioId?tr('旁观：当前测试区','Observer: test area'):tr('旁观：固定观察位','Observer: fixed course view');
    return ({overview:tr('旁观：场地全景','Observer: entire venue'),course:area,
      free:tr('旁观：当前视角','Observer: current view'),vehicle:tr('载具预设视角','Preset vehicle view')})[id]??id;
  }
  function updateCameraHelp(){
    const sensor=state.config?.sensors.find(sensor=>sensor.type==='camera'&&sensor.id===camera.value);
    sourceHelp.textContent=sensor ? sensor.mount.type==='vehicle'
      ? tr('跟随所选载具部件，使用已保存的安装点与朝向。','Follows the selected vehicle body using its saved mounting point and orientation.')
      : tr('固定在场地坐标中，不随载具移动。','Fixed in world coordinates; does not follow the vehicle.')
      : playgroundCameraRole(camera.value)==='observer'
        ? tr('旁观画面用于观察场景；自定义机载相机在「相机与激光雷达」中设置。','Observer footage is for inspecting the scene. Configure mounted cameras in Cameras and LiDAR.')
        : tr('这是载具预设视角；需要指定安装点时，请添加自定义相机。','This is a preset vehicle view. Add a custom camera to choose a mounting point.');
  }
  camera.addEventListener('change',()=>{closePreview();updateCameraHelp();});
  function closeFeeds() {
    for(const feed of feeds)feed.close();
    feeds=[];gallery.replaceChildren();gallery.hidden=true;
  }
  function showFeeds(ids) {
    closePreview();closeFeeds();
    const grid=create('div',null,'v3-playground-feed-grid');
    try {
      for(const cameraId of ids) {
        const feed=cameraService.stream({cameraId,width:480,height:270,fps:8});
        feeds.push(feed);
        const tile=create('figure'),live=create('video');
        live.srcObject=feed.mediaStream;live.autoplay=true;live.muted=true;live.playsInline=true;
        tile.append(create('figcaption',cameraName(cameraId)),live);
        grid.append(tile);
      }
    } catch(error) {closeFeeds();throw error;}
    gallery.append(button(tr('关闭多机位','Close camera feeds'),closeFeeds,'v3-button v3-quiet'),grid);
    gallery.hidden=false;
    workbench.openPanel('sensors');
    workbench.showWorkspace();
  }
  async function pickVehiclePoint(mount) {
    await workbench.releaseViewInputs?.();
    await workbench.setSpace('simulate');
    workbench.openPanel('device');
    workbench.showWorkspace();
    sceneView.setMode('3d');
    sceneView.fitObserverView?.();
    const hint=create('div',null,'v3-playground-pick-hint');
    hint.append(create('span',tr('在设备表面点击安装点 · 按 Esc 取消','Click a mounting point on the device · Esc to cancel')));
    if(typeof sceneView.cancelCameraPoint==='function')hint.append(button(tr('取消选点','Cancel point selection'),()=>sceneView.cancelCameraPoint(),'v3-button v3-quiet'));
    hint.setAttribute('role','status');
    workbench.mounts.stageActions?.append(hint);
    let hit;
    try{hit=await sceneView.chooseCameraPoint();}
    finally{hint.remove();}
    workbench.showResource('playground');
    if (!hit) return null;
    const pose=nativeVehiclePose({type:'vehicle',...mount});
    if (!pose) return null;
    const local=new THREE.Vector3(...hit).sub(new THREE.Vector3(...pose.positionM))
      .applyQuaternion(new THREE.Quaternion(...pose.rotation).invert());
    return local.toArray();
  }
  function display() {
    const visible=workbench.space==='simulate'&&workbench.stage==='scene';
    sceneView.setPlayground(state.layer,{visible,overview:true});
  }
  function refreshEditor() {
    const {config,layer}=state;
    const show=!!config;
    fields.hidden=environmentBox.hidden=rigMount.hidden=cameraBox.hidden=status.hidden=stageTools.hidden=scaleBox.hidden=!show;
    emptyGuide.hidden=show;
    testView.hidden=!config?.scenarioId;
    testView.textContent=config?.scenarioId==='circle-lap'?tr('整圈视角','Lap overview'):
      config?.scenarioId==='hairpin-turn'?tr('发卡弯全程','Full hairpin'):
      roadScenarioIds.includes(config?.scenarioId)?tr('路线全景','Route overview'):tr('当前测试区','Test area');
    testView.title=roadScenarioIds.includes(config?.scenarioId)
      ?tr('查看起点与检查点，拖动画面收起标记','Show the start and gates. Drag to hide the markers.')
      :testView.textContent;
    const ground=config?.id==='ground';
    clarityLabel.hidden=!ground&&config?.id!=='water';
    clarityName.textContent=ground?tr('全景减雾','Clear overview'):tr('清晰旁观','Clear observer');
    clarity.setAttribute('aria-label',ground?clarityName.textContent:tr('水下清晰旁观','Clear underwater observer'));
    clarityLabel.title=ground
      ?tr('只在高空俯瞰时减淡远雾，低能见度测试和车载相机不受影响。','Reduce distant haze in high views. Low visibility tests and onboard cameras stay unchanged.')
      :tr('从水面上方或水下看清设施。仅增强旁观画面，不改变载具摄像头的能见度。','See structures from above and below the surface. Mounted cameras keep the original visibility.');
    chase.hidden=config?.id!=='ground';
    clarity.checked=sceneView.getPlaygroundPresentation().observerClarity;
    paintScale(config?.vehicleScale ?? 1);
    presetSelect.value=config?.id ?? 'none';
    presetSelect.title=layer?layer.preset.features.map(item=>tr(...item)).join(' · '):'';
    environmentNote.textContent=config?config.parameters.temperatureC+'°C · '+tr('风 ','Wind ')+config.parameters.windSpeedMps+' m/s':'';
    environment.update(config);
    course.update(config,layer?.preset??playgroundPreset('ground'),state.projectId);
    const targets=targetList(),preferred=services.system.targetId();
    const vehicleTarget=targets.find(target=>target.id===preferred&&target.bodies.length)??targets.find(target=>target.bodies.length);
    const flight=config?.id==='air'&&controller.getTarget('primary').scene.flight?.enabled;
    const nextId=flight?'primary':vehicleTarget?.id??null;
    const nextBody=flight?'flight':vehicleTarget?.bodies.find(body=>body.id==='chassis')?.id??vehicleTarget?.bodies[0]?.id??null;
    if(nextId!==state.vehicleControllerId||nextBody!==state.vehicleBodyId){
      stopTracking();feedback.clear();clearVehicle('runtime');state.phase=null;
    }
    state.vehicleControllerId=nextId;
    state.vehicleBodyId=nextBody;
    const identity=nextId?services.project.getControllerContext?.(nextId):null;
    if(!config){
      const primary=controller.getTarget('primary');
      const enabled=primary.scene.flight?.enabled;
      const owner=enabled?services.project.getControllerContext?.('primary'):identity;
      updatePicker?.({name:owner?.name??nextId,flight:primary.scene.flight,
        plant:vehicleTarget&&controller.getTarget(vehicleTarget.id).system?.plant});
    }
    const applied=config?.scenarioId?resolveCourseScenario(config.scenarioId,layer.preset):null;
    trialContext=config?{controllerId:nextId,bodyId:nextBody,name:identity?.name??nextId,productId:identity?.productId,
      source:flight?'guest-pwm-rigid-body':'rigid-body-course',vehicleScale:config.vehicleScale,
      scenarioName:applied?tr(...applied.name):null,courseStartM:applied?.spawn?.positionM??null,
      conditions:{id:config.id,scenarioId:config.scenarioId,parameters:config.parameters,lights:config.lights}}:null;
    publishTrial();
    rig.update(config,targets);
    const selection=camera.value;
    const entries=[
      ...['overview','vehicle','course','free'].map(id=>[id,cameraName(id)]),
      ...(config?.sensors ?? []).filter(item=>item.type==='camera').map(item=>[item.id,cameraName(item.id)]),
    ];
    camera.replaceChildren(...entries.map(([id,label])=>new Option(label,id)));
    if (entries.some(([id])=>id===selection)) camera.value=selection;
    else if(selection)closePreview();
    updateCameraHelp();
  }
  function reportState() {
    if (!state.config || !state.layer) return;
    const receipt=feedback.selected();
    if (state.layer.assetStatus==='loading') status.textContent=tr('正在加载场地材质与模型…','Loading scene materials and models…');
    else if (state.layer.assetStatus==='fallback') status.textContent=tr('部分场地素材没加载成功。','Some scene assets did not load.')+' '+state.layer.assetError;
    else if (receipt?.error) status.textContent=receipt.error;
    else if (!state.vehicleControllerId || receipt?.source==='preview') status.textContent=tr('仅预览场地。当前没有接入载具物理。','Course preview only. No vehicle physics connected.');
    else if (state.phase==='error') status.textContent=tr('载具运行出错，请检查固件和机械结构。','Vehicle error. Check the firmware and mechanism.');
    else if (receipt?.source==='waiting-for-firmware'||state.phase==='configured') status.textContent=tr('装载固件后接入物理。','Load firmware to connect physics.');
    else if (receipt && trials.ready && state.body) status.textContent=tr('场地已接入载具物理。','Course connected to vehicle physics.');
    else status.textContent=tr('正在等待载具的物理读数…','Waiting for vehicle physics…');
  }
  function clearVehicle(reason) {
    if (trials.ready && state.layer) {
      state.layer.setTime(0);
      state.layer.setTraffic(null);
    }
    state.body=null;state.simTimeS=null;
    interruptTrial(reason);updateTrackedVehicle();
  }
  function syncRuntimes() {
    for (const {id} of targetList()) void feedback.sync(id);
  }
  function syncProject(change) {
    const value=change?.project??controller.get(),config=normalizePlayground(value.workspace.playground);
    // Applying the first mechanism to an existing blank project can change the
    // vehicle even if neither the project ID nor the active course changed.
    const key=JSON.stringify([value.projectId,config,value.scene.productId,!!value.scene.flight?.enabled,value.system,
      value.controllers?.targets.map(({id,scene,system})=>[id,scene?.productId,system?.plant?.bodies?.map(body=>[body.id,body.kind])])]);
    if (key===state.key) return;
    const reset=state.projectId!==value.projectId || state.config?.id!==config?.id;
    const physicsChanged=reset || state.config?.vehicleScale!==config?.vehicleScale ||
      state.config?.scenarioId!==config?.scenarioId ||
      JSON.stringify(state.config?.parameters)!==JSON.stringify(config?.parameters);
    if(reset)toggleViews(false);
    if(reset||state.config?.vehicleScale!==config?.vehicleScale||state.config?.scenarioId!==config?.scenarioId){
      stopTracking();locate.disabled=follow.disabled=chase.disabled=true;
    }
    if(value.projectId!==state.projectId){trials.clear();state.phase=null;}
    if(physicsChanged){
      feedback.clear();clearVehicle('conditions');
    } else if(JSON.stringify(state.config?.lights)!==JSON.stringify(config?.lights)){
      interruptTrial('conditions');
    }
    if (reset) {
      environment.update(null);rig.update(null,[]);
      closePreview();closeFeeds();cameraService.reset();
      state.layer?.dispose();
      state.layer=config?createPlaygroundScene(config,{onChange:layer=>{
        if (!disposed&&layer===state.layer) {sceneView.refreshOverlayLayout();reportState();}
      }}):null;
    } else if (config) state.layer.update(config);
    state.key=key;state.config=config;state.projectId=value.projectId;
    refreshEditor();display();reportState();
    if (physicsChanged||config&&!trials.ready) syncRuntimes();
  }
  function ingestSystem(system,id) {
    const plant=system?.plant;
    if (!state.layer || !feedback.accepts(id,plant?.playground,'rigid-body-course')) return;
    const bodies=plant.fault||!Array.isArray(plant.bodies)?[]:plant.bodies;
    if (id!==state.vehicleControllerId) {feedback.publish(id,plant.playground,bodies);return;}
    const body=bodies.find(body=>body.id===state.vehicleBodyId);
    const sample=trialSample({timeS:plant.simTimeS,body,voltageV:plant.battery?.voltageV});
    if (!sample) {
      const error=plant.fault?tr('载具物理计算异常，请检查机械结构。','Vehicle physics error. Check the mechanism.')
        :tr('未收到有效的载具位置。','No valid vehicle position received.');
      if (feedback.selected()?.error===error) return;
      feedback.publish(id,{error},[]);
      clearVehicle(plant.fault?'plant-fault':'no-sample');reportState();return;
    }
    feedback.publish(id,plant.playground,bodies);
    const wasReady=trials.ready;
    state.body=scaleVehiclePose(body,state.config.vehicleScale);
    state.simTimeS=sample.timeS;
    trials.ingest(sample);
    publishVehicle();
    if (!wasReady) reportState();
    publishTrial();
    updateTrackedVehicle();
    state.layer.setTime(state.simTimeS);
    state.layer.setTraffic(system.plant.playground.traffic);
    sceneView.refreshOverlayLayout();
  }
  function ingestFlight(flight) {
    if (!state.layer || !flight?.enabled || state.config.id!=='air'||state.vehicleBodyId!=='flight') return;
    if(state.vehicleControllerId!=='primary'||!feedback.accepts('primary',flight.playground,'stampfly-bounded-obstacles'))return;
    const [north,east,down]=flight.positionM;
    // FRD unit axes to the canonical Y-up camera basis.
    const basis=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(
      0,1,0,0, 0,0,-1,0, -1,0,0,0, 0,0,0,1,
    ));
    const rotation=basis.clone().multiply(new THREE.Quaternion(...flight.quaternionXyzw)).multiply(basis.invert());
    const [vn,ve,vd]=flight.velocityMps;
    const body={id:'flight',kind:'flight',positionM:[east,-down,-north],rotation:rotation.toArray(),linearVelocityMps:[ve,-vd,-vn]};
    const wasReady=trials.ready;
    state.body=scaleVehiclePose(body,state.config.vehicleScale);
    feedback.poses.set('primary',[body]);state.simTimeS=flight.guestTime;
    trials.ingest(trialSample({timeS:flight.guestTime,body}));publishVehicle();publishTrial();
    if (!wasReady) reportState();
    updateTrackedVehicle();
    state.layer.setTime(state.simTimeS);
  }
  function observe(positionM,{selectionOnly=false}={}) {
    const {config,body,simTimeS,receipts}=state;
    if (!config) return {active:null,physics:[]};
    const position=positionM ?? body?.positionM,parameters=config.parameters;
    const measurement={controllerId:state.vehicleControllerId,bodyId:state.vehicleBodyId,ready:trials.ready,recording:trials.recording,
      readings:vehicleReadouts(trialContext,trials.sample())};
    const lens=sceneView.getPlaygroundPresentation(),observerPose=sceneView.getPlaygroundViewPose?.()??null;
    const presentation={...lens,cameraRole:'observer',followingVehicle:!!tracked,followingHeading:!!tracked?.chasing,
      observerPose,selection:course.state(),
      enhanced:config.id==='ground'?groundFogFactor('observer',lens.observerClarity,observerPose?.positionM[1],parameters.visibilityM)<1
        :config.id==='water'&&lens.observerClarity,
      mountedCameras:'physical-visibility'};
    // A start/preview readback needs no contact receipts, camera rig or
    // moving target arrays. Full observations remain the public default.
    if(selectionOnly)return {active:{id:config.id,scenarioId:config.scenarioId,
      vehicleScale:config.vehicleScale,parameters:{...parameters}},simTimeS,measurement,presentation};
    return {active:structuredClone(config),physics:structuredClone(receipts),simTimeS,assets:state.layer.assetStatus,
      measurement,presentation,
      course:{roads:state.layer.preset.roads?.length??0,zones:state.layer.preset.zones?.length??0,
        scenarioId:config.scenarioId,traffic:state.layer.traffic,
        movingTargets:state.layer.movingTargets.map(({id,positionM,rotationRad,velocityMps})=>
          ({id,positionM,rotationRad,velocityMps}))},
      render:sceneView.getRenderStats(),
      ...(body?{vehicle:{positionM:[...body.positionM],rotation:[...body.rotation]}}:{}),
      cameras:[
        ...PLAYGROUND_CAMERAS.map(id=>({id,source:id==='vehicle'?(body?'vehicle-pose':'starting-point'):'fixed'})),
        ...config.sensors.filter(item=>item.type==='camera').map(({id,name,mount,fovDeg})=>({id,name,source:mount.type,mount,fovDeg})),
      ],
      environment:{...parameters,windMps:playgroundWind(parameters),
        ...(config.id==='water'&&position?{water:waterSample(parameters,position)}:{})},
    };
  }
  function inspectCourse({playgroundId,scenarioId,zoneId,objectId,category,query,offset,limit}={}) {
    const network=playgroundPreset(playgroundId??state.config?.id??'ground');
    if(objectId){
      const item=network?.objects.find(item=>item.id===objectId);
      if(!item)throw projectError('INVALID_PLAYGROUND_OBJECT',tr('找不到这个场地对象。','The scene object is unavailable.'));
      const active=network.id===state.config?.id;
      return {playgroundId:network.id,units:'metres',source:'scene-contact-proxy',
        object:structuredClone(sampleCourseObject(item,active?state.simTimeS??0:0,active?state.config.parameters:network.defaults))};
    }
    if (scenarioId) {
      const item=resolveCourseScenario(scenarioId,network),zone=item.zone;
      if(!zone)return item;
      const count=zone.objectIds?.length??0,cap=Math.min(24,Number.isSafeInteger(limit)&&limit>0?limit:12);
      return {...item,zone:{...zone,objectIds:(zone.objectIds??[]).slice(0,cap),
        objectCount:count,omittedObjects:Math.max(0,count-cap)}};
    }
    const page=listCourseScenarios({preset:network,category,zoneId,query,offset,limit});
    return {...page,scenarios:page.scenarios.map(({id,name,category,zoneId,goal,trafficKind,guidedRun,support})=>
      ({id,name,category,zoneId,goal,...(trafficKind?{trafficKind}:{}),...(guidedRun?{guidedRun}:{}),support})),
      playgroundId:network.id,groups:courseScenarioGroups(network).map(({id,name})=>({id,name})),
      zones:(network.zones??[]).map(({id,name})=>({id,name})),
      units:'metres',standards:network.standards};
  }
  async function viewCourse({mode,scenarioId,zoneId,eyeM,targetM,observerClarity,observerFovDeg}={}) {
    if([mode,scenarioId,zoneId,eyeM||targetM].filter(Boolean).length>1||(eyeM===undefined)!==(targetM===undefined))throw projectError('INVALID_VIEW','Choose one observer mode, test area or coordinate pair.');
    if (!state.config) throw projectError('NO_PLAYGROUND',tr('请先选择一个场地。','Select a playground first.'));
    if(observerClarity!==undefined||observerFovDeg!==undefined){
      const current=sceneView.setPlaygroundPresentation({observerClarity,observerFovDeg});
      clarity.checked=current.observerClarity;
      if(!mode&&!scenarioId&&!zoneId&&eyeM===undefined&&targetM===undefined)
        return {presentation:sceneView.getPlaygroundPresentation()};
    }
    if(mode==='course'){
      const id=state.config.scenarioId;
      if(!id)throw projectError('INVALID_VIEW',tr('请先选择测试项目。','Select a test area first.'));
      const item=course.select(id);
      const view=await showCourseView(item.view,id);
      return {scenarioId:id,zoneId:item.zoneId,view,following:false,selection:course.state()};
    }
    if(mode==='overview'){
      await showCourseView(null);
      return {view:null,following:false};
    }
    if(mode==='vehicle'||mode==='follow'||mode==='chase')return frameVehicle(mode!=='vehicle',mode==='chase');
    if (eyeM!==undefined||targetM!==undefined) {
      const view=await showCourseView({eyeM,targetM});
      return {scenarioId:null,zoneId:null,view};
    }
    const network=playgroundPreset(state.config.id);
    const item=scenarioId ? course.select(scenarioId) : network.zones.find(zone=>zone.id===zoneId);
    if (!item) throw projectError('INVALID_VIEW',tr('请选择当前场地中的区域。','Choose an area in this playground.'));
    const view=await showCourseView(item.view,scenarioId??null);
    return {scenarioId:scenarioId ?? null,zoneId:zoneId ?? item.zoneId,view,selection:course.state()};
  }
  async function chooseVenue(id,scenarioId) {
    const context=controller.getContext();
    await services.execute('playground_configure',scenarioId?{id,scenarioId}:{id},{context});
    if(disposed || id==='none' || state.config?.id!==id || state.projectId!==context.projectId)return;
    await workbench.setSpace('simulate');
    if(disposed || state.config?.id!==id || state.projectId!==context.projectId)return;
    if(scenarioId && workbench.band!=='mobile' && state.vehicleControllerId)workbench.openPanel('course-trials');
    workbench.openPanel('scene');workbench.showWorkspace();
    sceneView.setMode('3d');
    if(scenarioId){
      const item=course.select(scenarioId);
      const originM=controller.getTarget(state.vehicleControllerId??'primary').system?.plant?.bodies
        .find(body=>body.id===state.vehicleBodyId)?.positionM;
      const mount=workbench.mounts.scene;
      const aspect=mount.clientWidth/Math.max(1,mount.clientHeight);
      const view=item.spawn && state.vehicleControllerId ? vehicleStartView(item.spawn,state.config.vehicleScale,
        {...framing(),aspect,originM}) : item.view;
      sceneView.setPlaygroundView(view);
    } else sceneView.setPlaygroundView(null);
    trialPanel?.render();
  }
  presetSelect.addEventListener('change',()=>{
    void chooseVenue(presetSelect.value).catch(error=>{presetSelect.value=state.config?.id ?? 'none';onError(error);});
  });
  function guestPhase(id,guest){
    if(!state.config)return;
    const phase=guest.status;
    const changed=['configured','loading','error','idle','disposed'].includes(phase);
    if(changed)feedback.clear(id);
    if(state.vehicleControllerId!==id&&trials.recording){
      trials.observeCompanion(id,guest);
      publishTrial();
    }
    if(state.vehicleControllerId===id){
      state.phase=phase;
      if(changed)clearVehicle('runtime');else publishTrial();
      reportState();
    }
    if(phase==='configured'||phase==='ready'&&!feedback.connected(id))void feedback.sync(id);
  }
  const offProject=controller.subscribe(syncProject);
  const offStage=workbench.subscribeStage(display);
  const offRuntimes=services.subscribe(event=>{
    if (event.type==='workspace') display();
    else if(event.type==='command'&&event.name?.startsWith('timeline_')&&event.commandEvent!=='started')publishTrial();
    else if (event.type==='controllers-changed' || event.type==='project-open') {
      feedback.clear();clearVehicle('runtime');state.phase=null;
      refreshEditor();reportState();syncRuntimes();
    } else if (event.type==='controller-state')guestPhase(event.controllerId,event.state);
    else if (event.type==='controller-system') ingestSystem(event.system,event.controllerId);
  });
  const offPrimary=api.subscribe(event=>{
    if (event.type==='flight') ingestFlight(event.flight);
    else if (event.type==='product-system') ingestSystem(event.system,'primary');
    else if (event.type==='state')guestPhase('primary',event.state);
  });
  syncProject();
  // Use the same scaled pose as the observer and mounted sensors. Avoid
  // cloning the entire playground (lights, cameras, assets) at control rate.
  function vehicleSample(){
    const v=state.body?.linearVelocityMps;
    const wheels=(feedback.poses.get(state.vehicleControllerId)??[])
      .filter(body=>body.id?.startsWith('wheel-'))
      .map(body=>({id:body.id,positionM:scaleVehiclePose(body,state.config.vehicleScale).positionM,rotation:body.rotation?.slice()}));
    return {id:state.config?.id,scenarioId:state.config?.scenarioId,scale:state.config?.vehicleScale,
      controllerId:state.vehicleControllerId,bodyId:state.vehicleBodyId,phase:state.phase,
      recording:trials.recording,recordingId:trials.recordingId,ready:trials.ready,timeS:state.simTimeS,assets:state.layer?.assetStatus,
      positionM:state.body?.positionM?.slice(),rotation:state.body?.rotation?.slice(),
      wheels,traffic:feedback.selected()?.traffic,speedMps:v?Math.hypot(v[0],v[2]):null};
  }
  return {
    vehicleSample,setGuidedLapStage,
    setTestPicker(handler){
      pickTest=handler;
      course.setTestPicker(!!pickTest);
    },
    subscribeVehicle(listener){
      vehicleListeners.add(listener);
      return ()=>vehicleListeners.delete(listener);
    },
    revealSettings(section){
      const box=section==='camera'?cameraBox:environmentBox;
      workbench.showResource('playground');
      if(box.hidden){presetSelect.focus();return;}
      box.open=true;
      const summary=box.querySelector('summary');
      summary.focus({preventScroll:true});
      summary.scrollIntoView({block:'start'});
    },
    startLapTrial:check=>startTrial({metric:'horizontalDistanceM'},check,'guided-lap'),
    finishLapTrial(id,result){
      const receipt=trials.finishLap(id,result);
      publishTrial();trialPanel?.render();return receipt;
    },
    showLapTrial(){
      if(workbench.band!=='mobile'){
        workbench.openPanel('course-trials');
        workbench.openPanel('scene');
      }
      trialPanel?.render();
    },
    get lap(){return workbench.guidedLap;},
    sceneVisible:()=>!!sceneView.getPlaygroundViewPose(),
    observe,inspectCourse,viewCourse,resetStart,startTrial,finishTrial,readTrial,capture:cameraService.capture,captureRig:cameraService.captureRig,stream:cameraService.stream,
    injectCamera:cameraService.injectCamera,scanLidar:cameraService.scan,image:cameraService.image,
    dispose(){
      disposed=true;unbindCourse?.();vehicleListeners.clear();feedback.clear();
      offProject();offStage();offRuntimes();offPrimary();
      environment.dispose();conditionSets.dispose();rig.dispose();course.dispose();trialPanel?.dispose();trials.clear();
      closePreview();viewer.remove();closeFeeds();cameraService.dispose();
      state.layer?.dispose();sceneView.setPlayground(null);
    },
  };
}

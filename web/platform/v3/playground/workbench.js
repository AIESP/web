import * as THREE from '../../vendor/three.module.min.js';
import {createPlaygroundScene} from './scene.js';
import {createPlaygroundCameras} from './cameras.js';
import {mountEnvironmentFields} from './environment-fields.js';
import {mountSensorRig} from './rig-ui.js';
import {scaleVehiclePose} from './vehicle-scale.js';
import {mountGroundCourse} from './course-ui.js';
import {courseScenarioGroups,listCourseScenarios,resolveCourseScenario} from './scenario-catalog.js';
import {sampleCourseObject} from './object-motion.js';
import {PLAYGROUND_CAMERAS,PLAYGROUND_IDS,normalizePlayground,playgroundPreset,playgroundWind,waterSample} from './presets.js';

function defaultBody(specs) {
  return specs.find(body=>body.id==='chassis'&&body.kind==='dynamic') ?? specs.find(body=>body.kind==='dynamic');
}

export function mountPlayground({workbench,services,api,sceneView,create,button,tr,onError}) {
  const {controller}=services.project;
  const container=workbench.mounts.resources.playground;
  const doc=container.ownerDocument, win=doc.defaultView;
  const state={config:null,projectId:null,key:null,layer:null,body:null,simTimeS:null,receipts:[]};
  const bodiesByTarget=new Map();
  const cameraService=createPlaygroundCameras({document:doc,sceneView,state,vehiclePose,runtimes:services.runtimes,onError});
  let sequence=0,disposed=false,previewStream=null,previewImage=null,feeds=[];

  function targetList() {
    const value=controller.get(),targets=value.controllers?.targets ?? [{id:'primary',name:value.scene?.productId ?? 'ESP32'}];
    return targets.map(({id,name})=>({id,name,bodies:(controller.getTarget(id).system?.plant?.bodies ?? [])
      .filter(body=>body.kind==='dynamic').map(body=>({id:body.id,name:body.id}))}));
  }
  function nativeVehiclePose(mount) {
    if (!mount || mount.type!=='vehicle') return null;
    const id=mount.controllerId ?? 'primary';
    let target;
    try {target=controller.getTarget(id);}
    catch {return null;}
    const specification=target.system?.plant?.bodies ?? [];
    const published=bodiesByTarget.get(id);
    const bodyId=mount.bodyId ?? defaultBody(specification)?.id;
    if (!bodyId) return published?.[0] ?? {positionM:[0,0,0],rotation:[0,0,0,1]};
    return published?.find(body=>body.id===bodyId) ?? specification.find(body=>body.id===bodyId) ?? null;
  }
  function vehiclePose(mount) {
    const body=nativeVehiclePose(mount);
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
  const description=create('p',null,'v3-muted'),status=create('output',null,'v3-muted');
  status.setAttribute('role','status');
  const fields=create('div',null,'v3-playground-settings'),rigMount=create('div'),courseMount=create('div');
  const course=mountGroundCourse({container:courseMount,create,button,tr,onError,network:playgroundPreset('ground'),
    onView:async(view)=>showCourseView(view),
    onSelect:async(item)=>{
      await applySettings({scenarioId:item.id});
      await showCourseView(item.view);
    }});
  async function showCourseView(view) {
    if (!view) throw new Error(tr('此测试区域没有可用视角。','The test area has no available viewpoint.'));
    await workbench.setSpace('simulate');
    workbench.openPanel('scene');sceneView.setMode('3d');
    sceneView.setPlaygroundView(view);
    return view;
  }
  const scaleField=create('label',null,'v3-field v3-playground-scale');
  const scaleRange=create('input'),scaleNumber=create('input'),scaleValue=create('output');
  Object.assign(scaleRange,{type:'range',min:'1',max:'30',step:'.5'});
  Object.assign(scaleNumber,{type:'number',min:'1',max:'30',step:'.5',inputMode:'decimal'});
  scaleRange.setAttribute('aria-label',tr('载具放大比例','Vehicle magnification'));
  scaleNumber.setAttribute('aria-label',tr('载具比例数值','Vehicle scale value'));
  const scaleHeading=create('span',null,'v3-playground-scale-heading');
  scaleHeading.append(create('span',tr('载具放大比例','Vehicle magnification')),scaleValue);
  scaleField.append(scaleHeading,scaleRange,scaleNumber,
    create('span',tr('同步模型、场地接触与车载机位。','Applies to model, road contacts and mounted sensors.'),'v3-muted'));
  const paintScale=value=>{
    scaleRange.value=scaleNumber.value=String(value);
    scaleValue.value=value+'×';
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
  camera.setAttribute('aria-label',tr('相机','Camera'));
  const cameraLabel=create('label',null,'v3-field');
  cameraLabel.append(create('span',tr('相机','Camera')),camera);
  const image=create('img');
  image.alt=tr('仿真相机照片','Simulation camera still');image.hidden=true;
  const video=create('video');
  video.autoplay=true;video.muted=true;video.playsInline=true;video.controls=true;video.hidden=true;
  const snapshot=button(tr('拍照','Take photo'),async()=>{
    const shot=await cameraService.capture({cameraId:camera.value});
    closePreview();
    previewImage=URL.createObjectURL(shot.blob);
    image.src=previewImage;image.hidden=false;
  });
  const play=button(tr('预览视频','Preview video'),()=>{
    if (previewStream) {closePreview();return;}
    closePreview();closeFeeds();
    previewStream=cameraService.stream({cameraId:camera.value,width:480,height:270,fps:8});
    video.srcObject=previewStream.mediaStream;video.hidden=false;
    play.textContent=tr('关闭视频','Close video');
    void video.play().catch(onError);
  });
  const cameraBox=create('section',null,'v3-playground-camera');
  const cameraActions=create('div',null,'v3-playground-commands');
  cameraActions.append(snapshot,play);
  cameraBox.append(cameraLabel,cameraActions,video,image);
  const gallery=create('section',null,'v3-playground-feeds');
  gallery.hidden=true;
  workbench.mounts.sensors?.prepend(gallery);
  container.append(presetLabel,description,courseMount,scaleField,fields,rigMount,status,cameraBox);

  const stageTools=create('div',null,'v3-playground-commands');
  const overview=button(tr('场地全景','Course overview'),()=>{sceneView.setPlaygroundView(null);display();});
  const zoomIn=button('+',()=>sceneView.zoomPlaygroundCamera(.8),'v3-button v3-quiet');
  const zoomOut=button('−',()=>sceneView.zoomPlaygroundCamera(1.25),'v3-button v3-quiet');
  zoomIn.setAttribute('aria-label',tr('放大场景','Zoom in scene'));
  zoomOut.setAttribute('aria-label',tr('缩小场景','Zoom out scene'));
  zoomIn.title=tr('放大场景','Zoom in scene');zoomOut.title=tr('缩小场景','Zoom out scene');
  const navigationHint=create('span',tr('拖动旋转 · 右键或 Shift 拖动平移 · 滚轮缩放',
    'Drag to orbit · Right/Shift drag to pan · Scroll to zoom'),'v3-muted v3-scene-navigation-hint');
  const fly=button(tr('自由飞行','Free flight'),async()=>{
    await workbench.releaseViewInputs?.();
    sceneView.startPlaygroundFlight();
    camera.value='free';
  });
  const clarityLabel=create('label',null,'v3-playground-observer-clarity');
  const clarity=create('input');clarity.type='checkbox';clarity.checked=true;
  clarity.setAttribute('aria-label',tr('水下清晰旁观','Clear underwater observer'));
  clarityLabel.title=tr('只改善旁观画面，载具摄像头仍按水体能见度成像。','Only enhances observer views. Mounted cameras retain the water visibility.');
  clarityLabel.style.cssText='display:flex;align-items:center;gap:6px;white-space:nowrap;font-size:12px';
  clarity.style.cssText='width:16px;min-height:16px;margin:0;accent-color:var(--green)';
  clarityLabel.append(clarity,create('span',tr('清晰旁观','Clear observer')));
  clarity.addEventListener('change',()=>sceneView.setPlaygroundPresentation({observerClarity:clarity.checked}));
  const flightControls=create('div',null,'v3-playground-fly-pad');
  const flightDirections=[
    ['forward','前','Forward'],['backward','后','Backward'],['left','左','Left'],['right','右','Right'],['up','上升','Ascend'],['down','下降','Descend'],
  ];
  for(const [id,zh,en] of flightDirections) flightControls.append(button(tr(zh,en),()=>sceneView.movePlaygroundCamera(id),'v3-button v3-quiet'));
  flightControls.append(button(tr('退出自由飞行','Exit free flight'),()=>{
    sceneView.stopPlaygroundFlight();if(camera.value==='free')camera.value='overview';
  },'v3-button'));
  flightControls.append(create('span',tr('拖动转头 · WASD 移动 · Q/E 升降 · 滚轮前后 · Esc 退出','Drag to look · WASD move · Q/E rise/lower · Scroll to move · Esc exit'),'v3-muted'));
  stageTools.append(overview,zoomIn,zoomOut,fly,clarityLabel,navigationHint,flightControls);
  workbench.mounts.sceneActions?.append(stageTools);

  function closePreview() {
    previewStream?.close();previewStream=null;
    video.srcObject=null;video.hidden=true;
    play.textContent=tr('预览视频','Preview video');
    if (previewImage) URL.revokeObjectURL(previewImage);
    previewImage=null;image.removeAttribute('src');image.hidden=true;
  }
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
        tile.append(create('figcaption',state.config.sensors.find(item=>item.id===cameraId)?.name ?? cameraId),live);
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
    const hit=await sceneView.chooseCameraPoint();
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
    fields.hidden=rigMount.hidden=cameraBox.hidden=status.hidden=stageTools.hidden=scaleField.hidden=!show;
    clarityLabel.hidden=config?.id!=='water';
    clarity.checked=sceneView.getPlaygroundPresentation().observerClarity;
    paintScale(config?.vehicleScale ?? 1);
    presetSelect.value=config?.id ?? 'none';
    description.textContent=layer?layer.preset.features.map(item=>tr(...item)).join(' · '):'';
    environment.update(config);
    course.update(config,layer?.preset??playgroundPreset('ground'));
    rig.update(config,targetList());
    const selection=camera.value;
    const entries=[
      ['overview',tr('场地全景','Overview')],['vehicle',tr('载具视角','Onboard')],
      ['course',tr('赛道观察','Course view')],['free',tr('当前自由视角','Current scene view')],
      ...(config?.sensors ?? []).filter(item=>item.type==='camera').map(item=>[item.id,item.name]),
    ];
    camera.replaceChildren(...entries.map(([id,label])=>new Option(label,id)));
    if (entries.some(([id])=>id===selection)) camera.value=selection;
  }
  function reportState() {
    if (!state.config || !state.layer) return;
    const physics=state.receipts.find(item=>['rigid-body-course','stampfly-bounded-obstacles'].includes(item.source));
    const failure=state.receipts.find(item=>item.error);
    if (state.layer.assetStatus==='loading') status.textContent=tr('正在加载场地材质与模型…','Loading scene materials and models…');
    else if (state.layer.assetStatus==='fallback') status.textContent=tr('部分场地素材没加载成功。','Some scene assets did not load.')+' '+state.layer.assetError;
    else if (failure) status.textContent=failure.error;
    else if (physics) status.textContent=tr('场地已接入载具物理。','Course connected to vehicle physics.');
    else if (state.receipts.some(item=>item.source==='waiting-for-firmware')) status.textContent=tr('装载固件后接入物理。','Load firmware to connect physics.');
    else status.textContent=tr('场地与相机已就绪。','Scene and cameras are ready.');
  }
  async function syncRuntimes() {
    const id=++sequence,config=state.config,physics=config?{id:config.id,parameters:config.parameters,
      vehicleScale:config.vehicleScale,scenarioId:config.scenarioId}:null;
    const results=await Promise.all(targetList().map(async ({id:controllerId})=>{
      try {return {controllerId,...await services.runtimes.get(controllerId).setPlayground(physics)};}
      catch(error){return {controllerId,error:error.message};}
    }));
    if (!disposed&&id===sequence) {state.receipts=results;reportState();}
  }
  function syncProject() {
    const value=controller.get(),config=normalizePlayground(value.workspace.playground),key=JSON.stringify([value.projectId,config]);
    if (key===state.key) return;
    const reset=state.projectId!==value.projectId || state.config?.id!==config?.id;
    const physicsChanged=reset || state.config?.vehicleScale!==config?.vehicleScale ||
      state.config?.scenarioId!==config?.scenarioId ||
      JSON.stringify(state.config?.parameters)!==JSON.stringify(config?.parameters);
    if (reset) {
      environment.update(null);rig.update(null,[]);
      closePreview();closeFeeds();cameraService.reset();bodiesByTarget.clear();
      state.body=null;state.simTimeS=null;state.receipts=[];
      state.layer?.dispose();
      state.layer=config?createPlaygroundScene(config,{onChange:layer=>{
        if (!disposed&&layer===state.layer) {sceneView.refreshOverlayLayout();reportState();}
      }}):null;
    } else if (config) state.layer.update(config);
    state.key=key;state.config=config;state.projectId=value.projectId;
    refreshEditor();display();reportState();
    if (physicsChanged) void syncRuntimes();
  }
  function ingestSystem(system,id) {
    if (!state.layer || system?.plant?.playground?.id!==state.layer.preset.id) return;
    const bodies=system.plant.bodies;
    bodiesByTarget.set(id,bodies);
    const index=state.receipts.findIndex(value=>value.controllerId===id);
    const receipt={controllerId:id,...system.plant.playground};
    if (index<0) state.receipts.push(receipt); else state.receipts[index]=receipt;
    if (id!==services.system.targetId()) return;
    const bodyId=defaultBody(controller.getTarget(id).system?.plant?.bodies ?? [])?.id;
    const body=bodies.find(body=>body.id===bodyId);
    state.body=body ? scaleVehiclePose(body,state.config.vehicleScale) : null;
    state.simTimeS=system.plant.simTimeS;
    state.layer.setTime(state.simTimeS);
    state.layer.setTraffic(system.plant.playground.traffic);
    sceneView.refreshOverlayLayout();
  }
  function ingestFlight(flight) {
    if (!state.layer || !flight?.enabled || state.config.id!=='air') return;
    const [north,east,down]=flight.positionM;
    // FRD unit axes to the canonical Y-up camera basis.
    const basis=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(
      0,1,0,0, 0,0,-1,0, -1,0,0,0, 0,0,0,1,
    ));
    const rotation=basis.clone().multiply(new THREE.Quaternion(...flight.quaternionXyzw)).multiply(basis.invert());
    const body={kind:'flight',positionM:[east,-down,-north],rotation:rotation.toArray()};
    state.body=scaleVehiclePose(body,state.config.vehicleScale);
    bodiesByTarget.set('primary',[body]);state.simTimeS=flight.guestTime;
    state.layer.setTime(state.simTimeS);
  }
  function observe(positionM) {
    const {config,body,simTimeS,receipts}=state;
    if (!config) return {active:null,physics:[]};
    const position=positionM ?? body?.positionM,parameters=config.parameters;
    return {active:structuredClone(config),physics:structuredClone(receipts),simTimeS,assets:state.layer.assetStatus,
      presentation:{...sceneView.getPlaygroundPresentation(),cameraRole:'observer',
        enhanced:config.id==='water'&&sceneView.getPlaygroundPresentation().observerClarity,
        mountedCameras:'physical-visibility'},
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
  function inspectCourse({playgroundId,scenarioId,objectId,category,query,offset,limit}={}) {
    const network=playgroundPreset(playgroundId??state.config?.id??'ground');
    if(objectId){
      const item=network?.objects.find(item=>item.id===objectId);
      if(!item)throw new Error(tr('找不到这个场地对象。','The scene object is unavailable.'));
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
    const page=listCourseScenarios({preset:network,category,query,offset,limit});
    return {...page,scenarios:page.scenarios.map(({id,name,category,zoneId,goal,trafficKind,support})=>
      ({id,name,category,zoneId,goal,...(trafficKind?{trafficKind}:{}),support})),
      playgroundId:network.id,groups:courseScenarioGroups(network).map(({id,name})=>({id,name})),
      zones:(network.zones??[]).map(({id,name})=>({id,name})),
      units:'metres',standards:network.standards};
  }
  async function viewCourse({scenarioId,zoneId,eyeM,targetM,observerClarity}={}) {
    if (!state.config) throw new Error(tr('请先选择一个场地。','Select a playground first.'));
    if(observerClarity!==undefined){
      sceneView.setPlaygroundPresentation({observerClarity});clarity.checked=observerClarity;
      if(!scenarioId&&!zoneId&&eyeM===undefined&&targetM===undefined)
        return {presentation:sceneView.getPlaygroundPresentation()};
    }
    if (eyeM!==undefined||targetM!==undefined) {
      const view=await showCourseView({eyeM,targetM});
      return {scenarioId:null,zoneId:null,view};
    }
    const network=playgroundPreset(state.config.id);
    const item=scenarioId ? course.select(scenarioId) : network.zones.find(zone=>zone.id===zoneId);
    if (!item) throw new Error(tr('找不到这个道路区域。','The requested road area is unavailable.'));
    await showCourseView(item.view);
    return {scenarioId:scenarioId ?? null,zoneId:zoneId ?? item.zoneId,view:item.view};
  }
  presetSelect.addEventListener('change',()=>{
    const id=presetSelect.value;
    void services.execute('playground_configure',{id}).then(async()=>{
      if (id!=='none') {
        await workbench.setSpace('simulate');
        workbench.openPanel('scene');
        sceneView.setMode('3d');
      }
    }).catch(error=>{presetSelect.value=state.config?.id ?? 'none';onError(error);});
  });
  const offProject=controller.subscribe(syncProject);
  const offStage=workbench.subscribeStage(display);
  const offRuntimes=services.subscribe(event=>{
    if (event.type==='workspace') display();
    else if (event.type==='controllers-changed' || event.type==='project-open') {
      bodiesByTarget.clear();state.body=null;state.simTimeS=null;refreshEditor();void syncRuntimes();
    } else if (state.config && event.type==='controller-state' && ['configured','ready'].includes(event.state.status)) void syncRuntimes();
    else if (event.type==='controller-system') ingestSystem(event.system,event.controllerId);
  });
  const offPrimary=api.subscribe(event=>{
    if (event.type==='flight') ingestFlight(event.flight);
    else if (event.type==='product-system') ingestSystem(event.system,'primary');
    else if (event.type==='state' && state.config && ['configured','ready'].includes(event.state.status)) void syncRuntimes();
  });
  syncProject();
  return {
    observe,inspectCourse,viewCourse,capture:cameraService.capture,captureRig:cameraService.captureRig,stream:cameraService.stream,
    injectCamera:cameraService.injectCamera,scanLidar:cameraService.scan,image:cameraService.image,
    dispose(){
      disposed=true;sequence++;
      offProject();offStage();offRuntimes();offPrimary();
      environment.dispose();rig.dispose();course.dispose();
      closePreview();closeFeeds();cameraService.dispose();
      state.layer?.dispose();sceneView.setPlayground(null);
    },
  };
}

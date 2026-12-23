import {displayContactHit,displayContactDrag,hasDisplayContact} from './display-contact.js';
import {createModelScaleNotice,validateDisplayCalibration} from './model-scale.js';
import * as THREE from './vendor/three.module.min.js';
import {createSceneProductModel} from './scene-model-factory.js';
import {pickVisibleSurface, createScenePointerRouter, createSurfaceHalo} from './scene-interaction.js';
import {createIllustrativeAccessory, createGroveCable} from './accessory-view.js';
import {applyRgbLedValues} from './rgb-led-view.js';
import {applyServoValues} from './servo-view.js';
import {applyMotorValues} from './motor-view.js';
import {hasMotorOutput} from './motor-state.js';
import {applyFlightPose} from './flight-view.js';
import {normalizeShellAppearance, applyShellAppearance, DEFAULT_STOPWATCH_APPEARANCE} from './shell-appearance.js';
import {createStickerController} from './sticker-view.js';
import {normalizeOrientation} from './imu.js';
import {defaultViewerOrientation} from './viewer-orientation.js';
import {frameAssembly, planVisiblePortCamera, updateAssemblyClipNear, VIEWER_FRAMING_NEAR} from './viewer-camera.js';
import {releasePlaygroundTargets,renderPlaygroundPixels,setPlaygroundCamera} from './v3/playground/scene.js';
import {createPlaygroundNavigator} from './v3/playground/navigator.js';
import {translatedObserverView} from './v3/playground/vehicle-scale.js';
import {createPlaygroundOrbit} from './v3/playground/orbit.js';
import {createVehicleSceneLod} from './v3/playground/vehicle-lod.js';
import {waterSample} from './v3/playground/presets.js';
import {waterPresentationStyle} from './v3/playground/water-presentation.js';
import {createPinchGesture} from './viewer-gestures.js';
import {planVisualAccessoryLayout} from './accessory-layout.js';
import {createModelFocus} from './model-focus.js';
import {createAssemblyPreview,normalizeAssemblyPresentation,planAssemblySceneLayout} from './assembly-preview.js';
import {createViewerScaleRuler,viewerReferencePoint,measureViewerScale} from './viewer-scale.js';
import {createCourseMarkers} from './v3/playground/course-markers.js';
import {venueObserverHome,venueOrbitLimit,groundFogFactor} from './v3/playground/road-overview.js';
import {createDeviceGroundReference} from './viewer-ground-reference.js';
import {normalizeAssemblyPoses,normalizeAssemblyRotations,scenePointerIntent,createSceneEditGestures,dragOnCameraPlane} from './scene-edit-gestures.js';
import {createViewerRotationGizmo} from './viewer-rotation-gizmo.js';
import {createViewerObserverCamera,visibleObserverBounds,OBSERVER_FOV_MIN,OBSERVER_FOV_MAX} from './viewer-observer-camera.js';
import {createViewerObserverControls} from './viewer-observer-controls.js';
import {createManualVisualSnapshot} from './viewer-manual-snapshot.js';

// Uploaded WebGL textures have fixed storage dimensions. A resized canvas needs a fresh
// texture, even though the canvas object itself is unchanged (e.g. StopWatch -> PaperMono).
export function resizeFramebufferTexture(canvas, texture, width, height, material = null) {
  if (canvas.width === width && canvas.height === height) return texture;
  canvas.width = width; canvas.height = height;
  const replacement = new THREE.CanvasTexture(canvas);
  for (const property of ['colorSpace', 'minFilter', 'magFilter', 'wrapS', 'wrapT', 'anisotropy', 'flipY', 'premultiplyAlpha', 'unpackAlignment', 'generateMipmaps']) replacement[property] = texture[property];
  if (material) { material.map = replacement; material.needsUpdate = true; }
  texture.dispose();
  return replacement;
}

// Human UI convenience only: host-time minimum pulses let polling firmware observe a click.
// This is not cycle-exact input scheduling and does not alter the raw automation input API.
export function createHumanButtonController({send, isRunning, onVisual = () => {}, onError = () => {}, minimumMs = 150, now = () => performance.now(), setTimer = setTimeout, clearTimer = clearTimeout}) {
  let generation = 0, flushing = false;
  const buttons = new Map();
  const current = entry => entry.generation === generation && buttons.get(entry.id) === entry;
  function cancelTimer(entry) { if (entry.timer !== null) clearTimer(entry.timer); entry.timer = null; }
  async function release(entry) {
    if (!current(entry) || entry.sources.size || !isRunning()) return;
    buttons.delete(entry.id); cancelTimer(entry); onVisual(entry.id, false);
    try { await send({type: 'button', id: entry.id, pressed: false}); } catch (error) { if (entry.generation === generation) onError(error); }
  }
  function schedule(entry) {
    if (!current(entry) || entry.sources.size || entry.started === null) return;
    cancelTimer(entry);
    const remaining = minimumMs - (now() - entry.started);
    if (remaining <= 0) void release(entry);
    else entry.timer = setTimer(() => { entry.timer = null; void release(entry); }, remaining);
  }
  async function input({id, pressed}, source = 'scene') {
    if (!isRunning() || flushing) return;
    let entry = buttons.get(id);
    if (pressed) {
      if (entry) { cancelTimer(entry); entry.sources.add(source); return entry.down; }
      entry = {id, generation, sources: new Set([source]), started: null, timer: null, down: null}; buttons.set(id, entry); onVisual(id, true);
      entry.down = Promise.resolve().then(() => {
        if (!current(entry) || !isRunning()) return;
        return send({type: 'button', id, pressed: true});
      }).then(() => { if (current(entry)) { entry.started = now(); schedule(entry); } }).catch(error => {
        if (current(entry)) { buttons.delete(id); cancelTimer(entry); onVisual(id, false); onError(error); }
      });
      return entry.down;
    }
    if (!entry || !entry.sources.delete(source)) return;
    await entry.down; schedule(entry);
  }
  function invalidate() {
    generation++; flushing = false;
    for (const entry of buttons.values()) { cancelTimer(entry); onVisual(entry.id, false); }
    buttons.clear();
  }
  async function releaseAll() {
    const active = [...buttons.values()]; generation++; const token = generation; flushing = true; buttons.clear();
    for (const entry of active) { cancelTimer(entry); onVisual(entry.id, false); }
    try {
      for (const entry of active) {
        await entry.down;
        if (generation !== token || !isRunning()) return;
        await send({type: 'button', id: entry.id, pressed: false});
      }
    } catch (error) { if (generation === token) onError(error); }
    finally { if (generation === token) flushing = false; }
  }
  function suspend() { for (const entry of buttons.values()) cancelTimer(entry); }
  return {input, releaseAll, invalidate, suspend};
}

// Product-specific CAD stays separate from runtime support; missing models stay empty.
export function createSceneView(mount, {frontByDefault=false,onInput = () => {}, onModeChange = () => {}, onUnsupported = () => {}, onOrientation = () => {}, onModelReady = () => {}, onInspectionChange = () => {}, onFocusChange = () => {}, onAssemblyPoseChange = () => {}, onViewChange = () => {}, getLabelObstacles = () => [], onSourcePortProjection = null, isRunning = () => true} = {}) {
  const display = document.createElement('canvas');
  display.className = 'flat-display';
  display.setAttribute('aria-label', '设备实际帧缓冲；按住或拖动以发送触摸');
  display.width = 466; display.height = 466;
  const context = display.getContext('2d');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 2, 3000); camera.layers.enable(1);
  const observerEnabled=()=>frontByDefault&&!previewOnly;
  let observerContext=null,editorStage='device',observerControls=null,modelEditor=null,modelSelectionStop=null,selectedObject=null,objectRotationDrag=null,objectEditRevision=0,objectEditMode='observe';
  const observerAnchors=new Map();
  let observerScalePending=false;
  const observer=createViewerObserverCamera({camera,onChange(){observerScalePending=true;updateRotationGizmo();observerControls?.sync();draw();}});
  const orbitGroup = new THREE.Group(), flightGroup = new THREE.Group(), group = new THREE.Group();
  const displayAssembly = new THREE.Group(), importedMeshRoot = new THREE.Group(),vehicleRoot=new THREE.Group();
  const playgroundRoot = new THREE.Group();
  const courseMarkers=createCourseMarkers(mount,playgroundRoot,camera);
  let playground=null,playgroundOverview=false,playgroundFlight=false,playgroundNavigator=null,pendingCameraPick=null;
  let importedMeshPreview = false;
  let playgroundView=null;
  const courseLensDefault=46;
  let observerClarity=true,courseFov=courseLensDefault,manualCourseLens=false,courseActions=null;
  let playgroundOrbit=null;
  let rotationGizmo=null,rotationReference=null;
  orbitGroup.name='viewer-orbit';flightGroup.name='flight-pose';group.name='device-assembly';
  scene.add(orbitGroup);orbitGroup.add(displayAssembly);displayAssembly.add(vehicleRoot);vehicleRoot.add(flightGroup,importedMeshRoot);flightGroup.add(group);
  const selectionBounds=new THREE.Box3(),selectionOutline=new THREE.Box3Helper(selectionBounds,0x23a37c);
  selectionOutline.name='selected-object-bounds';selectionOutline.userData.framingIgnore=true;selectionOutline.userData.pickIgnore=true;selectionOutline.visible=false;scene.add(selectionOutline);
  selectionOutline.material.depthTest=false;selectionOutline.renderOrder=1000;
  const vehicleSceneLod=createVehicleSceneLod(scene,vehicleRoot);
  displayAssembly.add(playgroundRoot);
  const deviceGround=createDeviceGroundReference(displayAssembly);
  let deviceGroundDatum={y:0,z:0};
  let flightActive=false,preflightOrientation=null;
  const ambient = new THREE.HemisphereLight(0xffffff, 0x64775b, 2.5);
  scene.add(ambient);
  const light = new THREE.DirectionalLight(0xffffff, 3.1); light.position.set(-55, 95, 140); scene.add(light);
  const rim = new THREE.DirectionalLight(0xc6dece, 1.3); rim.position.set(80, -20, -80); scene.add(rim);
  let texture = new THREE.CanvasTexture(display);
  texture.colorSpace = THREE.SRGBColorSpace; texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.NearestFilter;
  let renderer, mode = '3d', product, screen, buttons = [], accessoryGroup, accessoryCount = 0, zoom = 1, frameWidth = 466, frameHeight = 466, previewOnly = false;
  let paintPending = false, disposed = false, modelCleanup = null, productGeneration = 0, accessoryGeneration = 0, accessoryCleanups = [];
  let inspection = null,hostModelRoot=null,assemblyPresentation=null,selectedAssemblyPort=null,refreshAssemblyPreview=null,pendingPortFocus=null,portFocusFrame=null;
  const cancelPortFocus=()=>{pendingPortFocus=null;if(portFocusFrame!==null){if(typeof cancelAnimationFrame==='function')cancelAnimationFrame(portFocusFrame);portFocusFrame=null;}};
  const assemblyPreview=createAssemblyPreview();
  let assemblyPoses={},assemblyRotations={},poseRevision=0,navigationFrame=null,navigationRecipe=null,pendingFrameRecipe=null,pageAccessoryLoads=[];let pageViewSignature='';const viewPan=new THREE.Vector3(),coverDrags=new Map(),poseVersions=new Map(),pendingPoseCommits=new Map();
  const syncPoseSaving=()=>{if(pendingPoseCommits.size)mount.dataset.assemblyPoseSaving=String(pendingPoseCommits.size);else delete mount.dataset.assemblyPoseSaving;};
  const poseFor=id=>Object.hasOwn(assemblyPoses,id)?assemblyPoses[id]:null;
  const clonePoses=()=>Object.fromEntries(Object.entries(assemblyPoses).map(([id,p])=>[id,[...p]]));
  function clearNavigationFrame(){if(navigationFrame){navigationFrame.traverse(o=>o.geometry?.dispose());navigationFrame.children[0]?.material?.dispose();navigationFrame=null;}navigationRecipe=pendingFrameRecipe=null;viewPan.set(0,0,0);}
  const pageRoots=()=>new Map([...(hostModelRoot?[['device:host',hostModelRoot]]:[]),...(accessoryGroup?.children||[]).filter(root=>root.name.startsWith('accessory:')).map(root=>[root.name.slice(10),root])]);
  function holdCameraFrame(recipe=null){
    if(navigationFrame)return;
    const roots=pageRoots(),before=[...roots].map(([id,root])=>[id,root.position.clone()]),progress=inspection?.progress;
    const captured=recipe||{poses:Object.fromEntries(before.map(([id,p])=>[id,p.toArray()])),inspection:progress??0};
    try{
      if(recipe){for(const [id,p]of Object.entries(recipe.poses))roots.get(id)?.position.fromArray(p);inspection?.setProgress(recipe.inspection);}
      group.updateWorldMatrix(true,true);const inverse=group.matrixWorld.clone().invert(),frame=new THREE.Group(),material=new THREE.MeshBasicMaterial({transparent:true,opacity:0});
      (modelFocus.getObject()||group).traverseVisible(object=>{if(!object.isMesh||!object.geometry||object.userData.pickIgnore||object.userData.framingIgnore||![].concat(object.material||[]).some(m=>m.visible))return;object.geometry.computeBoundingBox();const b=object.geometry.boundingBox;if(!b||b.isEmpty())return;const mesh=new THREE.Mesh(new THREE.BoxGeometry(...b.getSize(new THREE.Vector3()).toArray()).translate(...b.getCenter(new THREE.Vector3()).toArray()),material);mesh.matrixAutoUpdate=false;mesh.matrix.multiplyMatrices(inverse,object.matrixWorld);frame.add(mesh);});
      if(frame.children.length){frame.matrixAutoUpdate=false;frame.matrix.copy(group.matrixWorld);frame.updateMatrixWorld();navigationFrame=frame;navigationRecipe=structuredClone(captured);}else material.dispose();
    }finally{if(recipe){for(const [id,p]of before)roots.get(id)?.position.copy(p);if(progress!==undefined)inspection?.setProgress(progress);group.updateWorldMatrix(true,true);}}
  }
  function restoreFrame(){
    if(!pendingFrameRecipe||mount.dataset.modelStatus!=='ready'||pageAccessoryLoads.some(item=>!item.ready))return;
    const recipe=pendingFrameRecipe;pendingFrameRecipe=null;
    if(Object.keys(recipe.poses).every(id=>pageRoots().has(id)))holdCameraFrame(recipe);
  }
  let orientationTimer = null, orientationIdle = null, lastOrientationAt = -Infinity, orientationEnabled = false, defaultOrientationPending = false;
  const getOrientation = () => orbitGroup.quaternion.toArray();
  function clearOrientationTimers() { clearTimeout(orientationTimer); clearTimeout(orientationIdle); orientationTimer = orientationIdle = null; }
  function publishOrientation(rotating = false) {
    if (disposed || previewOnly || !orientationEnabled || mode !== '3d' || flightActive) return;
    lastOrientationAt = performance.now();
    Promise.resolve(onOrientation({quaternion: getOrientation(), rotating})).catch(error => console.error('Scene orientation failed:', error));
  }
  function orientationChanged() {
    defaultOrientationPending=false;
    if (!orientationEnabled || previewOnly || mode !== '3d' || flightActive) return;
    clearTimeout(orientationIdle);
    if (orientationTimer === null) orientationTimer = setTimeout(() => { orientationTimer = null; publishOrientation(true); }, Math.max(0, 1000 / 30 - (performance.now() - lastOrientationAt)));
    orientationIdle = setTimeout(() => { clearTimeout(orientationTimer); orientationTimer = null; publishOrientation(false); }, 100);
  }
  function setOrientationEnabled(enabled) { orientationEnabled = enabled === true; if (!orientationEnabled) clearOrientationTimers(); }
  function setOrientation(value, {notify = true} = {}) {
    rotationGizmo?.cancel();
    defaultOrientationPending=false;
    cancelPortFocus();
    const normalized = normalizeOrientation(value); clearOrientationTimers(); orbitGroup.quaternion.fromArray(normalized);
    if (notify) publishOrientation(false); frameCamera(); draw(); return getOrientation();
  }
  let parts = {}, connectors = {}, shellMeshes = [], customizedAppearance = false, appearanceReady = false, appearanceValue = null, appearanceDefaults = DEFAULT_STOPWATCH_APPEARANCE, appearance = normalizeShellAppearance(null), accessoryDefinitions = [];
  const modelFocus = createModelFocus();
  const focusState = () => ({targets: modelFocus.getTargets(), selectedId: modelFocus.getSelectedId()});
  function focusTarget(id = '') {
    modelFocus.validate(id);
    if (!renderer || mode !== '3d') return false;
    rotationGizmo?.cancel();
    cancelPortFocus();releaseInputs();clearNavigationFrame(); modelFocus.select(id); zoom = 1;
    onFocusChange(focusState()); frameCamera();if(observerEnabled()&&!playgroundRoot.visible)fitObserverView({root:modelFocus.getObject()||displayRoot()}); draw(); return true;
  }
  let rgbLedMeshes = [], rgbValues = [], accessoryOutputs = [], servoJoints = [], servoValues = [], motorRotors = [], motorValues = [], motorOutput = null, motorsRunning = false;
  function updateServos(values) {
    if(previewOnly)return;servoValues = values || [];
    const before=servoJoints.map(joint=>joint.quaternion.clone());
    applyServoValues(servoJoints, servoValues);
    if(servoJoints.some((joint,index)=>!joint.quaternion.equals(before[index])))refreshAssemblyPreview?.({layout:false,frame:false});
    clearHover();draw();
  }
  function updateMotors(values,output) {if(previewOnly)return;motorValues=values||[];motorOutput=output||null;applyMotorValues(motorRotors,motorValues,motorOutput,{running:motorsRunning});clearHover();draw();}
  function setMotorsRunning(running) {if(previewOnly)return;if(motorsRunning===running)return;motorsRunning=running;applyMotorValues(motorRotors,motorValues,motorOutput,{running});}
  function updateFlight(value) {
    const enabled=applyFlightPose(flightGroup,product?.runtime?.board,previewOnly?null:value);
    if(enabled!==flightActive){
      if(enabled){preflightOrientation=orbitGroup.quaternion.clone();if(!observerEnabled())orbitGroup.rotation.set(-1,-.2,0);inspection?.setExpanded(false);}
      else if(preflightOrientation){orbitGroup.quaternion.copy(preflightOrientation);preflightOrientation=null;}
      flightActive=enabled;onInspectionChange(getInspection());
    }
    mount.dataset.flight=enabled?'approximate-physics':'disabled';
    if(enabled){
      mount.dataset.flightHeightM=String(value.heightM);mount.dataset.flightGuestTime=String(value.guestTime);
    }else{delete mount.dataset.flightHeightM;delete mount.dataset.flightGuestTime;}
    clearHover();frameCamera();draw();
  }
  let accessoryPositions=[];
  function updateAccessoryPositions(values) {if(previewOnly)return;accessoryPositions=values||[];for(const child of accessoryGroup?.children || []){const state=accessoryPositions.find(item=>child.name===`accessory:${item.accessoryId}`);for(const pivot of child.userData.potentiometers||[]){const value=Number.isFinite(state?.value)?state.value:.5;pivot.userData.value=value;pivot.rotation.z=(.5-value)*pivot.userData.visualSweepRadians;}}draw();}
  function updateAccessoryOutputs(values) {if(previewOnly)return;accessoryOutputs=values||[];for(const child of accessoryGroup?.children || []){const state=accessoryOutputs.find(item=>child.name===`accessory:${item.accessoryId}`);applyRgbLedValues(child.userData.rgbLedMeshes||[],state?.leds);}draw();}
  function updateLeds(values) {if(previewOnly)return;rgbValues = values || []; applyRgbLedValues(rgbLedMeshes, rgbValues); draw(); }
  const halo = createSurfaceHalo();
  const deviceCanvasLabel=frontByDefault?'三维设备；拖动观察，右键或Shift拖动平移，滚轮缩放；点击选中部件，选择移动部件或旋转部件后再修改；可调整观察视角FOV或自由飞行':'三维设备；拖动外壳移动对象，按住Alt显示三轴旋转环，悬停轴箭头显示角度尺，靠近刻度按5度吸附、Shift微调1度，离开刻度自由旋转；Alt加拖动自由旋转，Shift加拖动平移，滚轮缩放';
  try {
    renderer = new THREE.WebGLRenderer({alpha: true, antialias: true, logarithmicDepthBuffer:true, powerPreference: 'low-power'});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0); renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute('aria-label', deviceCanvasLabel);
    renderer.domElement.tabIndex = 0;
    mount.append(renderer.domElement);
  } catch { mode = '2d'; }
  mount.append(display); display.hidden = mode !== '2d';
  const scaleRuler=createViewerScaleRuler(mount,{workbench:frontByDefault,onChange:()=>draw()});
  const scaleNotice=createModelScaleNotice(mount);
  const refreshEstimateNotice=()=>scaleNotice.setEstimates([hostModelRoot,...(accessoryGroup?.children||[])].map(root=>root?.userData.modelEstimate).filter(Boolean));
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const overviewFog=new THREE.FogExp2(0);
  function withPlaygroundLighting(eye,render,viewportHeight=mount.clientHeight||450,cameraRole='observer') {
    const {background,fog,environment,backgroundIntensity,environmentIntensity}=scene;
    const bgRotation=scene.backgroundRotation.clone(),envRotation=scene.environmentRotation.clone();
    const shadowEnabled=renderer.shadowMap.enabled;
    const local=playgroundRoot.worldToLocal(eye.position.clone()).multiplyScalar(.001).toArray();
    const {lightingLux,visibilityM}=playground.parameters;
    const sky=playground.environment;
    const strength=Math.sqrt(lightingLux/12_000);
    const water=playground.preset.id==='water';
    const under=water&&waterSample(playground.parameters,local).depthM>.02;
    const presentation=waterPresentationStyle({cameraRole,observerClarity,visibilityM,lightingLux,
      heightAboveWaterM:water?local[1]-playground.parameters.waterLevelM:0});
    const waterLighting=under||water&&presentation.enhanced;
    const panorama=sky?.equirectangular ?? null;
    const rotation=playgroundRoot.getWorldQuaternion(new THREE.Quaternion()).multiply(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),THREE.MathUtils.degToRad(sky?.rotationDeg??0)));
    scene.background=under ? new THREE.Color(presentation.background) : sky?.background ?? panorama ?? playground.atmosphere;
    scene.backgroundIntensity=Math.min(1,Math.max(.025,strength));
    scene.backgroundRotation.setFromQuaternion(rotation);
    scene.environment=panorama;
    scene.environmentIntensity=waterLighting?presentation.environmentIntensity:.55*Math.min(1.8,strength);
    scene.environmentRotation.setFromQuaternion(rotation);
    scene.fog=playground.fog;
    if(waterLighting){
      // A surface overview used to apply the underwater range to the entire
      // air path. Use a separate fog object for this draw, never the sensor's.
      overviewFog.color.set(presentation.background);
      overviewFog.density=1/(Math.max(.5,presentation.fogVisibilityM)*1100);
      scene.fog=overviewFog;
    }else if(playground.preset.id==='ground'){
      const factor=groundFogFactor(cameraRole,observerClarity,local[1],visibilityM);
      if(factor<1){
        overviewFog.color.copy(playground.fog.color);
        overviewFog.density=playground.fog.density*factor;
        scene.fog=overviewFog;
      }
    }
    ambient.intensity=waterLighting?presentation.ambientIntensity:(panorama?.21:.52)*strength;
    light.intensity=0;
    rim.intensity=0;
    renderer.shadowMap.enabled=playground.hasShadows;
    try{
      playground.frame(local,{cameraRole,observerClarity});
      return vehicleSceneLod.render(eye,viewportHeight,()=>playground.renderOptics({renderer,scene,camera:eye,draw:render}));
    }
    finally{
      scene.background=background;scene.fog=fog;scene.environment=environment;
      scene.backgroundIntensity=backgroundIntensity;scene.environmentIntensity=environmentIntensity;
      scene.backgroundRotation.copy(bgRotation);scene.environmentRotation.copy(envRotation);
      ambient.intensity=2.5;light.intensity=3.1;rim.intensity=1.3;
      renderer.shadowMap.enabled=shadowEnabled;
    }
  }
  function draw() {
    if(disposed)return;const signature=JSON.stringify(getPageView());if(signature!==pageViewSignature){pageViewSignature=signature;onViewChange();}
    if (paintPending) return;
    paintPending = true;
    requestAnimationFrame(() => {
      paintPending = false;
      if (disposed || !renderer || mode!=='3d') return;
      renderModelDraft(updateObjectSelection);
      if(editorStage==='models'&&!playgroundRoot.visible)modelEditor?.updateCoordinateGuide?.(camera);
      const mechanical=importedMeshRoot.children.length>0;
      // Adding an independent appearance part must not move the device's
      // reference plane through its centre. Body/kit assemblies have a datum.
      const ownDatum=importedMeshPreview||importedMeshRoot.children.some(child=>!child.userData.modelParts);
      const upAxis=!ownDatum&&hasMotorOutput(product?.runtime?.board)?'z':'y';
      deviceGround.update({root:mechanical?vehicleRoot:group,frame:displayAssembly,upAxis,
        groundMm:ownDatum||flightActive?0:deviceGroundDatum[upAxis],
        visible:!playgroundRoot.visible&&mount.dataset.modelStatus==='ready'&&
          (mechanical||mount.dataset.modelScale!=='uncalibrated')});
      if (!playgroundRoot.visible || !playgroundOverview&&!playgroundFlight) {
        if(observerEnabled()&&!playgroundRoot.visible)observer.updateBounds({bounds:renderModelDraft(()=>visibleObserverBounds(displayRoot()))});
        else updateAssemblyClipNear(camera,displayRoot());
      }
      updatePortLabels();
      renderViewport();
    });
  }
  function updateRotationGizmo(){
    if(!rotationGizmo)return;
    const object=observerEnabled()&&isSelectedObjectEditable()?selectedObjectRoot():null;
    const reference=object?visibleObserverBounds(object).getCenter(new THREE.Vector3()):rotationReference;
    const width=mount.clientWidth||500,height=mount.clientHeight||450,p=reference?.clone().project(camera);
    rotationGizmo.update({visible:mode==='3d'&&!playgroundRoot.visible&&!!hostModelRoot&&mount.dataset.modelStatus==='ready'&&(!observerEnabled()||!!object&&objectEditMode==='rotate'),pinned:observerEnabled()&&objectEditMode==='rotate',orientation:object?object.getWorldQuaternion(new THREE.Quaternion()).toArray():getOrientation(),cameraQuaternion:camera.quaternion.toArray(),width,height,center:p?{x:(p.x+1)*width/2,y:(1-p.y)*height/2}:{x:width/2,y:height/2}});
  }
  const stickers = createStickerController({draw,onChange:state=>mount.dispatchEvent?.(new CustomEvent('stickerschange',{detail:state}))});
  function updatePortLabels(){onSourcePortProjection?.(mode==='3d'?assemblyPreview.getSelectedSourceBounds(camera,[mount.clientWidth||500,mount.clientHeight||450]):null);assemblyPreview.updateScreenLabels(camera,mount.clientHeight||450,getLabelObstacles());}
  function displayRoot() {
    return importedMeshPreview ? importedMeshRoot : importedMeshRoot.children.length ? displayAssembly : group;
  }
  // Device and Models are two editing surfaces for the same millimetre scene.
  // The outdoor/metre camera is never saved into this context.
  function observerId(){return 'device:'+(importedMeshPreview?'assembly':product?.id||'none');}
  function fitObserverView({root=displayRoot(),front=false,fill,partOnly=false,orientation}={}) {
    if(!observerEnabled()||playgroundRoot.visible||!renderer||mode!=='3d')return false;
    frameCamera();
    observerControls?.release();
    const bounds=renderModelDraft(()=>visibleObserverBounds(root,{partOnly}));
    if(bounds.isEmpty())return false;
    return observer.fit({root:null,bounds,fill,up:orientation?.up??[0,1,0],...(front?{forward:[0,0,1]}:orientation?{forward:orientation.forward}:{})});
  }
  function getObserverView(){return observerEnabled()&&!playgroundRoot.visible?observer.getView():null;}
  function setObserverView(value){
    if(!observerEnabled()||playgroundRoot.visible||mode!=='3d')return false;
    frameCamera();
    if(!observer.setView(value))throw new TypeError('Use finite observer eye, target, up and FOV values.');
    observerControls?.sync();draw();return getObserverView();
  }
  function selectedObjectRoot({visual=false}={}){
    if(!selectedObject)return null;
    if(selectedObject.kind==='assembly')return assemblyRoot(selectedObject.nodeId);
    return (visual?modelEditor?.getVisualObject?.(selectedObject):null)||modelEditor?.getObject(selectedObject)||null;
  }
  function isSelectedObjectEditable(){return !!selectedObject&&(selectedObject.kind==='assembly'||modelEditor?.isTransformEditable?.(selectedObject)!==false);}
  function setObjectEditMode(value){
    if(!['observe','move','rotate'].includes(value))throw new TypeError('Use observe, move or rotate.');
    if(value!=='observe'&&(!observerEnabled()||!isSelectedObjectEditable()||!selectedObjectRoot()))return false;
    rotationGizmo?.cancel();releaseInputs();objectEditMode=value;mount.dataset.objectEditMode=value;
    if(observerEnabled()&&observer.getView().mode==='free')observer.setView({...observer.getView(),mode:'orbit'});
    observerControls?.sync();draw();return value;
  }
  function updateObjectSelection(){
    const object=selectedObjectRoot({visual:true});
    const bounds=object&&visibleObserverBounds(object,{partOnly:!!selectedObject?.partId});
    selectionOutline.visible=observerEnabled()&&!playgroundRoot.visible&&mode==='3d'&&!!bounds&&!bounds.isEmpty();
    if(selectionOutline.visible){selectionBounds.copy(bounds);selectionOutline.updateMatrixWorld(true);}
    if(selectedObject)mount.dataset.selectedObject=JSON.stringify(selectedObject);else delete mount.dataset.selectedObject;
    updateRotationGizmo();
  }
  function selectObject(value,{focus=false,fromEditor=false}={}){
    if(!fromEditor&&modelEditor?.canSelect?.(value?.kind==='assembly'?null:value)===false)return null;
    rotationGizmo?.cancel();
    if(!fromEditor&&value?.kind==='assembly')modelEditor?.select(null);
    if(!fromEditor&&value?.kind!=='assembly')modelEditor?.select(value);
    selectedObject=value?structuredClone(value):null;
    if(!isSelectedObjectEditable())objectEditMode='observe';
    mount.dataset.objectEditMode=objectEditMode;observerControls?.sync();
    updateObjectSelection();
    const object=selectedObjectRoot({visual:true});
    if(focus&&object)fitObserverView({root:object});
    draw();return selectedObject?structuredClone(selectedObject):null;
  }
  function setModelEditor(value){
    modelSelectionStop?.();modelEditor=value;
    modelSelectionStop=value?.subscribeSelection(selection=>selectObject(selection,{fromEditor:true}));
    if(value?.getSelection())selectObject(value.getSelection(),{fromEditor:true});
  }
  function setEditorStage(value,deviceMode='3d'){
    if(!['device','models','scene'].includes(value))throw new TypeError('Unknown 3D editor stage.');
    if(editorStage===value)return;
    setObjectEditMode('observe');releaseInputs();observerControls?.release();editorStage=value;
    mount.dataset.editorStage=value;
    // A firmware display is a device-only preference. The model editor and
    // course share this renderer and must never inherit a hidden WebGL canvas.
    setMode(value==='device'?deviceMode:'3d');
  }
  let selectedProjectController=null;
  function selectProjectController({controllerId,productId,focus=true,selectObject:select=true}={}){
    if(select)setObjectEditMode('observe');
    selectedProjectController={controllerId,productId,selectObject:select};
    let target=null;
    importedMeshRoot.traverse(object=>{if(object.userData.projectController?.controllerId===controllerId)target??=object;});
    const selection=target?.userData.modelSelection;
    if(select&&selection){selectObject(selection,{focus:false});if(focus)fitObserverView({root:displayRoot()});}
    else if(select&&controllerId==='primary'&&!importedMeshPreview)selectObject({kind:'assembly',nodeId:'device:host'},{focus});
    return {controllerId,productId,found:!!target||controllerId==='primary'&&!importedMeshPreview,view:importedMeshPreview?'assembly':'controller'};
  }
  function frameCamera() {
    restoreFrame();
    renderer?.domElement.setAttribute('aria-label',playgroundRoot.visible
      ? playgroundFlight ? '三维场景；拖动转头，WASD移动，Q/E升降，滚轮前后移动，Esc退出自由飞行'
        : '三维场景；拖动旋转，右键或Shift加拖动平移，滚轮缩放，触屏单指旋转、双指缩放和平移'
      : deviceCanvasLabel);
    const focused = modelFocus.getObject();
    if (modelFocus.getSelectedId() && !focused) {modelFocus.reset(); onFocusChange(focusState());}
    group.updateWorldMatrix(true,true);if(navigationFrame)navigationFrame.matrix.copy(group.matrixWorld);
    const clipRoot=displayRoot(),framed=importedMeshPreview ? clipRoot : navigationFrame||focused||clipRoot;
    let overview=playgroundView;
    if (playgroundRoot.visible && playgroundFlight) {
      const pose=playgroundNavigator.getPose();
      setPlaygroundCamera(camera,playground,'free',null,{pose:freePose(pose),fovDeg:courseFov});
    } else if (playgroundRoot.visible && playgroundOverview) {
      if(!overview&&playground.preset.bounds){
        overview=venueObserverHome(playground.preset.bounds,camera.aspect,courseLensDefault);
        if(!manualCourseLens)courseFov=overview.fovDeg;
      }
      camera.fov=courseFov;
      setPlaygroundCamera(camera,playground,'overview',null,{view:overview});
    } else if(observerEnabled()&&!playgroundRoot.visible&&mount.dataset.modelStatus==='ready') {
      const bounds=visibleObserverBounds(framed),id=observerId();
      if(observerContext!==id&&!bounds.isEmpty()){
        camera.fov=32;camera.up.set(0,1,0);
        frameAssembly(camera,framed,{clipRoot,zoom:1,fill:mount.closest?.('.viewer-immersive')?.92:.86});
        observer.setContext(id,{root:null,bounds,fit:false});observerContext=id;
      }
      if(observerContext===id){
        const center=bounds.getCenter(new THREE.Vector3()),previous=observerAnchors.get(id),view=observer.getView();
        if(previous&&view.mode==='orbit'&&objectEditMode==='observe'){
          const delta=center.clone().sub(previous);
          if(delta.lengthSq()>1e-10)observer.setView({...view,eyeMm:new THREE.Vector3(...view.eyeMm).add(delta).toArray(),targetMm:new THREE.Vector3(...view.targetMm).add(delta).toArray()});
        }
        observerAnchors.set(id,center);observer.updateBounds({root:null,bounds});observer.resize(mount.clientWidth||500,mount.clientHeight||450);
      }
    } else {
      camera.fov=32;
      camera.up.set(0,1,0);
      frameAssembly(camera,framed,{clipRoot,zoom,fill:mount.closest?.('.viewer-immersive') ? .92 : .86});
      if (playgroundRoot.visible) {camera.far=Math.max(camera.far,25_000);camera.updateProjectionMatrix();}
      camera.position.add(viewPan);camera.updateMatrixWorld();updateAssemblyClipNear(camera,clipRoot);
    }
    if (renderer && playgroundRoot.visible && !playgroundFlight && !pendingCameraPick && mode==='3d') {
      playgroundOrbit??=createPlaygroundOrbit({camera,canvas:renderer.domElement,root:playgroundRoot,
        onBegin:()=>{releaseInputs();renderer.domElement.focus({preventScroll:true});},
        onChange:view=>{
          playgroundView=view;
          courseMarkers.clear();
          camera.near=5;
          camera.updateProjectionMatrix();
          draw();
        }});
      playgroundOrbit.update({view:overview??playground.preset.camera,enabled:true,
        maxDistanceM:venueOrbitLimit(playground.preset.bounds,camera.aspect)});
    } else playgroundOrbit?.deactivate();
    courseMarkers.update(playgroundRoot.visible&&playgroundOverview&&!playgroundFlight&&mode==='3d'
      ?playgroundView?.markers:null);
    updatePortLabels();
    rotationReference=viewerReferencePoint(framed);
    updateScaleRuler();
    updateRotationGizmo();
    observerControls?.sync();
  }
  function updateScaleRuler(){
    observerScalePending=false;
    const previewState=assemblyPreview.getState(),assemblyHint=previewState.links.some(link=>['schematic','loose-schematic'].includes(link.rendering))||previewState.ports.some(port=>port.positionStatus==='schematic-position');
    scaleRuler.update({camera,assemblyHint,reference:rotationReference,width:mount.clientWidth||500,height:mount.clientHeight||450,visible:!!renderer&&mode==='3d'&&!(playgroundRoot.visible&&(playgroundOverview||playgroundFlight))&&(importedMeshPreview||mount.dataset.modelScale!=='uncalibrated'),immersive:!!mount.closest?.('.viewer-immersive')});
  }
  function resize() {
    const width = mount.clientWidth || 500, height = mount.clientHeight || 450;
    camera.aspect = width / height; frameCamera();
    // CSS fills the dock while it is being reparented. Only resize the drawing buffer here.
    renderer?.setSize(width, height, false); draw();
  }
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(mount);
  playgroundRoot.visible=false;
  function setPlayground(layer,{visible=true,overview=true}={}) {
    if(layer&&visible&&!playgroundRoot.visible){observer.suspend();observerContext=null;}
    if (layer!==playground) {
      stopPlaygroundFlight(false);
      pendingCameraPick?.finish(null);
      if (renderer) releasePlaygroundTargets(renderer);
      playgroundRoot.clear();
      if (layer) playgroundRoot.add(layer.group);
      if(layer?.preset.id!==playground?.preset.id){courseFov=courseLensDefault;manualCourseLens=false;}
      playground=layer;
      playgroundView=null;
    }
    playgroundRoot.rotation.x=hasMotorOutput(product?.runtime?.board)?Math.PI/2:0;
    playgroundRoot.visible=!!layer&&visible;
    vehicleRoot.scale.setScalar(playgroundRoot.visible ? layer.vehicleScale : 1);
    mount.dataset.vehicleScale=String(vehicleRoot.scale.x);
    if (!playgroundRoot.visible) stopPlaygroundFlight(false);
    playgroundOverview=overview;
    if (playgroundRoot.visible) mount.dataset.playground=layer.preset.id;
    else delete mount.dataset.playground;
    frameCamera();draw();
  }
  function translatePlaygroundView(from,to,turn=0) {
    if(!playground||playgroundFlight||!playgroundView)return false;
    const moved=translatedObserverView(playgroundView,from,to,turn);
    if([...moved.eyeM,...moved.targetM].some(value=>!Number.isFinite(value)||Math.abs(value)>5000))return false;
    playgroundView=moved;
    if(playgroundRoot.visible)frameCamera();
    return true;
  }
  function setPlaygroundView(view) {
    if (view!==null && (!view || ![view.eyeM,view.targetM].every(value=>
      Array.isArray(value)&&value.length===3&&value.every(axis=>Number.isFinite(axis)&&Math.abs(axis)<=5000)))) {
      throw new TypeError('A scene viewpoint needs finite eye and target coordinates.');
    }
    stopPlaygroundFlight(false);
    playgroundView=view===null?null:structuredClone(view);
    playgroundOverview=true;
    frameCamera();draw();
    return playgroundView;
  }
  function freePose(value) {
    const [pitch,yaw,roll]=value.rotationDeg.map(THREE.MathUtils.degToRad);
    return {positionM:value.positionM,rotation:new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,yaw,roll,'YXZ')).toArray()};
  }
  function getPlaygroundViewPose() {
    if (!playgroundRoot.visible) return null;
    const positionM=playgroundRoot.worldToLocal(camera.position.clone()).multiplyScalar(.001).toArray();
    const localRotation=playgroundRoot.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(camera.quaternion);
    const {x,y,z}=new THREE.Euler().setFromQuaternion(localRotation,'YXZ');
    return {positionM,rotationDeg:[x,y,z].map(THREE.MathUtils.radToDeg)};
  }
  function startPlaygroundFlight() {
    if (!renderer || !playgroundRoot.visible || mode!=='3d') return false;
    releaseInputs();
    playgroundOrbit?.deactivate();
    pendingCameraPick?.finish(null);
    playgroundNavigator ??= createPlaygroundNavigator({
      canvas:renderer.domElement,
      getSpeedScale:()=>playground?.preset.navigationScale ?? 1,
      onPose:()=>{if(playgroundFlight){frameCamera();draw();}},
      onExit:()=>stopPlaygroundFlight(),
    });
    const initial=getPlaygroundViewPose();
    playgroundFlight=true;mount.dataset.playgroundFlight='active';
    playgroundNavigator.activate(initial);
    observerControls?.sync();
    return true;
  }
  function stopPlaygroundFlight(redraw=true) {
    if (!playgroundFlight) return;
    const pose=playgroundNavigator.getPose();
    if (pose) {
      const direction=new THREE.Vector3(0,0,-1).applyQuaternion(new THREE.Quaternion(...freePose(pose).rotation));
      const distance=Math.abs(direction.y)>.001 && -pose.positionM[1]/direction.y>0
        ? Math.max(.02,Math.min(playground?.preset.bounds?1000:100,-pose.positionM[1]/direction.y))
        : 10*(playground?.preset.navigationScale??1);
      playgroundView={eyeM:[...pose.positionM],
        targetM:new THREE.Vector3(...pose.positionM).addScaledVector(direction,distance).toArray()};
    }
    playgroundFlight=false;delete mount.dataset.playgroundFlight;
    playgroundNavigator?.deactivate();
    courseActions?.leftFlight?.();
    if (redraw) {frameCamera();draw();}
  }
  function zoomPlaygroundCamera(factor) {
    if (!playgroundRoot.visible || mode!=='3d') return false;
    if (playgroundFlight) {
      const moved=playgroundNavigator.step(factor<1?'forward':'backward');
      renderer.domElement.focus({preventScroll:true});
      return moved;
    }
    return playgroundOrbit?.zoom(factor)??false;
  }
  function movePlaygroundCamera(action) {
    const moved=playgroundNavigator?.step(action)??false;
    if (moved) renderer.domElement.focus({preventScroll:true});
    return moved;
  }
  function chooseCameraPoint() {
    if (!renderer || !playground || mode!=='3d') return Promise.resolve(null);
    stopPlaygroundFlight();
    pendingCameraPick?.finish(null);
    const canvas=renderer.domElement;
    mount.dataset.playgroundPick='active';canvas.focus({preventScroll:true});
    return new Promise(resolve=>{
      const finish=value=>{
        delete mount.dataset.playgroundPick;
        canvas.removeEventListener('pointerdown',pick,true);
        canvas.removeEventListener('keydown',cancel,true);
        pendingCameraPick=null;resolve(value);
      };
      const cancel=event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();finish(null);}};
      const pick=event=>{
        if(event.button!==0)return;
        event.preventDefault();event.stopImmediatePropagation();
        const rect=canvas.getBoundingClientRect();
        const ray=new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera);
        const hits=[];
        const target=importedMeshPreview?importedMeshRoot:group;
        target.updateWorldMatrix(true,true);
        target.traverseVisible(mesh=>{
          if (mesh.isMesh && !mesh.userData.pickIgnore && [].concat(mesh.material??[]).some(material=>material.visible)) THREE.Mesh.prototype.raycast.call(mesh,ray,hits);
        });
        hits.sort((a,b)=>a.distance-b.distance);
        if (!hits.length) return;
        const hit=hits[0];
        const normal=hit.face?.normal?.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld));
        if (normal) hit.point.addScaledVector(normal,6);
        finish(playgroundRoot.worldToLocal(hit.point).multiplyScalar(.001).toArray());
      };
      pendingCameraPick={finish};
      canvas.addEventListener('pointerdown',pick,true);
      canvas.addEventListener('keydown',cancel,true);
    });
  }
  function cancelCameraPoint(){const active=!!pendingCameraPick;pendingCameraPick?.finish(null);return active;}
  function capturePlayground({cameraId,width,height,body,pose,fovDeg,cameraRole='sensor'}) {
    if (!playground || !renderer || disposed) throw Error('Select a playground and enable the WebGL view before capturing a camera.');
    const camera = new THREE.PerspectiveCamera(49,width/height,12,50_000);
    const visible=playgroundRoot.visible,groundVisible=deviceGround.root.visible,priorScale=vehicleRoot.scale.x;
    playgroundRoot.visible=true;
    vehicleRoot.scale.setScalar(playground.vehicleScale);
    deviceGround.root.visible=false;
    try {
      const view=cameraRole==='observer'&&cameraId==='overview'&&playground.preset.bounds
        ?venueObserverHome(playground.preset.bounds,camera.aspect,camera.fov):null;
      if(view)camera.fov=view.fovDeg;
      setPlaygroundCamera(camera,playground,cameraId,body,{pose,fovDeg,view});
      return renderPlaygroundPixels(renderer,()=>withPlaygroundLighting(camera,()=>renderer.render(scene,camera),height,cameraRole),{width,height});
    } finally {
      playgroundRoot.visible=visible;
      vehicleRoot.scale.setScalar(priorScale);
      deviceGround.root.visible=groundVisible;
    }
  }
  let projectModelLayer=null;
  function setImportedMeshPreview(active, {front=true}={}) {
    if (active && (!renderer || previewOnly || !projectModelLayer)) return false;
    const changed=importedMeshPreview!==Boolean(active);importedMeshPreview=Boolean(active);
    if(changed){observer.suspend();observerContext=null;}
    mount.toggleAttribute('data-imported-mesh-preview',importedMeshPreview);
    flightGroup.visible=!importedMeshPreview;
    clearNavigationFrame();
    releaseInputs();
    zoom=1;
    if (importedMeshPreview && front) setOrientation([0,1,0,0],{notify:false});
    else if (!importedMeshPreview) {
      if(changed&&observerEnabled())orbitGroup.quaternion.copy(defaultViewerOrientation(hostModelRoot?.userData.provenance?.presentation,{front:frontByDefault}));
      resetView();
    }
    if (importedMeshPreview && mode!=='3d') setMode('3d');
    frameCamera();draw();
    return importedMeshPreview;
  }
  function syncProjectModelHost() {
    if (!projectModelLayer) return;
    const status=previewOnly || !renderer || mount.dataset.modelScale==='uncalibrated'
      ? 'unavailable' : mount.dataset.modelStatus;
    projectModelLayer.setHost({product,root:status==='ready'?hostModelRoot:null,
      assemblyRoot:renderer&&!previewOnly?importedMeshRoot:null,status});
  }
  function setProjectModelLayer(layer) {
    if (projectModelLayer===layer) return;
    projectModelLayer?.setHost();
    projectModelLayer=layer;
    if (!layer && importedMeshPreview) setImportedMeshPreview(false);
    syncProjectModelHost();
  }
  function refreshProjectModels() {
    if (disposed) return;
    frameCamera();
    if(selectedProjectController&&!selectedObjectRoot())selectProjectController({...selectedProjectController,focus:false});
    draw();
  }
  function clearGroup() {
    rotationGizmo?.cancel({hide:true});rotationReference=null;
    projectModelLayer?.setHost({product,assemblyRoot:renderer&&!previewOnly?importedMeshRoot:null,status:'loading'});
    cancelPortFocus();refreshAssemblyPreview=null;assemblyPreview.clear();assemblyPresentation=null;selectedAssemblyPort=null;hostModelRoot=null;assemblyPoses={};assemblyRotations={};observerContext=null;selectedObject=null;poseRevision++;poseVersions.clear();pendingPoseCommits.clear();delete mount.dataset.assemblyPoseSaving;clearNavigationFrame();
    for(const key of ['assemblyPreviewLinks','assemblyPreviewPorts'])delete mount.dataset[key];
    modelFocus.setModel(null); onFocusChange(focusState());
    void stickers.setModel(null);
    updateFlight(null);
    inspection = null; onInspectionChange(getInspection());
    accessoryGeneration++; for (const cleanup of accessoryCleanups) cleanup(); accessoryCleanups = [];
    clearOrientationTimers();
    productGeneration++; modelCleanup?.(); modelCleanup = null;
    group.traverse(object => {
      object.geometry?.dispose();
      if (object.material) for (const material of [].concat(object.material)) material.dispose();
    });
    group.clear(); buttons = []; screen = null; parts = {}; connectors = {}; shellMeshes = []; appearanceReady = false; accessoryGroup = null; accessoryCount = 0;
    rgbLedMeshes = []; rgbValues = []; servoJoints = []; servoValues = []; motorRotors = []; motorValues = []; motorOutput = null;
  }
  function clearDisplay() {
    frameWidth = product?.display?.framebufferWidth || product?.display?.width || 320;
    frameHeight = product?.display?.framebufferHeight || product?.display?.height || 240;
    texture = resizeFramebufferTexture(display, texture, frameWidth, frameHeight, screen?.material);
    context.fillStyle = /paper|ink/i.test(product?.display?.type || '') ? '#d2d5c6' : '#111a18';
    context.fillRect(0, 0, frameWidth, frameHeight); texture.needsUpdate = true; draw();
  }
  function setProduct(value, options = {}) {
    setOrientationEnabled(false); releaseInputs();previewOnly=options.previewOnly===true;mount.dataset.previewOnly=String(previewOnly);product = value; clearGroup(); clearDisplay();
    scaleNotice.set(null);scaleNotice.setEstimates([]);deviceGround.root.visible=false;deviceGroundDatum={y:0,z:0};
    if(previewOnly&&value.model?.unit==='displayUnits')scaleNotice.set(validateDisplayCalibration(value.model.scaleCalibration));
    accessoryDefinitions = [];
    appearanceDefaults = product.id === 'm5stack-papermono' ? {shell: {color: '#888d8e', opacity: 1, finish: 'plastic'}} : DEFAULT_STOPWATCH_APPEARANCE;
    appearance = normalizeShellAppearance(null, appearanceDefaults); appearanceValue = null; customizedAppearance = false;
    mount.dataset.modelStatus = 'illustrative';delete mount.dataset.modelError;delete mount.dataset.modelErrorCode;
    const generic = !product.display;
    display.classList.toggle('round', product.display?.shape === 'round');
    display.classList.toggle('led-matrix', /led-matrix$/.test(product.display?.type || ''));
    display.hidden = editorStage!=='device' || previewOnly || mode !== '2d' || generic;
    if (!product.model && !['m5stack-stopwatch','m5stack-papermono'].includes(product.id)) {
      mount.dataset.modelStatus = 'unavailable'; display.hidden = true; onModelReady();
    } else {
      const token = productGeneration, model = createSceneProductModel(product, texture, {isolatedPreview:previewOnly});
      hostModelRoot=model.group;modelCleanup = model.dispose; group.add(model.group); screen = model.screen; buttons = model.buttons; parts = model.parts; connectors = model.connectors;
      mount.dataset.modelStatus = 'loading';
      model.ready.then(() => {
        if (disposed || productGeneration !== token) return;
        if(defaultOrientationPending&&!flightActive){orbitGroup.quaternion.copy(defaultViewerOrientation(model.group.userData.provenance?.presentation,{front:frontByDefault}));defaultOrientationPending=false;}
        scaleNotice.set(model.group.userData.scaleCalibration||null);
        refreshEstimateNotice();
        screen = model.screen; if(screen)screen.userData.screen=true;
        shellMeshes = model.group.userData.shellMeshes || [parts.shell].filter(Boolean);
        rgbLedMeshes = model.group.userData.rgbLedMeshes || []; applyRgbLedValues(rgbLedMeshes, rgbValues);
        servoJoints = model.group.userData.servoJoints || []; applyServoValues(servoJoints, servoValues);
        motorRotors = model.group.userData.motorRotors || []; applyMotorValues(motorRotors,motorValues,motorOutput,{running:motorsRunning});
        inspection = model.group.userData.inspection || null; onInspectionChange(getInspection());
        modelFocus.setModel(model.group, parts, model.group.userData.provenance?.presentation?.focusTargets);
        onFocusChange(focusState());
        // The grid sits below the assembled object in its original local coordinates.
        // It is a view reference, not a new collider or a change to native CAD.
        orbitGroup.updateMatrixWorld(true);
        const inverse=group.matrixWorld.clone().invert(),localBounds=new THREE.Box3();
        group.traverse(object=>{if(object.isMesh&&object.geometry){object.geometry.computeBoundingBox();localBounds.union(object.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse,object.matrixWorld)));}});
        deviceGroundDatum=localBounds.isEmpty()?{y:0,z:0}:{y:localBounds.min.y,z:localBounds.min.z};
        for(const mesh of shellMeshes)mesh.userData.originalAppearance ||= {shell:{color:`#${mesh.material.color.getHexString()}`,opacity:1,finish:'plastic'}};
        if(product.model && product.id !== 'm5stack-papermono') appearanceDefaults = shellMeshes[0]?.userData.originalAppearance || DEFAULT_STOPWATCH_APPEARANCE;
        // Parts can be exposed while the loader still awaits textures. Capture their
        // untouched colors first, then resolve even partial pending preferences.
        appearance = normalizeShellAppearance(appearanceValue, appearanceDefaults); appearanceReady = true;
        const stickerSurfaces=[...shellMeshes];model.group.traverse(mesh=>{if(mesh.userData.stickerSurface&&!stickerSurfaces.includes(mesh))stickerSurfaces.push(mesh);});
        void stickers.setModel(product.id,stickerSurfaces);
        mount.dataset.modelStatus = 'ready'; syncProjectModelHost(); onModelReady(); applyAppearance(); setAccessories(accessoryDefinitions); frameCamera(); draw();
      }).catch(error => {
        if (disposed || productGeneration !== token) return;
        mount.dataset.modelStatus = 'error';mount.dataset.modelError=error.message;mount.dataset.modelErrorCode=error.code||'MODEL_ASSET_LOAD_FAILED'; console.error(`${product.name} CAD loading failed:`, error);
        syncProjectModelHost();
        refreshEstimateNotice();
        setMode('2d');
      });
    }
    if (screen) screen.userData.screen = true;
    syncProjectModelHost();
    resetView();
  }
  function assemblyRoot(id){if(id==='device:host')return hostModelRoot;return accessoryGroup?.children.find(o=>o.name===`accessory:${id}`)||null;}
  function setAssemblyPoses(value={}){
    if(disposed)return;const next=normalizeAssemblyPoses(value);if(Object.keys(next).length===Object.keys(assemblyPoses).length&&Object.entries(next).every(([id,p])=>poseFor(id)?.every((n,i)=>n===p[i])))return;releaseInputs();if(mount.dataset.modelStatus==='ready')holdCameraFrame();for(const id of new Set([...Object.keys(assemblyPoses),...Object.keys(next)]))if(JSON.stringify(assemblyPoses[id])!==JSON.stringify(next[id])){poseVersions.set(id,++poseRevision);pendingPoseCommits.delete(id);}assemblyPoses=next;syncPoseSaving();if(hostModelRoot)hostModelRoot.position.fromArray(poseFor('device:host')||[0,0,0]);refreshAssemblyPreview?.({frame:false});draw();
  }
  function setAssemblyRotations(value={}){
    const next=normalizeAssemblyRotations(value);
    if(JSON.stringify(next)===JSON.stringify(assemblyRotations))return;
    rotationGizmo?.cancel();assemblyRotations=next;
    for(const [id,root]of pageRoots()){
      const original=root.userData.assemblyOriginalQuaternion??=root.quaternion.toArray();
      root.quaternion.fromArray(next[id]||original);
    }
    refreshAssemblyPreview?.({layout:false,frame:false});draw();
  }
  function setAssemblyPresentation(value){
    if(disposed)return;assemblyPresentation=normalizeAssemblyPresentation(value);refreshAssemblyPreview?.();
  }
  function orientToAssemblyPort(port,{animate=true}={}) {
    if(disposed||flightActive||(renderer&&mode!=='3d'))return;
    rotationGizmo?.cancel({hide:true});
    if(portFocusFrame!==null){if(typeof cancelAnimationFrame==='function')cancelAnimationFrame(portFocusFrame);portFocusFrame=null;}
    if(!port.normal&&!port.focusDirection){onUnsupported('此端口的三维定位资料不足，视角保持不变。');return;}
    if(observerEnabled()){
      frameCamera();group.updateWorldMatrix(true,true);
      const direction=new THREE.Vector3(...(port.normal||port.focusDirection)).transformDirection(group.matrixWorld);
      const target=group.localToWorld(new THREE.Vector3(...port.focusPosition));
      const distance=Math.max(10,visibleObserverBounds(displayRoot()).getSize(new THREE.Vector3()).length()*1.5);
      observer.setView({eyeMm:target.clone().addScaledVector(direction,distance).toArray(),targetMm:target.toArray(),up:[0,1,0],fov:camera.fov,mode:'orbit'});
      draw();return;
    }
    defaultOrientationPending=false;
    // Selecting a known port is a navigation action. Old magnification or a
    // partial saved frame can leave a ray-clear mouth outside the viewport.
    const changedFrame=zoom!==1||!!modelFocus.getSelectedId()||!!navigationFrame||!!pendingFrameRecipe;
    const startPan=viewPan.clone();
    clearNavigationFrame();modelFocus.reset();zoom=1;onFocusChange(focusState());
    const planned=planVisiblePortCamera(group,port.focusPosition,port.normal||port.focusDirection,{up:port.focusUp||null,front:port.focusFront||null,samples:port.focusSamples,target:port.focusTargetUuid?group.getObjectByProperty('uuid',port.focusTargetUuid):null,aspect:camera.aspect,fov:camera.fov,near:VIEWER_FRAMING_NEAR,zoom,fill:mount.closest?.('.viewer-immersive')?.92:.86,frameRoot:navigationFrame||modelFocus.getObject()||group});
    const targetQuat=planned.orientation;
    if(planned.clear===false)onUnsupported('此端口仍被模型遮挡，可调整视角或展开模型查看。');
    const startQuat=orbitGroup.quaternion.clone();
    if(startQuat.angleTo(targetQuat)<1e-3&&startPan.lengthSq()<1e-6&&!changedFrame)return;
    const reduced=typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if(!animate||!renderer||reduced||typeof performance==='undefined'||typeof requestAnimationFrame!=='function'){
      clearOrientationTimers();orbitGroup.quaternion.copy(targetQuat);viewPan.set(0,0,0);frameCamera();draw();publishOrientation(false);return;
    }
    clearOrientationTimers();
    const started=performance.now(),duration=280;
    const step=now=>{
      portFocusFrame=null;if(disposed||flightActive||mode!=='3d')return;
      const raw=Math.min(1,Math.max(0,(now-started)/duration)),eased=1-(1-raw)**3;
      orbitGroup.quaternion.slerpQuaternions(startQuat,targetQuat,eased);
      viewPan.copy(startPan).multiplyScalar(1-eased);
      frameCamera();draw();
      if(raw<1)portFocusFrame=requestAnimationFrame(step);
      else{orbitGroup.quaternion.copy(targetQuat);viewPan.set(0,0,0);frameCamera();draw();publishOrientation(false);}
    };
    portFocusFrame=requestAnimationFrame(step);
  }
  function selectAssemblyPort(value,{focus=true,animate=true}={}){
    if(disposed)return;
    selectedAssemblyPort=value&&typeof value.nodeId==='string'&&typeof value.portId==='string'?{nodeId:value.nodeId,portId:value.portId}:null;
    if(selectedAssemblyPort&&focus!==false)pendingPortFocus={...selectedAssemblyPort,animate:animate!==false};
    else cancelPortFocus();
    refreshAssemblyPreview?.();
  }
  function setAccessories(accessories = []) {
    rotationGizmo?.cancel({hide:true});
    if(previewOnly)accessories=[];
    releaseInputs();
    refreshAssemblyPreview=null;assemblyPreview.clear();
    const token = ++accessoryGeneration;
    for (const cleanup of accessoryCleanups) cleanup(); accessoryCleanups = [];
    clearHover(); accessoryDefinitions = accessories;
    if (accessoryGroup) {
      accessoryGroup.traverse(object => { object.geometry?.dispose(); if (object.material) for (const material of [].concat(object.material)) material.dispose(); });
      group.remove(accessoryGroup);
    }
    accessoryCount = Math.min(accessories.length, 32);
    if (accessoryCount) inspection?.setExpanded(false);
    onInspectionChange(getInspection());
    accessoryGroup = new THREE.Group(); accessoryGroup.name = 'accessory-assembly'; group.add(accessoryGroup);
    const occupiedSockets = new Set();
    const loadedAccessories = [];pageAccessoryLoads=loadedAccessories;
    const measuredBounds=(root,exclude=null,atOrigin=false)=>{
      group.updateWorldMatrix(true,true);
      const inverse=group.matrixWorld.clone().invert(),bounds=new THREE.Box3();
      const first=atOrigin?root.matrix.clone().setPosition(0,0,0):new THREE.Matrix4().multiplyMatrices(inverse,root.matrixWorld);
      const visit=(object,matrix)=>{
        if(object===exclude||!object.visible)return;
        if(object.isMesh&&object.geometry&&!object.userData.pickIgnore&&!object.userData.framingIgnore&&[].concat(object.material||[]).some(material=>material.visible)){
          object.geometry.computeBoundingBox();const box=object.geometry.boundingBox;
          if(box&&!box.isEmpty())bounds.union(box.clone().applyMatrix4(matrix));
        }
        for(const child of object.children)visit(child,new THREE.Matrix4().multiplyMatrices(matrix,child.matrix));
      };
      visit(root,first);return bounds.isEmpty()?null:bounds;
    };
    const layoutNestedRoutes=()=>{
      const native=loadedAccessories.filter(item=>item.definition.physicalSupported&&!item.definition.assemblyManaged);
      if(!native.some(item=>item.definition.model?.id==='passive-hub-u006'&&item.definition.wiring?.viaAccessoryId))return;
      // This measured shelf is a presentation arrangement, not a mechanical
      // assembly or evidence of cable pin order. Keep single-hub poses intact.
      native.sort((a,b)=>Number(!!a.definition.wiring?.viaAccessoryId)-Number(!!b.definition.wiring?.viaAccessoryId));
      const hostBounds=measuredBounds(group,accessoryGroup),nativeGroups=new Set(native.map(item=>item.accessory.group));
      const obstacles=hostBounds?[{min:hostBounds.min.toArray(),max:hostBounds.max.toArray()}]:[];
      for(const item of loadedAccessories)if(!nativeGroups.has(item.accessory.group)&&item.definition.wiring?.mode!=='visual'){
        const box=measuredBounds(item.accessory.group);if(box)obstacles.push({min:box.min.toArray(),max:box.max.toArray()});
      }
      const items=native.flatMap(item=>{
        const box=measuredBounds(item.accessory.group,null,true);
        return box?[{id:String(item.index),bounds:{min:box.min.toArray(),max:box.max.toArray()},position:item.accessory.group.position.toArray()}]:[];
      });
      const byIndex=new Map(native.map(item=>[String(item.index),item]));
      for(const placement of planVisualAccessoryLayout(items,obstacles))byIndex.get(placement.id).accessory.group.position.fromArray(placement.position);
    };
    const layoutVisuals=()=>{
      const visual=loadedAccessories.filter(item=>(item.definition.assemblyManaged||item.definition.wiring?.mode==='visual')&&item.ready),movable=new Set(visual.map(item=>item.accessory.group)),obstacles=[];
      const hostBounds=assemblyPresentation&&hostModelRoot?measuredBounds(hostModelRoot,null,true):measuredBounds(group,accessoryGroup);if(hostBounds)obstacles.push({min:hostBounds.min.toArray(),max:hostBounds.max.toArray()});
      for(const item of loadedAccessories)if(!movable.has(item.accessory.group)){const box=measuredBounds(item.accessory.group);if(box)obstacles.push({min:box.min.toArray(),max:box.max.toArray()});}
      const items=visual.flatMap(item=>{
        // Measure at the root origin directly, rather than subtracting a
        // previous placement through world matrices; async reflows stay stable.
        const box=measuredBounds(item.accessory.group,null,true);if(!box)return [];
        return [{id:String(item.index),bounds:{min:box.min.toArray(),max:box.max.toArray()},position:item.accessory.group.position.toArray()}];
      });
      const byIndex=new Map(visual.map(item=>[String(item.index),item]));
      const placements=assemblyPresentation?planAssemblySceneLayout(assemblyPresentation,items.map(item=>({...item,id:byIndex.get(item.id).definition.instanceId||item.id})),hostBounds?{min:hostBounds.min.toArray(),max:hostBounds.max.toArray()}:null):planVisualAccessoryLayout(items,obstacles);
      const byId=new Map(visual.map(item=>[item.definition.instanceId||String(item.index),item]));
      for(const placement of placements)(assemblyPresentation?byId:byIndex).get(placement.id).accessory.group.position.fromArray(placement.position);
    };
    const attachCables = ({layout=true,frame=true}={}) => {
      // Rebuild in scene order, never in network completion order. The socket
      // anchors of manufacturer assets exist only after their CAD has loaded.
      if (disposed || token !== accessoryGeneration) return;
      for (const child of [...accessoryGroup.children]) if (child.name === 'grove-cable-visual-only') {
        child.traverse(object => { object.geometry?.dispose(); object.material?.dispose(); }); accessoryGroup.remove(child);
      }
      assemblyPreview.clear();occupiedSockets.clear();for(const [id,root]of pageRoots()){const original=root.userData.assemblyOriginalQuaternion??=root.quaternion.toArray();root.quaternion.fromArray(assemblyRotations[id]||original);}if(layout){layoutNestedRoutes();layoutVisuals();if(hostModelRoot)hostModelRoot.position.fromArray(poseFor('device:host')||[0,0,0]);for(const item of loadedAccessories)if(poseFor(item.definition.instanceId))item.accessory.group.position.fromArray(poseFor(item.definition.instanceId));}
      for (const {definition, accessory} of [...loadedAccessories].sort((a,b)=>Number(!!b.definition.physicalSupported)-Number(!!a.definition.physicalSupported))) {
        if(definition.assemblyManaged){
          if(assemblyPresentation){accessory.group.userData.connection='assembly-preview';continue;}
          const edge=definition.assemblyConnection;
          if(!edge?.a||!edge.b||edge.kind!=='cable'){accessory.group.userData.connection='unconnected-preview';continue;}
          const parent=edge.a.nodeId==='device:host'?null:loadedAccessories.find(item=>item.definition.instanceId===edge.a.nodeId);
          const source=edge.a.nodeId==='device:host'?connectors[edge.a.portId]:parent?.accessory.connectors?.[edge.a.portId];
          const target=accessory.connectors?.[edge.b.portId]||(edge.b.portId==='in'?accessory.connector:null),socketKey=`${edge.a.nodeId}:${edge.a.portId}`;
          if(source&&target&&!occupiedSockets.has(socketKey)){
            const cable=createGroveCable(source,target,group);
            if(cable){cable.group.userData.assemblyLinkId=edge.id;accessoryGroup.add(cable.group);occupiedSockets.add(socketKey);accessory.group.userData.connection='grove-draft-visual';}
            else accessory.group.userData.connection='unverified-connector-preview';
          }else accessory.group.userData.connection='unverified-connector-preview';
          continue;
        }
        const connectorMatches = definition.connector?.type === 'HY2.0-4P' && (!definition.wiring || ['logical','visual'].includes(definition.wiring.mode) || definition.wiring.connectorId === 'grove' || definition.wiring.interfaceId === 'grove');
        const parent=definition.wiring?.viaAccessoryId?loadedAccessories.find(item=>item.definition.instanceId===definition.wiring.viaAccessoryId):null;
        const socketKey=parent?`${definition.wiring.viaAccessoryId}:${definition.wiring.portId}`:'grove';
        const hostConnector=parent?parent.accessory.connectors?.[definition.wiring.portId]:connectors.grove;
        const hasRoute=parent?definition.physicalSupported:connectorMatches;
        if (hostConnector && hasRoute && definition.connected !== false && !occupiedSockets.has(socketKey)) {
          const cable = createGroveCable(hostConnector, accessory.connector, group);
          if (cable) { accessoryGroup.add(cable.group); occupiedSockets.add(socketKey); accessory.group.userData.connection = definition.physicalSupported ? 'grove-physical' : 'grove-visual-only'; }
          else accessory.group.userData.connection = 'unverified-connector-preview';
        } else accessory.group.userData.connection = 'unconnected-preview';
      }
      if(assemblyPresentation){
        const models=new Map();if(hostModelRoot)models.set('device:host',{root:hostModelRoot,ready:mount.dataset.modelStatus==='ready',connectors,bounds:measuredBounds(hostModelRoot)});
        for(const item of loadedAccessories)models.set(item.definition.instanceId||String(item.index),{root:item.accessory.group,ready:item.ready,connectors:item.accessory.connectors,connector:item.accessory.connector,bounds:measuredBounds(item.accessory.group)});
        const state=assemblyPreview.update({parent:accessoryGroup,relativeTo:group,presentation:assemblyPresentation,models,selected:selectedAssemblyPort});
        mount.dataset.assemblyPreviewLinks=String(state.links.length);mount.dataset.assemblyPreviewPorts=String(state.ports.length);
        if(pendingPortFocus&&selectedAssemblyPort&&pendingPortFocus.nodeId===selectedAssemblyPort.nodeId&&pendingPortFocus.portId===selectedAssemblyPort.portId){
          const target=state.ports.find(port=>port.selected&&port.nodeId===pendingPortFocus.nodeId&&port.portId===pendingPortFocus.portId);
          if(target){const options={animate:pendingPortFocus.animate};pendingPortFocus=null;orientToAssemblyPort(target,options);}
        }
      }else{delete mount.dataset.assemblyPreviewLinks;delete mount.dataset.assemblyPreviewPorts;}
      updateAccessoryOutputs(accessoryOutputs);updateAccessoryPositions(accessoryPositions);if(frame)frameCamera();else updatePortLabels();draw();
    };
    for (let i = 0; i < accessoryCount; i++) {
      const definition = accessories[i], accessory = createIllustrativeAccessory(definition, i); accessoryGroup.add(accessory.group);
      if(definition.wiring?.viaAccessoryId){const port=Number(definition.wiring.portId?.split('-')[1]||1);accessory.group.position.set(112,(2-port)*42,0);accessory.group.rotation.z=0;}else if(definition.model?.id==='passive-hub-u006'){accessory.group.position.set(64,0,0);accessory.group.rotation.z=0;}
      const loaded={definition,accessory,index:i,ready:!accessory.ready};loadedAccessories.push(loaded);
      if (accessory.dispose) accessoryCleanups.push(() => accessory.dispose());
      accessory.ready?.then(()=>{if(disposed||token!==accessoryGeneration)return;loaded.ready=true;refreshEstimateNotice();attachCables();}).catch(error => { if (!disposed && token === accessoryGeneration) { console.error('Accessory model loading failed:', error);refreshEstimateNotice(); attachCables(); } });
    }
    refreshEstimateNotice();refreshAssemblyPreview=attachCables;attachCables();
  }
  function applyAppearance() { if(!appearanceReady)return; for(const mesh of shellMeshes)applyShellAppearance(mesh, customizedAppearance?appearance:mesh.userData.originalAppearance || appearance, {occluder: parts.occluder}); draw(); }
  function setAppearance(value) { const normalized = normalizeShellAppearance(value, appearanceDefaults); appearanceValue = value == null ? null : {shell: {...value.shell}}; customizedAppearance = value != null; appearance = normalized; applyAppearance(); return getAppearance(); }
  function getAppearance() { return {shell: {...appearance.shell}}; }
  function getInspection() {
    return {available: !!inspection && !flightActive, expanded: inspection?.expanded || false,
      progress: inspection?.progress ?? 0, blockedByAccessories: accessoryCount > 0};
  }
  function setInspectionProgress(value) {
    if (!Number.isFinite(value) || value < 0 || value > 1) throw Error('Model inspection progress must be between 0 and 1');
    const progress = mode === '3d' && !accessoryCount && !flightActive ? value : 0;
    if (!inspection || inspection.progress === progress) return getInspection();
    rotationGizmo?.cancel({hide:true});
    releaseInputs();
    inspection.setProgress(progress);
    refreshAssemblyPreview?.({layout:false,frame:false});
    const state = getInspection();
    onInspectionChange(state);
    onFocusChange(focusState());
    frameCamera(); draw();
    return state;
  }
  function setInspection(expanded) {
    if (typeof expanded !== 'boolean') throw Error('Model inspection state must be boolean');
    return setInspectionProgress(expanded ? 1 : 0);
  }
  function getPlaygroundPresentation(){return {observerClarity,observerFovDeg:courseFov};}
  function setPlaygroundPresentation({observerClarity:clarity,observerFovDeg:fov}={}){
    if(clarity!==undefined&&typeof clarity!=='boolean')throw Error('Observer clarity must be boolean.');
    if(fov!==undefined&&(!Number.isFinite(fov)||fov<OBSERVER_FOV_MIN||fov>OBSERVER_FOV_MAX)){
      throw new RangeError('Observer FOV must be between 15 and 110 degrees.');
    }
    if(clarity!==undefined)observerClarity=clarity;
    if(fov!==undefined){
      courseFov=fov;manualCourseLens=true;
      if(playgroundRoot.visible)frameCamera();
    }
    draw();
    return getPlaygroundPresentation();
  }
  function bindCourseControls(actions){
    courseActions=actions;
    observerControls?.sync();
    return ()=>{
      if(courseActions===actions)courseActions=null;
      observerControls?.sync();
    };
  }
  const courseControls={
    context:'course',
    get mode(){return playgroundFlight?'free':'orbit';},
    get fov(){return courseFov;},
    setFov:observerFovDeg=>setPlaygroundPresentation({observerFovDeg}),
    setMode(mode){
      if(mode==='free')return courseActions?.enterFlight();
      stopPlaygroundFlight();
    },
    fit(){
      courseFov=courseLensDefault;manualCourseLens=false;
      return courseActions?.fit();
    },
    move:movePlaygroundCamera,zoom:zoomPlaygroundCamera,
  };
  function getPageView(){return {orientation:getOrientation(),zoom,pan:viewPan.toArray(),focus:modelFocus.getSelectedId()||'',inspection:inspection?.progress??0,frame:structuredClone(pendingFrameRecipe||navigationRecipe),observerClarity,...(observerEnabled()?{observerViews:observer.getSavedViews(),...(!playgroundRoot.visible?{observerView:observer.getView()}:{})}: {})};}
  function setPageView(value){
    if(!value||!Number.isFinite(value.zoom)||value.zoom<.4||value.zoom>3||!Array.isArray(value.pan)||value.pan.length!==3||value.pan.some(n=>!Number.isFinite(n)||Math.abs(n)>100000)||!Number.isFinite(value.inspection)||value.inspection<0||value.inspection>1||typeof value.focus!=='string'||value.focus.length>160)throw Error('Invalid saved viewer state.');
    const orientation=normalizeOrientation(value.orientation);let recipe=null;
    if(value.observerClarity!==undefined){if(typeof value.observerClarity!=='boolean')throw Error('Invalid saved observer clarity.');observerClarity=value.observerClarity;}
    if(value.frame){if(!Number.isFinite(value.frame.inspection)||value.frame.inspection<0||value.frame.inspection>1)throw Error('Invalid saved framing.');recipe={poses:normalizeAssemblyPoses(value.frame.poses),inspection:value.frame.inspection};}
    rotationGizmo?.cancel();defaultOrientationPending=false;cancelPortFocus();releaseInputs();clearNavigationFrame();clearOrientationTimers();orbitGroup.quaternion.fromArray(orientation);
    modelFocus.select(modelFocus.getTargets().some(target=>target.id===value.focus)?value.focus:'');zoom=value.zoom;viewPan.fromArray(value.pan);
    if(value.observerViews!==undefined){
      const views=value.observerViews;
      if(!observer.setSavedViews(views))throw Error('Invalid saved observer views.');
      // Older snapshots kept separate model poses. Prefer the device pose,
      // falling back to the model pose if that was the only saved view.
      const key=observerId(),prior=key.replace(/^device:/,'models:');
      if(!Object.hasOwn(views,key)&&Object.hasOwn(views,prior)&&observerEnabled()&&!playgroundRoot.visible){
        observer.setView({...views[prior],mode:'orbit'});
      }
    }
    setInspectionProgress(value.inspection);pendingFrameRecipe=recipe;frameCamera();
    if(value.observerView!==undefined&&observerEnabled()&&!observer.setView({...value.observerView,mode:'orbit'}))throw Error('Invalid saved observer camera.');
    draw();onFocusChange(focusState());return getPageView();
  }
  function resetView() {
    rotationGizmo?.cancel({hide:true});cancelPortFocus();releaseInputs();clearNavigationFrame();modelFocus.reset();onFocusChange(focusState());inspection?.setExpanded(false);onInspectionChange(getInspection());
    if(observerEnabled()&&mount.dataset.modelStatus==='ready'){
      zoom=1;fitObserverView({front:true});resize();return;
    }
    // Assemblies face -Z. Loading the host board (including a firmware reload)
    // must not overwrite the presentation with the standalone board's +Z view.
    defaultOrientationPending=!importedMeshPreview&&mount.dataset.modelStatus==='loading';
    if(importedMeshPreview)orbitGroup.quaternion.set(0,1,0,0);
    else if(flightActive)orbitGroup.rotation.set(-1,-.2,0);
    else orbitGroup.quaternion.copy(defaultViewerOrientation(hostModelRoot?.userData.provenance?.presentation,{front:frontByDefault}));
    zoom=1;if(!observerEnabled())publishOrientation(false);resize();
  }
  function setMode(next) {
    rotationGizmo?.cancel({hide:true});
    releaseInputs();
    mode = (editorStage!=='device'||next==='3d') && renderer ? '3d' : '2d';
    if(mode!=='3d')deviceGround.root.visible=false;
    if (mode !== '3d') inspection?.setExpanded(false);
    onInspectionChange(getInspection());
    if (renderer) renderer.domElement.hidden = mode !== '3d';
    display.hidden = editorStage!=='device' || previewOnly || mode !== '2d' || !product?.display || (!product.model && !product.runtime.board);
    onModeChange(mode, !renderer); frameCamera(); draw(); return mode;
  }
  function updateFrame({width, height, pixels}) {
    if(previewOnly)return;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 4_000_000 || pixels?.length !== width * height * 4) return;
    texture = resizeFramebufferTexture(display, texture, width, height, screen?.material);
    frameWidth = width; frameHeight = height;
    context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
    texture.needsUpdate = true; draw();
  }
  function setRay(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    camera.updateMatrixWorld(); orbitGroup.updateMatrixWorld(true); raycaster.setFromCamera(pointer, camera);
  }
  function renderModelDraft(action) {
    return editorStage==='models'&&!playgroundRoot.visible&&modelEditor?.withPreview?modelEditor.withPreview(action):action();
  }
  function hit(event) {
    if(importedMeshPreview&&!observerEnabled())return null;
    setRay(event);
    return renderModelDraft(()=>pickVisibleSurface(raycaster,importedMeshPreview?importedMeshRoot:displayRoot()));
  }
  function nativePoint(u, v) { return {x: Math.max(0, Math.min(frameWidth - 1, Math.floor(u * frameWidth))), y: Math.max(0, Math.min(frameHeight - 1, Math.floor(v * frameHeight)))}; }
  function flatPoint(event) {
    const rect = display.getBoundingClientRect(), style = getComputedStyle(display), xBorder = parseFloat(style.borderLeftWidth) || 0, yBorder = parseFloat(style.borderTopWidth) || 0;
    const u = (event.clientX - rect.left - xBorder) / Math.max(1, rect.width - xBorder * 2), v = (event.clientY - rect.top - yBorder) / Math.max(1, rect.height - yBorder * 2);
    return {u, v, ...nativePoint(u, v)};
  }
  function screenPoint(event, intersection) {
    if (event.currentTarget === display) return flatPoint(event);
    const contact=intersection?displayContactHit(intersection,screen):null;
    if(contact){touchContacts.set(event.pointerId,contact.token);return nativePoint(contact.u,contact.v);}
    const captured=touchContacts.get(event.pointerId);if(captured){setRay(event);const point=displayContactDrag(raycaster.ray,captured,screen);return point?nativePoint(point.u,point.v):null;}
    if (intersection?.object === screen && intersection.uv) return nativePoint(intersection.uv.x, 1 - intersection.uv.y);
    if (!screen) return null;
    // Continue a captured screen gesture on its plane, even beyond its outline. It cannot become orbit.
    setRay(event); screen.updateWorldMatrix(true, false);
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(screen.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, screen.getWorldPosition(new THREE.Vector3()));
    const point = raycaster.ray.intersectPlane(plane, new THREE.Vector3()); if (!point) return null;
    screen.worldToLocal(point); screen.geometry.computeBoundingBox(); const bounds = screen.geometry.boundingBox;
    return nativePoint((point.x - bounds.min.x) / (bounds.max.x - bounds.min.x), (bounds.max.y - point.y) / (bounds.max.y - bounds.min.y));
  }
  function surface(intersection,flat=false) {
    if(previewOnly||!isRunning())return {kind:'orbit'};
    const object = intersection?.object;
    if(object?.userData.potentiometer){const knob=object.userData.potentiometer;return {kind:'potentiometer',id:knob.id,accessoryId:knob.accessoryId,value:knob.pivot.userData.value,sweep:knob.pivot.userData.visualSweepRadians,message:'拖动旋钮调整官方标称曲线；显示转角未按实物校准。'};}
    if (object?.userData.encoder) {
      // A push encoder can use the same CAD component for both actions. Only
      // the visible front-center is a press; the outer rim remains draggable.
      const press=object.userData.encoderPress;
      if(press && object.userData.control && intersection.face?.normal.z>.7){const local=object.worldToLocal(intersection.point.clone());if(Math.hypot(local.x-press.centerMm[0],local.y-press.centerMm[1])<=press.radiusMm)return {kind:'button',id:object.userData.control};}
      const control = product?.controls?.find(c => c.id === object.userData.encoder && c.type === 'encoder');
      return product?.runtime?.encoder && control ? {kind:'encoder',id:control.id,detents:control.detents,message:'沿旋钮圆周拖动；每格发送一个编码器步进。'} : {kind:'unsupported',message:'此设备尚未实现旋钮输入。'};
    }
    if (object?.userData.control) return {kind: 'button', id: object.userData.control, dragToOrbit: object.userData.dragToOrbit, ...(object.userData.dragToOrbit ? {message:'点击或按住前盖操作按键，拖动前盖旋转设备。'} : {})};
    if (object?.userData.unsupported) return {kind: 'unsupported', message: object.userData.unsupported};
    if ((object===screen&&object?.userData.screen&&(flat||!hasDisplayContact(screen)))||displayContactHit(intersection,screen)) return product?.runtime?.touch ? {kind: 'touch'} : product?.display?.touch === false ? {kind:'orbit'} : {kind: 'unsupported', message: '此设备尚未实现触摸输入。'};
    return {kind: 'orbit'};
  }
  function clearHover() {
    halo.clear(); delete mount.dataset.hover; mount.style.cursor = ''; mount.removeAttribute('title'); display.style.outline = ''; draw();
  }
  function hover(event) {
    if (playgroundRoot.visible) return;
    if (router.activeCount||editGestures.current) return;
    if (event.currentTarget === display) {
      const point = flatPoint(event), inside = point.u >= 0 && point.u <= 1 && point.v >= 0 && point.v <= 1 && (product?.display?.shape !== 'round' || (point.u - .5) ** 2 + (point.v - .5) ** 2 <= .25);
      clearHover(); if (inside && product?.runtime?.touch) { display.style.outline = '2px solid #ee857f55'; mount.dataset.hover = 'touch'; mount.style.cursor = 'crosshair'; } return;
    }
    const intersection = hit(event), role = surface(intersection);
    if(event.altKey||event.shiftKey){clearHover();mount.style.cursor=event.altKey?'grab':'move';mount.title=event.altKey?'Alt + 拖动旋转观察相机；旋转环仅改变选中对象':'Shift + 拖动平移观察相机';return;}
    if(stickers.placing){clearHover();if(intersection){halo.show(intersection.object,'orbit');mount.style.cursor=stickers.accepts(intersection.object)?'crosshair':'not-allowed';draw();}return;}
    if (!intersection) { clearHover(); return; }
    halo.show(intersection.object, role.kind); mount.dataset.hover = role.kind;
    mount.style.cursor = {button: 'pointer', touch: 'crosshair', unsupported: 'not-allowed', orbit: 'grab', encoder:'grab',potentiometer:'grab'}[role.kind];
    if(role.message)mount.title=role.message;else if(role.kind==='orbit')mount.title=observerEnabled()?(objectEditMode==='move'?'拖动选中部件移动；Alt + 拖动观察相机；Esc 返回观察':objectEditMode==='rotate'?'拖动三轴旋转环修改选中部件；Esc 返回观察':'拖动观察相机；点击选中部件，再选择移动部件或旋转部件；滚轮缩放'):'拖动外壳移动对象；Alt + 拖动旋转，Shift + 拖动平移，滚轮缩放';else mount.removeAttribute('title');draw();
  }
  const router = createScenePointerRouter({onInput, onUnsupported, onError: error => console.error('Scene input failed:', error), onOrbit(dx, dy) {
    cancelPortFocus();
    if(observerEnabled()){observer.orbit({dx,dy,height:mount.clientHeight||450});frameCamera();draw();return;}
    orbitGroup.rotation.y += dx * .01; orbitGroup.rotation.x += dy * .01;
    orientationChanged();
    frameCamera(); draw();
  }});
  const encoderMeshes = new Map(),touchContacts = new Map();
  function encoderPoint(event, mesh) {
    if (!mesh) return null;
    hit(event);
    if(mesh.userData.potentiometer){const pivot=mesh.userData.potentiometer.pivot,parent=pivot.parent;parent.updateWorldMatrix(true,false);const world=parent.localToWorld(pivot.position.clone()),normal=new THREE.Vector3(0,0,1).transformDirection(parent.matrixWorld),point=raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal,world),new THREE.Vector3());if(!point)return null;parent.worldToLocal(point).sub(pivot.position);return point.lengthSq()<.001?null:{angle:Math.atan2(point.y,point.x)};}
    mesh.updateWorldMatrix(true,false); mesh.geometry.computeBoundingBox();
    const center = mesh.geometry.boundingBox.getCenter(new THREE.Vector3()), world = mesh.localToWorld(center.clone());
    const normal = new THREE.Vector3(0,0,1).transformDirection(mesh.matrixWorld);
    const point = raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal,world),new THREE.Vector3());
    if (!point) return null; mesh.worldToLocal(point).sub(center);
    return point.lengthSq() < .001 ? null : {angle:Math.atan2(point.y,point.x)};
  }
  function grip(intersection){
    if(observerEnabled())for(let object=intersection?.object;object;object=object.parent){
      const selection=object.userData.modelSelection;
      if(selection&&modelEditor?.isTransformEditable?.(selection)!==false){const root=modelEditor?.getObject(selection);if(root)return {nodeId:`model:${selection.modelId}:${selection.nodeId||selection.partId||''}`,root,selection:structuredClone(selection)};}
    }
    for(let object=intersection?.object;object&&object!==group;object=object.parent){if(object===hostModelRoot)return {nodeId:'device:host',root:object};if(object.parent===accessoryGroup&&object.name.startsWith('accessory:'))return {nodeId:object.name.slice(10),root:object};}return null;
  }
  function notifyPose(value){try{return Promise.resolve(onAssemblyPoseChange(value));}catch(error){return Promise.reject(error);}}
  function prepareEditableObject(object){if(object.matrixAutoUpdate===false){object.matrix.decompose(object.position,object.quaternion,object.scale);object.matrixAutoUpdate=true;}}
  function dragData(intersection,event){const target=grip(intersection);if(!target)return null;prepareEditableObject(target.root);target.root.parent.updateWorldMatrix(true,true);return {...target,origin:target.root.position.clone(),point:intersection.point.clone(),inverse:target.root.parent.matrixWorld.clone().invert(),productToken:productGeneration,expected:target.selection?modelEditor?.getContext?.():null};}
  const editGestures=createSceneEditGestures({onBegin(g){cancelPortFocus();clearHover();if(g.kind!=='orbit')holdCameraFrame();},onMove(g,{x,y,dx,dy}){
    if(g.kind==='orbit'){if(observerEnabled())observer.orbit({dx,dy,height:mount.clientHeight||450});else{orbitGroup.rotation.y+=dx*.01;orbitGroup.rotation.x+=dy*.01;orientationChanged();}frameCamera();draw();return;}
    if(g.kind==='pan'){if(observerEnabled()){observer.pan({dx,dy,height:mount.clientHeight||450});frameCamera();draw();return;}const reference=viewerReferencePoint(navigationFrame||group),scale=reference&&measureViewerScale(camera,reference,{width:mount.clientWidth||500,height:mount.clientHeight||450});if(scale){viewPan.x-=dx*scale.mmPerPixel;viewPan.y+=dy*scale.mmPerPixel;frameCamera();draw();}return;}
    const d=g.data;if(disposed||!d?.root.parent||d.productToken!==productGeneration)return;const point=dragOnCameraPlane(camera,renderer.domElement.getBoundingClientRect(),d.point,x,y);if(!point)return;
    const delta=point.applyMatrix4(d.inverse).sub(d.point.clone().applyMatrix4(d.inverse)),position=d.origin.clone().add(delta);if(position.toArray().some(n=>Math.abs(n)>10000))return;d.root.position.copy(position);refreshAssemblyPreview?.({layout:false,frame:false});draw();if(!d.selection)void notifyPose({nodeId:d.nodeId,positionMm:position.toArray(),phase:'preview'}).catch(error=>console.error('Assembly preview callback failed:',error));
  },onEnd(g,cancelled){
    if(g.kind==='orbit'){if(!observerEnabled()){clearOrientationTimers();publishOrientation(false);}return;}if(g.kind!=='object')return;const d=g.data;if(disposed||!d?.root.parent||d.productToken!==productGeneration)return;
    if(d.selection){
      if(cancelled){d.root.position.copy(d.origin);draw();return;}
      const pose=modelEditor?.getTransform(d.selection),revision=++objectEditRevision;
      if(pose)void modelEditor.applyTransform(pose,{selection:d.selection,expected:d.expected}).catch(error=>{
        if(!disposed&&revision===objectEditRevision&&d.root.parent){d.root.position.copy(d.origin);draw();onUnsupported(`位置未能保存，已恢复：${error?.message||error}`);}
      });return;
    }
    if(cancelled){d.root.position.copy(d.origin);refreshAssemblyPreview?.({layout:false,frame:false});draw();void notifyPose({nodeId:d.nodeId,positionMm:d.origin.toArray(),phase:'cancel'}).catch(error=>console.error('Assembly cancel callback failed:',error));return;}
    const position=d.root.position.toArray(),before=poseFor(d.nodeId)&&[...poseFor(d.nodeId)],revision=++poseRevision;poseVersions.set(d.nodeId,revision);const saving={revision};pendingPoseCommits.set(d.nodeId,saving);syncPoseSaving();assemblyPoses={...assemblyPoses,[d.nodeId]:position};
    void notifyPose({nodeId:d.nodeId,positionMm:[...position],phase:'commit'}).catch(error=>{
      if(disposed||d.productToken!==productGeneration||revision!==poseVersions.get(d.nodeId))return;const next={...assemblyPoses};if(before)next[d.nodeId]=before;else delete next[d.nodeId];assemblyPoses=next;assemblyRoot(d.nodeId)?.position.copy(d.origin);refreshAssemblyPreview?.({layout:false,frame:false});draw();onUnsupported(`位置未能保存，已恢复：${error?.message||error}`);
    }).finally(()=>{if(disposed||d.productToken!==productGeneration)return;if(pendingPoseCommits.get(d.nodeId)===saving)pendingPoseCommits.delete(d.nodeId);syncPoseSaving();});
  }});
  let stickerPointer=null;
  const pinch=createPinchGesture({onStart(){cancelPortFocus();stickerPointer=null;editGestures.release();coverDrags.clear();router.releaseAll();encoderMeshes.clear();touchContacts.clear();clearHover();},onScale(factor){if(observerEnabled()){observer.dolly(1/factor);frameCamera();draw();}else{zoom=Math.max(.4,Math.min(3,zoom/factor));resize();}}});
  function down(event) {
    if (playgroundRoot.visible) return;
    if(event.button!==0&&!(observerEnabled()&&event.button===2))return;
    if(event.pointerType==='touch'&&mode==='3d'&&event.currentTarget!==display&&pinch.down(event.pointerId,event.clientX,event.clientY)){event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);return;}
    const flat=event.currentTarget===display,intersection=flat?{object:screen}:hit(event),role=surface(intersection,flat);
    let intent=scenePointerIntent({flat,altKey:event.altKey,shiftKey:event.shiftKey,hit:!!intersection,role:role.kind});
    if(observerEnabled()&&!flat&&!stickers.placing){
      if(event.button===2||event.shiftKey)intent='pan';
      else if(event.altKey||!intersection)intent='orbit';
      else if(objectEditMode==='move')intent=grip(intersection)?'object':'orbit';
      else if(editorStage==='models'||role.kind==='orbit'||objectEditMode==='rotate')intent='orbit';
      if(!event.altKey&&!event.shiftKey&&event.button===0){const target=grip(intersection);selectObject(target?.selection|| (target?{kind:'assembly',nodeId:target.nodeId}:null));}
    }
    if(intent!=='input'&&(!stickers.placing||event.altKey||event.shiftKey)){const data=intent==='object'?dragData(intersection,event):null;if(intent==='object'&&(!data||pendingPoseCommits.has(data.nodeId)))return;router.releaseAll();touchContacts.clear();if(editGestures.down({pointerId:event.pointerId,x:event.clientX,y:event.clientY,kind:intent,data})){clearHover();event.preventDefault();event.currentTarget.focus?.({preventScroll:true});event.currentTarget.setPointerCapture(event.pointerId);mount.style.cursor=intent==='pan'?'move':'grabbing';}return;}
    if(stickers.placing&&!flat){stickerPointer={id:event.pointerId,x:event.clientX,y:event.clientY};event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);router.down({pointerId:event.pointerId,x:event.clientX,y:event.clientY,surface:{kind:'orbit'}});return;}
    if(!flat&&role.kind==='orbit')return;
    const point=role.kind==='touch'?screenPoint(event,intersection):['encoder','potentiometer'].includes(role.kind)?encoderPoint(event,intersection.object):null;
    if(['encoder','potentiometer'].includes(role.kind))encoderMeshes.set(event.pointerId,intersection.object);
    if(flat&&point&&product?.display?.shape==='round'&&(point.u-.5)**2+(point.v-.5)**2>.25)return;
    if(!observerEnabled()&&!flat&&role.kind==='button'&&role.dragToOrbit){const data=dragData(intersection,event);if(data)coverDrags.set(event.pointerId,{data,x:event.clientX,y:event.clientY});}
    clearHover();event.preventDefault();event.currentTarget.focus?.({preventScroll:true});const kind=router.down({pointerId:event.pointerId,x:event.clientX,y:event.clientY,surface:role,point});if(['ignored','unsupported'].includes(kind))touchContacts.delete(event.pointerId);if(!['ignored','unsupported'].includes(kind)){event.currentTarget.setPointerCapture(event.pointerId);mount.style.cursor='pointer';}
  }
  function move(event) {
    if (playgroundRoot.visible) return;
    if(event.pointerType==='touch'&&pinch.move(event.pointerId,event.clientX,event.clientY)){event.preventDefault();return;}
    if(editGestures.kind(event.pointerId)){editGestures.move({pointerId:event.pointerId,x:event.clientX,y:event.clientY});return;}
    const cover=coverDrags.get(event.pointerId);if(cover&&pendingPoseCommits.has(cover.data.nodeId)){coverDrags.delete(event.pointerId);router.up(event.pointerId,true);return;}if(cover&&Math.hypot(event.clientX-cover.x,event.clientY-cover.y)>6){coverDrags.delete(event.pointerId);router.up(event.pointerId,true);editGestures.down({pointerId:event.pointerId,x:cover.x,y:cover.y,kind:'object',data:cover.data});editGestures.move({pointerId:event.pointerId,x:event.clientX,y:event.clientY});return;}
    const kind=router.kind(event.pointerId);if(!kind){hover(event);return;}router.move({pointerId:event.pointerId,x:event.clientX,y:event.clientY,point:kind==='touch'?screenPoint(event):['encoder','potentiometer'].includes(kind)?encoderPoint(event,encoderMeshes.get(event.pointerId)):null});
  }
  function up(event) {
    if (playgroundRoot.visible) return;
    if(event.pointerType==='touch'&&pinch.up(event.pointerId)){clearHover();return;}
    if(editGestures.up(event.pointerId,event.type!=='pointerup')){clearHover();observerControls?.sync();draw();return;}
    if(stickerPointer?.id===event.pointerId){const tap=event.type==='pointerup'&&Math.hypot(event.clientX-stickerPointer.x,event.clientY-stickerPointer.y)<6;stickerPointer=null;if(tap)stickers.placeAt(hit(event));}
    coverDrags.delete(event.pointerId);const orbit=router.kind(event.pointerId)==='orbit';router.up(event.pointerId,event.type!=='pointerup');encoderMeshes.delete(event.pointerId);touchContacts.delete(event.pointerId);if(orbit&&!observerEnabled()){clearOrientationTimers();publishOrientation(false);}if(!router.activeCount)clearHover();
  }
  function releaseInputs(){stickerPointer=null;editGestures.release();coverDrags.clear();pinch.reset();const hadMotion=orientationTimer!==null||orientationIdle!==null;clearOrientationTimers();router.releaseAll();encoderMeshes.clear();touchContacts.clear();if(hadMotion)publishOrientation(false);clearHover();}
  function cancelSceneEdit(event){if(event.key==='Escape'&&(editGestures.current||observerEnabled()&&objectEditMode!=='observe')){event.preventDefault();event.stopPropagation();releaseInputs();setObjectEditMode('observe');}}
  for (const canvas of [display, renderer?.domElement].filter(Boolean)) {
    canvas.addEventListener('keydown',cancelSceneEdit);canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerleave', clearHover); canvas.addEventListener('blur', releaseInputs);
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
  }
  mount.addEventListener('keydown',cancelSceneEdit);
  window.addEventListener('blur', releaseInputs);
  if(renderer)rotationGizmo=createViewerRotationGizmo(mount,{canvas:renderer.domElement,onBegin(){
    defaultOrientationPending=false;cancelPortFocus();releaseInputs();
    if(observerEnabled()){
      const root=selectedObjectRoot();if(!root)return;
      prepareEditableObject(root);
      objectRotationDrag={root,selection:structuredClone(selectedObject),origin:root.quaternion.clone(),expected:modelEditor?.getContext?.(),productToken:productGeneration};
    }
  },onChange(value,{phase}){
    if(disposed)return;
    if(observerEnabled()){
      const drag=objectRotationDrag;if(!drag?.root.parent||drag.productToken!==productGeneration)return;
      const parentQuaternion=drag.root.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      drag.root.quaternion.copy(parentQuaternion.multiply(new THREE.Quaternion(...value))).normalize();
      if(phase==='cancel'){drag.root.quaternion.copy(drag.origin);objectRotationDrag=null;}
      if(phase==='commit'){
        objectRotationDrag=null;const revision=++objectEditRevision;
        if(drag.selection.kind==='assembly'){
          const id=drag.selection.nodeId,before=assemblyRotations[id];assemblyRotations={...assemblyRotations,[id]:drag.root.quaternion.toArray()};
          void notifyPose({nodeId:id,rotation:drag.root.quaternion.toArray(),phase:'commit'}).catch(error=>{
            if(disposed||revision!==objectEditRevision||drag.productToken!==productGeneration)return;
            if(before)assemblyRotations[id]=before;else delete assemblyRotations[id];drag.root.quaternion.copy(drag.origin);draw();onUnsupported(`角度未能保存，已恢复：${error?.message||error}`);
          });
        }else{
          const pose=modelEditor?.getTransform(drag.selection);
          if(pose)void modelEditor.applyTransform(pose,{selection:drag.selection,expected:drag.expected}).catch(error=>{
            if(disposed||revision!==objectEditRevision||drag.productToken!==productGeneration)return;
            drag.root.quaternion.copy(drag.origin);draw();onUnsupported(`角度未能保存，已恢复：${error?.message||error}`);
          });
        }
      }
      refreshAssemblyPreview?.({layout:false,frame:false});frameCamera();draw();return;
    }
    orbitGroup.quaternion.fromArray(value);if(phase==='preview')orientationChanged();else{clearOrientationTimers();publishOrientation(false);}frameCamera();draw();
  }});
  // Keep the camera controls outside the measured canvas. The existing
  // ResizeObserver then frames the model in the remaining visible area.
  if(renderer&&frontByDefault)observerControls=createViewerObserverControls({canvas:renderer.domElement,
    mount:mount.parentElement?.matches?.('.device-stage')?mount.parentElement:mount,cameraController:observer,
    tr:(zh,en)=>mount.ownerDocument?.documentElement.lang?.startsWith('en')?en:zh,
    getEditMode:()=>objectEditMode,onEditModeChange:setObjectEditMode,canEdit:()=>isSelectedObjectEditable()&&!!selectedObjectRoot(),
    getCourseControls:()=>playgroundRoot.visible&&courseActions?courseControls:null,
    isEnabled:event=>mode==='3d'&&(playgroundRoot.visible?!!courseActions:observerEnabled()&&(!event||!objectRotationDrag&&!editGestures.current)),
    onFit:()=>fitObserverView(),onFront:()=>fitObserverView({front:true}),onModeChange:mode=>{if(mode==='free'){rotationGizmo?.cancel();objectEditMode='observe';mount.dataset.objectEditMode=objectEditMode;}releaseInputs();},onChange:()=>{frameCamera();draw();},onError:error=>onUnsupported(error.message)});
  function preventViewerContextMenu(event){if(observerEnabled()&&!playgroundRoot.visible&&mode==='3d')event.preventDefault();}
  renderer?.domElement.addEventListener('contextmenu',preventViewerContextMenu);
  function wheel(event) {
    if(mode!=='3d'||playgroundRoot.visible||observerControls?.isFree())return;
    event.preventDefault();rotationGizmo?.cancel();cancelPortFocus();clearHover();
    if(observerEnabled()){const unit=event.deltaMode===1?16:event.deltaMode===2?mount.clientHeight||450:1;observer.dolly(Math.exp(Math.max(-1,Math.min(1,event.deltaY*unit*.0015))));frameCamera();draw();}
    else{zoom=Math.max(.4,Math.min(3,zoom+event.deltaY*.001));resize();}
  }
  mount.addEventListener('wheel', wheel, {passive: false});
  function getRenderedMode(){
    if(disposed||playgroundRoot.visible)return null;
    const canvas=mode==='3d'?renderer?.domElement:display;
    if(!canvas||canvas.hidden||!canvas.clientWidth||!canvas.clientHeight||!canvas.getClientRects().length)return null;
    if(mode==='3d'&&(!['ready','illustrative'].includes(mount.dataset.modelStatus)||renderer.getContext().isContextLost()))return null;
    return mode;
  }
  function renderViewport(){
    if(playgroundRoot.visible)withPlaygroundLighting(camera,()=>renderer.render(scene,camera));
    else renderModelDraft(()=>renderer.render(scene,camera));
    if(observerScalePending)updateScaleRuler();
    scaleRuler.render(renderer);
  }
  // Copy synchronously after drawing. The normal WebGL buffer is transient.
  function captureViewport(){
    if(!renderer||disposed||mode!=='3d'||renderer.getContext().isContextLost())return null;
    if(!playgroundRoot.visible&&getRenderedMode()!=='3d')return null;
    renderViewport();
    return renderer.domElement;
  }
  function captureDeviceCanvas(){
    return playgroundRoot.visible?null:captureViewport();
  }
  function getManualVisual({parts={},controllers={}}={}){
    if(!renderer||mount.dataset.modelStatus!=='ready')return null;
    const root=importedMeshRoot.children.length?vehicleRoot:group,hidden=[];
    for(const object of [playgroundRoot,deviceGround.root,selectionOutline]){hidden.push([object,object.visible]);object.visible=false;}
    scene.traverse(object=>{if(object.visible&&(object.userData.framingIgnore||object.userData.pickIgnore)){hidden.push([object,true]);object.visible=false;}});
    try{
      root.updateWorldMatrix(true,true);
      const eye=camera.clone();eye.clearViewOffset();eye.up.set(0,1,0);eye.fov=32;frameAssembly(eye,root,{fill:.84});
      renderer.render(scene,eye);
      const partId=object=>{
        const selected=object.userData.modelSelection;
        if(selected){const key=`${selected.modelId}/${selected.nodeId||selected.partId||''}`;if(Object.hasOwn(parts,key))return key;}
        const id=object.userData.projectController?.controllerId;
        return id&&Object.hasOwn(controllers,id)?`controller/${id}`:null;
      };
      const snapshot=createManualVisualSnapshot({root,renderer,scene,camera:eye,unit:'mm',compact:true,getPartId:partId,
        getLabel:object=>{const id=partId(object);return id?.startsWith('controller/')?controllers[id.slice(11)]:parts[id];}});
      // Playground magnification is a presentation choice, not a CAD dimension.
      if(snapshot.scene?.object?.matrix&&vehicleRoot.scale.x!==1&&root===vehicleRoot){
        for(const index of [0,1,2,4,5,6,8,9,10])snapshot.scene.object.matrix[index]/=vehicleRoot.scale.x;
      }
      return snapshot;
    }finally{
      for(const [object,visible]of hidden.reverse())object.visible=visible;
      draw();
    }
  }
  function getRenderStats() {
    if (!renderer) return null;
    const {calls,triangles,lines,points}=renderer.info.render;
    return {calls,triangles,lines,points,...renderer.info.memory,vehicleRepresentation:vehicleSceneLod.representation,observerClarity,deviceGround:deviceGround.getState(),optics:playground?.opticsStatus??null};
  }
  return {getManualVisual,getRenderedMode,captureDeviceCanvas,captureViewport,bindCourseControls,refreshOverlayLayout:draw,setObjectEditMode,getObjectEditMode:()=>objectEditMode,setEditorStage,setModelEditor,selectObject,getSelectedObject:()=>selectedObject?structuredClone(selectedObject):null,selectProjectController,getObserverView,setObserverView,fitObserverView,zoomObserverCamera:factor=>observerEnabled()&&!playgroundRoot.visible&&observer.dolly(factor),setObserverFov:value=>observerEnabled()&&!playgroundRoot.visible&&observer.setFov(value),getObjectTransform:()=>{const root=selectedObjectRoot();return root?{selection:structuredClone(selectedObject),position:root.position.toArray(),quaternion:root.quaternion.toArray(),scale:root.scale.toArray()}:null;},stickers,getRenderStats,getPageView,setPageView,setProduct, setPlayground, setPlaygroundView, translatePlaygroundView, capturePlayground, getPlaygroundPresentation, setPlaygroundPresentation, getPlaygroundViewPose, startPlaygroundFlight, stopPlaygroundFlight, chooseCameraPoint, cancelCameraPoint, movePlaygroundCamera, zoomPlaygroundCamera, setProjectModelLayer, setImportedMeshPreview, refreshProjectModels, setAccessories, setAssemblyPresentation, setAssemblyPoses,setAssemblyRotations,getAssemblyRotations:()=>structuredClone(assemblyRotations), getAssemblyPoses:clonePoses, selectAssemblyPort, getAssemblyPreview:()=>assemblyPreview.getState(), getScaleRuler:()=>scaleRuler.getState(),getDeviceGround:()=>deviceGround.getState(),getRotationGizmo:()=>rotationGizmo?.getState()??null, setMode, resetView, resize, updateFrame, updateLeds, updateServos, updateMotors, setMotorsRunning, updateFlight, updateAccessoryOutputs, updateAccessoryPositions, clearDisplay, releaseInputs, setAppearance, getAppearance, setOrientation, getOrientation, setOrientationEnabled, setInspection, setInspectionProgress, getInspection, getFocusTargets: () => modelFocus.getTargets(), focusTarget, get previewOnly() { return previewOnly; }, get importedMeshPreview() { return importedMeshPreview; }, get mode() { return mode; }, get hasShell() { return shellMeshes.length > 0 || !!parts.shell; },
    dispose() { courseMarkers.clear();rotationGizmo?.cancel({hide:true});disposed = true;modelSelectionStop?.();observerControls?.dispose();observer.dispose();selectionOutline.geometry.dispose();selectionOutline.material.dispose();rotationGizmo?.dispose(); playgroundNavigator?.dispose();playgroundOrbit?.dispose();vehicleSceneLod.dispose();pendingCameraPick?.finish(null);if(renderer)releasePlaygroundTargets(renderer);stickers.dispose(); releaseInputs(); resizeObserver.disconnect(); window.removeEventListener('blur', releaseInputs); mount.removeEventListener('wheel', wheel);mount.removeEventListener('keydown',cancelSceneEdit);renderer?.domElement.removeEventListener('contextmenu',preventViewerContextMenu); clearGroup();assemblyPreview.dispose();scaleRuler.dispose();deviceGround.dispose(); texture.dispose(); renderer?.dispose(); mount.replaceChildren(); },
  };
}

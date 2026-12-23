import * as THREE from '../../vendor/three.module.min.js';
import {PLAYGROUND_CAMERAS} from './presets.js';
import {resolveSensorPose,scanPlaygroundLidar} from './sensors.js';
import {scaleVehicleSensor} from './vehicle-scale.js';
import {groundFogFactor,venueObserverHome} from './road-overview.js';

const failure=(code,message)=>Object.assign(new Error(message),{code});
export const playgroundCameraRole=id=>['overview','course','free'].includes(id)?'observer':'sensor';
const orientation = pose=>{
  const [pitch,yaw,roll]=pose.rotationDeg.map(THREE.MathUtils.degToRad);
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,yaw,roll,'YXZ')).toArray();
};

export function createPlaygroundCameras({document,sceneView,state,vehiclePose,runtimes,onError}) {
  const win=document.defaultView,streams=new Set(),images=new Map();
  let disposed=false;
  function settings({cameraId='overview',width=640,height=360}={}) {
    const custom=state.config?.sensors.find(sensor=>sensor.type==='camera'&&sensor.id===cameraId);
    if ((!PLAYGROUND_CAMERAS.includes(cameraId) && cameraId!=='free' && !custom) ||
        ![width,height].every(n=>Number.isSafeInteger(n)&&n>=32&&n<=1280) || width*height>921_600) {
      throw failure('INVALID_CAMERA','Select a configured camera and a bounded frame size.');
    }
    return {cameraId,width,height,cameraRole:playgroundCameraRole(cameraId)};
  }
  function view(value) {
    if (!state.layer || disposed) throw failure('NO_PLAYGROUND','Choose a playground before using a camera.');
    const custom=state.config.sensors.find(sensor=>sensor.type==='camera'&&sensor.id===value.cameraId);
    if (custom) {
      const pose=resolveSensorPose(scaleVehicleSensor(custom,state.config.vehicleScale),vehiclePose(custom.mount));
      if (!pose) throw failure('SENSOR_MOUNT_UNAVAILABLE','The camera mount is not available.');
      return {...value,pose,fovDeg:custom.fovDeg};
    }
    if (value.cameraId==='free') {
      const pose=sceneView.getPlaygroundViewPose();
      if (!pose) throw failure('SENSOR_MOUNT_UNAVAILABLE','Open the scene view before capturing from it.');
      return {...value,pose:{positionM:pose.positionM,rotation:orientation(pose)},fovDeg:sceneView.getPlaygroundPresentation?.().observerFovDeg??55};
    }
    return {...value,body:state.body};
  }
  function canvasFor({width,height}) {
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const context=canvas.getContext('2d',{alpha:false});
    if (!context) throw failure('CAMERA_UNAVAILABLE','Could not initialize the camera output.');
    return {canvas,context};
  }
  function draw(context,options) {
    const capture=view(options);
    const pixels=sceneView.capturePlayground(capture);
    context.putImageData(new ImageData(pixels,options.width,options.height),0,0);
    const clarity=sceneView.getPlaygroundPresentation?.().observerClarity!==false;
    const ground=state.config.id==='ground';
    const home=capture.cameraId==='overview'&&state.layer.preset?.bounds
      ?venueObserverHome(state.layer.preset.bounds,options.width/options.height,49):null;
    const fovDeg=home?.fovDeg??capture.fovDeg??49;
    const altitude=home?.eyeM[1]??capture.pose?.positionM[1];
    return {id:options.cameraId,simTimeS:state.simTimeS,wallTimeMs:Date.now(),
      playgroundId:state.config.id,scenarioId:state.config.scenarioId??null,
      framing:options.cameraId==='overview'?'entire-venue':options.cameraId==='course'
        ?state.config.scenarioId?'active-test-area':'fixed-observer':options.cameraId==='free'?'current-view':'sensor',
      cameraRole:capture.cameraRole,observerClarity:ground
        ?groundFogFactor(capture.cameraRole,clarity,altitude,state.config.parameters.visibilityM)<1
        :capture.cameraRole==='observer'&&state.config.id==='water'&&clarity,
      positionM:capture.pose?.positionM ?? null,rotation:capture.pose?.rotation ?? null,
      fovDeg};
  }
  async function ready() {
    const layer=state.layer;
    if (!layer || disposed) throw failure('NO_PLAYGROUND','Choose a playground before using a camera.');
    await layer.ready;
    if (disposed || state.layer!==layer) throw failure('STALE_CONTEXT','The playground changed while preparing its cameras.');
    return layer;
  }
  async function encode({canvas,metadata,options,key}) {
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.83));
    if (!blob) throw failure('CAMERA_UNAVAILABLE','The camera could not encode a JPEG.');
    if (key!==state.key || disposed) throw failure('STALE_CONTEXT','The playground changed before the photo was encoded.');
    const frameId='playground-'+crypto.randomUUID();
    images.set(frameId,canvas.toDataURL('image/jpeg',.83));
    while (images.size>12) images.delete(images.keys().next().value);
    return {...metadata,frameId,width:options.width,height:options.height,mime:'image/jpeg',blob};
  }
  async function captureRig({cameraIds,width,height}={}) {
    if (!Array.isArray(cameraIds) || cameraIds.length<1 || cameraIds.length>3 || new Set(cameraIds).size!==cameraIds.length) {
      throw failure('INVALID_CAMERA','Choose one to three distinct cameras.');
    }
    await ready();
    const key=state.key,wallTimeMs=Date.now(),simTimeS=state.simTimeS;
    const shots=cameraIds.map(cameraId=>{
      const options=settings({cameraId,width,height});
      const {canvas,context}=canvasFor(options);
      const metadata={...draw(context,options),wallTimeMs,simTimeS};
      return {canvas,metadata,options,key};
    });
    return {simTimeS,wallTimeMs,frames:await Promise.all(shots.map(encode))};
  }
  async function capture(options={}) {
    const {cameraId,width,height}=settings(options);
    return (await captureRig({cameraIds:[cameraId],width,height})).frames[0];
  }
  function stream(options={}) {
    const dimensions=settings(options),fps=options.fps ?? 10;
    if (!Number.isFinite(fps) || fps<1 || fps>20) throw failure('INVALID_CAMERA','Camera frame rate must be 1–20 FPS.');
    if (streams.size>=3) throw failure('CAMERA_BUSY','Close another playground stream first.');
    const {canvas,context}=canvasFor(dimensions);
    if (!canvas.captureStream) throw failure('CAMERA_UNAVAILABLE','This browser cannot create a camera video stream.');
    const mediaStream=canvas.captureStream(fps);
    let timer=null,closed=false;
    const tick=()=>{
      try {draw(context,dimensions);}
      catch (error) {session.close();onError(error);}
    };
    const session={mediaStream,close(){
      if(closed)return;
      closed=true;win.clearInterval(timer);
      for(const track of mediaStream.getTracks()) track.stop();
      streams.delete(session);
    }};
    streams.add(session);
    void ready().then(()=>{
      if(closed)return;
      tick();
      if(!closed)timer=win.setInterval(tick,1000/fps);
    }).catch(error=>{if(!closed){session.close();onError(error);}});
    return session;
  }
  async function injectCamera({controllerId,cameraId='vehicle'}={}) {
    const runtime=runtimes.get(controllerId),caps=await runtime.capabilities();
    if (!caps.camera?.hostPicture) throw failure('CAMERA_UNSUPPORTED','This controller does not accept camera pictures.');
    await ready();
    const width=320,height=240;
    const rgba=sceneView.capturePlayground({...view(settings({cameraId,width,height})),cameraRole:'sensor'});
    const header=new TextEncoder().encode('P6\n'+width+' '+height+'\n255\n');
    const picture=new Uint8Array(header.length+width*height*3);
    picture.set(header);
    for(let i=0,j=header.length;i<rgba.length;i+=4,j+=3) {
      picture[j]=rgba[i];picture[j+1]=rgba[i+1];picture[j+2]=rgba[i+2];
    }
    return runtime.setCameraPicture({bytes:picture});
  }
  function scan(id) {
    const sensor=state.config?.sensors.find(item=>item.type==='lidar'&&item.id===id);
    if (!sensor || !state.layer) throw failure('LIDAR_UNAVAILABLE','Choose a LiDAR sensor in the active playground.');
    const pose=resolveSensorPose(scaleVehicleSensor(sensor,state.config.vehicleScale),vehiclePose(sensor.mount));
    if (!pose) throw failure('SENSOR_MOUNT_UNAVAILABLE','The LiDAR mount is not available.');
    return {id,simTimeS:state.simTimeS,positionM:pose.positionM,rotation:pose.rotation,source:'scene-contact-proxies',
      ...scanPlaygroundLidar({objects:state.layer.contactObjects},sensor,pose)};
  }
  function reset() {
    for(const stream of streams) stream.close();
    images.clear();
  }
  return {capture,captureRig,stream,injectCamera,scan,reset,image:frameId=>images.get(frameId)??null,
    dispose(){disposed=true;reset();}};
}

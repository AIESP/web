import * as THREE from '../../vendor/three.module.min.js';
import {createPlaygroundScene} from './scene.js';
import {PLAYGROUND_CAMERAS,PLAYGROUND_FIELDS,PLAYGROUND_IDS,normalizePlayground,playgroundPreset,playgroundWind,waterSample} from './presets.js';

const problem=(code,message)=>Object.assign(new Error(message),{code});
const dimensions = ({cameraId='overview',width=640,height=360}={})=>{
  if (!PLAYGROUND_CAMERAS.includes(cameraId) || ![width,height].every(n=>Number.isSafeInteger(n)&&n>=32&&n<=1280) ||
      width*height>921_600) throw problem('INVALID_CAMERA','Select a camera and a bounded frame size.');
  return {cameraId,width,height};
};

export function mountPlayground({workbench,services,api,sceneView,create,button,tr,onError}) {
  const {controller} = services.project;
  const container=workbench.mounts.resources.playground;
  const win=container.ownerDocument.defaultView;
  const fields=create('form',null,'v3-playground-settings');
  const presetSelect=create('select');
  const presetLabel=create('label',null,'v3-field');
  presetLabel.append(create('span',tr('预设场地','Playground preset')),presetSelect);
  presetSelect.append(new Option(tr('无场地','No playground'),'none'));
  for (const id of PLAYGROUND_IDS) presetSelect.append(new Option(tr(...playgroundPreset(id).name),id));
  const description=create('p',null,'v3-muted'),status=create('output',null,'v3-muted');
  status.setAttribute('role','status');
  const controls=create('div',null,'v3-playground-commands');
  const ownState={config:null,projectId:null,key:null,layer:null,overview:true,body:null,simTimeS:null,receipts:[]};
  const streams=new Set(),frames=new Map();
  let applySequence=0,disposed=false,previewStream=null,previewImage=null;
  const camera=create('select');
  const cameraLabel=create('label',null,'v3-field');
  cameraLabel.append(create('span',tr('相机','Camera')),camera);
  for (const [id,zh,en] of [['overview','场地全景','Overview'],['vehicle','载具视角','Onboard'],['course','赛道观察','Course view']]) {
    camera.append(new Option(tr(zh,en),id));
  }
  const image=create('img');
  image.alt=tr('仿真相机照片','Simulation camera still');image.hidden=true;
  const video=create('video');
  video.autoplay=true;video.muted=true;video.playsInline=true;video.controls=true;video.hidden=true;
  const snapshot=button(tr('拍照','Take photo'),async()=>{
    const shot=await capture({cameraId:camera.value});
    closePreview();
    previewImage=URL.createObjectURL(shot.blob);
    image.src=previewImage;image.hidden=false;
  });
  const play=button(tr('预览视频','Preview video'),()=>{
    if (previewStream) {closePreview();return;}
    closePreview();
    previewStream=stream({cameraId:camera.value,width:480,height:270,fps:8});
    video.srcObject=previewStream.mediaStream;video.hidden=false;
    play.textContent=tr('关闭视频','Close video');
    void video.play().catch(onError);
  });
  const overview=button(tr('场地全景','Show course'),async()=>{
    ownState.overview=true;
    await workbench.setSpace('simulate');
    workbench.openPanel('device');workbench.showWorkspace();display();
  });
  const device=button(tr('查看载具','Show vehicle'),async()=>{
    ownState.overview=false;
    await workbench.setSpace('simulate');
    workbench.openPanel('device');workbench.showWorkspace();display();
  },'v3-button v3-quiet');
  controls.append(overview,device);
  const cameraBox=create('section',null,'v3-playground-camera');
  const cameraActions=create('div',null,'v3-playground-commands');
  cameraActions.append(snapshot,play);
  cameraBox.append(cameraLabel,cameraActions,video,image);
  container.append(presetLabel,description,controls,fields,status,cameraBox);

  function closePreview() {
    previewStream?.close();previewStream=null;
    video.srcObject=null;video.hidden=true;
    play.textContent=tr('预览视频','Preview video');
    if (previewImage) URL.revokeObjectURL(previewImage);
    previewImage=null;image.removeAttribute('src');image.hidden=true;
  }
  function display() {
    const visible=!!ownState.layer && workbench.space==='simulate';
    sceneView.setPlayground(ownState.layer,{visible,overview:ownState.overview});
  }
  function renderFields() {
    const {config,layer}=ownState;
    const show=!!config;
    controls.hidden=fields.hidden=cameraBox.hidden=status.hidden=!show;
    presetSelect.value=config?.id ?? 'none';
    description.textContent=layer ? layer.preset.features.map(item=>tr(...item)).join(' · ') : '';
    fields.replaceChildren();
    if (!config) return;
    for (const [name,value] of Object.entries(config.parameters)) {
      const {title,min,max}=PLAYGROUND_FIELDS[name];
      const label=create('label',null,'v3-field'),input=create('input');
      input.type='number';input.name=name;input.min=min;input.max=max;input.step='any';input.value=value;input.required=true;
      label.append(create('span',tr(...title)),input);
      fields.append(label);
    }
    const apply=create('button',tr('应用环境','Apply environment'),'v3-button');
    apply.type='submit';
    fields.append(apply);
  }
  function displayReceipt() {
    if (!ownState.config) return;
    const physics=ownState.receipts.find(item=>item.source==='rigid-body-course'||item.source==='stampfly-bounded-obstacles');
    const failure=ownState.receipts.find(item=>item.error);
    if (failure) status.textContent=failure.error;
    else if (physics) status.textContent=tr('场地已接入载具物理。','Course connected to vehicle physics.');
    else if (ownState.receipts.some(item=>item.source==='waiting-for-firmware')) status.textContent=tr('装载固件后接入物理。','Load firmware to connect physics.');
    else status.textContent=tr('可预览场地与相机。选用支持物理的载具后可运行测试。','Course and cameras are ready. Select a vehicle with physics to run tests.');
  }
  async function syncRuntimes() {
    const sequence=++applySequence;
    const {config}=ownState;
    const ids=controller.get().controllers?.targets.map(item=>item.id) ?? ['primary'];
    const results=await Promise.all(ids.map(async controllerId=>{
      try {return {controllerId,...await services.runtimes.get(controllerId).setPlayground(config)};}
      catch (error) {return {controllerId,error:error.message};}
    }));
    if (disposed || sequence!==applySequence) return;
    ownState.receipts=results;
    displayReceipt();
  }
  function syncProject() {
    const value=controller.get(),config=normalizePlayground(value.workspace.playground);
    const key=JSON.stringify([value.projectId,config]);
    if (key===ownState.key) return;
    const reset=ownState.projectId!==value.projectId || ownState.config?.id!==config?.id;
    if (reset) {
      closePreview();for (const session of streams) session.close();
      frames.clear();ownState.overview=true;ownState.body=null;ownState.simTimeS=null;
      ownState.layer?.dispose();
      ownState.layer=config ? createPlaygroundScene(config) : null;
    } else if (config) ownState.layer.update(config.parameters);
    ownState.key=key;ownState.config=config;ownState.projectId=value.projectId;
    renderFields();display();
    void syncRuntimes();
  }
  function ingestSystem(system,controllerId) {
    if (!ownState.config || system?.plant?.playground?.id!==ownState.config.id) return;
    const index=ownState.receipts.findIndex(value=>value.controllerId===controllerId);
    const receipt={controllerId,...system.plant.playground};
    if (index<0) ownState.receipts.push(receipt);
    else ownState.receipts[index]=receipt;
    if (controllerId!==services.system.targetId()) return;
    const bodies=system.plant.bodies;
    const specification=controller.getTarget(controllerId).system?.plant?.bodies ?? [];
    const bodyId=specification.find(body=>body.id==='chassis'&&body.kind==='dynamic')?.id ??
      specification.find(body=>body.kind==='dynamic')?.id;
    ownState.body=bodies.find(body=>body.id===bodyId) ?? null;
    ownState.simTimeS=system.plant.simTimeS;
  }
  function ingestFlight(flight) {
    if (!ownState.config || !flight?.enabled || ownState.config.id!=='air') return;
    const [north,east,down]=flight.positionM;
    // FRD unit axes to the canonical Y-up camera basis.
    const basis=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(
      0,1,0,0, 0,0,-1,0, -1,0,0,0, 0,0,0,1,
    ));
    const rotation=basis.clone().multiply(new THREE.Quaternion(...flight.quaternionXyzw)).multiply(basis.invert());
    ownState.body={kind:'flight',positionM:[east,-down,-north],rotation:rotation.toArray()};
    ownState.simTimeS=flight.guestTime;
  }
  function observe(positionM) {
    const {config,body,simTimeS,receipts}=ownState;
    if (!config) return {active:null,physics:[]};
    const position=positionM ?? body?.positionM;
    const {parameters}=config;
    return {active:structuredClone(config),physics:structuredClone(receipts),simTimeS,
      ...(body?{vehicle:{positionM:[...body.positionM],rotation:[...body.rotation]}}:{}),
      cameras:PLAYGROUND_CAMERAS.map(id=>({id,source:id==='vehicle'?(body?'vehicle-pose':'starting-point'):'fixed'})),
      environment:{...parameters,windMps:playgroundWind(parameters),
        ...(config.id==='water'&&position?{water:waterSample(parameters,position)}:{})},
    };
  }
  function drawFrame(target,settings) {
    if (!ownState.config || disposed) throw problem('NO_PLAYGROUND','Choose a playground before using its camera.');
    const pixels=sceneView.capturePlayground({...settings,body:ownState.body});
    target.putImageData(new ImageData(pixels,settings.width,settings.height),0,0);
    return {id:settings.cameraId,simTimeS:ownState.simTimeS,wallTimeMs:Date.now()};
  }
  function makeCameraCanvas(settings) {
    const canvas=create('canvas');
    canvas.width=settings.width;canvas.height=settings.height;
    const context=canvas.getContext('2d',{alpha:false});
    if (!context) throw problem('CAMERA_UNAVAILABLE','Could not initialize the playground camera output.');
    return {canvas,context};
  }
  async function capture(options={}) {
    const settings=dimensions(options),key=ownState.key;
    const {canvas,context}=makeCameraCanvas(settings);
    const metadata=drawFrame(context,settings);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.83));
    if (!blob) throw problem('CAMERA_UNAVAILABLE','The camera could not encode a JPEG.');
    if (key!==ownState.key || disposed) throw problem('STALE_CONTEXT','The playground changed before the photo was encoded.');
    const frameId='playground-'+crypto.randomUUID();
    frames.set(frameId,canvas.toDataURL('image/jpeg',.83));
    while (frames.size>8) frames.delete(frames.keys().next().value);
    return {...metadata,frameId,width:settings.width,height:settings.height,mime:'image/jpeg',blob};
  }
  function stream(options={}) {
    const settings=dimensions(options),fps=options.fps ?? 10;
    if (!Number.isFinite(fps) || fps<1 || fps>20) throw problem('INVALID_CAMERA','Camera frame rate must be 1–20 FPS.');
    if (streams.size>=3) throw problem('CAMERA_BUSY','Close another playground stream first.');
    const {canvas,context}=makeCameraCanvas(settings);
    if (!canvas.captureStream) throw problem('CAMERA_UNAVAILABLE','This browser cannot create a canvas video stream.');
    drawFrame(context,settings);
    const mediaStream=canvas.captureStream(fps);
    const timer=win.setInterval(()=>{
      try {drawFrame(context,settings);}
      catch (error) {session.close();onError(error);}
    },1000/fps);
    const session={mediaStream,close(){
      win.clearInterval(timer);
      for (const track of mediaStream.getTracks()) track.stop();
      streams.delete(session);
    }};
    streams.add(session);
    return session;
  }
  async function injectCamera({controllerId,cameraId='vehicle'}={}) {
    const runtime=services.runtimes.get(controllerId);
    const caps=await runtime.capabilities();
    if (!caps.camera?.hostPicture) throw problem('CAMERA_UNSUPPORTED','This controller does not accept camera pictures.');
    const width=320,height=240;
    const rgba=sceneView.capturePlayground({cameraId:dimensions({cameraId,width,height}).cameraId,width,height,body:ownState.body});
    const header=new TextEncoder().encode('P6\n'+width+' '+height+'\n255\n');
    const picture=new Uint8Array(header.length+width*height*3);
    picture.set(header);
    for(let i=0,j=header.length;i<rgba.length;i+=4,j+=3) {
      picture[j]=rgba[i];picture[j+1]=rgba[i+1];picture[j+2]=rgba[i+2];
    }
    return runtime.setCameraPicture({bytes:picture});
  }
  presetSelect.addEventListener('change',()=>{
    const id=presetSelect.value;
    void services.execute('playground_configure',{id}).then(async()=>{
      if (id!=='none') {
        await workbench.setSpace('simulate');
        workbench.openPanel('device');
      }
    }).catch(error=>{presetSelect.value=ownState.config?.id ?? 'none';onError(error);});
  });
  fields.addEventListener('submit',event=>{
    event.preventDefault();
    if (!ownState.config) return;
    const parameters=Object.fromEntries([...new FormData(fields)].map(([key,value])=>[key,Number(value)]));
    void services.execute('playground_configure',{id:ownState.config.id,parameters}).catch(onError);
  });
  const offProject=controller.subscribe(syncProject);
  const offRuntimes=services.subscribe(event=>{
    if (event.type==='workspace') display();
    else if (ownState.config && (['controllers-changed','project-open'].includes(event.type) ||
      (event.type==='controller-state' && ['configured','ready'].includes(event.state.status)))) void syncRuntimes();
    else if (event.type==='controller-system') ingestSystem(event.system,event.controllerId);
  });
  const offPrimary=api.subscribe(event=>{
    if (event.type==='flight') ingestFlight(event.flight);
    else if (event.type==='product-system') ingestSystem(event.system,'primary');
    else if (event.type==='state' && ownState.config && ['configured','ready'].includes(event.state.status)) void syncRuntimes();
  });
  syncProject();
  return {
    observe,capture,stream,injectCamera,image:frameId=>frames.get(frameId) ?? null,
    dispose(){
      disposed=true;applySequence++;
      offProject();offRuntimes();offPrimary();
      closePreview();for (const session of streams) session.close();
      frames.clear();ownState.layer?.dispose();sceneView.setPlayground(null);
    },
  };
}

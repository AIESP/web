import * as THREE from '../../vendor/three.module.min.js';
import {playgroundPreset} from './presets.js';
import {createPlaygroundAssets} from './render-assets.js';
import {createPlaygroundLightRig} from './light-rig.js';
import {createGroundTraffic} from './ground-traffic.js';
import {fitCourseView} from './vehicle-scale.js';
import {resolveCourseScenario} from './scenario-catalog.js';
import {createGroundTrafficView} from './traffic-view.js';
import {sampleCourseObject,sampleCourseObjects} from './object-motion.js';
import {createCourseShadowMaterials} from './shadow-materials.js';
import {createPlanarOptics} from './planar-optics.js';

const toMm = ([x,y,z])=>new THREE.Vector3(x*1000,y*1000,z*1000);
const looks={
  ground:()=>import('./looks/ground.js'),
  air:()=>import('./looks/air.js'),
  water:()=>import('./looks/water.js'),
};

export function createPlaygroundScene(config,{onChange=()=>{}}={}) {
  const preset = playgroundPreset(config.id);
  const group = new THREE.Group();
  group.name = 'playground:'+preset.id;
  const moving = [];
  const meshes=new Map();
  const geometries=new Map();
  const shadows=createCourseShadowMaterials();
  const trafficView=preset.id==='ground'?createGroundTrafficView(group):null;
  let scenarioId=null,scenarioView=null;
  for (const item of preset.objects) {
    let material;
    const key=JSON.stringify([item.shape,item.cone,item.rock,item.sizeM,item.radiusM,item.heightM]);
    let geometry=geometries.get(key);
    if (!geometry) {
      if (item.cone) geometry = new THREE.ConeGeometry(item.radiusM,item.heightM,14);
      else if (item.rock) {
        geometry = new THREE.DodecahedronGeometry(.56);
        geometry.scale(...item.sizeM);
      } else if (item.shape==='cylinder') geometry = new THREE.CylinderGeometry(item.radiusM,item.radiusM,item.heightM,24);
      else geometry = new THREE.BoxGeometry(...item.sizeM);
      geometry.userData.playgroundSharedGeometry=true;
      geometries.set(key,geometry);
    }
    if (item.optical==='glass') {
      material = new THREE.MeshPhysicalMaterial({color:item.color,roughness:.12,transparent:true,opacity:.24,depthWrite:false});
    } else {
      material = new THREE.MeshStandardMaterial({color:item.color,
        ...(item.optical==='mirror'?{metalness:.68,roughness:.16}:{}),
      });
    }
    const mesh = new THREE.Mesh(geometry,material);
    mesh.name = item.id;
    mesh.position.fromArray(item.positionM);
    mesh.rotation.fromArray(item.rotationRad ?? [0,0,0]);
    mesh.raycast = ()=>{};
    mesh.userData.pickIgnore = true;
    mesh.userData.playgroundMoving=!!(item.motion||item.floating);
    mesh.userData.playgroundOptical=!!item.optical;
    mesh.receiveShadow=item.solid;
    mesh.castShadow=item.solid && !item.optical && item.role!=='road-surface' &&
      !['test-pad','factory-yard','basin-floor','harbor-floor'].includes(item.id);
    shadows.apply(mesh);
    group.add(mesh);
    meshes.set(item.id,mesh);
    if (item.motion||item.floating) moving.push({item,mesh});
  }
  const atmosphere = new THREE.Color(preset.sky);
  const fog = new THREE.FogExp2(atmosphere,0);
  let water, smoke = null;
  if (preset.id==='water') {
    water = new THREE.Mesh(new THREE.PlaneGeometry(7,10.2),
      new THREE.MeshPhysicalMaterial({color:'#52aab5',transparent:true,opacity:.30,depthWrite:false,
        side:THREE.DoubleSide,roughness:.26,metalness:.08}));
    water.name = 'water-surface';
    water.position.z = -3.4;
    water.rotation.x = -Math.PI/2;
    water.raycast = ()=>{};
    group.add(water);
    meshes.set(water.name,water);
  }
  if (preset.id==='air') {
    smoke = new THREE.Group();
    smoke.name = 'chimney-smoke';
    smoke.position.set(-2.9,2.75,-5.55);
    const material = new THREE.MeshBasicMaterial({color:'#d7ddd6',transparent:true,opacity:.12,depthWrite:false});
    for (let i=0;i<6;i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(.14+i*.048,14,10),material);
      puff.position.set(i*.15,i*.13,0);
      puff.scale.set(1.3,.77,.85);
      puff.raycast = ()=>{};
      smoke.add(puff);
    }
    group.add(smoke);
  }
  // Everything in this group uses metres. The product viewer uses millimetres.
  group.traverse(item=>{if(item.isMesh)item.userData.framingIgnore=true;});
  group.scale.setScalar(1000);
  const bounds=preset.bounds;
  const extentM=bounds?Math.max(...bounds.maxM.map((value,axis)=>value-bounds.minM[axis])):13;
  const centerM=bounds?bounds.maxM.map((value,axis)=>(value+bounds.minM[axis])/2):[0,0,-3.2];
  const lights=createPlaygroundLightRig(group,{extentM,centerM});
  const controller=new AbortController();
  const {signal}=controller;
  const assets=createPlaygroundAssets(group,signal);
  let parameters,decoration=null,optics=null,assetStatus='loading',assetError=null,timeS=0,vehicleScale=1;
  function updateObjectPoses() {
    for (const {item,mesh} of moving) {
      const pose=sampleCourseObject(item,timeS,parameters);
      mesh.position.fromArray(pose.positionM);
      mesh.rotation.fromArray(pose.rotationRad??[0,0,0]);
    }
  }
  function update(next) {
    parameters = next.parameters;
    vehicleScale=next.vehicleScale ?? 1;
    if (scenarioId!==next.scenarioId) {
      scenarioId=next.scenarioId;
      const scenario=scenarioId ? resolveCourseScenario(scenarioId,preset) : null;
      scenarioView=scenario?.view ?? null;
      const traffic=preset.id==='ground'&&scenario ? createGroundTraffic({network:preset,scenario,timeS}) : null;
      trafficView?.update(traffic?.snapshot()??null);
    }
    lights.set(next.lights);
    const {visibilityM,waterLevelM,windDirectionDeg,windSpeedMps} = parameters;
    fog.density = visibilityM ? 1/(visibilityM*2400) : 0;
    if (water) {
      water.position.y = waterLevelM;
    }
    updateObjectPoses();
    if (smoke) {
      smoke.rotation.y = -(windDirectionDeg+90)*Math.PI/180;
      smoke.scale.x = .65+Math.min(5,windSpeedMps)*.28;
      smoke.visible = visibilityM < 35;
    }
  }
  update(config);
  const layer={
    group,preset,atmosphere,fog,
    get vehicleScale(){return vehicleScale;},
    get scenarioView(){return scenarioView;},
    get parameters(){return parameters;},
    get environment(){return decoration?.environment ?? null;},
    get opticsStatus(){return optics?.status??null;},
    get hasShadows(){return lights.hasShadows;},
    get assetStatus(){return assetStatus;},
    get assetError(){return assetError;},
    get traffic(){return trafficView?.snapshot ?? null;},
    get movingTargets(){return moving.map(({item})=>sampleCourseObject(item,timeS,parameters));},
    get contactObjects(){return [...sampleCourseObjects(preset.objects,timeS,parameters),...(trafficView?.snapshot?.actors??[])];},
    setTraffic(sample){trafficView?.update(sample??null);},
    setTime(value){timeS=Number.isFinite(value)?value:0;updateObjectPoses();},
    frame(cameraM,{cameraRole='sensor',observerClarity=true}={}){
      decoration?.update?.({parameters,timeS,cameraM,sunDirection:lights.sunDirection,cameraRole,observerClarity});
    },
    renderOptics(options){return optics?optics.render(options):options.draw();},
    update,
    dispose() {
      controller.abort();
      optics?.dispose();
      trafficView?.dispose();
      decoration?.dispose?.();
      lights.dispose();
      shadows.dispose();
      assets.dispose();
      group.removeFromParent();
    },
  };
  layer.ready=looks[preset.id]().then(async ({decorate})=>{
    signal.throwIfAborted();
    const result=await decorate({THREE,root:group,meshes,preset,...assets,signal,parameters,
      invalidate:()=>{if (!signal.aborted) onChange(layer);}});
    if (signal.aborted) {result?.dispose?.();assets.dispose();return false;}
    decoration=result ?? null;
    for (const panorama of [decoration?.environment?.equirectangular,decoration?.environment?.background]) {
      if (panorama) panorama.mapping=THREE.EquirectangularReflectionMapping;
    }
    group.traverse(item=>{
      if (!item.isMesh) return;
      item.userData.framingIgnore=true;
      item.raycast=()=>{};
      shadows.apply(item);
      if (!item.userData.unlit && !item.material?.transparent) {
        item.receiveShadow=true;
        item.castShadow=item.castShadow || !meshes.has(item.name) && !item.userData.noShadow;
      }
    });
    if(preset.id==='air')optics=createPlanarOptics({root:group,meshes,objects:preset.objects});
    assetStatus='ready';onChange(layer);return true;
  }).catch(error=>{
    if (!signal.aborted) {assetStatus='fallback';assetError=error.message;onChange(layer);}
    return false;
  });
  return layer;
}

function viewPose(layer,id,body) {
  if (id==='overview') return layer.preset.camera;
  if (id==='course') {
    if (layer.scenarioView) return layer.scenarioView;
    if (layer.preset.courseCamera) return layer.preset.courseCamera;
    if (layer.preset.id==='water') return {eyeM:[.77,-.48,-2.24],targetM:[.29,-1.03,-5.38]};
    const y = .72;
    return {eyeM:[.79,y,1.24],targetM:[0,layer.preset.id==='air'?.94:y*.65,-4.1]};
  }
  if (id==='vehicle' && body) {
    const pose = new THREE.Quaternion(...body.rotation);
    const anchor = new THREE.Vector3(...body.positionM);
    const offset = v=>new THREE.Vector3(...v).multiplyScalar(layer.vehicleScale).applyQuaternion(pose).add(anchor).toArray();
    const height = body.kind==='flight' ? .035 : .22;
    return {eyeM:offset([0,height,-.16]),targetM:offset([0,height,-1.25])};
  }
  return {eyeM:[0,.25,.25],targetM:[0,.23,-2]};
}

export function setPlaygroundCamera(camera,layer,id,body,{followOrbit=true,pose=null,fovDeg,view=null}={}) {
  const far=layer.preset.bounds ? Math.max(2_500_000,...layer.preset.bounds.maxM
    .map((value,axis)=>(value-layer.preset.bounds.minM[axis])*3000)) : 180_000;
  if (pose) {
    const eye=toMm(pose.positionM), rotation=new THREE.Quaternion(...pose.rotation);
    const parent=layer.group.parent;
    if (parent) {
      parent.updateWorldMatrix(true,false);
      eye.applyMatrix4(parent.matrixWorld);
      rotation.premultiply(parent.getWorldQuaternion(new THREE.Quaternion()));
    }
    camera.position.copy(eye);camera.quaternion.copy(rotation);
    camera.up.set(0,1,0);
    if (fovDeg!==undefined) camera.fov=fovDeg;
    camera.near=5;camera.far=far;
    camera.clearViewOffset();camera.updateProjectionMatrix();camera.updateMatrixWorld();
    return;
  }
  const {eyeM,targetM}=fitCourseView(view??viewPose(layer,id,body),camera.aspect);
  const eye = toMm(eyeM), target = toMm(targetM);
  if (id==='overview' && !view && camera.aspect<1.35) eye.sub(target).multiplyScalar(1.35/camera.aspect).add(target);
  camera.up.set(0,1,0);
  const parent = layer.group.parent;
  if (followOrbit && parent) {
    parent.updateWorldMatrix(true,false);
    eye.applyMatrix4(parent.matrixWorld);
    target.applyMatrix4(parent.matrixWorld);
    camera.up.transformDirection(parent.matrixWorld);
  }
  camera.position.copy(eye);
  camera.lookAt(target);
  camera.near = 5;
  camera.far = far;
  camera.clearViewOffset();
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

const renderTargets=new WeakMap();
export function releasePlaygroundTargets(renderer) {
  for(const {target} of renderTargets.get(renderer)?.values() ?? []) target.dispose();
  renderTargets.delete(renderer);
}
export function renderPlaygroundPixels(renderer,render,{width,height}) {
  let targets=renderTargets.get(renderer);
  if (!targets) {targets=new Map();renderTargets.set(renderer,targets);}
  const key=width+'×'+height;
  let buffers=targets.get(key);
  if (!buffers) {
    const target=new THREE.WebGLRenderTarget(width,height,{depthBuffer:true,stencilBuffer:false});
    target.texture.colorSpace=THREE.SRGBColorSpace;
    buffers={target,pixels:new Uint8Array(width*height*4),corrected:new Uint8ClampedArray(width*height*4)};
  }
  targets.delete(key);targets.set(key,buffers);
  if(targets.size>3) {
    const oldest=targets.keys().next().value;
    targets.get(oldest).target.dispose();targets.delete(oldest);
  }
  const {target,pixels,corrected}=buffers;
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    render();
    renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
    const stride = width*4;
    for(let y=0;y<height;y++) corrected.set(pixels.subarray(y*stride,(y+1)*stride),(height-1-y)*stride);
    return corrected;
  } finally {
    renderer.setRenderTarget(previous);
  }
}

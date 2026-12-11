import * as THREE from '../../vendor/three.module.min.js';
import {playgroundPreset} from './presets.js';

const toMm = ([x,y,z])=>new THREE.Vector3(x*1000,y*1000,z*1000);

export function createPlaygroundScene(config) {
  const preset = playgroundPreset(config.id);
  const group = new THREE.Group();
  group.name = 'playground:'+preset.id;
  const floating = [];
  for (const item of preset.objects) {
    let geometry, material;
    if (item.cone) geometry = new THREE.ConeGeometry(item.radiusM,item.heightM,14);
    else if (item.rock) {
      geometry = new THREE.DodecahedronGeometry(.56);
      geometry.scale(...item.sizeM);
    } else if (item.shape==='cylinder') geometry = new THREE.CylinderGeometry(item.radiusM,item.radiusM,item.heightM,24);
    else geometry = new THREE.BoxGeometry(...item.sizeM);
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
    group.add(mesh);
    if (item.floating) floating.push(mesh);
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
  let parameters;
  function update(next) {
    parameters = next;
    const {visibilityM,waterLevelM,windDirectionDeg,windSpeedMps} = next;
    fog.density = visibilityM ? 1/(visibilityM*2400) : 0;
    if (water) {
      water.position.y = waterLevelM;
      for (const buoy of floating) buoy.position.y = waterLevelM+.022;
    }
    if (smoke) {
      smoke.rotation.y = -(windDirectionDeg+90)*Math.PI/180;
      smoke.scale.x = .65+Math.min(5,windSpeedMps)*.28;
      smoke.visible = visibilityM < 35;
    }
  }
  update(config.parameters);
  return {
    group,preset,atmosphere,fog,
    get parameters(){return parameters;},
    update,
    dispose() {
      group.removeFromParent();
      const materials = new Set();
      group.traverse(item=>{
        item.geometry?.dispose();
        if (item.material) materials.add(item.material);
      });
      for (const material of materials) material.dispose();
    },
  };
}

function viewPose(layer,id,body) {
  if (id==='overview') return layer.preset.camera;
  if (id==='course') {
    const y = layer.preset.id==='water' ? -.52 : .72;
    return {eyeM:[.79,y,1.24],targetM:[0,layer.preset.id==='air'?.94:y*.65,-4.1]};
  }
  if (id==='vehicle' && body) {
    const pose = new THREE.Quaternion(...body.rotation);
    const anchor = new THREE.Vector3(...body.positionM);
    const offset = v=>new THREE.Vector3(...v).applyQuaternion(pose).add(anchor).toArray();
    const height = body.kind==='flight' ? .035 : .22;
    return {eyeM:offset([0,height,-.16]),targetM:offset([0,height,-1.25])};
  }
  return {eyeM:[0,.25,.25],targetM:[0,.23,-2]};
}

export function setPlaygroundCamera(camera,layer,id,body,{followOrbit=true}={}) {
  const {eyeM,targetM} = viewPose(layer,id,body);
  const eye = toMm(eyeM), target = toMm(targetM);
  if (id==='overview' && camera.aspect<1.35) eye.sub(target).multiplyScalar(1.35/camera.aspect).add(target);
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
  camera.near = 12;
  camera.far = 50_000;
  camera.clearViewOffset();
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function renderPlaygroundPixels(renderer,render,{width,height}) {
  const target = new THREE.WebGLRenderTarget(width,height,{depthBuffer:true,stencilBuffer:false});
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const previous = renderer.getRenderTarget();
  const pixels = new Uint8Array(width*height*4);
  try {
    renderer.setRenderTarget(target);
    render();
    renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
    const corrected = new Uint8ClampedArray(pixels.length), stride = width*4;
    for(let y=0;y<height;y++) corrected.set(pixels.subarray(y*stride,(y+1)*stride),(height-1-y)*stride);
    return corrected;
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
  }
}

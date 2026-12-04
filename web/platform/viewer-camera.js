import * as THREE from './vendor/three.module.min.js';
import {visibleRaycastMaterial} from './scene-interaction.js';

export const VIEWER_FRAMING_NEAR=2;

// Clip precision follows the actual rendered assembly, independently of focus
// framing. The construction grid lives outside this root and does not set near.
export function updateAssemblyClipNear(camera, root) {
  root.updateWorldMatrix(true,true);camera.updateMatrixWorld();
  const bounds=new THREE.Box3();
  root.traverseVisible(object=>{
    if(!object.geometry||![].concat(object.material||[]).some(material=>material.visible&&material.opacity>0))return;
    if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();
    const box=object.geometry.boundingBox;if(!box||box.isEmpty())return;
    bounds.union(box.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse,object.matrixWorld)));
  });
  const closest=bounds.isEmpty()?null:-bounds.max.z;
  // Keep half the eye-to-assembly gap as clearance; an eye intersecting its
  // conservative bounds retains the original small near plane. Never move it.
  const near=Math.max(1e-4,Math.min(camera.far/2,closest>0?closest/2:VIEWER_FRAMING_NEAR));
  if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix();}
  return {near,far:camera.far,closest};
}

// Fit the visible assembly in projection, including CAD whose origin is not its
// visual centre. Hidden input helpers and hover contours do not move the camera.
export function frameAssembly(camera, root, {zoom=1, fill=.86, clipRoot=root}={}) {
  root.updateWorldMatrix(true,true);
  const points=[],bounds=new THREE.Box3();
  root.traverseVisible(object=>{
    if(!object.isMesh||!object.geometry||object.userData.pickIgnore||object.userData.framingIgnore)return;
    if(![].concat(object.material||[]).some(material=>material.visible))return;
    object.geometry.computeBoundingBox();const box=object.geometry.boundingBox;if(!box||box.isEmpty())return;
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
      const point=new THREE.Vector3(x,y,z).applyMatrix4(object.matrixWorld);points.push(point);bounds.expandByPoint(point);
    }
  });
  camera.clearViewOffset();
  if(!points.length){camera.position.set(0,0,158);camera.lookAt(0,0,0);camera.near=VIEWER_FRAMING_NEAR;camera.far=3000;camera.updateProjectionMatrix();camera.updateMatrixWorld();return null;}
  const center=bounds.getCenter(new THREE.Vector3()),tan=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
  let distance=20;
  for(const point of points)distance=Math.max(distance,point.z-center.z+Math.max(Math.abs(point.y-center.y)/tan,Math.abs(point.x-center.x)/(tan*camera.aspect))/fill);
  distance=Math.max(bounds.max.z-center.z+VIEWER_FRAMING_NEAR*2,distance*zoom);
  camera.position.set(center.x,center.y,center.z+distance);camera.lookAt(center);
  camera.far=Math.max(3000,distance+bounds.getSize(new THREE.Vector3()).length()+1000);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();updateAssemblyClipNear(camera,clipRoot);
  const projected=new THREE.Box2();for(const point of points){point.project(camera);projected.expandByPoint(new THREE.Vector2(point.x,point.y));}
  const offset=projected.getCenter(new THREE.Vector2());
  // Perspective makes near/far faces unequal. Centre their projected outline,
  // rather than applying a product-specific left/right correction.
  camera.setViewOffset(2*camera.aspect,2,offset.x*camera.aspect,-offset.y,2*camera.aspect,2);
  return {center:offset.toArray(),size:projected.getSize(new THREE.Vector2()).toArray()};
}

const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
  ? new THREE.Vector3(...v)
  : v?.isVector3 && [v.x,v.y,v.z].every(Number.isFinite) ? v.clone() : null;

function viewOrientation(direction,up) {
  const right=new THREE.Vector3().crossVectors(up,direction).normalize(),cameraUp=new THREE.Vector3().crossVectors(direction,right).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,cameraUp,direction).transpose()).normalize();
}

// A presentation direction, never a mating normal. Normalising by the model's
// extents keeps a rear port on a thin tablet from looking like a top/bottom port.
export function inferPortViewDirection(offset, size = null) {
  const off=vector(offset),extent=vector(size);if(!off)return null;
  if(extent&&[extent.x,extent.y,extent.z].every(n=>n>1e-8))off.divide(extent);
  const largest=Math.max(Math.abs(off.x),Math.abs(off.y),Math.abs(off.z));
  if(largest<1e-8)return null;
  // Blend corners rather than switching abruptly between equally near faces.
  return off.set(...off.toArray().map(n=>Math.sign(n)*(Math.abs(n)/largest)**8)).normalize();
}

// Sample the inner mouth of an existing connector visual. Carrier-only anchors
// do not borrow the entire PCB's bounds as if it were a connector aperture.
export function portViewSamples(anchor,relativeTo) {
  if(!anchor||!anchor.parent)return [];
  anchor.updateWorldMatrix(true,false);anchor.parent.updateWorldMatrix(true,true);relativeTo.updateWorldMatrix(true,false);
  const declared=anchor.userData.mouthViewSamplesMm;
  if(Array.isArray(declared)&&declared.length&&declared.length<=640&&declared.every(p=>vector(p))){
    const matrix=relativeTo.matrixWorld.clone().invert().multiply(anchor.parent.matrixWorld);
    return declared.map(p=>new THREE.Vector3(...p).applyMatrix4(matrix).toArray());
  }
  if(anchor.parent.userData.kind!=='connector-visual')return [];
  const apertures=anchor.parent.userData.mouthViewSamples;
  if(Array.isArray(apertures)&&apertures.length&&apertures.length<=640&&apertures.every(p=>vector(p))){
    const matrix=relativeTo.matrixWorld.clone().invert().multiply(anchor.parent.matrixWorld);
    return apertures.map(p=>new THREE.Vector3(...p).applyMatrix4(matrix).toArray());
  }
  const inverse=anchor.matrixWorld.clone().invert(),box=new THREE.Box3();
  anchor.parent.traverseVisible(object=>{
    if(!object.isMesh||!object.geometry||object.userData.pickIgnore||object.userData.framingIgnore)return;
    if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();if(object.geometry.boundingBox)box.union(object.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(object.matrixWorld)));
  });
  if(box.isEmpty())return [];
  const matrix=relativeTo.matrixWorld.clone().invert().multiply(anchor.matrixWorld),points=[];
  const wideX=box.max.x-box.min.x>=box.max.y-box.min.y,sx=wideX?.8:.6,sy=wideX?.6:.8;
  for(const x of [box.min.x*sx,0,box.max.x*sx])for(const y of [box.min.y*sy,0,box.max.y*sy])points.push(new THREE.Vector3(x,y,0).applyMatrix4(matrix).toArray());
  return points;
}

// The model's own horizontal plane supplies up; no product or port-name cases.
// Keep a small elevation and bound pole views so top/bottom selection stays level.
export function planPortCameraOrientation(normal, {offset = null, size = null, up = null, front = null, schematic = false} = {}) {
  const upHint=vector(up)||new THREE.Vector3(0,1,0);
  if(upHint.lengthSq()<1e-8)upHint.set(0,1,0);upHint.normalize();
  const forward=vector(front)||new THREE.Vector3(0,0,1);forward.addScaledVector(upHint,-forward.dot(upHint));
  if(forward.lengthSq()<1e-8){forward.set(...(Math.abs(upHint.z)<.9?[0,0,1]:[1,0,0]));forward.addScaledVector(upHint,-forward.dot(upHint));}
  forward.normalize();
  let n=schematic?null:vector(normal);if(!n||n.lengthSq()<1e-8)n=schematic?null:inferPortViewDirection(offset,size);
  if(!n)n=forward.clone();n.normalize();
  const vertical=THREE.MathUtils.clamp(n.dot(upHint),-1,1),horizontal=n.clone().addScaledVector(upHint,-vertical);
  if(horizontal.lengthSq()<1e-8)horizontal.copy(forward);else horizontal.normalize();
  horizontal.addScaledVector(forward,.3*(1-Math.abs(horizontal.dot(forward)))).normalize();
  const elevation=THREE.MathUtils.clamp(Math.asin(vertical)+.12,-1.2,1.2);
  const viewDir=horizontal.multiplyScalar(Math.cos(elevation)).addScaledVector(upHint,Math.sin(elevation));
  return viewOrientation(viewDir,upHint);
}

// Check the real visible assembly, without moving joints, hiding blockers or
// changing a physical port normal. Search a bounded outward-facing hemisphere.
export function planVisiblePortCamera(root,position,normal,options={}) {
  const ideal=planPortCameraOrientation(normal,options),point=vector(position),n=vector(normal),up=vector(options.up)||new THREE.Vector3(0,1,0);
  if(!root||!point||!n||n.lengthSq()<1e-8||up.lengthSq()<1e-8)return {orientation:ideal,clear:null,tested:0};
  n.normalize();up.normalize();root.updateWorldMatrix(true,true);
  const meshes=[];root.traverseVisible(object=>{if(object.isMesh&&object.geometry&&!object.userData.pickIgnore&&!object.userData.framingIgnore&&[].concat(object.material||[]).some(m=>m.visible&&m.opacity>0))meshes.push(object);});
  if(!meshes.length)return {orientation:ideal,clear:null,tested:0};
  const target=options.target?.userData.kind==='connector-visual'?options.target:null;
  const targetSurface=object=>{if(!target)return false;for(let node=object;node;node=node.parent)if(node===target)return true;return false;};
  const inverse=root.matrixWorld.clone().invert(),framingPoints=[],framed=options.frameRoot||root;
  framed.updateWorldMatrix(true,true);
  framed.traverseVisible(object=>{
    if(!object.isMesh||!object.geometry||object.userData.pickIgnore||object.userData.framingIgnore||![].concat(object.material||[]).some(m=>m.visible))return;
    object.geometry.computeBoundingBox();const box=object.geometry.boundingBox;if(!box||box.isEmpty())return;
    const matrix=inverse.clone().multiply(object.matrixWorld);
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])framingPoints.push(new THREE.Vector3(x,y,z).applyMatrix4(matrix));
  });
  const aspect=Number.isFinite(options.aspect)&&options.aspect>0?options.aspect:1,fov=Number.isFinite(options.fov)&&options.fov>0&&options.fov<180?options.fov:32,near=Number.isFinite(options.near)&&options.near>0?options.near:2,fill=Number.isFinite(options.fill)&&options.fill>0?options.fill:.86,zoom=Number.isFinite(options.zoom)&&options.zoom>0?options.zoom:1,tan=Math.tan(THREE.MathUtils.degToRad(fov/2));
  const samples=Array.isArray(options.samples)?options.samples.slice(0,640).map(vector).filter(Boolean):[];
  const origins=(samples.length?samples:[point]).map(p=>p.applyMatrix4(root.matrixWorld)),initial=new THREE.Vector3(0,0,1).applyQuaternion(ideal.clone().invert()),vertical=THREE.MathUtils.clamp(initial.dot(up),-1,1),pitch=Math.asin(vertical),horizontal=initial.clone().addScaledVector(up,-vertical).normalize(),candidates=[];
  const azimuths=[0];for(let yaw=15;yaw<180;yaw+=15)azimuths.push(-yaw,yaw);azimuths.push(180);
  for(const yaw of azimuths)for(const delta of [0,-15,15,-30,30,-45,45,-60,60]){
    const elevation=THREE.MathUtils.clamp(pitch+THREE.MathUtils.degToRad(delta),-1.2,1.2),direction=horizontal.clone().applyAxisAngle(up,THREE.MathUtils.degToRad(yaw)).multiplyScalar(Math.cos(elevation)).addScaledVector(up,Math.sin(elevation));
    if(direction.dot(n)>.15)candidates.push({direction,score:direction.dot(initial)});
  }
  candidates.sort((a,b)=>b.score-a.score);
  // Preserve the original first choice. When its ideal was height-clamped,
  // try the omitted polar cone before the full legacy fallback; otherwise
  // retain the legacy search order before extending that cone.
  const cappedIdeal=Math.abs(pitch)>=1.2-1e-8;
  if(Math.abs(n.dot(up))>Math.sin(1.2)||cappedIdeal){
    const extra=[],gap=Math.acos(THREE.MathUtils.clamp(n.dot(initial),-1,1));
    const front=vector(options.front)||new THREE.Vector3(0,0,1),basis=front.addScaledVector(n,-front.dot(n));
    if(basis.lengthSq()<1e-8)basis.copy(initial).addScaledVector(n,-initial.dot(n));
    if(basis.lengthSq()>1e-8){
      basis.normalize();const right=new THREE.Vector3().crossVectors(n,basis).normalize();
      const levelRight=new THREE.Vector3().crossVectors(up,vector(options.front)||horizontal);
      if(levelRight.lengthSq()<1e-8)levelRight.crossVectors(up,horizontal);levelRight.normalize();
      const add=direction=>{
        if(direction.dot(n)<=.15||new THREE.Vector3().crossVectors(up,direction).lengthSq()<1e-10)return;
        if([...candidates,...extra].some(item=>item.direction.dot(direction)>1-1e-10))return;
        // Near a pole, up alone gives an unstable horizon. Project the
        // up/front horizontal axis, retaining a proper, positive-up rotation.
        const projectedRight=levelRight.clone().addScaledVector(direction,-levelRight.dot(direction)).normalize(),levelUp=new THREE.Vector3().crossVectors(direction,projectedRight).normalize();
        extra.push({direction,score:direction.dot(initial),nearPole:true,levelUp:levelUp.dot(up)>1e-8?levelUp:up});
      };
      add(n.clone());
      for(const fraction of [.25,.5,.75])for(const azimuth of [0,-45,45,-90,90,-135,135,180]){
        const radius=gap*fraction,angle=THREE.MathUtils.degToRad(azimuth);
        add(n.clone().multiplyScalar(Math.cos(radius)).addScaledVector(basis,Math.sin(radius)*Math.cos(angle)).addScaledVector(right,Math.sin(radius)*Math.sin(angle)).normalize());
      }
    }
    extra.sort((a,b)=>b.score-a.score);
    if(cappedIdeal)candidates.splice(1,0,...extra);else candidates.push(...extra);
  }
  const ray=new THREE.Raycaster();let tested=0;
  for(const {direction,nearPole,levelUp}of candidates){
    const orientation=viewOrientation(direction,levelUp||up),points=framingPoints.map(p=>p.clone().applyQuaternion(orientation)),bounds=new THREE.Box3().setFromPoints(points),center=bounds.getCenter(new THREE.Vector3());let distance=20;
    for(const p of points)distance=Math.max(distance,p.z-center.z+Math.max(Math.abs(p.y-center.y)/tan,Math.abs(p.x-center.x)/(tan*aspect))/fill);
    distance=Math.max(bounds.max.z-center.z+near*2,distance*zoom);
    // Use the same finite perspective eye as frameAssembly. Parallel rays can
    // clear a lip that still hides an off-centre port in the actual viewport.
    const eye=center.clone().add(new THREE.Vector3(0,0,distance)).applyQuaternion(orientation.clone().invert()).applyMatrix4(root.matrixWorld);tested++;
    if(nearPole){
      // Match frameAssembly's projected-outline centring and clipping for new
      // views; a ray-clear anchor outside the physical frame is not navigation.
      const projected=new THREE.Box2(),project=p=>{const depth=distance+center.z-p.z;return new THREE.Vector2((p.x-center.x)/(depth*tan*aspect),(p.y-center.y)/(depth*tan));};
      for(const p of points)projected.expandByPoint(project(p));
      const shift=projected.getCenter(new THREE.Vector2()),far=Math.max(3000,distance+bounds.getSize(new THREE.Vector3()).length()+1000);
      if(!origins.every(origin=>{const p=origin.clone().applyMatrix4(inverse).applyQuaternion(orientation),depth=distance+center.z-p.z,ndc=project(p).sub(shift);return depth>=near&&depth<=far&&Number.isFinite(ndc.x)&&Number.isFinite(ndc.y)&&Math.abs(ndc.x)<=1+1e-7&&Math.abs(ndc.y)<=1+1e-7;}))continue;
    }
    if(origins.every(origin=>{const delta=origin.clone().sub(eye);ray.far=Math.max(0,delta.length()-.001);ray.set(eye,delta.normalize());const hit=ray.intersectObjects(meshes,false).find(visibleRaycastMaterial);return !hit||targetSurface(hit.object);}))return {orientation,clear:true,tested,samples:origins.length};
  }
  return {orientation:ideal,clear:false,tested};
}

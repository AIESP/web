import * as THREE from './vendor/three.module.min.js';

// Fit the visible assembly in projection, including CAD whose origin is not its
// visual centre. Hidden input helpers and hover contours do not move the camera.
export function frameAssembly(camera, root, {zoom=1, fill=.86}={}) {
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
  if(!points.length){camera.position.set(0,0,158);camera.lookAt(0,0,0);camera.updateProjectionMatrix();return null;}
  const center=bounds.getCenter(new THREE.Vector3()),tan=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
  let distance=20;
  for(const point of points)distance=Math.max(distance,point.z-center.z+Math.max(Math.abs(point.y-center.y)/tan,Math.abs(point.x-center.x)/(tan*camera.aspect))/fill);
  distance=Math.max(bounds.max.z-center.z+camera.near*2,distance*zoom);
  camera.position.set(center.x,center.y,center.z+distance);camera.lookAt(center);
  camera.far=Math.max(3000,distance+bounds.getSize(new THREE.Vector3()).length()+1000);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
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
  const right = new THREE.Vector3().crossVectors(upHint, viewDir).normalize();
  const cameraUp = new THREE.Vector3().crossVectors(viewDir, right).normalize();
  const basis = new THREE.Matrix4().makeBasis(right, cameraUp, viewDir).transpose();
  return new THREE.Quaternion().setFromRotationMatrix(basis).normalize();
}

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

// Orient the assembly orbit quaternion so a selected port faces the camera from
// a clear three-quarter angle without flipping the device upside down.
export function planPortCameraOrientation(normal, {offset = null, schematic = false} = {}) {
  const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
    ? new THREE.Vector3(...v)
    : v?.isVector3 && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)
      ? v.clone() : null;
  const off = vector(offset), n = schematic ? null : vector(normal);
  let viewDir, upHint;
  if (!n || n.lengthSq() < 1e-8) {
    const side = off && Math.abs(off.x) > 1 ? Math.sign(off.x) : 1;
    viewDir = new THREE.Vector3(side * .22, .13, 1).normalize();
    upHint = new THREE.Vector3(0, 1, 0);
  } else {
    n.normalize();
    if (Math.abs(n.y) > .82) {
      const sideBias = off && Math.abs(off.x) > 2 ? Math.sign(off.x) * .18 : .14;
      viewDir = n.clone().add(new THREE.Vector3(sideBias, 0, .38)).normalize();
      upHint = new THREE.Vector3(0, 0, n.y < 0 ? 1 : -1);
    } else {
      viewDir = n.clone();
      if (Math.abs(n.z) > .82) {
        const yawBias = off && Math.abs(off.x) > 2 ? Math.sign(off.x) * .18 : (n.z > 0 ? .2 : -.18);
        viewDir.add(new THREE.Vector3(yawBias, .15, 0));
      } else {
        viewDir.add(new THREE.Vector3(0, .15, n.z > -.35 ? .34 : 0));
      }
      viewDir.normalize();
      upHint = new THREE.Vector3(0, 1, 0);
    }
  }
  const right = new THREE.Vector3().crossVectors(upHint, viewDir);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  else right.normalize();
  const up = new THREE.Vector3().crossVectors(viewDir, right).normalize();
  const basis = new THREE.Matrix4().makeBasis(right, up, viewDir).transpose();
  return new THREE.Quaternion().setFromRotationMatrix(basis).normalize();
}

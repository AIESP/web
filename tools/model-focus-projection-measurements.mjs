// QA only: mirror frameAssembly's local bounding-box corners without changing it.
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';

export function measureFocusProjection(root,camera,width,height){
  assert.ok(Number.isFinite(width)&&width>0&&Number.isFinite(height)&&height>0);
  root.updateWorldMatrix(true,true);
  const accumulator=()=>{
    const bounds=new THREE.Box2(),p=new THREE.Vector3();let count=0,minZ=Infinity,maxZ=-Infinity,clipped=0;
    return{add(world){p.copy(world).project(camera);assert.ok([p.x,p.y,p.z].every(Number.isFinite),'Projection must be finite');bounds.expandByPoint(new THREE.Vector2(p.x,p.y));count++;minZ=Math.min(minZ,p.z);maxZ=Math.max(maxZ,p.z);if(Math.abs(p.x)>1+1e-6||Math.abs(p.y)>1+1e-6||p.z< -1-1e-6||p.z>1+1e-6)clipped++;},result(){assert.ok(count&&!bounds.isEmpty(),'Target needs visible geometry');const size=bounds.getSize(new THREE.Vector2());return{widthPx:size.x*width/2,heightPx:size.y*height/2,centreNdc:bounds.getCenter(new THREE.Vector2()).toArray(),minNdc:bounds.min.toArray(),maxNdc:bounds.max.toArray(),minNdcZ:minZ,maxNdcZ:maxZ,points:count,clippedPoints:clipped};}};
  };
  const vertices=accumulator(),corners=accumulator(),p=new THREE.Vector3();
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh||!mesh.geometry||mesh.userData.pickIgnore||mesh.userData.framingIgnore||![].concat(mesh.material||[]).some(material=>material.visible))return;
    const attribute=mesh.geometry.getAttribute('position');if(!attribute)return;
    for(let i=0;i<attribute.count;i++)vertices.add(p.fromBufferAttribute(attribute,i).applyMatrix4(mesh.matrixWorld));
    // frameAssembly already computed this box. The fallback does not modify a
    // geometry cache, camera, pose, visibility, material or vertex buffer.
    const box=mesh.geometry.boundingBox||new THREE.Box3().setFromBufferAttribute(attribute);if(box.isEmpty())return;
    for(const x of[box.min.x,box.max.x])for(const y of[box.min.y,box.max.y])for(const z of[box.min.z,box.max.z])corners.add(p.set(x,y,z).applyMatrix4(mesh.matrixWorld));
  });
  const actual=vertices.result();return{...actual,hasProjectedArea:actual.widthPx>1e-6&&actual.heightPx>1e-6,framingEnvelope:corners.result()};
}

export function assertFocusedProjection(measurement){
  assert.ok(Math.hypot(...measurement.framingEnvelope.centreNdc)<1e-5,'The actual framing-corner envelope must be centered');
  assert.equal(measurement.framingEnvelope.clippedPoints,0,'Framing corners must remain inside the viewport and clip range');
  assert.equal(measurement.clippedPoints,0,'Actual target vertices must remain inside the viewport and clip range');
  assert.ok(Number.isFinite(measurement.widthPx)&&Number.isFinite(measurement.heightPx));
  // A side-on plane can have zero projected area. Reporting it is not evidence
  // of glyph readability, alpha coverage, front visibility or lack of occlusion.
  return measurement;
}

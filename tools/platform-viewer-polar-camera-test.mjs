import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/platform/vendor/three.module.min.js';
import {planVisiblePortCamera,planPortCameraOrientation,frameAssembly} from '../web/platform/viewer-camera.js';

// An open rectangular tunnel at a pole. Its geometry, not a product id or
// camera preset, makes the old 1.2-radian elevation cap insufficient.
function tunnel({sign=-1,closed=false,rotation=null,translation=[0,0,0]}={}){
 const root=new T.Group(),carrier=new T.Group();root.add(carrier);carrier.position.fromArray(translation);if(rotation)carrier.quaternion.copy(rotation);
 const material=new T.MeshBasicMaterial({side:T.DoubleSide});
 for(const [size,position]of [[[9,5,6],[-10.5,sign*2.5,0]],[[9,5,6],[10.5,sign*2.5,0]],[[12,5,2.1],[0,sign*2.5,-1.95]],[[12,5,2.1],[0,sign*2.5,1.95]]]){const mesh=new T.Mesh(new T.BoxGeometry(...size),material);mesh.position.fromArray(position);carrier.add(mesh);}
 if(closed){const cap=new T.Mesh(new T.BoxGeometry(32,.1,8),material);cap.name='real-closed-cover';cap.position.y=sign*5.1;carrier.add(cap);}
 root.updateMatrixWorld(true);const source=[];for(const x of [-5.5,-2.75,0,2.75,5.5])for(const z of[-.25,0,.25])source.push(new T.Vector3(x,0,z).applyMatrix4(carrier.matrix));
 const point=new T.Vector3().applyMatrix4(carrier.matrix),normal=new T.Vector3(0,sign,0).transformDirection(carrier.matrix),up=new T.Vector3(0,1,0).transformDirection(carrier.matrix),front=new T.Vector3(0,0,1).transformDirection(carrier.matrix);
 return{root,carrier,point,normal,up,front,samples:source.map(p=>p.toArray()),dispose(){root.traverse(o=>o.geometry?.dispose());material.dispose();}};
}
function checkFinite(fixture,result,{aspect,fill}){
 const {root,samples}=fixture,before=root.quaternion.clone();root.quaternion.copy(result.orientation);root.updateMatrixWorld(true);const camera=new T.PerspectiveCamera(32,aspect,2,3000);frameAssembly(camera,root,{fill});
 try{for(const sample of samples){const p=new T.Vector3(...sample).applyMatrix4(root.matrixWorld),ndc=p.clone().project(camera),delta=p.clone().sub(camera.position),ray=new T.Raycaster(camera.position,delta.clone().normalize(),0,delta.length()-.001);assert.ok(Math.abs(ndc.x)<=1+1e-7&&Math.abs(ndc.y)<=1+1e-7&&ndc.z>=-1&&ndc.z<=1,'sample in real finite frustum');assert.equal(ray.intersectObject(root,true).length,0,'full camera-to-mouth segment clear');}assert.ok(fixture.up.clone().applyQuaternion(result.orientation).y>0,'model up remains positive');const horizontal=new T.Vector3().crossVectors(fixture.up,fixture.front).normalize().applyQuaternion(result.orientation);assert.ok(horizontal.x>.9&&Math.abs(horizontal.y)<1e-7,'up/front horizontal axis stays level without a mirror');const direction=new T.Vector3(0,0,1).applyQuaternion(result.orientation.clone().invert());assert.ok(direction.dot(fixture.normal)>.15,'source outward hemisphere');assert.ok(Math.abs(new T.Matrix4().makeRotationFromQuaternion(result.orientation).determinant()-1)<1e-10,'proper rotation, no mirror');}
 finally{root.quaternion.copy(before);root.updateMatrixWorld(true);}
}
test('open polar tunnels are fully visible in six finite viewports without changing source geometry or poses',()=>{
 for(const sign of[-1,1]){const f=tunnel({sign}),before=f.carrier.children.map(o=>({position:o.position.toArray(),quaternion:o.quaternion.toArray(),visible:o.visible,geometry:o.geometry,material:o.material}));
 try{for(const aspect of[.46,1,2.2])for(const fill of[.86,.92]){const r=planVisiblePortCamera(f.root,f.point,f.normal,{samples:f.samples,up:f.up,front:f.front,aspect,fill});assert.equal(r.clear,true);assert.equal(r.samples,15);assert.ok(r.tested>1&&r.tested<216,'a bounded near-pole search precedes the old full fallback');checkFinite(f,r,{aspect,fill});}
 for(const [i,o]of f.carrier.children.entries()){assert.deepEqual(o.position.toArray(),before[i].position);assert.deepEqual(o.quaternion.toArray(),before[i].quaternion);assert.equal(o.visible,before[i].visible);assert.equal(o.geometry,before[i].geometry);assert.equal(o.material,before[i].material);}}
 finally{f.dispose();}}
});
test('a real cover remains blocked in the added polar cone',()=>{
 const f=tunnel({closed:true});try{const r=planVisiblePortCamera(f.root,f.point,f.normal,{samples:f.samples});assert.equal(r.clear,false);assert.ok(r.tested<=241);assert.ok(f.carrier.children.find(o=>o.name==='real-closed-cover').visible);}finally{f.dispose();}
});
test('legacy visible result remains first and position-only or missing direction keeps its original unknown result',()=>{
 const root=new T.Group(),mesh=new T.Mesh(new T.BoxGeometry(20,20,2),new T.MeshBasicMaterial());mesh.position.z=-2;root.add(mesh);const r=planVisiblePortCamera(root,[0,0,0],[0,0,1]);assert.equal(r.clear,true);assert.equal(r.tested,1);assert.ok(r.orientation.angleTo(planPortCameraOrientation([0,0,1]))<1e-7);
 const unknown=planVisiblePortCamera(root,[8,2,0],null,{offset:[8,2,0],size:[20,20,2]});assert.equal(unknown.clear,null);assert.equal(unknown.tested,0);assert.ok(unknown.orientation.toArray().every(Number.isFinite));mesh.geometry.dispose();mesh.material.dispose();
});
test('translated and rotated source carriers preserve positive up and finite visibility, independently of current view',()=>{
 for(const rotation of[new T.Quaternion(),new T.Quaternion().setFromEuler(new T.Euler(.7,-1.1,.4))]){
  const f=tunnel({rotation,translation:[130,-75,33]});f.root.quaternion.setFromEuler(new T.Euler(.4,-.8,.2));f.root.updateMatrixWorld(true);const old=f.root.quaternion.toArray(),pose=f.carrier.position.toArray();
  try{for(const aspect of[.46,1,2.2])for(const fill of[.86,.92]){const r=planVisiblePortCamera(f.root,f.point,f.normal,{samples:f.samples,up:f.up,front:f.front,aspect,fill});assert.equal(r.clear,true);assert.deepEqual(f.root.quaternion.toArray(),old);assert.deepEqual(f.carrier.position.toArray(),pose);checkFinite(f,r,{aspect,fill});}}
  finally{f.dispose();}
 }
});

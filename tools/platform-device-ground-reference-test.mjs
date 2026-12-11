import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createDeviceGroundReference,planDeviceGroundReference} from '../web/platform/viewer-ground-reference.js';
import {frameAssembly} from '../web/platform/viewer-camera.js';

const close=(actual,expected)=>assert.ok(actual.distanceTo(expected)<1e-8,`${actual.toArray()} != ${expected.toArray()}`);
const boundsMm={min:[-50,2,-80],max:[50,52,80]};

test('the ground datum remains in the world while a mechanical body rolls or pitches',t=>{
  const scene=new THREE.Scene(),world=new THREE.Group(),body=new THREE.Group();scene.add(world);world.add(body);
  const car=new THREE.Mesh(new THREE.BoxGeometry(100,50,160),new THREE.MeshBasicMaterial());car.name='physical-car';car.position.y=27;body.add(car);
  const ground=createDeviceGroundReference(world);t.after(()=>ground.dispose());
  ground.update({root:body,groundMm:0});
  const plane=ground.root.getObjectByName('device-ground-plane');
  const normal=()=>new THREE.Vector3(0,0,1).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(plane.matrixWorld));
  scene.updateMatrixWorld(true);close(normal(),new THREE.Vector3(0,1,0));
  for(const rotation of [[0,0,Math.PI],[Math.PI,0,0],[.8,-.4,2.8]]) {
    body.rotation.set(...rotation);ground.update({root:body,groundMm:0});scene.updateMatrixWorld(true);
    close(normal(),new THREE.Vector3(0,1,0));assert.equal(ground.getState().groundMm,0);
    assert.equal(ground.root.parent,world);assert.equal(ground.root.getObjectByName(car.name),undefined);
  }
  // Rotating the observer is represented by a common world/orbit transform in
  // this viewer. The world reference must project through that same transform.
  world.rotation.z=.9;ground.update({root:body,groundMm:0});scene.updateMatrixWorld(true);
  close(normal(),new THREE.Vector3(0,1,0).applyQuaternion(world.quaternion));
});

test('native Z-up aircraft and Y-up mechanical scenes keep explicit forward and up directions',t=>{
  const world=new THREE.Group(),ground=createDeviceGroundReference(world);t.after(()=>ground.dispose());
  for(const [upAxis,up,forward]of [['y',[0,1,0],[0,0,-1]],['z',[0,0,1],[0,1,0]]]) {
    const state=ground.update({boundsMm,upAxis,groundMm:-2});world.updateMatrixWorld(true);
    assert.deepEqual(state.up,up);assert.deepEqual(state.forward,forward);assert.equal(state.groundMm,-2);
    const upArrow=ground.root.getObjectByName('device-ground-up'),forwardArrow=ground.root.getObjectByName('device-ground-forward');
    close(new THREE.Vector3(0,1,0).applyQuaternion(upArrow.quaternion),new THREE.Vector3(...up));
    close(new THREE.Vector3(0,1,0).applyQuaternion(forwardArrow.quaternion),new THREE.Vector3(...forward));
  }
  const plan=planDeviceGroundReference({boundsMm});assert.ok(plan.sizeMm>=320);assert.ok(plan.stepMm>=10);
});

test('ground helpers cannot change assembly framing or intercept device input',t=>{
  const world=new THREE.Group(),body=new THREE.Group();world.add(body);
  body.add(new THREE.Mesh(new THREE.BoxGeometry(90,30,160),new THREE.MeshBasicMaterial()));
  const camera=new THREE.PerspectiveCamera(32,1.6,2,3000);frameAssembly(camera,world);const before=camera.position.clone();
  const ground=createDeviceGroundReference(world);t.after(()=>ground.dispose());ground.update({root:body});
  frameAssembly(camera,world);close(camera.position,before);
  const hits=[],ray=new THREE.Raycaster(new THREE.Vector3(0,200,0),new THREE.Vector3(0,-1,0));ray.intersectObject(ground.root,true,hits);assert.equal(hits.length,0);
  ground.root.traverse(object=>{assert.equal(object.userData.framingIgnore,true);assert.equal(object.userData.pickIgnore,true);assert.equal(object.userData.noShadow,true);});
  ground.update({root:body,visible:false});assert.equal(ground.root.visible,false);
});

test('ground size changes dispose owned buffers once without disposing shared arrow gizmos',()=>{
  const world=new THREE.Group(),ground=createDeviceGroundReference(world),unrelated=new THREE.ArrowHelper(new THREE.Vector3(0,1,0));
  let sharedDisposed=0;unrelated.line.geometry.addEventListener('dispose',()=>sharedDisposed++);unrelated.cone.geometry.addEventListener('dispose',()=>sharedDisposed++);
  ground.update({boundsMm});
  const geometry=ground.root.getObjectByName('device-ground-grid').geometry;let disposed=0;geometry.addEventListener('dispose',()=>disposed++);
  ground.update({boundsMm});assert.equal(disposed,0);
  ground.update({boundsMm,extentMm:3000});assert.equal(disposed,1);assert.equal(sharedDisposed,0);
  const second=ground.root.getObjectByName('device-ground-grid').geometry;let secondDisposed=0;second.addEventListener('dispose',()=>secondDisposed++);
  ground.dispose();ground.dispose();assert.equal(secondDisposed,1);assert.equal(sharedDisposed,0);assert.equal(ground.root.parent,null);
});

test('coordinate-frame conversion does not re-parent or move physical geometry',t=>{
  const scene=new THREE.Scene(),frame=new THREE.Group(),parent=new THREE.Group(),body=new THREE.Group();scene.add(frame,parent);frame.add(body);
  frame.position.set(25,-3,12);frame.rotation.z=.4;parent.position.set(-6,3,20);
  body.add(new THREE.Mesh(new THREE.BoxGeometry(20,40,50),new THREE.MeshBasicMaterial()));const physical=body.position.clone();
  const ground=createDeviceGroundReference(parent);t.after(()=>ground.dispose());ground.update({root:body,frame});scene.updateMatrixWorld(true);
  close(ground.root.getWorldPosition(new THREE.Vector3()),frame.getWorldPosition(new THREE.Vector3()));
  close(body.position,physical);assert.equal(body.parent,frame);
  const leaked=ground.getState();leaked.up[1]=-1;assert.deepEqual(ground.getState().up,[0,1,0]);
  assert.throws(()=>ground.update({boundsMm,upAxis:'x'}),/Invalid/);
  assert.throws(()=>planDeviceGroundReference({boundsMm,groundMm:NaN}),/Invalid/);
});

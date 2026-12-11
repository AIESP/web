import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createVehicleSceneLod,projectedVehiclePixels} from '../web/platform/v3/playground/vehicle-lod.js';

test('scene vehicle detail follows projected size rather than the physical scale or authored origin',t=>{
  const scene=new THREE.Scene(),vehicle=new THREE.Group();scene.add(vehicle);
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(2,3,4),new THREE.MeshBasicMaterial());
  mesh.position.set(20,2,-5);vehicle.add(mesh);
  const camera=new THREE.PerspectiveCamera(46,1.6,1,10000);
  camera.position.set(20,2,2000);camera.lookAt(20,2,-5);
  const lod=createVehicleSceneLod(scene,vehicle);t.after(()=>lod.dispose());
  const bounds=new THREE.Box3().setFromObject(vehicle);
  assert.ok(projectedVehiclePixels(camera,bounds,600)<8);
  lod.render(camera,600,()=>{
    assert.equal(vehicle.visible,false);
    const marker=scene.getObjectByName('vehicle-location');
    assert.equal(marker.visible,true);
    assert.ok(marker.position.distanceTo(new THREE.Vector3(20,2,-5))<1e-9);
  });
  assert.equal(vehicle.visible,true);
  assert.equal(lod.representation,'location-marker');
  camera.position.z=15;camera.lookAt(20,2,-5);
  lod.render(camera,600,()=>assert.equal(vehicle.visible,true));
  assert.equal(lod.representation,'model');
  vehicle.scale.setScalar(200);
  camera.position.set(4000,400,2000);camera.lookAt(4000,400,-1000);
  lod.render(camera,600,()=>assert.equal(vehicle.visible,true));
});

test('a failed offscreen render restores the original model visibility',t=>{
  const scene=new THREE.Scene(),vehicle=new THREE.Group();scene.add(vehicle);
  vehicle.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial()));
  const camera=new THREE.PerspectiveCamera(45,1,1,10000);camera.position.z=1000;
  const lod=createVehicleSceneLod(scene,vehicle);t.after(()=>lod.dispose());
  assert.throws(()=>lod.render(camera,500,()=>{throw Error('capture failed');}),/capture failed/);
  assert.equal(vehicle.visible,true);
  assert.equal(scene.getObjectByName('vehicle-location').visible,false);
});

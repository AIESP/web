import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {frameAssembly} from '../web/platform/viewer-camera.js';
import {measureFocusProjection,assertFocusedProjection} from './model-focus-projection-measurements.mjs';

const snapshot=camera=>({position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),projection:camera.projectionMatrix.toArray(),near:camera.near,far:camera.far,view:structuredClone(camera.view)});
const curved=()=>{const mesh=new THREE.Mesh(new THREE.SphereGeometry(6,48,32),new THREE.MeshBasicMaterial());mesh.rotation.set(.55,-.62,.27);mesh.scale.set(1,.7,.9);mesh.position.set(13,-6,3);return mesh;};

test('a curved target centers the viewer framing envelope while its real silhouette can be offset',()=>{
  const mesh=curved();let oldAssertionWouldFail=0;
  for(const[width,height]of[[800,450],[360,720]]){
    const camera=new THREE.PerspectiveCamera(32,width/height,2,3000);frameAssembly(camera,mesh,{zoom:1,fill:.86});const result=assertFocusedProjection(measureFocusProjection(mesh,camera,width,height));
    assert.ok(result.hasProjectedArea);assert.ok(Math.hypot(...result.framingEnvelope.centreNdc)<1e-5);if(Math.hypot(...result.centreNdc)>=1e-5)oldAssertionWouldFail++;
  }
  assert.equal(oldAssertionWouldFail,2,'Preserve a real curved-mesh counterexample to silhouette-center equality');mesh.geometry.dispose();mesh.material.dispose();
});

test('a genuinely displaced camera still fails the centered-envelope requirement',()=>{
  const mesh=curved(),camera=new THREE.PerspectiveCamera(32,16/9,2,3000);frameAssembly(camera,mesh);camera.position.x+=2;camera.updateMatrixWorld();assert.throws(()=>assertFocusedProjection(measureFocusProjection(mesh,camera,800,450)),/centered/);mesh.geometry.dispose();mesh.material.dispose();
});

test('an edge-on plane reports zero projected area without claiming readable text',()=>{
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(8,4),new THREE.MeshBasicMaterial());mesh.rotation.y=Math.PI/2;const camera=new THREE.PerspectiveCamera(32,16/9,2,3000);frameAssembly(camera,mesh);const result=assertFocusedProjection(measureFocusProjection(mesh,camera,800,450));assert.equal(result.hasProjectedArea,false);mesh.geometry.dispose();mesh.material.dispose();
});

test('measurement preserves camera and model pose and whole-frame reset remains exact',()=>{
  const root=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(10,2000,.4),new THREE.MeshBasicMaterial()),target=curved();root.add(body,target);root.rotation.set(-.13,-.25,.025);const camera=new THREE.PerspectiveCamera(32,16/9,2,3000);frameAssembly(camera,root);const whole=snapshot(camera),pose=target.position.toArray();frameAssembly(camera,target);const focused=snapshot(camera);assertFocusedProjection(measureFocusProjection(target,camera,800,450));assert.deepEqual(snapshot(camera),focused);assert.deepEqual(target.position.toArray(),pose);frameAssembly(camera,root);assert.deepEqual(snapshot(camera),whole);for(const mesh of[body,target]){mesh.geometry.dispose();mesh.material.dispose();}
});

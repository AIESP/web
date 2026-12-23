import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {waterPresentationStyle} from '../web/platform/v3/playground/water-presentation.js';
import {decorate} from '../web/platform/v3/playground/looks/water.js';

test('water clarity is a camera presentation choice and mounted sensors always keep physical visibility',()=>{
  for(const visibilityM of [.1,2,30,300])for(const lightingLux of [0,100,6500,80000]) {
    const physical=waterPresentationStyle({visibilityM,lightingLux});
    const sensor=waterPresentationStyle({cameraRole:'sensor',observerClarity:true,visibilityM,lightingLux});
    const switchedOff=waterPresentationStyle({cameraRole:'observer',observerClarity:false,visibilityM,lightingLux});
    assert.deepEqual(sensor,physical);assert.deepEqual(switchedOff,physical);
    const observer=waterPresentationStyle({cameraRole:'observer',observerClarity:true,visibilityM,lightingLux});
    assert.equal(observer.enhanced,true);
    assert.ok(observer.mediumExtinction<physical.mediumExtinction);
    assert.ok(observer.fogVisibilityM>=650);
    assert.ok(observer.environmentIntensity>=physical.environmentIntensity);
    assert.ok(observer.ambientIntensity>=physical.ambientIntensity);
  }
});

test('water overview clears the air path for observers and preserves depth cues and sensor range',()=>{
  for(const visibilityM of [.1,2,30,300]){
    const args={visibilityM,cameraRole:'observer',observerClarity:true};
    const wet=waterPresentationStyle({...args,heightAboveWaterM:-8});
    const surface=waterPresentationStyle({...args,heightAboveWaterM:0});
    const middle=waterPresentationStyle({...args,heightAboveWaterM:18});
    const high=waterPresentationStyle({...args,heightAboveWaterM:1250});
    assert.deepEqual(wet,surface);
    assert.ok(middle.mediumExtinction>wet.mediumExtinction&&middle.mediumExtinction<high.mediumExtinction);
    assert.ok(high.mediumExtinction<waterPresentationStyle({visibilityM}).mediumExtinction);
    assert.ok(high.fogVisibilityM>1250&&high.fogVisibilityM>wet.fogVisibilityM);
    for(const opt of [{cameraRole:'sensor'},{observerClarity:false}]){
      assert.deepEqual(waterPresentationStyle({...args,...opt,heightAboveWaterM:1250}),waterPresentationStyle({visibilityM}));
    }
  }
});

test('shared water scene restores sensor attenuation after an observer render without changing water parameters',async t=>{
  const parameters=Object.freeze({waterLevelM:.35,visibilityM:2,currentMps:.12,lightingLux:6500});
  const root=new THREE.Group(),meshes=new Map();
  const fish={id:'test-reef-fish',shape:'box',role:'fish',sizeM:[.24,.30,1],positionM:[1,-3,-4],
    fish:{species:'reef',phase:.2},motion:{kind:'orbit'}};
  const grass={id:'test-eelgrass',shape:'box',role:'kelp-frond',vegetation:'eelgrass',
    sizeM:[.42,1.2,.42],positionM:[0,-4.4,-4],motion:{kind:'oscillate'}};
  const floor={id:'test-floor',shape:'box',role:'reef-cave-floor',sizeM:[4,.2,4],positionM:[0,-5,-4]};
  for(const object of [fish,grass,floor]) {
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(...object.sizeM),new THREE.MeshStandardMaterial());
    mesh.name=object.id;mesh.position.fromArray(object.positionM);root.add(mesh);meshes.set(object.id,mesh);
  }
  const result=await decorate({THREE,root,meshes,preset:{objects:[fish,grass,floor]},parameters,
    texture:async()=>new THREE.Texture(),model:async()=>new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial())});
  t.after(()=>{
    result.dispose();const geometry=new Set(),materials=new Set(),textures=new Set();
    root.traverse(node=>{if(node.geometry)geometry.add(node.geometry);for(const material of [].concat(node.material??[])) {
      materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
    }});
    for(const value of [...textures,...geometry,...materials])value.dispose();
  });
  const waves=root.getObjectByName('lagoon-wave-surface').material.uniforms;
  result.update({parameters,cameraM:[0,-3,-2],cameraRole:'observer',observerClarity:true});
  assert.equal(waves.lagoonObserver.value,1);assert.equal(waves.lagoonClarity.value,2);
  assert.ok(waves.lagoonExtinction.value<.01);
  assert.equal(root.getObjectByName('harbor-suspended-matter').material.uniforms.opacity.value,.18);
  result.update({parameters,cameraM:[0,400,-2],cameraRole:'observer',observerClarity:true});
  assert.equal(waves.lagoonExtinction.value,waterPresentationStyle({...parameters,cameraRole:'observer',heightAboveWaterM:399.65}).mediumExtinction);
  result.update({parameters,cameraM:[0,400,-2],cameraRole:'sensor',observerClarity:true});
  assert.equal(waves.lagoonExtinction.value,2);
  result.update({parameters,cameraM:[0,-3,-2],cameraRole:'sensor',observerClarity:true});
  assert.equal(waves.lagoonObserver.value,0);assert.equal(waves.lagoonExtinction.value,2);
  assert.equal(root.getObjectByName('harbor-suspended-matter').material.uniforms.opacity.value,1);
  result.update({parameters,cameraM:[0,-3,-2],cameraRole:'observer',observerClarity:false});
  assert.equal(waves.lagoonObserver.value,0);assert.equal(waves.lagoonClarity.value,2);
  assert.deepEqual(parameters,{waterLevelM:.35,visibilityM:2,currentMps:.12,lightingLux:6500});

  const proxy=meshes.get(fish.id),body=root.getObjectByName('marine-reef-bodies'),tail=root.getObjectByName('marine-reef-tails');
  assert.equal(proxy.visible,true);assert.equal(proxy.material.visible,false);
  proxy.position.set(4,-2,-6);proxy.quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0),.7);
  result.update({parameters,timeS:3});
  const matrix=new THREE.Matrix4(),position=new THREE.Vector3(),quaternion=new THREE.Quaternion(),scale=new THREE.Vector3();
  body.getMatrixAt(0,matrix);matrix.decompose(position,quaternion,scale);
  assert.ok(position.distanceTo(proxy.position)<1e-6);
  assert.ok(1-Math.abs(quaternion.dot(proxy.quaternion))<1e-6);
  assert.ok(scale.distanceTo(new THREE.Vector3(...fish.sizeM))<1e-6);
  for(const suffix of ['bodies','fins','tails','eyes']) {
    const mesh=root.getObjectByName('marine-reef-'+suffix);mesh.geometry.computeBoundingBox();
    const {min,max}=mesh.geometry.boundingBox;
    assert.ok(min.toArray().every(value=>value>=-.5-1e-6)&&max.toArray().every(value=>value<=.5+1e-6),suffix+' fits the shared conservative fish envelope');
  }
  const before=tail.instanceMatrix.array.slice();result.update({parameters,timeS:3});
  assert.deepEqual(tail.instanceMatrix.array,before,'paused guest time freezes tail motion');
  result.update({parameters,timeS:3.2});assert.notDeepEqual(tail.instanceMatrix.array,before);
  const grassInstances=root.getObjectByName('moving-seagrass-tufts');assert.equal(grassInstances.count,1);
  meshes.get(grass.id).position.x=1.5;result.update({parameters});grassInstances.getMatrixAt(0,matrix);
  assert.equal(matrix.elements[12],1.5,'seagrass follows its actual sampled proxy');
});

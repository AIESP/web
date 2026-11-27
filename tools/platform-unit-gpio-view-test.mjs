import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createIllustrativeAccessory} from '../web/platform/accessory-view.js';
const root=new URL('../web/platform/',import.meta.url);
test('U025 semantic controls bind only to the two real, independently visible manufacturer caps',async()=>{
 const savedFetch=globalThis.fetch,savedLoad=THREE.TextureLoader.prototype.loadAsync;const models=[];
 try {
  globalThis.fetch=async url=>new Response(await readFile(new URL(new URL(url).pathname.split('/platform/').at(-1),root)));
  THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
  const definition={id:'m5stack-unit-dual-button-u025',instanceId:'dual',visual:{modelUrl:'./assets/m5stack-unit-dual-button-u025/model.json'},physicalButtonSupported:true};
  const create=async values=>{const model=createIllustrativeAccessory({...definition,...values});models.push(model);await model.ready;model.group.updateMatrixWorld(true);return model;};
  const model=await create({});assert.equal(model.buttons.length,2);
  const hit=(x,y,z,direction)=>{const origin=model.group.localToWorld(new THREE.Vector3(x,y,z)),dir=new THREE.Vector3(...direction).transformDirection(model.group.matrixWorld);return new THREE.Raycaster(origin,dir).intersectObject(model.group,true)[0];};
  for(const [id,y,color]of [['blue',13,'007bcb'],['red',-1,'e61b19']]) {
   const cap=model.parts[`button-${id}`],first=hit(0,y,40,[0,0,-1]);assert.equal(first.object,cap);assert.equal(first.object.userData.control,`accessory:dual:${id}`);assert.equal(cap.material.color.getHexString(),color);assert.ok(Math.abs(first.point.clone().applyMatrix4(model.group.matrixWorld.clone().invert()).z-12.2)<1e-5);
   assert.equal(hit(0,y,-40,[0,0,1]).object.userData.control,undefined,'rear shell must occlude the cap');
  }
  assert.equal(hit(0,6,40,[0,0,-1]).object.userData.control,undefined,'gap between caps is not an invented button region');
  for(const state of [{connected:false},{effectiveConnected:false},{physicalButtonSupported:false}]) {const other=await create(state);for(const mesh of other.buttons){assert.equal(mesh.userData.control,undefined);assert.match(mesh.userData.unsupported,/拔出|上游|GPIO/);}}
 } finally {for(const model of models)model.dispose();globalThis.fetch=savedFetch;THREE.TextureLoader.prototype.loadAsync=savedLoad;}
});

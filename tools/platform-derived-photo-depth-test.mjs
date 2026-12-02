import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const triangle=new Float32Array([-2,-2,1,0,0,1,2,-2,1,0,0,1,0,2,1,0,0,1]);
const native={name:'physical-native-front',role:'pcb',byteOffset:0,vertexCount:3,material:{polygonOffset:{factor:-1,units:-2}}};
const geometry={outlineMm:[[-1,-1],[1,-1],[1,1],[-1,1]],centerMm:[0,0,0],uvFromMm:[.2,0,.5,0,.2,.5]};
test('finite derived photo surfaces preserve source depth and occlusion without a slope pull, independently of native Cu opt-in',async()=>{
 const fetch=globalThis.fetch,load=T.TextureLoader.prototype.loadAsync;let metadata;const models=[];
 try{
  globalThis.fetch=async url=>new Response(new URL(url).pathname.endsWith('/model.json')?JSON.stringify(metadata):triangle.buffer);
  T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
  for(const role of ['label','pcb','component','fastener',undefined]){
   metadata={unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[native],derivedParts:[{id:'source-photo',kind:'photo-surface',role,texture:'photo.webp',geometry}],presentation:{screen:{sizeMm:[1,1],positionMm:[4,4,0]}}};
   const m=createManufacturerModel({id:'derived-depth-fixture',model:{url:'./assets/derived-depth-fixture/model.json'},display:{width:8,height:8}},null);models.push(m);await m.ready;m.group.updateMatrixWorld(true);
   const photo=m.parts['source-photo'],mat=photo.material;assert.equal(mat.polygonOffsetFactor,0);assert.equal(mat.polygonOffsetUnits,-2);assert.equal(mat.depthTest,true);assert.equal(mat.depthWrite,true);assert.equal(mat.transparent,false);assert.equal(mat.side,T.FrontSide);
   assert.equal(m.parts[native.name].material.polygonOffsetFactor,-1);assert.equal(m.parts[native.name].material.polygonOffsetUnits,-2);
   const ray=new T.Raycaster(new T.Vector3(0,0,10),new T.Vector3(0,0,-1)),hits=ray.intersectObject(m.group,true);assert.equal(hits[0].object.name,native.name);assert.equal(ray.intersectObject(photo)[0].point.z,0,'Finite photo remains at source plane; no lift/move to defeat occlusion');
   assert.equal(m.screen.material.polygonOffsetFactor,-2);assert.equal(m.screen.material.polygonOffsetUnits,-4);assert.equal(m.screen.userData.screen,true);
  }
  metadata={unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[native],derivedParts:[{id:'side-paper',kind:'label',texture:'paper.webp',geometry:{sizeMm:[1,1],centerMm:[0,0,0]}},{id:'printed',kind:'printed-marking',lines:['SOURCE'],geometry:{sizeMm:[1,1],centerMm:[4,4,0]}}]};
  const m=createManufacturerModel({id:'label-depth-fixture',model:{url:'./assets/label-depth-fixture/model.json'}},null);models.push(m);await m.ready;
  assert.equal(m.parts['side-paper'].material.polygonOffsetFactor,0);assert.equal(m.parts['side-paper'].material.polygonOffsetUnits,-4);assert.equal(m.parts['side-paper'].material.alphaTest,.5);assert.equal(m.parts.printed.material.polygonOffsetFactor,-2);assert.equal(m.parts.printed.material.depthWrite,false);
 }finally{for(const m of models)m.dispose();globalThis.fetch=fetch;T.TextureLoader.prototype.loadAsync=load;}
});

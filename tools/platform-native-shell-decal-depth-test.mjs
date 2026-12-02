import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const values=new Float32Array([-1,-1,0,0,0,1,1,-1,0,0,0,1,0,1,0,0,0,1]);
const projection={file:'paper.webp',boundsMm:[-2,-2,2,2],projection:'xy',side:'front',mode:'decal'};
test('shell cutout depth rule preserves board/Cu, replacement photos, optical covers and CPU geometry',async()=>{
 const fetch=globalThis.fetch,load=T.TextureLoader.prototype.loadAsync;let metadata;const models=[];
 try{
  globalThis.fetch=async url=>new Response(new URL(url).pathname.endsWith('/model.json')?JSON.stringify(metadata):values.buffer);
  T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
  for(const row of [
   {name:'housing',role:'shell',expected:-8},
   {name:'housing',expected:-8},
   {name:'housing',role:'pcb',expected:-4},
   {name:'board',role:'pcb',material:{polygonOffset:{factor:-1,units:-2}},expected:-4},
   {name:'housing',role:'shell',mode:'replace',expected:-4},
   {name:'housing',role:'shell',opticalLayer:{kind:'opaque',sourceIds:['fixture'],notes:'Sourced opaque cover.'},expected:-4},
   {name:'unclassified',expected:-4},
  ]){
   const {expected,mode,...part}=row;
   metadata={unit:'mm',strideFloats:6,binary:'geometry.bin',provenance:{sources:[{id:'fixture'}]},parts:[{...part,byteOffset:0,vertexCount:3,texture:{...projection,mode:mode||'decal'}}]};
   const m=createManufacturerModel({id:'depth-fixture',model:{url:'./assets/depth-fixture/model.json'}},null);models.push(m);await m.ready;
   const parent=m.parts[row.name],face=parent.userData.inspectionCompanions[0];
   assert.equal(face.material.polygonOffsetFactor,0);assert.equal(face.material.polygonOffsetUnits,expected,JSON.stringify(row));
   assert.equal(face.material.depthTest,true);assert.equal(face.material.depthWrite,true);assert.equal(face.material.transparent,false);assert.equal(face.material.alphaTest,mode==='replace'?0:.5);
   assert.deepEqual([...face.geometry.attributes.position.data.array], [...values]);
   assert.equal(new T.Raycaster(new T.Vector3(0,0,10),new T.Vector3(0,0,-1)).intersectObject(face)[0].distance,10);
   if(row.material){assert.equal(parent.material.polygonOffsetFactor,-1);assert.equal(parent.material.polygonOffsetUnits,-2);}
  }
 }finally{for(const m of models)m.dispose();globalThis.fetch=fetch;T.TextureLoader.prototype.loadAsync=load;}
});

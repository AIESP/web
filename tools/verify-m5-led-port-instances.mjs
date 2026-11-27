// Two complete visible instances, exact target objects, nearest full-scene hits.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['a035','a035b','a035c','a035d','a035e'].map(x=>'m5stack-led-strip-'+x);
const base=new URL('../web/platform/',import.meta.url),saved={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync},rows=[];
const sha=b=>createHash('sha256').update(b).digest('hex');
const first=(root,start,normal)=>new THREE.Raycaster(start,normal.clone().negate(),.00001,12).intersectObject(root,true).find(hit=>{for(let p=hit.object;p;p=p.parent)if(!p.visible)return false;return true;});
try{
 globalThis.fetch=async u=>new Response(await readFile(new URL(u)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const url=new URL(`assets/${id}/model.json`,base),bytes=await readFile(url),make=()=>createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}}),a=make(),b=make();
  try{
   await Promise.all([a.ready,b.ready]);assert.deepEqual(Object.keys(a.connectors),[]);assert.deepEqual(Object.keys(b.connectors),[]);
   const scene=new THREE.Group(),outer=new THREE.Group(),inner=new THREE.Group();outer.position.set(-21,9,4);outer.rotation.set(.23,-.31,.41);inner.position.set(13,-7,5);inner.rotation.set(-.19,.51,-.27);scene.add(outer,b.group);outer.add(inner);inner.add(a.group);b.group.matrixAutoUpdate=false;scene.updateMatrixWorld(true);
   const cases=[];
   for(const state of ['assembled','inspection']){
    a.group.userData.inspection.setProgress(state==='inspection'?1:0);b.group.userData.inspection.setProgress(state==='inspection'?1:0);
    for(const name of ['input-end-grove','output-end-grove'])for(let pin=0;pin<4;pin++){
     b.group.matrix.copy(a.group.matrixWorld);b.group.matrix.elements[12]+=5000;b.group.matrix.elements[13]+=5000;scene.updateMatrixWorld(true);
     const port=a.group.getObjectByName(name),other=b.group.getObjectByName(name),target=port.getObjectByName(`socket-pin-${pin}`),foreign=other.getObjectByName(`socket-pin-${pin}`);assert.ok(target?.isMesh&&foreign?.isMesh);assert.notEqual(target,foreign);
     const start=port.localToWorld(new THREE.Vector3(-3+pin*2,-.15,.6)),normal=new THREE.Vector3(0,0,1).transformDirection(port.matrixWorld);let hit=first(scene,start,normal);assert.equal(hit?.object,target,`${id}/${state}/${name}/${pin}: positive must hit exact target in the complete scene`);
     const positiveDistance=hit.distance;b.group.matrix.copy(a.group.matrixWorld);for(let i=0;i<3;i++)b.group.matrix.elements[12+i]+=.8*normal.getComponent(i);scene.updateMatrixWorld(true);hit=first(scene,start,normal);
     assert.equal(hit?.object,foreign,'Closer same-name pin must be the actual foreign object');assert.notEqual(hit.object,target,'Exact ownership rejects the foreign nearest hit');assert.equal(hit.object.name,target.name,'A name-only predicate would falsely accept this counterexample');assert.ok(hit.distance<positiveDistance);
     cases.push({state,port:name,pin,positive:{exactTargetObject:true,distanceMm:positiveDistance},negative:{exactForeignSameNameObject:true,expectedTargetRejected:true,nameOnlyWouldFalselyAccept:true,closerInstanceOutwardMm:.8,distanceMm:hit.distance}});
    }
   }
   a.group.userData.inspection.setProgress(0);b.group.userData.inspection.setProgress(0);
   rows.push({id,modelSha256:sha(bytes),positiveWholeSceneCases:cases.length,constructedForeignInstanceNegativesRejected:cases.length,cases});
  }finally{a.dispose();b.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.load;}
console.log(JSON.stringify({schemaVersion:'1',method:'Two complete visible instances; target A nested/rotated, B first far away then 0.8mm closer along the target mouth normal. Nearest visible full-scene hit, no target/name filter. Exact Object3D rejects the closer foreign pin that name-only accepts. Assembled and expanded states; no GPU, pin1, mating or guest acceptance.',historicalCountCorrection:'The earlier check-accessory-led-five 40 wrong-port checks were identity assertions on already-correct positive hits, not constructed occlusion negatives. Original receipts remain retained; these are the independent real counterexamples.',rows},null,2));

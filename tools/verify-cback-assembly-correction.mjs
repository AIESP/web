// Actual full-scene first hits on sourced separate CBack mechanical features.
// No hidden object/name exclusions or certified joint/mating interpretation.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const base=new URL('../web/platform/',import.meta.url),id='m5stack-hat-cback-driver-a100',url=new URL(`assets/${id}/model.json`,base),bytes=await readFile(url),meta=JSON.parse(bytes);
const saved={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync};let m;
try{
 globalThis.fetch=async u=>new Response(await readFile(new URL(u)));globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 m=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});await m.ready;m.group.updateMatrixWorld(true);
 assert.equal(m.buttons.length,0);assert.equal(Object.keys(m.connectors).length,0);assert.equal(meta.completeness.fullIncludedProductModeled,false);
 const piece=m.group.getObjectByName('included-lego-compatible-connector'),frame=m.group.getObjectByName('cback-frame');assert.ok(piece?.isMesh&&frame?.isMesh);
 const ray=(x,y)=>new THREE.Raycaster(new THREE.Vector3(x,y,100),new THREE.Vector3(0,0,-1)).intersectObjects(m.group.children,true)[0];const rows=[];
 for(const[name,x,y,z]of [['crossbar',0,-11.44,18.9],['left-annular-boss',-11.2,-11.44,19.5],['right-annular-boss',11.2,-11.44,19.5],['central-step',0,-20,16.3]]){const h=ray(x,y);assert.equal(h?.object.name,piece.name);assert.ok(Math.abs(h.point.z-z)<.005);rows.push({name,originMm:[x,y,100],firstSolid:h.object.name,pointMm:h.point.toArray()});}
 for(const[x,y]of [[-8,-11.44],[8,-11.44],[-8,-22.05],[8,-22.05],[0,-17.8]]){assert.equal(ray(x,y),undefined);rows.push({name:'through-hole',originMm:[x,y,100],firstSolid:null});}
 assert.equal(meta.includedMechanicalAssemblyResources[0].count,1);assert.equal(meta.includedMechanicalAssemblyResources[0].standaloneSku,false);
 const g=meta.presentation.inspectionGroups.find(g=>g.id==='included-mechanical-connector');assert.deepEqual(g.parts,[piece.name]);assert.ok(!meta.parts.some(p=>/screw|fastener/i.test(p.name)),'No guessed host-installed screws in no-host state');
 const start=piece.getWorldPosition(new THREE.Vector3()),f=frame.getWorldPosition(new THREE.Vector3());m.group.userData.inspection.setProgress(1);m.group.updateMatrixWorld(true);assert.ok(piece.getWorldPosition(new THREE.Vector3()).sub(start).distanceTo(new THREE.Vector3(...g.offsetMm))<1e-9);assert.ok(frame.getWorldPosition(new THREE.Vector3()).sub(f).distanceTo(new THREE.Vector3(0,0,-12))<1e-9);m.group.userData.inspection.setProgress(0);m.group.updateMatrixWorld(true);assert.ok(piece.getWorldPosition(new THREE.Vector3()).distanceTo(start)<1e-9);
 console.log(JSON.stringify({id,modelSha256:createHash('sha256').update(bytes).digest('hex'),method:'ActualThree complete-scene firstsolid rays. No object exclusions; source feature scope and chosen no-host state, not hiddenjoint/fit acceptance.',rows,separateInspectionGroup:'passed',hostScrews:'not invented',geometryBasis:'Own target drawing/photo estimates; depth and receiver surfaces ±0.8mm unknown'},null,2));
}finally{m?.dispose();globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.load;}

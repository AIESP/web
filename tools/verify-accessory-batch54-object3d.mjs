#!/usr/bin/env node
// Entire live Object3D traversal, then a second independent instance occluder.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile}from'node:fs/promises';
import {createHash}from'node:crypto';
import * as THREE from'../web/platform/vendor/three.module.min.js';
import{createManufacturerModel}from'../web/platform/manufacturer-model.js';
const argv=process.argv.slice(2),opt=n=>argv[argv.indexOf(n)+1];assert.ok(argv.includes('--ids')&&argv.includes('--write'),'--ids ID,ID --write report.json');const ids=opt('--ids').split(','),sha=b=>createHash('sha256').update(b).digest('hex'),platform=new URL('../web/platform/',import.meta.url),old={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync},results=[];
function belongs(object,group){for(let p=object;p;p=p.parent)if(p===group)return true;return false;}
try{
 globalThis.fetch=async input=>new Response(await readFile(new URL(input)));globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  assert.match(id,/^[a-z0-9][a-z0-9-]*$/);const raw=await readFile(new URL(`assets/${id}/model.json`,platform)),meta=JSON.parse(raw),make=()=>createManufacturerModel({id,model:{url:`./assets/${id}/model.json`},controls:[]},null),target=make(),foreign=make(),root=new THREE.Group();
  try{
   await Promise.all([target.ready,foreign.ready]);assert.equal(target.group.userData.inspectionError,undefined);assert.equal(foreign.group.userData.inspectionError,undefined);root.add(target.group);root.add(foreign.group);foreign.group.position.set(500,500,500);root.updateMatrixWorld(true);let actualMeshes=0;target.group.traverse(o=>{if(o.isMesh)actualMeshes++;});assert.ok(actualMeshes>20,'Real complete assembly');
   const probes=[];const add=(port,origin,direction,minDepth)=>probes.push({port,origin,direction,minDepth});
   if(meta.parts.some(p=>p.name==='mbus-bottom-socket')){const source=JSON.parse(await readFile(new URL('../docs/platform/research/accessory-batch54-mbus-source-register.json',import.meta.url))),reference=source.results.find(r=>r.id===id&&r.side==='back');assert.ok(reference);add('M-Bus-lower-own-source-X',[reference.columns[0].projectedXMeanMm,0,meta.photoCalibration.mbusPose.bottomMeasurement.bodyFaceZmm-.8],[0,0,1],3.5);}
   if(id.includes('rca-m125'))add('RCA-female',[-35,14.3,6.45],[1,0,0],7);
   if(id.includes('fan-v11'))add('source-grille',[-30,1,4.1],[1,0,0],4.5);
   if(id.includes('lan-v12'))add('RJ45',[-3,-29,15],[0,1,0],6);
   if(id.includes('qrcode'))add('GroveA',[-29,-14.3,11.8],[1,0,0],3.5);
   if(id.includes('base-dmx')){const q=meta.photoCalibration.default5pin.parts[0].contactCentersLocalMm[0];add('5pin-female',[35,4.8+q[0],14.7+q[1]],[-1,0,0],9);}
   assert.ok(probes.length);const rays=[];
   for(const probe of probes){
    const origin=new THREE.Vector3(...probe.origin),direction=new THREE.Vector3(...probe.direction),ray=new THREE.Raycaster(origin,direction,0,300);root.updateMatrixWorld(true);const hits=ray.intersectObject(root,true),first=hits[0];assert.ok(first&&belongs(first.object,target.group),'Complete target must be first without foreign obstruction');assert.ok(first.distance>=probe.minDepth,`${id}/${probe.port} opaque near-mouth obstruction ${first.distance}`);
    const targetFirst={name:first.object.name,distanceMm:first.distance};
    // Place the second real instance's opaque case face across the ray at1mm.
    // All its meshes remain in the graph; no target/occluder name whitelist.
    const shell=foreign.group.getObjectByName('main-body-shell');assert.ok(shell?.isMesh);shell.geometry.computeBoundingBox();const box=shell.geometry.boundingBox.clone();const center=box.getCenter(new THREE.Vector3());foreign.group.position.copy(origin.clone().addScaledVector(direction,(box.max.getComponent(probe.direction.findIndex(v=>v!==0))-box.min.getComponent(probe.direction.findIndex(v=>v!==0)))/2+1).sub(center));root.updateMatrixWorld(true);
    // If origin lies inside its case, move farther so its complete opaque ring
    // crosses the ray. Use a case-edge sample rather than adding a fake blocker.
    const axis=probe.direction.findIndex(v=>v!==0);const transverse=axis===0?1:0;foreign.group.position.setComponent(transverse,foreign.group.position.getComponent(transverse)+25.8);root.updateMatrixWorld(true);const blocked=ray.intersectObject(root,true)[0];assert.ok(blocked&&belongs(blocked.object,foreign.group),`${id}/${probe.port}: foreign real instance not observed first`);assert.ok(blocked.distance<targetFirst.distanceMm,'Independent nearer instance must block');rays.push({...probe,targetFirst,foreignNegative:{firstName:blocked.object.name,distanceMm:blocked.distance,expectedRejected:true,actualSecondInstance:true}});foreign.group.position.set(500,500,500);root.updateMatrixWorld(true);const restored=ray.intersectObject(root,true)[0];assert.ok(restored&&belongs(restored.object,target.group));assert.equal(restored.distance,targetFirst.distanceMm,'Removing foreign instance restores exact first-hit distance');
   }
   results.push({id,modelSha256:sha(raw),actualMeshes,wholeLiveRoot:true,rays,limitation:'Geometric Three Raycaster/material face side. Actual texture alpha is independently checked by Python full-scene UV/alpha tool. No GPU, hardware or physical mating acceptance.'});
  }finally{target.dispose();foreign.dispose();}
 }
 const out=new URL(opt('--write'),new URL('../',import.meta.url));await mkdir(new URL('.',out),{recursive:true});await writeFile(out,JSON.stringify({schemaVersion:'1',method:'Entire actual createManufacturerModel Object3D roots recursively raycast; a separately loaded real second instance is a negative occluder, then exact restoration. No artifact/part whitelist or selected-port-only scene.',results},null,2)+'\n');console.log('Whole Object3D and independent foreign-instance negatives passed');
}finally{globalThis.fetch=old.fetch;globalThis.document=old.document;THREE.TextureLoader.prototype.loadAsync=old.texture;}

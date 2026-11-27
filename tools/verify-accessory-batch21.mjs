// Actual Three loader assembly checks; texture decoding stubbed, no browser/GPU acceptance.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-imu-u095','m5stack-unit-laser-tx-u066','m5stack-unit-rs485-u034','m5stack-unit-weight-u030','m5stack-unit-oled-u119'];
const platform=new URL('../web/platform/',import.meta.url),hash=b=>createHash('sha256').update(b).digest('hex');
const saved={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
try{
 globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){}})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const base=new URL(`assets/${id}/`,platform),raw=await readFile(new URL('model.json',base)),meta=JSON.parse(raw),model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}},null);
  try{
   for(const[file,expected]of Object.entries(meta.artifacts))assert.equal(hash(await readFile(new URL(file,base))),expected,`${id}/${file}`);
   await model.ready;assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.buttons.length,0);assert.equal(Object.keys(model.connectors).length,0);
   assert.equal(meta.presentation.buttons,undefined);for(const part of [...meta.parts,...meta.derivedParts]){assert.equal(part.controlId,undefined);assert.equal(part.encoderId,undefined);}
   const pcb=model.parts['pcb-main'];assert.ok(pcb);assert.ok(model.group.userData.inspection);
   if(id.includes('imu-u095')){assert.ok(model.parts['pcb-unknown-back']);const marker=meta.derivedParts.find(p=>p.id==='pcb-unknown-back');assert.deepEqual(marker.geometry.sizeMm,[11,3]);for(const dx of[-5.5,0,5.5])for(const dy of[-1.5,0,1.5]){model.group.updateMatrixWorld(true);const ray=new THREE.Raycaster(new THREE.Vector3(dx,4.7+dy,10),new THREE.Vector3(0,0,-1));assert.ok(ray.intersectObject(pcb,true).length,'Actual board supports UNKNOWN marker');}}else{assert.equal(pcb.userData.label,'UNKNOWN');let count=0;pcb.traverse(o=>{if(o.name.includes('-unknown-'))count++;});assert.equal(count,2);}
   for(const socket of meta.derivedParts.filter(p=>p.kind==='connector-visual')){assert.equal(socket.allowConnections,false);const normal=new THREE.Vector3(0,0,1).applyEuler(new THREE.Euler(...socket.geometry.rotation));assert.ok(normal.distanceTo(new THREE.Vector3(0,-1,0))<1e-6,'Actual Grove mouth faces-Y');}
   model.group.updateMatrixWorld(true);const line=-meta.dimensions.height/2+12;for(const x of[-8,8])for(const[dx,dy]of[[0,0],[1.8,0],[-1.8,0],[0,1.8],[0,-1.8]]){const ray=new THREE.Raycaster(new THREE.Vector3(x+dx,line+dy,50),new THREE.Vector3(0,0,-1));assert.equal(ray.intersectObject(pcb,true).length,0,'Case mounting paths remain clear of board estimate');}
   assert.equal(meta.presentation.screen,undefined);for(const p of [...meta.parts,...meta.derivedParts])assert.equal(p.ledIndex,undefined);
   if(id.includes('rs485')||id.includes('weight')){const housing=model.parts['terminal-4p-housing'];const ray=new THREE.Raycaster(new THREE.Vector3(0,6.5,20),new THREE.Vector3(0,0,-1));assert.ok(ray.intersectObject(housing,true).length,'Target terminal housing covers the native aperture opening; no missing-body slit showing PCB marker');}
   const box=new THREE.Box3().setFromObject(model.group),size=box.getSize(new THREE.Vector3()).toArray(),target=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth];for(let a=0;a<3;a++)assert.ok(Math.abs(size[a]-target[a])<=.15,`${id} complete axis${a} ${size[a]}`);
   for(const part of meta.derivedParts.filter(p=>p.kind==='label'))assert.ok(!model.group.userData.shellMeshes.includes(model.parts[part.id]),'Paper/optical reference excluded from shell recolor');
   const moving=new Set(meta.presentation.inspectionGroups.flatMap(g=>g.parts)),original=new Map(model.group.children.map(p=>[p,p.position.toArray()])),fixed=[...meta.parts.map(p=>p.name),...meta.derivedParts.map(p=>p.id)].filter(name=>!moving.has(name)).map(name=>[model.parts[name],model.parts[name].position.toArray()]);
   for(const progress of[1,.5,0]){model.group.userData.inspection.setProgress(progress);for(const [part,pos]of fixed)assert.deepEqual(part.position.toArray(),pos,'Board, packages and soldered sockets stay rigid');}for(const[part,pos]of original)assert.deepEqual(part.position.toArray(),pos,'Exact reset');
   const rec={schemaVersion:'1',id,checkedAt:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),modelSha256:hash(raw),geometrySha256:meta.artifacts['geometry.bin'],completeBoundsMm:{min:box.min.toArray(),max:box.max.toArray(),size},targetMm:target,toleranceMm:.15,status:'preview-geometry-contract-passed',method:'Actual createManufacturerModel / Three.Box3 including derived board/connectors/labels. Texture loader stub; no browser/GPU/photo-fit acceptance.',unknownLayout:'U095 photographed board carries11x3mm author UNKNOWN on physically supported back area. Other estimated boards carry14x4mm markers. Photo art does not establish engineering layout.',inputBoundary:'No controls, guest outputs or connected anchors',inspection:'Native covers and their printed surfaces separate; board/packages/soldered sockets/optics remain rigid. Source-visible recessed fastener head follows back cover; hidden shaft unknown; exact reset passed.',sourceScope:'Five exact SKU native cases retained rigidly. U095 PCB is actual-photo polygon and separate package envelopes, not PCB engineering CAD. Other board outlines/clearances remain UNKNOWN author estimates.',browserValidation:'pending',limitations:meta.limitations};
   if(process.argv.includes('--write'))await writeFile(new URL(`../docs/platform/evidence/${id}/assembly-check.json`,import.meta.url),JSON.stringify(rec,null,2)+'\n');
   console.log(JSON.stringify({id,modelSha256:hash(raw),sizeMm:size,artifacts:Object.keys(meta.artifacts).length,status:'passed'}));
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.texture;}

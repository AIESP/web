// Actual Three loader assembly checks; texture decoding stubbed, no browser/GPU acceptance.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-chain-rgb-u218','m5stack-chain-mono-u217','m5stack-chain-buzzer-u224','m5stack-chain-pir-u225','m5stack-chain-switch-u227'];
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
   const pcb=model.parts['pcb-main'];assert.equal(pcb.userData.kind,'pcb-placeholder');assert.equal(pcb.userData.label,'UNKNOWN');
   const legend=[];pcb.traverse(part=>{if(part.name.includes('-unknown-'))legend.push(part);});assert.equal(legend.length,2);
   for(const part of legend){assert.ok(!model.group.userData.shellMeshes.includes(part));assert.ok(part.geometry.parameters.width>=14&&part.geometry.parameters.height>=3.8);}
   for(const name of ['chain-in','chain-out']){const socket=meta.derivedParts.find(part=>part.id===name);assert.equal(socket.allowConnections,false);const normal=new THREE.Vector3(0,0,1).applyEuler(new THREE.Euler(...socket.geometry.rotation));assert.ok(normal.distanceTo(new THREE.Vector3(0,0,-1))<1e-6,'Actual down-facing mouth from bottom reference');}
   const box=new THREE.Box3().setFromObject(model.group),size=box.getSize(new THREE.Vector3()).toArray(),target=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth];for(let a=0;a<3;a++)assert.ok(Math.abs(size[a]-target[a])<=.15,`${id} complete axis${a} ${size[a]}`);
   for(const part of meta.derivedParts.filter(p=>p.kind==='label'))assert.ok(!model.group.userData.shellMeshes.includes(model.parts[part.id]),'Paper/optical reference excluded from shell recolor');
   const original=new Map(model.group.children.map(part=>[part,part.position.toArray()])),fixed=['pcb-main','chain-in','chain-out'].map(name=>[model.parts[name],model.parts[name].position.toArray()]);
   assert.ok(model.group.userData.inspection);for(const progress of [1,.5,0]){model.group.userData.inspection.setProgress(progress);for(const[part,pos]of fixed)assert.deepEqual(part.position.toArray(),pos,'PCB and ports stay rigid while covers separate');}for(const[part,pos]of original)assert.deepEqual(part.position.toArray(),pos,'Exact reset');
   const rec={schemaVersion:'1',id,checkedAt:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),modelSha256:hash(raw),geometrySha256:meta.artifacts['geometry.bin'],completeBoundsMm:{min:box.min.toArray(),max:box.max.toArray(),size},targetMm:target,toleranceMm:.15,status:'preview-geometry-contract-passed',method:'Actual createManufacturerModel / Three.Box3 including derived board/connectors/labels. Texture loader stub; no browser/GPU/photo-fit acceptance.',unknownLayout:'Both actual estimated board faces carry14x3.8mm bold UNKNOWN; hidden target layout remains unknown.',inputBoundary:'No controls, guest outputs or connected anchors',inspection:'Covers/paper separate, PCB and both sockets remain rigid, exact reset passed.',sourceScope:'U205 related lower23.9mm is never rescaled to the24mm rounded specification. Target caps/packages are photo/drawing estimates.',browserValidation:'pending',limitations:meta.limitations};
   if(process.argv.includes('--write'))await writeFile(new URL(`../docs/platform/evidence/${id}/assembly-check.json`,import.meta.url),JSON.stringify(rec,null,2)+'\n');
   console.log(JSON.stringify({id,modelSha256:hash(raw),sizeMm:size,artifacts:Object.keys(meta.artifacts).length,status:'passed'}));
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.texture;}

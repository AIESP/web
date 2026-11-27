// Full geometry/inspection/material checks using the real model loader.
// Local texture decoding is replaced; no WebGL or photo-fit acceptance is claimed.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-atomic-portabc-a130','m5stack-atomic-rs485-a131','m5stack-atomic-rs232-a136','m5stack-atomic-tfcard-a135','m5stack-atomic-canbus-a103'];
const root=new URL('../web/platform/',import.meta.url),digest=b=>createHash('sha256').update(b).digest('hex');
const saved={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
try {
 globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){}})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const base=new URL(`assets/${id}/`,root),meta=JSON.parse(await readFile(new URL('model.json',base),'utf8'));
  for(const[file,hash]of Object.entries(meta.artifacts))assert.equal(digest(await readFile(new URL(file,base))),hash,`${id}/${file}`);
  const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}},null);
  try {
   await model.ready;assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.buttons.length,0);assert.equal(Object.keys(model.connectors).length,0);
   assert.equal(meta.connectorAnchors.every(p=>p.allowConnections===false),true,'Unverified physical pin direction must not create connected wires');
   const pcb=model.group.getObjectByName('pcb-main');assert.ok(pcb);const native=meta.parts.find(p=>p.name==='pcb-main');for(let a=0;a<3;a++){assert.ok(Math.abs(native.boundsMm[0][a]-[-10,-21.9,1.5][a])<.00005);assert.ok(Math.abs(native.boundsMm[1][a]-[10,21.9,2.5][a])<.00005);}for(const side of ['front','back']){const legend=model.group.getObjectByName('pcb-unknown-'+side),declaration=meta.derivedParts.find(p=>p.id==='pcb-unknown-'+side);assert.ok(legend,'Unknown layout remains on actual template board faces');assert.equal(declaration.kind,'label');assert.equal(declaration.texture,'unknown-label.png');assert.deepEqual(declaration.geometry.sizeMm,[15,3.8]);assert.equal(legend.material.alphaTest,.5);assert.ok(!model.group.userData.shellMeshes.includes(legend),'Independent legend excluded from shell recolor');}
   assert.equal(meta.parts.filter(p=>p.name.startsWith('bus-pin-')).length,9);
   const box=new THREE.Box3().setFromObject(model.group),size=box.getSize(new THREE.Vector3()).toArray();for(let a=0;a<3;a++)assert.ok(Math.abs(size[a]-[24,48,17.5][a])<.1,`${id} complete axis${a}: ${size[a]}`);
   const original=model.group.children.map(p=>[p,p.position.clone()]);assert.ok(model.group.userData.inspection);model.group.userData.inspection.setProgress(1);for(const part of original.filter(([p])=>p.name==='pcb-main'||p.name.startsWith('bus-pin-')))assert.deepEqual(part[0].position.toArray(),part[1].toArray(),'Headers stay rigid with their board');
   model.group.userData.inspection.setProgress(.5);model.group.userData.inspection.setProgress(0);for(const[p,pos]of original)assert.deepEqual(p.position.toArray(),pos.toArray(),'Exact assembly reset');
   const paper=model.group.getObjectByName('top-paper');if(paper)assert.ok(!model.group.userData.shellMeshes.includes(paper),'Paper excluded from recolor');
   const rec={schemaVersion:'1',id,checkedAt:new Date().toISOString(),modelSha256:digest(await readFile(new URL('model.json',base))),geometrySha256:meta.artifacts['geometry.bin'],completeBoundsMm:{min:box.min.toArray(),max:box.max.toArray(),size},targetMm:[24,48,17.5],toleranceMm:.1,status:'geometry-contract-passed',method:'Real createManufacturerModel/Three.Box3 includes generated shell/native common board/derived connectors. Texture loader test double; no GPU or photo correspondence claim.',unknownLayout:'marked on both actual template board faces',inputBoundary:'no controls or connected anchors',inspectionReset:'passed',browserValidation:'pending',limitations:meta.limitations};
   if(process.argv.includes('--write'))await writeFile(new URL(`../docs/platform/evidence/${id}/assembly-check.json`,import.meta.url),JSON.stringify(rec,null,2)+'\n');
   console.log(JSON.stringify({id,sizeMm:size,artifacts:Object.keys(meta.artifacts).length,inspection:'passed',browser:'pending'}));
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.texture;}

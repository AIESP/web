// Geometry/material/inspection verification with real Three.js scene objects.
// Texture decoding is stubbed here; this does not claim WebGL/photo/UI acceptance.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-pahub-u040b-v21','m5stack-unit-pbhub-u041b','m5stack-unit-chainbus-u212','m5stack-unit-dual-button-u025','m5stack-unit-relay-u023'];
const platform=new URL('../web/platform/',import.meta.url),digest=b=>createHash('sha256').update(b).digest('hex');
const original={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
const results=[];
try {
 globalThis.fetch=async input=>new Response(await readFile(new URL(input)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids) {
  const base=new URL(`assets/${id}/`,platform),meta=JSON.parse(await readFile(new URL('model.json',base),'utf8'));
  for(const [file,hash]of Object.entries(meta.artifacts))assert.equal(digest(await readFile(new URL(file,base))),hash,`${id}/${file}: artifact changed`);
  const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}},null);
  try {
   await model.ready;assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.buttons.length,0,'Visual-only accessories must not expose host control inputs');
   assert.equal(Object.keys(model.connectors).length,0,'Unverified pin1 orientation must never create connected cable anchors');
   const pcb=model.group.getObjectByName('pcb-main');assert.ok(pcb);assert.equal(pcb.userData.label,'UNKNOWN');assert.ok(pcb.children.some(x=>x.name.includes('unknown')),'UNKNOWN retains an actual supported label surface');
   model.group.updateMatrixWorld(true);
   const bounds=new THREE.Box3().setFromObject(model.group),size=bounds.getSize(new THREE.Vector3()).toArray(),target=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth];
   for(let axis=0;axis<3;axis++)assert.ok(Math.abs(size[axis]-target[axis])<=.10,`${id}: complete axis ${axis} ${size[axis]} vs ${target[axis]}`);
   const parts=model.group.children.map(part=>[part,part.position.clone()]);const pcbPosition=pcb.position.clone();
   assert.ok(model.group.userData.inspection);model.group.userData.inspection.setProgress(1);assert.deepEqual(pcb.position.toArray(),pcbPosition.toArray(),'PCB assembly remains anchored while shell separates');
   model.group.userData.inspection.setProgress(.4);model.group.userData.inspection.setProgress(0);for(const [part,pos]of parts)assert.deepEqual(part.position.toArray(),pos.toArray(),'Inspection reset restores exact assembly');
   const paper=model.group.getObjectByName('back-paper');assert.ok(paper);assert.ok(!model.group.userData.shellMeshes.includes(paper),'Printed label remains outside shell recolor set');
   results.push({id,modelSha256:digest(await readFile(new URL('model.json',base))),geometrySha256:meta.artifacts['geometry.bin'],completeBoundsMm:{min:bounds.min.toArray(),max:bounds.max.toArray(),size},targetMm:target,toleranceMm:.10,artifactHashes:'passed',inputBoundary:'visual-only; no controls/connected anchors',inspectionReset:'passed',browserPhotoValidation:'pending'});
  } finally {model.dispose();}
 }
 console.log(JSON.stringify(results,null,2));
 if(process.argv.includes('--write'))for(const result of results)await writeFile(new URL(`../docs/platform/evidence/${result.id}/assembly-check.json`,import.meta.url),JSON.stringify({schemaVersion:'1',checkedAt:new Date().toISOString(),method:'Actual createManufacturerModel/Three.Box3 with local geometry and texture loader test double; includes derived geometry; no GPU/browser/photo-fit claim',...result},null,2)+'\n');
} finally {globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.texture;}

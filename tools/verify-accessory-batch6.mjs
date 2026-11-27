// Validate the real Three assembly. Texture decoding is stubbed: this is not GPU/browser acceptance.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-accel-u056','m5stack-unit-color-u009','m5stack-unit-tof-u010','m5stack-unit-tvoc-u088','m5stack-unit-rfid2-u031b'];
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
   const legend=[];pcb.traverse(part=>{if(part.name.includes('-unknown-'))legend.push(part);});assert.ok(legend.length>=1);
   for(const part of legend){assert.ok(!model.group.userData.shellMeshes.includes(part));assert.ok(part.geometry.parameters.width>=15&&part.geometry.parameters.height>=3.8);}
   const socket=meta.derivedParts.find(part=>part.id==='grove');assert.equal(socket.housingVariant,'open-roof');assert.equal(socket.allowConnections,false);assert.deepEqual(socket.geometry.rotation,[Math.PI/2,0,0]);
   const box=new THREE.Box3().setFromObject(model.group),size=box.getSize(new THREE.Vector3()).toArray(),target=[24,meta.dimensions.height,8];for(let a=0;a<3;a++)assert.ok(Math.abs(size[a]-target[a])<=.08,`${id} complete axis${a} ${size[a]}`);
   for(const part of meta.parts.filter(p=>p.role==='label'))assert.ok(!model.group.userData.shellMeshes.includes(model.parts[part.name]),'Printed surface excluded from shell recolor');
   const original=new Map(model.group.children.map(part=>[part,part.position.toArray()]));const pcbPos=pcb.position.toArray(),grove=model.parts.grove,grovePos=grove.position.toArray();
   assert.ok(model.group.userData.inspection);for(const progress of [1,.5,0]){model.group.userData.inspection.setProgress(progress);assert.deepEqual(pcb.position.toArray(),pcbPos);assert.deepEqual(grove.position.toArray(),grovePos);}for(const[part,pos]of original)assert.deepEqual(part.position.toArray(),pos,'Exact reset without cumulative drift');
   const rec={schemaVersion:'1',id,checkedAt:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),modelSha256:hash(raw),geometrySha256:meta.artifacts['geometry.bin'],completeBoundsMm:{min:box.min.toArray(),max:box.max.toArray(),size},targetMm:target,toleranceMm:.08,status:'geometry-contract-passed',method:'Actual createManufacturerModel / Three.Box3 including all derived components and transformations. Local texture-loader test double; no GPU/browser/photo-fit acceptance.',unknownLayout:'Readable15x3.8mm UNKNOWN on actual estimated PCB face; 512x128 bold100px canvas legend. Hidden layout remains unknown.',inputBoundary:'No controls or connected anchors',inspection:'PCB/Grove remain one fixed assembly while shell/paper/visible screw move; exact reset passed.',browserValidation:'pending',limitations:meta.limitations};
   if(process.argv.includes('--write'))await writeFile(new URL(`../docs/platform/evidence/${id}/assembly-check.json`,import.meta.url),JSON.stringify(rec,null,2)+'\n');
   console.log(JSON.stringify({id,modelSha256:hash(raw),sizeMm:size,artifacts:Object.keys(meta.artifacts).length,status:'passed'}));
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.texture;}

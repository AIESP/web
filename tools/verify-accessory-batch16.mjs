// Actual Three loader assembly checks; texture decoding stubbed, no browser/GPU acceptance.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-cardkb-u035b-v11','m5stack-unit-bytebutton-u192','m5stack-unit-byteswitch-u191','m5stack-unit-8angle-u154','m5stack-unit-8encoder-u153'];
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
   const pcb=model.parts['pcb-main'];assert.ok(pcb);
   if(id.includes('cardkb')){assert.ok(model.parts['pcb-unknown-back']);assert.equal(meta.parts.filter(p=>p.name.startsWith('key-')&&p.name.endsWith('-contact')).length,50);assert.equal(model.group.userData.inspection,null);}else{assert.equal(pcb.userData.label,'UNKNOWN');const legend=[];pcb.traverse(p=>{if(p.name.includes('-unknown-'))legend.push(p);});assert.equal(legend.length,2);assert.ok(model.group.userData.inspection);}
   for(const socket of meta.derivedParts.filter(p=>p.kind==='connector-visual')){assert.equal(socket.allowConnections,false);const normal=new THREE.Vector3(0,0,1).applyEuler(new THREE.Euler(...socket.geometry.rotation));assert.ok(Math.abs(normal.x)>0.999&&Math.abs(normal.z)<1e-6,'Actual end-facing mouths');}
   if(!id.includes('cardkb')){model.group.updateMatrixWorld(true);const centers=id.includes('byte')?[-32,32]:[-52];for(const x of centers)for(const y of [-8,8])for(const [dx,dy]of [[0,0],[1.8,0],[-1.8,0],[0,1.8],[0,-1.8]]){const ray=new THREE.Raycaster(new THREE.Vector3(x+dx,y+dy,50),new THREE.Vector3(0,0,-1));assert.equal(ray.intersectObject(pcb,true).length,0,'Photographed clear mounting-hole sightline stays clear of UNKNOWN envelope');}}
   const box=new THREE.Box3().setFromObject(model.group),size=box.getSize(new THREE.Vector3()).toArray(),target=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth];for(let a=0;a<3;a++)assert.ok(Math.abs(size[a]-target[a])<=.15,`${id} complete axis${a} ${size[a]}`);
   for(const part of meta.derivedParts.filter(p=>p.kind==='label'))assert.ok(!model.group.userData.shellMeshes.includes(model.parts[part.id]),'Paper/optical reference excluded from shell recolor');
   const original=new Map(model.group.children.map(p=>[p,p.position.toArray()])),fixed=meta.derivedParts.filter(p=>p.id==='pcb-main'||p.kind==='connector-visual').map(p=>[model.parts[p.id],model.parts[p.id].position.toArray()]);
   if(model.group.userData.inspection){for(const progress of [1,.5,0]){model.group.userData.inspection.setProgress(progress);for(const[part,pos]of fixed)assert.deepEqual(part.position.toArray(),pos,'PCB and sockets stay rigid');}for(const[part,pos]of original)assert.deepEqual(part.position.toArray(),pos,'Exact reset');}
   const rec={schemaVersion:'1',id,checkedAt:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),modelSha256:hash(raw),geometrySha256:meta.artifacts['geometry.bin'],completeBoundsMm:{min:box.min.toArray(),max:box.max.toArray(),size},targetMm:target,toleranceMm:.15,status:'preview-geometry-contract-passed',method:'Actual createManufacturerModel / Three.Box3 including derived board/connectors/labels. Texture loader stub; no browser/GPU/photo-fit acceptance.',unknownLayout:'Estimated internal boards carry26/30x5mm UNKNOWN; CardKB has18x4mm author UNKNOWN on back face. Known photographic art does not establish engineering layout.',inputBoundary:'No controls, guest outputs or connected anchors',inspection:'Native covers/paper separate while board/soldered sockets remain fixed; exact reset. Bare CardKB has no removable cover/false exploded state.',sourceScope:'Four exact SKU native cases retained rigidly. U153/U154 CAD10mm case depth vs drawing8mm conflict explicit; CardKB board and all controls are independent photo/dimension envelopes.',browserValidation:'pending',limitations:meta.limitations};
   if(process.argv.includes('--write'))await writeFile(new URL(`../docs/platform/evidence/${id}/assembly-check.json`,import.meta.url),JSON.stringify(rec,null,2)+'\n');
   console.log(JSON.stringify({id,modelSha256:hash(raw),sizeMm:size,artifacts:Object.keys(meta.artifacts).length,status:'passed'}));
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.texture;}

// Actual Three loader assembly checks; texture decoding stubbed, no browser/GPU acceptance.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-mini-can-u179','m5stack-unit-joystick2-u024v2','m5stack-unit-tube-pressure-u130','m5stack-unit-thermal-u016','m5stack-unit-mini-oled-u166'];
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
   for(const part of meta.parts)assert.equal(model.group.userData.shellMeshes.includes(model.parts[part.name]),part.role==='shell','Only actual case shells are recoloured');if(id.includes('mini-oled'))assert.equal(model.group.userData.shellMeshes.length,0,'Bare board/display has no invented case to recolour');
   if(meta.derivedParts.some(p=>p.id==='pcb-unknown-back')){assert.ok(model.parts['pcb-unknown-back']);const marker=meta.derivedParts.find(p=>p.id==='pcb-unknown-back');const [mx,my,mz]=marker.geometry.centerMm,[mw,mh]=marker.geometry.sizeMm;for(const dx of[-mw/2,0,mw/2])for(const dy of[-mh/2,0,mh/2]){model.group.updateMatrixWorld(true);const ray=new THREE.Raycaster(new THREE.Vector3(mx+dx,my+dy,10),new THREE.Vector3(0,0,-1));assert.ok(ray.intersectObject(pcb,true).length,'Board supports author UNKNOWN marker');}}else{assert.equal(pcb.userData.label,'UNKNOWN');}
   for(const socket of meta.derivedParts.filter(p=>p.kind==='connector-visual')){assert.equal(socket.allowConnections,false);const normal=new THREE.Vector3(0,0,1).applyEuler(new THREE.Euler(...socket.geometry.rotation)),anchor=meta.connectorAnchors.find(a=>a.id===socket.id);assert.ok(normal.distanceTo(new THREE.Vector3(...anchor.outwardNormal))<1e-6,'Actual Grove mouth follows recorded outward direction');}
   model.group.updateMatrixWorld(true);if(!id.includes('mini-oled')){const line=-meta.dimensions.height/2+12;for(const x of[-8,8])for(const[dx,dy]of[[0,0],[1.7,0],[-1.7,0],[0,1.7],[0,-1.7]]){const ray=new THREE.Raycaster(new THREE.Vector3(x+dx,line+dy,50),new THREE.Vector3(0,0,-1));assert.equal(ray.intersectObject(pcb,true).length,0,'Case mounting paths remain clear');}}
   assert.equal(meta.presentation.screen,undefined);for(const p of [...meta.parts,...meta.derivedParts])assert.equal(p.ledIndex,undefined);
   if(id.includes('mini-can')){const housing=model.parts['terminal-4p-housing'];const ray=new THREE.Raycaster(new THREE.Vector3(0,6.5,20),new THREE.Vector3(0,0,-1));assert.ok(ray.intersectObject(housing,true).length,'Target terminal housing covers the native aperture opening; no missing-body slit showing PCB marker');}
   const box=new THREE.Box3().setFromObject(model.group),size=box.getSize(new THREE.Vector3()).toArray(),target=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth];for(let a=0;a<3;a++)assert.ok(Math.abs(size[a]-target[a])<=.15,`${id} complete axis${a} ${size[a]}`);
   for(const part of meta.derivedParts.filter(p=>p.kind==='label'))assert.ok(!model.group.userData.shellMeshes.includes(model.parts[part.id]),'Paper/optical reference excluded from shell recolor');
   const moving=new Set(meta.presentation.inspectionGroups.flatMap(g=>g.parts)),original=new Map(model.group.children.map(p=>[p,p.position.toArray()])),fixed=[...meta.parts.map(p=>p.name),...meta.derivedParts.map(p=>p.id)].filter(name=>!moving.has(name)).map(name=>[model.parts[name],model.parts[name].position.toArray()]);
   for(const progress of[1,.5,0]){model.group.userData.inspection.setProgress(progress);for(const [part,pos]of fixed)assert.deepEqual(part.position.toArray(),pos,'Board, packages and soldered sockets stay rigid');}for(const[part,pos]of original)assert.deepEqual(part.position.toArray(),pos,'Exact reset');
   const rec={schemaVersion:'1',id,checkedAt:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),modelSha256:hash(raw),geometrySha256:meta.artifacts['geometry.bin'],completeBoundsMm:{min:box.min.toArray(),max:box.max.toArray(),size},targetMm:target,toleranceMm:.15,status:'preview-geometry-contract-passed',method:'Actual createManufacturerModel / Three.Box3 including derived board/connectors/labels. Texture loader stub; no browser/GPU/photo-fit acceptance.',unknownLayout:'U130 actual-photo outline and U166 drawing/photo board carry independent author UNKNOWN on supported back areas; other estimates carry14x4 markers. Known appearance/dimensions do not establish board engineering.',inputBoundary:'No controls, guest outputs or connected anchors',inspection:'Native covers and their printed surfaces separate; board/packages/soldered sockets/optics remain rigid. Source-visible recessed fastener head follows back cover; hidden shaft unknown; exact reset passed.',sourceScope:'Four exact SKU native cases plus Joystick2 cap/lens rigid. U166 drawing/photo bare-board reconstruction. All engineering unknowns remain explicit.',browserValidation:'pending',limitations:meta.limitations};
   if(process.argv.includes('--write'))await writeFile(new URL(`../docs/platform/evidence/${id}/assembly-check.json`,import.meta.url),JSON.stringify(rec,null,2)+'\n');
   console.log(JSON.stringify({id,modelSha256:hash(raw),sizeMm:size,artifacts:Object.keys(meta.artifacts).length,status:'passed'}));
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.texture;}

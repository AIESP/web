// Actual Three loader assembly checks; texture decoding stubbed, no browser/GPU acceptance.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-neo-hex-a045b','m5stack-unit-mini-fan-u063','m5stack-unit-rca-u155','m5stack-unit-mini-tof90-u196','m5stack-unit-zigbee-u110'];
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
   const pcb=model.parts['pcb-main'];assert.ok(pcb);const plan=JSON.parse(await readFile(new URL('model-plan.json',base))),inspector=model.group.userData.inspection;assert.equal(Boolean(inspector),meta.presentation.inspectionGroups.length>0);
   for(const part of meta.parts)assert.equal(model.group.userData.shellMeshes.includes(model.parts[part.name]),part.role==='shell','Only actual case shells are recoloured');if(id.includes('neo-hex'))assert.equal(model.group.userData.shellMeshes.length,0,'Bare board/display has no invented case to recolour');
   const markers=meta.derivedParts.filter(p=>p.kind==='label'&&/^(pcb-unknown|motor-unknown)/.test(p.id));
   if(!markers.length)assert.equal(pcb.userData.label,'UNKNOWN');
   for(const marker of markers){const object=model.parts[marker.id],support=marker.id.includes('perpendicular')?model.parts['pcb-sensor-perpendicular-unknown']:marker.id.includes('motor-unknown')?model.parts['motor-unknown-visible-envelope']:pcb;assert.ok(object&&support);const rotation=new THREE.Euler(...marker.geometry.rotation),normal=new THREE.Vector3(0,0,1).applyEuler(rotation),[w,h]=marker.geometry.sizeMm;for(const x of[-w/2,0,w/2])for(const y of[-h/2,0,h/2]){const p=new THREE.Vector3(x,y,0).applyEuler(rotation).add(new THREE.Vector3(...marker.geometry.centerMm));model.group.updateMatrixWorld(true);const ray=new THREE.Raycaster(p.addScaledVector(normal,4),normal.clone().negate());assert.ok(ray.intersectObject(support,true).length,marker.id+' actual supported marker');}}
   for(const socket of meta.derivedParts.filter(p=>p.kind==='connector-visual')){assert.equal(socket.allowConnections,false);const normal=new THREE.Vector3(0,0,1).applyEuler(new THREE.Euler(...socket.geometry.rotation)),anchor=meta.connectorAnchors.find(a=>a.id===socket.id);assert.ok(normal.distanceTo(new THREE.Vector3(...anchor.outwardNormal))<1e-6,'Actual cavity follows per-port source outward normal');}
   model.group.updateMatrixWorld(true);if(!id.includes('neo-hex')){const line=-plan.referenceDimensions.caseMm[1]/2+12,locations=[[-8,line],[8,line],...(id.includes('zigbee')?[[-8,26],[8,26]]:[])];for(const[x,y]of locations)for(const[dx,dy]of[[0,0],[1.6,0],[-1.6,0],[0,1.6],[0,-1.6]]){const ray=new THREE.Raycaster(new THREE.Vector3(x+dx,y+dy,50),new THREE.Vector3(0,0,-1));assert.equal(ray.intersectObject(pcb,true).length,0,'Native mounting paths clear of UNKNOWN envelope');}}
   assert.equal(meta.presentation.screen,undefined);for(const p of [...meta.parts,...meta.derivedParts])assert.equal(p.ledIndex,undefined);
   const box=new THREE.Box3().setFromObject(model.group),size=box.getSize(new THREE.Vector3()).toArray(),target=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth];for(let a=0;a<3;a++)assert.ok(Math.abs(size[a]-target[a])<=.15,`${id} complete axis${a} ${size[a]}`);
   for(const part of meta.derivedParts.filter(p=>p.kind==='label'))assert.ok(!model.group.userData.shellMeshes.includes(model.parts[part.id]),'Paper/optical reference excluded from shell recolor');
   const moving=new Set(meta.presentation.inspectionGroups.flatMap(g=>g.parts)),original=new Map(model.group.children.map(p=>[p,p.position.toArray()])),fixed=[...meta.parts.map(p=>p.name),...meta.derivedParts.map(p=>p.id)].filter(name=>!moving.has(name)).map(name=>[model.parts[name],model.parts[name].position.toArray()]);
   for(const progress of(inspector?[1,.5,0]:[0])){inspector?.setProgress(progress);for(const [part,pos]of fixed)assert.deepEqual(part.position.toArray(),pos,'Board, packages and soldered sockets stay rigid');}for(const[part,pos]of original)assert.deepEqual(part.position.toArray(),pos,'Exact reset');
   const rec={schemaVersion:'1',id,checkedAt:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),modelSha256:hash(raw),geometrySha256:meta.artifacts['geometry.bin'],completeBoundsMm:{min:box.min.toArray(),max:box.max.toArray(),size},targetMm:target,toleranceMm:.15,status:'preview-geometry-contract-passed',method:'Actual createManufacturerModel / Three.Box3 including derived board/connectors/labels. Texture loader stub; no browser/GPU/photo-fit acceptance.',unknownLayout:'A045B source drawing/photo bareboard has front inter-row authorUNKNOWN. RCA photo surface on estimated board, ToF90 two perpendicular UNKNOWN carriers; no engineering layers inferred. Fan/Zigbee UNKNOWN envelope markers.',inputBoundary:'No controls, guest outputs or connected anchors',inspection:inspector?'Native covers/paper and visibleheads separate for viewing; boards/soldered ports/sensor/RF/shaft parts rigid, hidden mounts/teardown unknown; exactreset passed.':'Bare board has no covers or inspectionUI. Allpartsrigid, no invented explosion or disassembly.',sourceScope:'Four exact SKU native cases, ToF90 native lightguide; NeoHEX manufacturer2D/drawing/photo reconstruction. Source actual envelope differs from abbreviated rawsize on NeoHEX/Fan/RCA; all engineering unknowns explicit.',browserValidation:'pending',limitations:meta.limitations};
   if(process.argv.includes('--write'))await writeFile(new URL(`../docs/platform/evidence/${id}/assembly-check.json`,import.meta.url),JSON.stringify(rec,null,2)+'\n');
   console.log(JSON.stringify({id,modelSha256:hash(raw),sizeMm:size,artifacts:Object.keys(meta.artifacts).length,status:'passed'}));
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.texture;}

// Actual Three.js loader/Box3/material/inspection check. Texture decoding is a
// local test double, so this does not certify GPU rendering or photo alignment.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
const ids=['m5stack-unit-extio2-u011b','m5stack-unit-audio-player-u197','m5stack-unit-midi-u187','m5stack-camera-battery-a068','m5stack-unit-finger-u008'];
const platform=new URL('../web/platform/',import.meta.url),sha=b=>createHash('sha256').update(b).digest('hex');
const original={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync};
try {
 globalThis.fetch=async input=>new Response(await readFile(new URL(input)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const base=new URL(`assets/${id}/`,platform),meta=JSON.parse(await readFile(new URL('model.json',base),'utf8'));
  for(const [file,h]of Object.entries(meta.artifacts))assert.equal(sha(await readFile(new URL(file,base))),h,`${id}: changed ${file}`);
  const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}},null);
  try {
   await model.ready;assert.equal(model.group.userData.inspectionError,undefined);
   assert.equal(model.buttons.length,0,'Visual-only hardware must expose no synthetic controls');assert.deepEqual(Object.keys(model.connectors),[],'Unverified socket orientation must not create connected wires');
   assert.ok(meta.connectorAnchors.length>=1);assert.ok(meta.connectorAnchors.every(a=>a.allowConnections===false&&a.sourceIds.length),'Every port must retain explicit unresolved orientation/source state');
   const pcb=model.group.getObjectByName(id==='m5stack-camera-battery-a068'?'battery-cell':'pcb-main');assert.ok(pcb);if(id==='m5stack-camera-battery-a068'){
    const marker=model.group.getObjectByName('battery-cell-unknown-back');assert.ok(marker?.isMesh&&marker.material.map&&marker.geometry.getAttribute('position').count>0,'Battery internals retain an actual textured UNKNOWN surface');assert.equal(model.group.getObjectByName('pcb-main'),undefined,'A battery must not acquire an invented PCB to satisfy a checker');model.group.updateMatrixWorld(true);
    const normal=new THREE.Vector3(0,0,1).transformDirection(marker.matrixWorld);
    for(const x of[-6.5,0,6.5])for(const y of[-1.2,0,1.2]){const origin=new THREE.Vector3(x,y,0).applyMatrix4(marker.matrixWorld).addScaledVector(normal,.1),hit=new THREE.Raycaster(origin,normal.clone().negate(),.001,.14).intersectObject(pcb,true)[0];assert.ok(hit,'The UNKNOWN label must be supported by the actual estimated cell foil reverse');}
   }else{assert.equal(pcb.userData.label,'UNKNOWN');assert.ok(pcb.children.some(c=>c.name==='pcb-main-unknown-back'));}
   const photos=meta.parts.filter(p=>p.texture);const labels=meta.derivedParts.filter(p=>p.kind==='label');assert.ok(photos.length+labels.length);for(const p of photos){const surface=model.group.getObjectByName(p.name+'-photo-surface');assert.ok(surface?.geometry.getAttribute('position').count>0,'Every native photo must select its actual plane');}for(const p of labels)assert.ok(model.group.getObjectByName(p.id)?.isMesh,'Each source label has a real carrier');
   const shells=model.group.userData.shellMeshes||[],protectedMaterials=[];model.group.traverse(o=>{if(o.isMesh&&!shells.includes(o))for(const m of [].concat(o.material))protectedMaterials.push([m,m.color?.getHex(),m.opacity]);});for(const shell of [{color:'#d7ab52',opacity:1,finish:'metal'},{color:'#8456cf',opacity:.36,finish:'plastic'},null])for(const mesh of shells)applyShellAppearance(mesh,shell?{shell}:null);for(const [m,color,opacity]of protectedMaterials){assert.equal(m.color?.getHex(),color,'PCB/paper/diffuser/connector tint isolation');assert.equal(m.opacity,opacity);}
   model.group.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(model.group),size=box.getSize(new THREE.Vector3()).toArray(),target=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth];
   const plan=JSON.parse(await readFile(new URL('model-plan.json',base),'utf8')),sourceTarget=plan.sourceTargets;const dimensions=target.map((value,axis)=>({axis,targetMm:value,measuredMm:size[axis],errorMm:Math.abs(size[axis]-value),toleranceMm:.12,pass:Math.abs(size[axis]-value)<=.12}));const independentDimensions=sourceTarget.wholeKitNominalMm?sourceTarget.wholeKitNominalMm.map((value,axis)=>({axis,sourceMm:value,measuredMm:size[axis],errorMm:Math.abs(size[axis]-value),toleranceMm:sourceTarget.toleranceMm,pass:Math.abs(size[axis]-value)<=sourceTarget.toleranceMm})):null;assert.ok(independentDimensions===null||independentDimensions.every(x=>x.pass),'Independent source envelope exceeded');
   const before=model.group.children.map(p=>[p,p.position.clone()]);const board=pcb.position.clone();assert.ok(model.group.userData.inspection);model.group.userData.inspection.setProgress(1);if(id!=='m5stack-camera-battery-a068')assert.deepEqual(pcb.position.toArray(),board.toArray());
   model.group.userData.inspection.setProgress(.5);model.group.userData.inspection.setProgress(0);for(const[p,v]of before)assert.deepEqual(p.position.toArray(),v.toArray(),'Inspection reset must restore all original transforms');
   for(const p of meta.parts){assert.ok(p.vertexCount>0&&p.vertexCount%3===0);assert.ok(p.boundsMm.flat().every(Number.isFinite));}
   const result={schemaVersion:'1',productId:id,modelSha256:sha(await readFile(new URL('model.json',base))),geometrySha256:meta.artifacts['geometry.bin'],method:'Actual createManufacturerModel/Three.Box3; includes all derived board/cell/cavity/socket/fastener geometry. Texture loader test double, no GPU/browser claim.',completeBoundsMm:{min:box.min.toArray(),max:box.max.toArray(),size},reconstructionEnvelopeTargetMm:target,dimensions,independentDimensions,independentWholeKitScope:sourceTarget.basis,envelopeScope:JSON.parse(await readFile(new URL('model-plan.json',base),'utf8')).extentScope,hashes:'passed',materialIsolation:'passed actual gold/purple/reset',unknownLabelSurface:id==='m5stack-camera-battery-a068'?'present-on-supported-reverse-cell-face; no invented PCB':'present-on-supported-reverse-PCB-face',inputBoundary:'visual-only/no controls/no connected wire anchors',inspectionReset:'passed',sameViewPhotoOverlay:'pending-browser-GPU-review'};
   console.log(JSON.stringify(result));if(process.argv.includes('--write'))await writeFile(new URL(`../docs/platform/evidence/${id}/assembly-check.json`,import.meta.url),JSON.stringify(result,null,2)+'\n');
   assert.ok(dimensions.every(x=>x.pass),`${id}: complete assembly mismatch ${size} vs ${target}`);
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.load;}

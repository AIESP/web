// Probe actual assembled socket mouths; no render substitute or connected wire.
import assert from 'node:assert/strict';
import {readFile,writeFile}from'node:fs/promises';
import {createHash}from'node:crypto';
import * as THREE from'../web/platform/vendor/three.module.min.js';
import {createManufacturerModel}from'../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-extio2-u011b','m5stack-unit-audio-player-u197','m5stack-unit-midi-u187','m5stack-camera-battery-a068','m5stack-unit-finger-u008'];
const root=new URL('../',import.meta.url),platform=new URL('web/platform/',root),sha=b=>createHash('sha256').update(b).digest('hex');
const original={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync};
try{
 globalThis.fetch=async input=>new Response(await readFile(new URL(input)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const base=new URL(`assets/${id}/`,platform),bytes=await readFile(new URL('model.json',base)),plan=JSON.parse(await readFile(new URL('model-plan.json',base),'utf8'));
  const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}},null);
  try{
   await model.ready;model.group.updateMatrixWorld(true);const probes=[];
   const probe=(port,point,normal,openEnded=false,min=2,geometryScope='modeled-socket')=>{const n=new THREE.Vector3(...normal),start=new THREE.Vector3(...point).addScaledVector(n,.05),direction=n.clone().negate(),ray=new THREE.Raycaster(start,direction,0,10),hits=ray.intersectObject(model.group,true).filter(x=>x.object.visible),distance=hits[0]?.distance??null;probes.push({port,pointMm:point,outwardNormal:normal,firstHitMm:distance,firstHitPart:hits[0]?.object.name??null,minimumClearDepthMm:min,geometryScope,hiddenContactUnmodeled:openEnded,pass:(distance!==null&&distance>=min)||(openEnded&&distance===null)});};
   for(const p of plan.anchors){if(p.type==='HY2.0-4P')probe(p.id,p.centerMm,p.outwardNormal);else if(['3.5mm-stereo','3.5mm-MIDI','DIN-5-female','2x5-2.54mm-header'].includes(p.type))probe(p.id,p.centerMm,p.outwardNormal,true);else if(p.type==='microSD-slot')probe(p.id,p.centerMm,p.outwardNormal,true,.8,'native-case-aperture-only');}
   const result={schemaVersion:'1',id,modelSha256:sha(bytes),method:'Actual createManufacturerModel/Three.Raycaster in assembled state. Centerline rays from individually sourced socket/slot mouth into the physical cavity; all source-derived sockets remain non-connectable.',probes,status:probes.length?(probes.every(p=>p.pass)?'passed':'failed'):'not-applicable-no-modeled-mating-socket',scope:'At least2mm modeled centerline, microSD0.8mm native aperture only, not mating-fit/pin1/electrical verification. No-hit-within10mm is allowed only where hidden contact/cage is explicitly unmodeled. Battery factoryleadboundary has no modeled mating socket and is not-applicable.'};
   if(process.argv.includes('--write'))await writeFile(new URL(`docs/platform/evidence/${id}/cavity-check.json`,root),JSON.stringify(result,null,2)+'\n');
   console.log(id,probes.length+' actual socket centerline probes',result.status);assert.ok(probes.every(p=>p.pass),'Assembled native/derived geometry seals a declared mouth');
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.load;}

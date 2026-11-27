// Probe actual assembled socket mouths; no render substitute or connected wire.
import assert from 'node:assert/strict';
import {readFile,writeFile}from'node:fs/promises';
import {createHash}from'node:crypto';
import * as THREE from'../web/platform/vendor/three.module.min.js';
import {createManufacturerModel}from'../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-op180-u058','m5stack-unit-fingerprint2-u203','m5stack-unit-ain420ma-u162','m5stack-unit-dac2-u012b','m5stack-unit-id-u124'];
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
   for(const p of plan.anchors)if(p.type==='HY2.0-4P')probe(p.id,p.centerMm,p.outwardNormal);
   for(const t of plan.terminals||[])for(let i=0;i<t.count;i++){const point=[t.center[0]+(i-(t.count-1)/2)*t.pitchMm,t.center[1],t.center[2]+t.probeOffsetZMm];probe(t.id+':housing-channel-'+i,point,[0,1,0],false,2,'open-header-housing-channel-above-contact; not-pin1-or-wireentry');}
   const gap=plan.anchors.find(p=>p.type==='optical-interrupter-gap');let opticalGapMm=null;if(gap){const distances=[];for(const sign of[-1,1]){const ray=new THREE.Raycaster(new THREE.Vector3(...gap.centerMm),new THREE.Vector3(sign,0,0),0,10),hits=ray.intersectObject(model.group,true).filter(h=>h.object.visible);assert.ok(hits.length);distances.push(hits[0].distance);probes.push({port:'optical-gap-'+sign,pointMm:gap.centerMm,direction:[sign,0,0],firstHitMm:hits[0].distance,firstHitPart:hits[0].object.name,geometryScope:'fork-gap-only; no optical/electrical simulation',pass:hits[0].distance>=2});}opticalGapMm=distances[0]+distances[1];assert.ok(Math.abs(opticalGapMm-5)<.05,'Official5mm slot width not retained');}
   const result={schemaVersion:'1',id,modelSha256:sha(bytes),method:'Actual createManufacturerModel/Three.Raycaster in assembled state. Centerline rays from individually sourced socket/slot mouth into the physical cavity; all source-derived sockets remain non-connectable.',probes,opticalGapMm,status:probes.length?(probes.every(p=>p.pass)?'passed':'failed'):'not-applicable-no-modeled-mating-socket',scope:'At least2mm actual assembled Grove/header-housing gap. Header channels are above the intentionally modeled male contacts, not empty pin centers or confirmed plugwireentries. Optical paired rays independently retain source5mm geometricgap only. No mating-fit/pin1/electrical/optical operation claim.'};
   if(process.argv.includes('--write'))await writeFile(new URL(`docs/platform/evidence/${id}/cavity-check.json`,root),JSON.stringify(result,null,2)+'\n');
   console.log(id,probes.length+' actual socket centerline probes',result.status);assert.ok(probes.every(p=>p.pass),'Assembled native/derived geometry seals a declared mouth');
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.load;}

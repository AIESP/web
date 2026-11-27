// Probe actual assembled socket mouths; no render substitute or connected wire.
import assert from 'node:assert/strict';
import {readFile,writeFile}from'node:fs/promises';
import {createHash}from'node:crypto';
import * as THREE from'../web/platform/vendor/three.module.min.js';
import {createManufacturerModel}from'../web/platform/manufacturer-model.js';
const allIds=['m5stack-unit-ncir2-u150','m5stack-unit-lorawan-eu868-u184','m5stack-unit-glass-u158','m5stack-unit-bldc-driver-u181','m5stack-unit-rollercan-lite-u188'];
const selection=process.argv.find(x=>x.startsWith('--ids='))?.slice(6).split(',');
const ids=selection||allIds;assert.ok(ids.length&&ids.every(id=>allIds.includes(id)),'Unknown requested model');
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
   for(const p of plan.anchors)if(['XT30-2+2','HC1.25-5P','SMA-female','SMA-male-resource'].includes(p.type))probe(p.id,p.centerMm,p.outwardNormal,true,2,'photo/drawing bounded unconnected resource cavity; exactcontact/matingunverified');
   if(id==='m5stack-unit-rollercan-lite-u188'){
    for(const [i,xy]of[[10,0],[0,10],[-10,0],[0,-10]].entries()){probe('motor-m3-blind-'+i,[...xy,40],[0,0,1],false,2,'sourceØ20-pattern M3blind2.5mm; simplified untapped bore');assert.ok(Math.abs(probes.at(-1).firstHitMm-2.55)<=.08,'Sourceblind depth not retained');}
    probe('motor-shaft-bore',[0,0,40],[0,0,1],true,2,'sourceØ12.6 clear center; concealed shaft/encoder not inferred');
   }
   const opticalGapMm=null;
   const result={schemaVersion:'1',id,modelSha256:sha(bytes),method:'Actual createManufacturerModel/Three.Raycaster in assembled state. Centerline rays from individually sourced socket/slot mouth into the physical cavity; all source-derived sockets remain non-connectable.',probes,opticalGapMm,status:probes.length?(probes.every(p=>p.pass)?'passed':'failed'):'not-applicable-no-modeled-mating-socket',scope:'At least2mm actual assembled Grove/header-housing gap. Header channels are above the intentionally modeled male contacts. Other mouth probes are geometric only, not confirmed pin1/wireentries. No mating-fit/pin1/electrical/optical operation claim.'};
   if(process.argv.includes('--write'))await writeFile(new URL(`docs/platform/evidence/${id}/cavity-check.json`,root),JSON.stringify(result,null,2)+'\n');
   console.log(id,probes.length+' actual socket centerline probes',result.status);assert.ok(probes.every(p=>p.pass),'Assembled native/derived geometry seals a declared mouth');
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.load;}

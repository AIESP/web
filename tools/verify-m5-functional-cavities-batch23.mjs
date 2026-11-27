// Probe actual assembled socket mouths; no render substitute or connected wire.
import assert from 'node:assert/strict';
import {readFile,writeFile}from'node:fs/promises';
import {createHash}from'node:crypto';
import * as THREE from'../web/platform/vendor/three.module.min.js';
import {createManufacturerModel}from'../web/platform/manufacturer-model.js';
const ids=['m5stack-led-strip-a093d','m5stack-unit-laser-rx-u065','m5stack-unit-hall-u084','m5stack-unit-gps-sma-u190','m5stack-unit-key-u144'];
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
   const probe=(port,point,normal,openEnded=false)=>{const n=new THREE.Vector3(...normal),start=new THREE.Vector3(...point).addScaledVector(n,.05),direction=n.clone().negate(),ray=new THREE.Raycaster(start,direction,0,10),hits=ray.intersectObject(model.group,true).filter(x=>x.object.visible),distance=hits[0]?.distance??null;probes.push({port,pointMm:point,outwardNormal:normal,firstHitMm:distance,firstHitPart:hits[0]?.object.name??null,minimumClearDepthMm:2.0,pass:(distance!==null&&distance>=2.0)||(openEnded&&distance===null)});};
   for(const p of plan.grove)probe(p.id,p.center,[0,-1,0]);if(id==='m5stack-unit-gps-sma-u190')probe('sma',[-30,39.4,4],[0,1,0],true);
   for(const p of(plan.terminals||[]))for(let i=0;i<4;i++){
    const c=[...p.center],u=(i-1.5)*3.96;let n;
    if(p.axis==='x'){c[1]+=u;n=[p.direction,0,0];}
    else if(p.axis==='y'){c[0]+=u;n=[0,1,0];}
    else{c[0]+=u;n=[0,0,1];}
    probe(p.id+':'+i,c,n);
   }
   const result={schemaVersion:'1',id,modelSha256:sha(bytes),method:'Actual createManufacturerModel/Three.Raycaster in assembled state. Centerline rays from each Grove/terminal mouth into the physical cavity; all source-derived sockets remain non-connectable.',probes,status:probes.length?(probes.every(p=>p.pass)?'passed':'failed'):'not-applicable-no-modeled-mating-socket',scope:'At least2mm clear modeled centerline, not mating-fit/pin1 or electrical verification. SMA no-hit-within10mm means concealed RFcontact not modeled. Strip factoryleadboundaries have no modeled mating socket and are not applicable; no vacuous socket pass.'};
   if(process.argv.includes('--write'))await writeFile(new URL(`docs/platform/evidence/${id}/cavity-check.json`,root),JSON.stringify(result,null,2)+'\n');
   console.log(id,probes.length+' actual socket centerline probes',probes.every(p=>p.pass)?'passed':'failed');assert.ok(probes.every(p=>p.pass),'Assembled native/derived geometry seals a declared mouth');
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.load;}

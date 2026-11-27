// Test the published geometry with the actual loader and default FrontSide.
// The old commit is measured as a negative result, never silently relabeled.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {historicalBlob} from './m5-qa-fixtures.mjs';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const baseline='910ac80621a9e166c30ff59c5fbef7edd265024d';
const root=new URL('../',import.meta.url),platform=new URL('web/platform/',root),sha=b=>createHash('sha256').update(b).digest('hex');
const ids=['m5stack-unit-glass-u158','m5stack-unit-rollercan-lite-u188'];
const original={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync};
let old=false;
const source=async url=>old?historicalBlob(baseline,decodeURIComponent(new URL(url).pathname.slice(new URL(root).pathname.length))):readFile(new URL(url));
function probesFor(id){
 const a=[];const add=(part,label,start,direction,distance,normal)=>a.push({part,label,start,direction,distance,normal});
 if(id===ids[0]){
  for(const [part,z,y]of[['rear-printed-cover',.4,15],['front-printed-cover',5.6,0],['oled-perimeter-mask',2.1,12.89]]){
   add(part,'known-outer-right',[21.05,y,z],[-1,0,0],.05,[1,0,0]);
   add(part,'known-top-solid',part==='oled-perimeter-mask'?[19.8,12.89,2.2]:[20.6,0,z+.45],[0,0,-1],.05,[0,0,1]);
  }
  add('rear-printed-cover','display-aperture-right',[17.5,15,.4],[1,0,0],1,[-1,0,0]);
  add('oled-perimeter-mask','active-area-aperture-right',[16.525,12.89,2.1],[1,0,0],1,[-1,0,0]);
  for(const [part,z]of[['rear-printed-cover',.4],['front-printed-cover',5.6]])for(const x of[-18.5,18.5])for(const y of[-17,-3])add(part,`mount-bore-${x}-${y}`,[x,y,z],[1,0,0],1.6,[-1,0,0]);
 }else{
  add('motor-front-cap','known-outer-radius',[20.05,0,38.75],[-1,0,0],.05,[1,0,0]);
  add('motor-front-cap','known-top-solid',[15,0,40.05],[0,0,-1],.05,[0,0,1]);
  add('motor-front-cap','shaft-bore',[0,0,38.75],[1,0,0],6.3,[-1,0,0]);
  for(const [x,y]of[[10,0],[0,10],[-10,0],[0,-10]])add('motor-front-cap',`m3-bore-${x}-${y}`,[x,y,38.75],x?[0,1,0]:[1,0,0],1.3,x?[0,-1,0]:[-1,0,0]);
 }
 return a;
}
try{
 globalThis.fetch=async input=>new Response(await source(input));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const plan=JSON.parse(await readFile(new URL(`assets/${id}/model-plan.json`,platform)));
  if(id==='m5stack-unit-rollercan-lite-u188'&&Object.hasOwn(plan,'bearingReconstruction')){
   const approved=JSON.parse(historicalBlob('a9fc859ed188708ca33a33924fd5f6558462b539','web/platform/assets/'+id+'/model-plan.json'));
   const keys=['bearingReconstruction','nativeParts','proxies','derived','boards','grove','anchors','textures','displayBounds','sourceTargets'];
   const contract=p=>Object.fromEntries(keys.map(k=>[k,p[k]]));
   const validate=p=>{assert.deepEqual(contract(p),contract(approved),'Unknown bearing reconstruction contract');for(const[name,shape]of[['motor-front-cap','plate'],['motor-front-bearing-seat-floor','plate'],['motor-bearing-rim','tube']])assert.equal(p.proxies.find(q=>q.id===name)?.shape,shape);};
   validate(plan);
   assert.throws(()=>validate({...plan,bearingReconstruction:true}));
   assert.throws(()=>validate({...plan,proxies:plan.proxies.filter(p=>p.id!=='motor-front-bearing-seat-floor')}));
   const moved=structuredClone(plan);moved.bearingReconstruction.seat.supportTopMm+=.1;assert.throws(()=>validate(moved));
   execFileSync(process.execPath,['tools/verify-m5-u188-bearing.mjs'],{cwd:root,stdio:'inherit'});
   continue;
  }
  const versions=[];
  for(old of[true,false]){
   const bytes=await source(new URL(`assets/${id}/model.json`,platform));const m=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}},null);
   try{
    await m.ready;assert.equal(m.group.userData.inspectionError,undefined);m.group.updateMatrixWorld(true);
    const probes=[];
    for(const p of probesFor(id)){
     const target=m.group.getObjectByName(p.part);assert.ok(target?.isMesh,p.part);assert.equal(target.material.side,THREE.FrontSide,'Must preserve actual outward-culling material');
     const ray=new THREE.Raycaster(new THREE.Vector3(...p.start),new THREE.Vector3(...p.direction),0,60),hit=ray.intersectObject(target,false)[0];const n=hit?.face?.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(target.matrixWorld));const dot=n?.dot(new THREE.Vector3(...p.normal))??null;const distance=hit?.distance??null;const pass=distance!==null&&Math.abs(distance-p.distance)<.003&&dot>.98;
     probes.push({...p,firstHitMm:distance,firstHitNormal:n?.toArray()??null,expectedNormalDot:dot,materialSide:'FrontSide',scope:'actual assembled transform, selected real closed plate; other assembly pieces excluded to prove this boundary',pass});
    }
    versions.push({revision:old?baseline:'working-correction',modelSha256:sha(bytes),probes,passed:probes.filter(p=>p.pass).length,total:probes.length});
   }finally{m.dispose();}
  }
  assert.ok(versions[0].passed<versions[0].total,'Retained old defect must be demonstrated');assert.equal(versions[1].passed,versions[1].total,'Current outside/hole boundary is wrongly culled or oriented');
  const result={schemaVersion:'1',id,modelSha256:versions[1].modelSha256,method:'Actual createManufacturerModel + Three.Raycaster using material.side FrontSide. Known exterior face and each interior hole boundary are probed, with independently specified first distance and outward-of-solid normal. Current real published float32 binary and retained baseline commit are both loaded. Texture decoding is a test double, no GPU claim.',versions,scope:'Generated plate orientation and actual assembled transforms; separate cavity-check verifies full assembly clear mouths. Not a native CAD/hardware fit certificate.'};await writeFile(new URL(`docs/platform/evidence/${id}/plate-frontside-check.json`,root),JSON.stringify(result,null,2)+'\n');console.log(id,versions.map(v=>`${v.revision}: ${v.passed}/${v.total}`).join('; '));
 }
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.load;}

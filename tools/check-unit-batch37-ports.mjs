// Actual Three source-specific openings/populations, not guest/GPU acceptance.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-roller485-u182','m5stack-unit-step16-u198','m5stack-hat-speaker2-u055-b','m5stack-hat-rs485-u067','m5stack-hat-cback-driver-a100'];
const base=new URL('../web/platform/',import.meta.url),results=[];
const saved={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync};
try{
 globalThis.fetch=async u=>new Response(await readFile(new URL(u)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const bytes=await readFile(new URL(`assets/${id}/model.json`,base)),meta=JSON.parse(bytes),plan=JSON.parse(await readFile(new URL(`assets/${id}/model-plan.json`,base))),model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});
  try{
   await model.ready;model.group.updateMatrixWorld(true);assert.equal(model.buttons.length,0);assert.equal(Object.keys(model.connectors).length,0);assert.ok(![...meta.parts,...meta.derivedParts].some(p=>p.controlId||p.encoderId||p.ledIndex!==undefined));assert.equal(meta.completeness.fullIncludedProductModeled,false);
   const roller=id.endsWith('u182'),step=id.endsWith('u198'),spk=id.endsWith('u055-b'),rs=id.endsWith('u067'),back=id.endsWith('a100');
   const ray=(p,d)=>new THREE.Raycaster(new THREE.Vector3(...p),new THREE.Vector3(...d)).intersectObjects(model.group.children,true);
   const ports=roller?[['grove-main',[-1,0,0]],['grove-slip-ring',[-1,0,0]]]:step?[['grove',[0,-1,0]]]:back?[['port-a',[1,0,0]],['port-b',[1,0,0]]]:[],portResults=[];
   for(const[name,d]of ports){
    const o=model.group.getObjectByName(name),normal=new THREE.Vector3(0,0,1).transformDirection(o.matrixWorld),roof=new THREE.Vector3(0,1,0).transformDirection(o.matrixWorld);assert.ok(normal.distanceTo(new THREE.Vector3(...d))<1e-10);assert.ok(roof.distanceTo(new THREE.Vector3(0,0,1))<1e-10);
    const pins=[];o.traverse(v=>{if(/^socket-pin-\d$/.test(v.name))pins.push(v.getWorldPosition(new THREE.Vector3()));});assert.equal(pins.length,4);for(let i=1;i<4;i++)assert.ok(Math.abs(pins[i].distanceTo(pins[i-1])-2)<1e-10);
    const hit=ray(o.getWorldPosition(new THREE.Vector3()).addScaledVector(normal,50).toArray(),normal.clone().negate().toArray())[0];assert.ok(hit&&/^socket-(interior|pin-\d)$/.test(hit.object.name),id+'/'+name+' mouth blocked by '+hit?.object.name);for(const pin of pins){const h=ray(pin.clone().addScaledVector(normal,50).toArray(),normal.clone().negate().toArray())[0];assert.ok(/^socket-pin-\d$/.test(h?.object.name),id+'/'+name+' contact obstructed by '+h?.object.name);}portResults.push({id:name,mouth:normal.toArray(),roof:roof.toArray(),contacts:4,pitchMm:2,firstHit:hit.object.name,allFourContactRays:'passed'});
   }
   if(roller||rs){const z=roller?5.5:8.5,d=roller?[0,1,0]:[0,-1,0],y=roller?-100:100;for(const x of [-5.94,-1.98,1.98,5.94]){const name=ray([x,y,z],d)[0]?.object.name;assert.ok(name?.startsWith((roller?'pwr485':'rs485')+'-terminal-contact-'),id+': terminal cavity blocked by '+name);}assert.equal(meta.parts.filter(p=>p.name.startsWith((roller?'pwr485':'rs485')+'-terminal-contact-')).length,4);}
   if(roller){for(const x of [-16,16])for(const y of [-16,16])assert.equal(ray([x,y,-100],[0,0,1]).length,0);const glass=model.group.getObjectByName('blank-oled-glass');assert.equal(glass.material.map,null);assert.equal(ray([0,0,-100],[0,0,1])[0]?.object.name,'blank-oled-glass');assert.equal(meta.parts.filter(p=>p.name.startsWith('swd-contact-')).length,5);assert.equal(ray([100,0,35.3],[-1,0,0])[0]?.object.name,'rotor-light-guide','Wrong X+ Grovepose must hit realnativelightguide, never pass a shell-name blacklist');}
   if(step){for(const x of [-8,8])assert.equal(ray([x,-4,-100],[0,0,1]).length,0,'Source mount bores are open, no invented PCBholes');assert.equal(meta.parts.filter(p=>p.name.startsWith('unlit-segment-')&&!p.name.endsWith('backing')).length,7);assert.ok(meta.derivedParts.some(p=>p.id==='rear-source-paper-bridge'));}
   if(spk){assert.equal(plan.grilleMeasurement.vectorCircles.length,82);for(const h of plan.grilleMeasurement.vectorCircles){const hit=ray([...h.centerMm,100],[0,0,-1])[0],name=hit?.object.name;assert.ok(hit&&hit.point.z<12.71,'All82 sourcegrilleholes must pass13.7mmfrontplate, not painted dots; deeper whitepost floors sourcephoto5confirmed');assert.ok(['acoustic-backing','shell-front','shell-back','pcb-main','hat-header-insulator'].includes(name)||name?.startsWith('hat-pin-'),name);}assert.equal(meta.parts.filter(p=>p.name.startsWith('hat-pin-')).length,8);}
   if(back){for(const[x,y]of [[-8,-11.44],[8,-11.44],[-8,-22.05],[8,-22.05],[0,-17.8]])assert.equal(ray([x,y,-100],[0,0,1]).length,0,'Source CBack bores must be through');assert.equal(meta.parts.filter(p=>p.name.startsWith('servo-pin-')).length,12);for(const cy of [12.2,1.5])for(const z of [16.2,19])for(const y of [cy-2.54,cy,cy+2.54])assert.ok(ray([-100,y,z],[1,0,0])[0]?.object.name.startsWith('servo-pin-'),'Side-facing2x3 contact row must be visible from−X');}
   if(rs||spk){const pins=meta.parts.filter(p=>p.name.startsWith('hat-pin-'));assert.equal(pins.length,8);assert.ok(plan.drawingProfile.freeTipFromOuterCaseMm>5&&plan.drawingProfile.freeTipFromOuterCaseMm<5.1);}
   const carrier=model.group.getObjectByName('pcb-main'),attached=model.group.getObjectByName(ports[0]?.[0]||'hat-header-insulator'),delta=attached.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3())),inspection=model.group.userData.inspection;assert.ok(inspection);inspection.setProgress(1);model.group.updateMatrixWorld(true);assert.ok(attached.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3())).distanceTo(delta)<1e-10);inspection.setProgress(0);
   results.push({id,modelSha256:createHash('sha256').update(bytes).digest('hex'),ports:portResults,...(roller?{wrongPoseRegression:{originMm:[100,0,35.3],direction:[-1,0,0],firstSolidHit:'rotor-light-guide',acceptedAsGroveCavity:false,exclusions:'none; all native/derived sceneobjects included'}}:{}),sourceSpecificOpeningsPopulation:'passed',zeroInputsAndAnchors:'passed',rigidAssembly:'passed',limits:'ActualThree with texturedecode doubles; independent CPUreview separate; no browser/guest/mating/1:1 claim.'});
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.load;}
console.log(JSON.stringify({method:'Actual createManufacturerModel/Three worldgeometry: directions/roofs/contactpitch,82 realholes,source bores,terminalcavities,side-facingservoheaders, rigidparts and noinputbindings.',results},null,2));

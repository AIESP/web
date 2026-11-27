// Actual Three world geometry; source-specific cavities and rigid groups.
// Texture decoding doubles do not replace independent CPU visual review.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-kmeter-iso-u133-v11','m5stack-unit-puzzle-u193','m5stack-unit-rollercan-u188','m5stack-unit-timerpwr-u189','m5stack-unit-extencoder-u161'];
const base=new URL('../web/platform/',import.meta.url),results=[];
const original={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync};
try{
 globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const bytes=await readFile(new URL(`assets/${id}/model.json`,base)),meta=JSON.parse(bytes),model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});
  try{
   await model.ready;model.group.updateMatrixWorld(true);assert.equal(model.buttons.length,0);assert.equal(Object.keys(model.connectors).length,0);assert.ok(![...meta.parts,...meta.derivedParts].some(p=>p.controlId||p.encoderId||p.ledIndex!==undefined));
   const puzzle=id.endsWith('u193'),roller=id.endsWith('u188'),timer=id.endsWith('u189'),ext=id.endsWith('u161');
   const ports=puzzle?[['grove-in',[0,0,-1],[0,-1,0]],['grove-out',[0,0,-1],[0,1,0]]]:roller?[['grove-main',[-1,0,0],[0,0,1]],['grove-slip-ring',[-1,0,0],[0,0,1]]]:[[timer?'grove-power-output':'grove',[0,-1,0],[0,0,1]]];
   const ray=(p,d)=>new THREE.Raycaster(new THREE.Vector3(...p),new THREE.Vector3(...d)).intersectObjects(model.group.children,true);
   const portResults=[];
   for(const[name,mouth,roof]of ports){
    const o=model.group.getObjectByName(name);assert.ok(o);const n=new THREE.Vector3(0,0,1).transformDirection(o.matrixWorld),r=new THREE.Vector3(0,1,0).transformDirection(o.matrixWorld);assert.ok(n.distanceTo(new THREE.Vector3(...mouth))<1e-10);assert.ok(r.distanceTo(new THREE.Vector3(...roof))<1e-10);
    const pins=[];o.traverse(v=>{if(/^socket-pin-\d$/.test(v.name))pins.push([v.name,v.getWorldPosition(new THREE.Vector3())]);});pins.sort((a,b)=>a[0].localeCompare(b[0]));assert.equal(pins.length,4);for(let i=1;i<4;i++)assert.ok(Math.abs(pins[i][1].distanceTo(pins[i-1][1])-2)<1e-10);
    const center=o.getWorldPosition(new THREE.Vector3()),hits=ray(center.clone().addScaledVector(n,50).toArray(),n.clone().negate().toArray());
    assert.ok(hits.length,'Source open socket must expose its cavity');assert.ok(/^socket-(interior|pin-\d)$/.test(hits[0].object.name),`${id}/${name}: actual solid obstructs source mouth: ${hits[0].object.name}`);
    for(const[,pin]of pins){const h=ray(pin.clone().addScaledVector(n,50).toArray(),n.clone().negate().toArray())[0];assert.ok(/^socket-pin-\d$/.test(h?.object.name),`${id}/${name}: contact ray blocked by ${h?.object.name}`);}
    portResults.push({id:name,mouth:n.toArray(),roof:r.toArray(),contacts:4,pitchMm:2,firstCavityHit:hits[0].object.name,allFourContactRays:'passed',solidExclusions:'none; all actualnative/derived objects included'});
   }
   const holePoints=puzzle?[[-8,0],[8,0]]:roller?[-16,16].flatMap(x=>[-16,16].map(y=>[x,y])):[[-8,timer?-8:ext?-4:-16],[8,timer?-8:ext?-4:-16]];
   for(const[x,y]of holePoints){const hits=ray([x,y,-100],[0,0,1]);if(puzzle)assert.ok(hits.every(h=>h.point.z>9.45),'Puzzle rear bore remains open to its UNKNOWNboard; do not invent a PCB hole from a shell bore');else assert.equal(hits.length,0,`${id}: source mount bore blocked`);}
   if(puzzle){assert.equal(meta.parts.filter(p=>p.name.startsWith('unlit-led-')).length,64);assert.ok(meta.derivedParts.some(p=>p.id==='rear-center-paper-bridge'));const film=model.group.getObjectByName('frosted-diffuser-film');assert.ok(film.material.transparent);assert.equal(film.material.map,null);assert.ok(!model.group.userData.shellMeshes.includes(film),'Continuous source diffuser is independent from native pixelholder shellappearance');}
   if(ext){assert.equal(meta.parts.filter(p=>p.name.startsWith('encoder-contact-')).length,5);for(const[i,x]of [-5.08,-2.54,0,2.54,5.08].entries())assert.equal(ray([x,100,6.4],[0,-1,0])[0]?.object.name,'encoder-contact-'+i,'Five separate open ABZ cavities');}
   if(timer){const glass=model.group.getObjectByName('blank-oled-glass');assert.equal(glass.material.map,null);assert.equal(ray([0,10,100],[0,0,-1])[0]?.object.name,'blank-oled-glass','Blank OLED visible through native aperture');for(const x of [2.0,4.6,7.2])assert.equal(ray([x,100,4.5],[0,-1,0])[0]?.object.name,'usb-charge-tongue','USB full width must occupy the wide native aperture, including endview mirror');for(const[i,x]of [-6.625,-5.375].entries())assert.equal(ray([x,100,4.5],[0,-1,0])[0]?.object.name,'battery-contact-'+i,'Battery contacts must sit inside distinct narrow native aperture');}
   if(roller){assert.equal(meta.parts.filter(p=>p.name.startsWith('can-xt30-socket-')).length,2);assert.equal(meta.parts.filter(p=>p.name.startsWith('can-power-contact-')).length,4);assert.equal(meta.parts.filter(p=>p.name.startsWith('can-signal-contact-')).length,4);assert.equal(meta.parts.filter(p=>p.name.startsWith('swd-contact-')).length,5);assert.equal(ray([100,0,35.3],[-1,0,0])[0]?.object.name,'rotor-light-guide','Old X+ candidate must remain rejected by realnative4');for(const[k,z]of [2.9,8.8].entries()){for(const[i,x]of [.3,5.3].entries())assert.equal(ray([x,-100,z],[0,1,0])[0]?.object.name,`can-power-contact-${k}-${i}`,'Stacked CANpower cavities must be open through nativecase');for(const[i,x]of [-5.2,-3.2].entries())assert.equal(ray([x,-100,z],[0,1,0])[0]?.object.name,`can-signal-contact-${k}-${i}`);}const glass=model.group.getObjectByName('blank-oled-glass');assert.equal(glass.material.map,null);assert.equal(ray([0,0,-100],[0,0,1])[0]?.object.name,'blank-oled-glass','Unlit motor OLED must remain visible in nativebase opening');}
   const inspection=model.group.userData.inspection;assert.ok(inspection);const carrier=model.group.getObjectByName('pcb-main'),socket=model.group.getObjectByName(ports[0][0]),delta=socket.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3()));
   const slipDelta=roller?model.group.getObjectByName('grove-slip-ring').getWorldPosition(new THREE.Vector3()).sub(model.group.getObjectByName('slip-pcb-unknown').getWorldPosition(new THREE.Vector3())):null;
   inspection.setProgress(1);model.group.updateMatrixWorld(true);assert.ok(socket.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3())).distanceTo(delta)<1e-10);
   if(roller)assert.ok(model.group.getObjectByName('grove-slip-ring').getWorldPosition(new THREE.Vector3()).sub(model.group.getObjectByName('slip-pcb-unknown').getWorldPosition(new THREE.Vector3())).distanceTo(slipDelta)<1e-10,'RotorGrove and slipcarrier stay rigid');
   inspection.setProgress(0);
   results.push({id,modelSha256:createHash('sha256').update(bytes).digest('hex'),ports:portResults,sourceMountCavities:'passed',targetPopulationAndOptics:'passed applicable source constraints',rigidGroupsAndReset:'passed',zeroInputsAndAnchors:'passed',limits:'ActualThree geometry with texturedecode doubles; CPU photos separate, no guest/GPU/mating/1:1 acceptance.'});
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.load;}
console.log(JSON.stringify({method:'Actual createManufacturerModel/Three world directions, contactpitch, socketcavities, optics, source bores and rigidgroup/reset checks.',results},null,2));

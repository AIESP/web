// Actual Three world geometry; image decode doubles, no mating/guest/GPU claim.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-tof4m-u172','m5stack-unit-hex-rgb-a045','m5stack-unit-encoder-u135','m5stack-unit-uhf-rfid-u107','m5stack-unit-vibration-motor-u059'];
const base=new URL('../web/platform/',import.meta.url),results=[];
const previous={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync};
try{
 globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const bytes=await readFile(new URL(`assets/${id}/model.json`,base));const meta=JSON.parse(bytes);const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});
  try{
   await model.ready;model.group.updateMatrixWorld(true);assert.equal(model.buttons.length,0);assert.equal(Object.keys(model.connectors).length,0);const hex=id.endsWith('a045');
   const ports=hex?[['grove-in',[1,0,0],[0,0,-1]],['grove-out',[-1,0,0],[0,0,-1]],['grove-power',[0,-1,0],[0,0,-1]]]:[['grove',[0,-1,0],[0,0,1]]];const checked=[];
   for(const[name,mouth,roof]of ports){
    const socket=model.group.getObjectByName(name);assert.ok(socket);const n=new THREE.Vector3(0,0,1).transformDirection(socket.matrixWorld),r=new THREE.Vector3(0,1,0).transformDirection(socket.matrixWorld);assert.ok(n.distanceTo(new THREE.Vector3(...mouth))<1e-10);assert.ok(r.distanceTo(new THREE.Vector3(...roof))<1e-10);const pins=[];socket.traverse(o=>{if(/^socket-pin-\d$/.test(o.name))pins.push([o.name,o.getWorldPosition(new THREE.Vector3())]);});pins.sort((a,b)=>a[0].localeCompare(b[0]));assert.equal(pins.length,4);for(let i=1;i<4;i++)assert.ok(Math.abs(pins[i][1].distanceTo(pins[i-1][1])-2)<1e-10);checked.push({id:name,mouth:n.toArray(),roof:r.toArray(),contacts:4,pitchMm:2});
   }
   if(!hex){
    const holes=id.endsWith('u107')?[-16,16].flatMap(x=>[-24,24].map(y=>[x,y])):[[-8,-4],[8,-4]];
    for(const[x,y]of holes){const ray=new THREE.Raycaster(new THREE.Vector3(x,y,100),new THREE.Vector3(0,0,-1));assert.equal(ray.intersectObjects(model.group.children,true).length,0,`${id} source-visible mounting aperture blocked`);}
    const carrier=model.group.getObjectByName('pcb-main'),socket=model.group.getObjectByName('grove');const delta=socket.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3()));model.group.userData.inspection.setProgress(1);model.group.updateMatrixWorld(true);assert.ok(socket.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3())).distanceTo(delta)<1e-10);model.group.userData.inspection.setProgress(0);
   }else{
    assert.equal(model.group.userData.shellMeshes.length,0,'Bare PCB must not be recolored as a shell');assert.equal(meta.parts.filter(p=>p.name.startsWith('led-package-')).length,37);assert.equal(meta.parts.some(p=>p.ledIndex!==undefined),false);assert.equal(meta.derivedParts.some(p=>p.ledIndex!==undefined),false);assert.ok(model.group.getObjectByName('pcb-unknown-layout'));assert.equal(model.group.userData.inspection,null,'Single soldered PCB assembly is not separated into individual LEDs');
   }
   results.push({id,modelSha256:createHash('sha256').update(bytes).digest('hex'),ports:checked,clearMountingBores:hex?'not-applicable':'passed',boardRigid:hex?'single unsplit assembly':'passed inspection/reset',bareBoardNoShell:hex?'passed':'not-applicable',inputsAndConnectedAnchors:'disabled',limits:'Source visual approximations; local contact1 and keying/insertion, GPU/guest/physical mating unverified.'});
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=previous.fetch;globalThis.document=previous.document;THREE.TextureLoader.prototype.loadAsync=previous.load;}
console.log(JSON.stringify({method:'Actual Three createManufacturerModel world geometry with image decode doubles. Source-reviewed port directions, package count/absence of bindings and clear apertures.',results},null,2));

// Actual Three geometry and source-specific assembly constraints; image decode doubles.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-8servos-u165','m5stack-unit-flashlight-u152','m5stack-unit-catm-u128','m5stack-unit-glass2-u158-b','m5stack-unit-digiclock-u146'];
const base=new URL('../web/platform/',import.meta.url),results=[];
const original={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync};
try{
 globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const bytes=await readFile(new URL(`assets/${id}/model.json`,base)),meta=JSON.parse(bytes);const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});
  try{
   await model.ready;model.group.updateMatrixWorld(true);assert.equal(model.buttons.length,0);assert.equal(Object.keys(model.connectors).length,0);assert.ok(!meta.parts.some(p=>p.controlId||p.encoderId||p.ledIndex!==undefined));assert.ok(!meta.derivedParts.some(p=>p.ledIndex!==undefined));
   const glass=id.endsWith('u158-b'),clock=id.endsWith('u146'),dual=glass||clock;const ports=dual?[['grove-left',[-1,0,0],[0,0,glass?1:-1]],['grove-right',[1,0,0],[0,0,glass?1:-1]]]:[['grove',[0,-1,0],[0,0,1]]];const portResults=[];
   for(const[name,mouth,roof]of ports){const socket=model.group.getObjectByName(name);assert.ok(socket);const n=new THREE.Vector3(0,0,1).transformDirection(socket.matrixWorld),r=new THREE.Vector3(0,1,0).transformDirection(socket.matrixWorld);assert.ok(n.distanceTo(new THREE.Vector3(...mouth))<1e-10);assert.ok(r.distanceTo(new THREE.Vector3(...roof))<1e-10);const contacts=[];socket.traverse(o=>{if(/^socket-pin-\d$/.test(o.name))contacts.push([o.name,o.getWorldPosition(new THREE.Vector3())]);});contacts.sort((a,b)=>a[0].localeCompare(b[0]));assert.equal(contacts.length,4);for(let i=1;i<4;i++)assert.ok(Math.abs(contacts[i][1].distanceTo(contacts[i-1][1])-2)<1e-10);portResults.push({id:name,mouth:n.toArray(),roof:r.toArray(),contacts:4,pitchMm:2});}
   const ray=(point,direction)=>new THREE.Raycaster(new THREE.Vector3(...point),new THREE.Vector3(...direction)).intersectObjects(model.group.children,true);
   const holePoints=clock?[-16,16].flatMap(x=>[-12.5,12.5].map(y=>[x,y])):glass?[[-16,-20.5],[16,-20.5]]:id.endsWith('u128')?[[-8,-20],[8,-20]]:id.endsWith('u165')?[[-8,-15.8],[8,-15.8]]:[[-8,-4],[8,-4]];
   for(const[x,y]of holePoints)assert.equal(ray([x,y,100],[0,0,-1]).length,0,`${id}: source mounting bore blocked`);
   if(id.endsWith('u165')){
    assert.equal(meta.parts.filter(p=>p.name.startsWith('servo-header-')).length,4);assert.equal(meta.parts.filter(p=>p.name.startsWith('servo-pin-')).length,24);
    for(const[i,x]of [-5.94,-1.98,1.98,5.94].entries())assert.equal(ray([x,100,6],[0,-1,0])[0]?.object.name,`ht396-contact-${i}`,'Four HT3.96 power cavities must be open to their recessed contacts');
   }
   if(id.endsWith('u128')){
    assert.equal(ray([0,27.3,100],[0,0,-1])[0]?.object.name,'status-window-front','Visible status cap must lie in the actual native aperture');assert.equal(ray([0,27.3,-100],[0,0,1])[0]?.object.name,'status-window-rear');assert.ok(model.group.getObjectByName('rear-upper-fastener-left'));assert.ok(model.group.getObjectByName('rear-upper-fastener-right'));
   }
   if(id.endsWith('u152'))assert.equal(ray([0,8,100],[0,0,-1])[0]?.object.name,'unlit-led-die','Source LED must be visible through its target aperture');
   if(glass){
    const transparent=model.group.getObjectByName('transparent-oled-glass');assert.ok(transparent.material.transparent&&transparent.material.opacity<1);assert.equal(transparent.material.map,null,'Static example UI must not texture blank OLED glass');const center=ray([0,12,100],[0,0,-1]);assert.ok(center.length>0&&center.every(h=>h.object.name==='transparent-oled-glass'),'No opaque carrier or baked screen across clear display window');const edge=ray([20,12,100],[0,0,-1]);assert.ok(edge.some(h=>h.object.name==='pcb-main'),'Native source-bounded frame must remain under glass edge');assert.equal(model.group.userData.shellMeshes.length,0,'Material-unspecified frontplate and barePCB are not a plastic shell');
   }
   if(clock){assert.equal(model.group.userData.shellMeshes.length,0);assert.equal(meta.parts.filter(p=>p.role==='segment').length,34);assert.equal(meta.parts.filter(p=>p.name.startsWith('address-dip-lever-')).length,4);assert.equal(model.group.userData.inspection,null,'Single soldered clock/display assembly stays intact');}
   const inspection=model.group.userData.inspection;
   if(inspection){const carrier=model.group.getObjectByName('pcb-main'),socket=model.group.getObjectByName(ports[0][0]);const delta=socket.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3()));let smaDelta;if(id.endsWith('u128'))smaDelta=model.group.getObjectByName('sma-bulkhead-nut').getWorldPosition(new THREE.Vector3()).sub(model.group.getObjectByName('shell-back').getWorldPosition(new THREE.Vector3()));inspection.setProgress(1);model.group.updateMatrixWorld(true);assert.ok(socket.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3())).distanceTo(delta)<1e-10);if(smaDelta)assert.ok(model.group.getObjectByName('sma-bulkhead-nut').getWorldPosition(new THREE.Vector3()).sub(model.group.getObjectByName('shell-back').getWorldPosition(new THREE.Vector3())).distanceTo(smaDelta)<1e-10);inspection.setProgress(0);}
   results.push({id,modelSha256:createHash('sha256').update(bytes).digest('hex'),ports:portResults,clearSourceMountBores:'passed',targetOpticsAndCavities:'passed applicable source rays',rigidAssemblies:inspection?'passed':'single soldered assembly preserved',zeroInputsAndConnectedAnchors:'passed',limits:'Image decode doubles; source visual geometry, no localpin1/keying/mating, GPU/guest or1:1 acceptance.'});
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.load;}
console.log(JSON.stringify({method:'Actual Three createManufacturerModel world geometry. Source-specific apertures, open power/socket cavities, opposite roofs, soldered-board isolation and rigid group/reset checks.',results},null,2));

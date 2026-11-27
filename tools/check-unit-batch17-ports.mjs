// Actual Three loader checks for source-reviewed Unit end ports/clear apertures.
// Image decode is replaced; source/CPU visual review remains separate.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';

const expected = {
 'm5stack-unit-dof10-u230': {length:24, selector:true},
 'm5stack-unit-bmm350-u231': {length:24, selector:false},
 'm5stack-unit-dof6-u228': {length:24, selector:true},
 'm5stack-unit-dof9-u229': {length:24, selector:true},
 'm5stack-unit-tmos-pir-u185': {length:32, selector:false}
};
const base=new URL('../web/platform/',import.meta.url),results=[];
const original={fetch:globalThis.fetch,document:globalThis.document,loadAsync:THREE.TextureLoader.prototype.loadAsync};
try {
 globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for (const [id,source] of Object.entries(expected)) {
  const bytes=await readFile(new URL(`assets/${id}/model.json`,base));
  const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});
  try {
   await model.ready;model.group.updateMatrixWorld(true);
   const socket=model.group.getObjectByName('grove');
   const normal=new THREE.Vector3(0,0,1).transformDirection(socket.matrixWorld);
   const roof=new THREE.Vector3(0,1,0).transformDirection(socket.matrixWorld);
   assert.ok(normal.distanceTo(new THREE.Vector3(0,-1,0))<1e-10);
   assert.ok(roof.distanceTo(new THREE.Vector3(0,0,1))<1e-10);
   assert.ok(Math.abs(socket.position.y+source.length/2+.015)<1e-10);
   const pins=[];socket.traverse(object=>{if(/^socket-pin-\d$/.test(object.name))pins.push(object.getWorldPosition(new THREE.Vector3()));});
   assert.equal(pins.length,4);pins.sort((a,b)=>a.x-b.x);
   for(let i=1;i<4;i++)assert.ok(Math.abs(pins[i].x-pins[i-1].x-2)<1e-10);
   const box=new THREE.Box3().setFromObject(socket);
   assert.ok(Math.abs(box.getSize(new THREE.Vector3()).z-5.2)<1e-5);
   assert.equal(!!model.group.getObjectByName('selector-lever'),source.selector,'NC/absent selectors must remain absent');
   assert.equal(Object.keys(model.connectors).length,0);
   assert.equal(model.buttons.length,0);
   const holeY=source.length===32?-4:0;
   for(const x of [-8,8]) {
    const ray=new THREE.Raycaster(new THREE.Vector3(x,holeY,100),new THREE.Vector3(0,0,-1));
    assert.equal(ray.intersectObjects(model.group.children,true).length,0,'Source-visible mounting bore must remain clear');
   }
   const carrier=model.group.getObjectByName('pcb-main');
   const relative=socket.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3()));
   model.group.userData.inspection.setProgress(1);model.group.updateMatrixWorld(true);
   const moved=socket.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3()));
   assert.ok(moved.distanceTo(relative)<1e-10);
   model.group.userData.inspection.setProgress(0);
   results.push({id,modelSha256:createHash('sha256').update(bytes).digest('hex'),mouthNormal:normal.toArray(),openRoofNormal:roof.toArray(),contactCount:4,contactPitchMm:2,selectorPresent:source.selector,openMountingBores:'passed',rigidUnknownCarrier:'passed',localPin1:'unverified; connected anchors disabled'});
  } finally {model.dispose();}
 }
} finally {globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.loadAsync;}
console.log(JSON.stringify({method:'Actual createManufacturerModel/Three world geometry; source-reviewed mouth/roof, 4 contacts, NC selector omission and clear bores. Image-decode doubles; no physical fit/browser/guest claim.',results},null,2));

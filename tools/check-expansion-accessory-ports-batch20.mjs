// Source-review-specific actual Three.js mouth directions, cavity rays and mesh holes.
// No local pin mapping, connected cable, guest protocol or physical-fit approval.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const expected=[['m5stack-unit-watering-u101',[0,1,0]],['m5stack-unit-light-u021',[0,-1,0]],['m5stack-unit-ultrasonic-i2c-u098-b1',[0,-1,0]],['m5stack-unit-mini-scales-u177',[0,-1,0]],['m5stack-unit-scroll-u186',[0,-1,0]]];
const base=new URL('../web/platform/',import.meta.url),old={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync},results=[];
try{
 globalThis.fetch=async input=>new Response(await readFile(new URL(input)));globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const [id,direction]of expected){
  const bytes=await readFile(new URL(`assets/${id}/model.json`,base)),metadata=JSON.parse(bytes),model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});
  try{
   await model.ready;model.group.updateMatrixWorld(true);const socket=model.group.getObjectByName('grove-host'),board=model.group.getObjectByName('pcb-main'),normal=new THREE.Vector3(0,0,1).transformDirection(socket.matrixWorld),center=socket.getWorldPosition(new THREE.Vector3());assert.ok(normal.distanceTo(new THREE.Vector3(...direction))<1e-10,'Source-confirmed edge-mouth direction');let pins=0;socket.traverse(o=>{if(/^socket-pin-\d$/.test(o.name))pins++;});assert.equal(pins,4);assert.equal(Object.keys(model.connectors).length,0);
   const start=new THREE.Vector3(0,0,1).applyMatrix4(socket.matrixWorld),ray=new THREE.Raycaster(start,normal.clone().negate(),.0001,20);const hit=ray.intersectObject(model.group,true)[0];const mouthFreeDepthMm=hit?hit.distance-1:null;assert.ok(mouthFreeDepthMm!==null&&mouthFreeDepthMm>2.5,'Complete assembly must leave the center of the photographed socket mouth open');
   const relative=center.clone().sub(board.getWorldPosition(new THREE.Vector3()));model.group.userData.inspection.setProgress(1);model.group.updateMatrixWorld(true);assert.ok(socket.getWorldPosition(new THREE.Vector3()).sub(board.getWorldPosition(new THREE.Vector3())).distanceTo(relative)<1e-10);model.group.userData.inspection.setProgress(0);model.group.updateMatrixWorld(true);
   const grille=[];
   if(id.endsWith('u098-b1'))for(let probe=0;probe<2;probe++){
    const strips=metadata.derivedParts.filter(p=>p.id.startsWith(`probe-open-grille-${probe}-`)),samples=[];let holeCount=0;
    for(const p of strips){holeCount+=p.geometry.holesMm.length;if(samples.length>=5||!p.geometry.holesMm.length)continue;const hole=p.geometry.holesMm[Math.floor(p.geometry.holesMm.length/2)],mean=hole.reduce((a,b)=>[a[0]+b[0]/hole.length,a[1]+b[1]/hole.length],[0,0]),angle=p.geometry.rotation[2],x=mean[0]*Math.cos(angle)-mean[1]*Math.sin(angle),y=mean[0]*Math.sin(angle)+mean[1]*Math.cos(angle)+p.geometry.centerMm[1];const rr=new THREE.Raycaster(new THREE.Vector3(x,y,15.4),new THREE.Vector3(0,0,-1),.001,20),first=rr.intersectObject(model.group,true)[0];assert.ok(first&&first.point.z<13.1,'Grille sample must be a real through-opening, not an opaque photograph');samples.push({xyMm:[x,y],firstSolidZMm:first.point.z});}
    grille.push({probe,partitionCount:strips.length,openHoleCount:holeCount,sampledHoleRays:samples});
   }
   const pumpPorts=[];
   if(id.endsWith('u101'))for(const z of[15.3,25.2]){
    const rr=new THREE.Raycaster(new THREE.Vector3(0,-6.6,z),new THREE.Vector3(0,1,0),.001,20),first=rr.intersectObject(model.group,true)[0];assert.ok(first&&first.point.y>1,'Visible pump barb must have an open bore to its recessed rear');pumpPorts.push({centerZMm:z,rayStartYmm:-6.6,firstSolidYmm:first.point.y});
   }
   results.push({id,modelSha256:createHash('sha256').update(bytes).digest('hex'),sourceDirection:direction,actualMouthNormal:normal.toArray(),mouthCenterMm:center.toArray(),contactCount:pins,centerCavityFreeDepthMm:mouthFreeDepthMm,rigidUnknownCarrier:'passed',connectedCabling:false,grille,pumpPorts});
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=old.fetch;globalThis.document=old.document;THREE.TextureLoader.prototype.loadAsync=old.load;}
console.log(JSON.stringify({method:'Actual createManufacturerModel world transforms, complete-assembly cavity rays and literal mesh holes; image decoding double; no GPU/physical-fitting/guest approval',results},null,2));

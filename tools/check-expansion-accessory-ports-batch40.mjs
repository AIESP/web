// Actual Three geometry checks on source-visible ports, apertures and contacts.
// No electrical pin-to-local3D mapping, cabling, RF, fitting or guest approval.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-unit-8servos2-i2c-u222','m5stack-unit-scales-u108','m5stack-addon-display-in-poe-p4-u220','m5stack-atomic-dtu-lorawan-eu868-a152','m5stack-atomic-dtu-nbiot2-v11-a106-v21'];
const base=new URL('../web/platform/',import.meta.url),old={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync},results=[];
try{
 globalThis.fetch=async input=>new Response(await readFile(new URL(input)));globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const bytes=await readFile(new URL(`assets/${id}/model.json`,base)),meta=JSON.parse(bytes),model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}}),checks=[];
  try{
   await model.ready;model.group.updateMatrixWorld(true);assert.equal(model.group.userData.inspectionError,undefined);assert.equal(Object.keys(model.connectors).length,0);
   const ray=(p,d,max=60,object=model.group)=>new THREE.Raycaster(new THREE.Vector3(...p),new THREE.Vector3(...d),.0001,max).intersectObject(object,true)[0];
   const sockets=id.includes('8servos2')?[['grove-host',[0,-1,0]],['grove-pass-through',[0,1,0]]]:id.includes('display-in')?[]:[id.includes('atomic-dtu')?['grove-port-a',[0,1,0]]:['grove-host',[0,-1,0]]];
   for(const [name,expected]of sockets){
    const socket=model.group.getObjectByName(name),n=new THREE.Vector3(0,0,1).transformDirection(socket.matrixWorld);assert.ok(n.distanceTo(new THREE.Vector3(...expected))<1e-10,'Target edge-mouth normal');let pins=0;socket.traverse(o=>{if(/^socket-pin-\d$/.test(o.name))pins++;});assert.equal(pins,4);const c=socket.getWorldPosition(new THREE.Vector3()),start=c.clone().addScaledVector(n,1),hit=ray(start.toArray(),n.clone().negate().toArray(),12);assert.ok(hit&&hit.distance-1>2.5,'The complete assembly must retain actual cavity depth, not a dark cap');checks.push({kind:'Grove',name,centerMm:c.toArray(),normal:n.toArray(),contacts:pins,freeDepthMm:hit.distance-1,cabling:false});
   }
   if(id.includes('8servos2')){
    const pins=meta.parts.filter(p=>p.name.startsWith('servo-contact-'));assert.equal(pins.length,24);let actual=0;model.group.traverse(o=>{if(o.name.startsWith('servo-contact-'))actual++;});assert.equal(actual,24);
    for(let channel=0;channel<8;channel++){const x=[];for(let col=0;col<3;col++){const q=model.group.getObjectByName(`servo-contact-${channel}-${col}`);x.push(new THREE.Box3().setFromObject(q).getCenter(new THREE.Vector3()).x);}assert.ok(Math.abs(x[1]-x[0]-2.54)<1e-5&&Math.abs(x[2]-x[1]-2.54)<1e-5);}
    for(const x of[-8,8])for(let i=0;i<13;i++){const t=i*Math.PI/6,dx=i===12?0:1.9*Math.cos(t),dy=i===12?0:1.9*Math.sin(t);assert.ok(!ray([x+dx,-16+dy,15],[0,0,-1],20),'24mm case16mm-spaced source bores must be open');}
    const dc=ray([14,-7.19,5.2],[-1,0,0],8);assert.ok(dc&&dc.point.x<11.5,'DC opening retains a real annular cavity around its center pin');const roof=ray([0,-25.5,10],[0,0,-1],10);assert.ok(roof&&roof.point.z<6.5,'Target lower Grove roof is visibly open, not a generic closed cap');checks.push({kind:'servo-and-power',contacts:24,withinChannelPitchMm:2.54,sourceBoreRays:26,DCFirstXmm:dc.point.x,openRoofFirstZmm:roof.point.z,rotaryInstance:'unknown'});
   }else if(id.includes('scales')){
    for(const x of[-16,16])for(const y of[-24,24])for(const [dx,dy]of[[0,0],[1.6,0],[-1.6,0],[0,1.6],[0,-1.6]])assert.ok(!ray([x+dx,y+dy,44],[0,0,-1],50),'Four corner bores remain open through the whole unscaled native assembly');
    const platform=model.parts['shell-load-platform'];for(const y of[-24,24])for(const x of[-16,-8,0,8,16])assert.ok(!ray([x,y,43],[0,0,-1],20,platform),'All ten native top-plate apertures are literal holes; this does not imply every inner hole is clear through the whole device');
    for(const x of[-16,16]){const head=ray([x+1,-14,-1],[0,0,1],5);assert.equal(head?.object.name,'rear-head-'+x);}
    checks.push({kind:'native-scales',wholeAssemblyCornerBoreRays:20,isolatedTopPlateHoleRays:10,visibleRearHeads:2,innerWholeDeviceBoreContinuity:'not asserted',sourceGlyphOrientation:'retained native CAD, source-photo direction differs'});
   }else if(id.includes('display-in')){
    for(const x of[-6,-3,0,3,6])assert.ok(!ray([x,-18.7,18],[0,0,-1],22),'Literal14×1.84mm board slot is clear through the complete assembly');
    for(const [x,y]of[[-4.3,26],[4.3,26]]){const center=ray([x,y,17],[0,0,-1],4);assert.equal(center?.object.name,'usb-a-visible-shield','Source USB spring tongues remain metal, not holes filled with photo');const slot=ray([x+1.15,y,17],[0,0,-1],4);assert.ok(!slot||slot.point.z<15.0,'Two source USB U-slots are genuine cap apertures');}
    for(const [x,z]of[[-5.5,12.0],[5.5,12.0],[0,13.3]]){const h=ray([x,-33,z],[0,1,0],10);assert.ok(!h||h.point.y>-28,'HDMI source trapezoid mouth is real and not a flat black wall');}
    const sd=ray([12,-7.4,7.75],[-1,0,0],20);assert.ok(sd&&sd.point.x<5,'microSD source side-entry retains an open slot; local card contacts/mating unknown');let host=0,usb=0;model.group.traverse(o=>{if(/^host-(left|right)-contact-\d+$/.test(o.name))host++;if(/^usb-a-visible-contact-\d+$/.test(o.name))usb++;});assert.equal(host,15);assert.equal(usb,4);
    for(const [x,y]of[[8.638,-4.244],[4.982,-13.096]]){const h=ray([x,y,10],[0,0,-1],3,model.parts['pcb-main']);assert.ok(h,'RST/GND circular features are solid test pads, not invented board holes');}
    checks.push({kind:'bare-video-board',throughSlotRays:5,USBContacts:usb,hostHeaderContacts:host,HDMIMouthRays:3,microSDFirstXmm:sd.point.x,sourceTestPads:'solid PCB/source-photo pads; no guessed holes',microSDTransport:'not implemented'});
   }else{
    let n=0,r=0;model.group.traverse(o=>{if(/^atom-(left|right)-pin-\d+$/.test(o.name))n++;if(/^rs485-visible-contact-\d+$/.test(o.name))r++;});assert.equal(n,9);assert.equal(r,4);
    for(const x of[-8,8]){const hit=ray([x,-6,-1],[0,0,1],25);assert.ok(!hit||hit.point.z>4,'Two source rear apertures must not be painted circles on a sealed back wall');}
    for(const angle of[55,175,295]){const t=angle*Math.PI/180;const h=ray([5.5*Math.cos(t),2+5.5*Math.sin(t),-1],[0,0,1],10);assert.ok(!h||h.point.z>4,'Three source curved rear slots must be real openings through the visible back plate');}
    for(const name of['left','right'])assert.ok(model.group.getObjectByName('din-visible-spring-finger-'+name));
    const header=ray([0,-32,14.5],[0,1,0],9);assert.ok(!header||header.point.y>-28,'Four source male contacts reside inside a real onboard header recess');
    const face=meta.derivedParts.find(q=>q.id==='visible-pcb-face'),hole=face.geometry.holesMm[0],cx=hole.reduce((n,p)=>n+p[0],0)/hole.length,cy=hole.reduce((n,p)=>n+p[1],0)/hole.length,c=face.geometry.centerMm,h=ray([c[0]+cx,c[1]+cy,22],[0,0,-1],5);assert.ok(!h||h.point.z<17.5,'The source PCB hole is literal and clipped from its texture; whole case-through mounting is not inferred');
    checks.push({kind:'atomic-base',hostPins:n,RS485Contacts:r,rearBoreRays:2,rearCircularSlotRays:3,visibleDINFingers:2,hostBundle:'controller NOT INCLUDED',GroveDefaultContinuity:id.includes('nbiot2')?'linked schematic R14/R15 NC; installed population unknown':'legacy Atom G21/G25 table, S3/S3R map unverified',localPinMapping:'unknown'});
   }
   results.push({id,modelSha256:createHash('sha256').update(bytes).digest('hex'),allCablingDisabled:true,checks});
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=old.fetch;globalThis.document=old.document;THREE.TextureLoader.prototype.loadAsync=old.load;}
console.log(JSON.stringify({method:'Actual loader world transforms and complete assembly rays, explicit native/custom component membership; image decoding double, no GPU/physical/guest approval',results},null,2));

#!/usr/bin/env node
// Actual loader/Three complete-entity checks. No exclusion of real shell/retainer,
// paper, buttons or native connectors. UNKNOWN is an annotation, not solid PCB.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
const ids=['m5stack-module-dual-kmeter-m127','m5stack-module-lorawan-eu868-m148','m5stack-base-m5go-bottom2-v13-a014-c-v13','m5stack-module-bldc-driver-m036','m5stack-module-comx-nbiot-m031-b'];
const args=process.argv.slice(2),out=args.includes('--output')?args[args.indexOf('--output')+1]:null;
const sha=b=>createHash('sha256').update(b).digest('hex');
const save={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync};const rows=[];
globalThis.fetch=async u=>new Response(await readFile(new URL(u)));
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
const ray=(objects,origin,direction)=>new THREE.Raycaster(new THREE.Vector3(...origin),new THREE.Vector3(...direction).normalize()).intersectObjects(objects,true);
try{
 for(const id of ids){
  const bytes=await readFile(new URL('../web/platform/assets/'+id+'/model.json',import.meta.url)),meta=JSON.parse(bytes),plan=JSON.parse(await readFile(new URL('../web/platform/assets/'+id+'/model-plan.json',import.meta.url)));const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});let foreign;
  try{
   await model.ready;model.group.updateMatrixWorld(true);const checks=[],errors=[];const expect=(ok,label,detail={})=>{checks.push({label,pass:!!ok,...detail});if(!ok)errors.push(label);};
   expect(model.buttons.length===0&&Object.keys(model.connectors).length===0,'No inputs or connectable anchors');
   const sourceIds=new Set(meta.provenance.sources.map(s=>s.id));
   for(const part of [...meta.parts,...meta.derivedParts]){assert.ok(!part.controlId&&!part.encoderId&&part.ledIndex===undefined);for(const sid of part.sourceIds||[])assert.ok(sourceIds.has(sid),id+'/'+part.name+'/'+sid);}
   const native=name=>{const p=model.group.getObjectByName(name);assert.ok(p,id+'/'+name);return p;};
   const contact=(name,normal,parent=model.group,worldOffset=100)=>{const p=parent.getObjectByName(name);assert.ok(p,id+'/'+name);const center=new THREE.Box3().setFromObject(p).getCenter(new THREE.Vector3()),origin=center.clone().addScaledVector(new THREE.Vector3(...normal),worldOffset),hits=ray(model.group.children,origin.toArray(),normal.map(v=>-v));expect(hits[0]?.object===p,'First physical contact '+name,{originMm:origin.toArray(),direction:normal.map(v=>-v),expectedPart:name,actualPart:hits[0]?.object.name||null,actualPointMm:hits[0]?.point.toArray()||null,objectIdentityCompared:true,allEntitiesIncluded:true});};
   for(let row=0;row<2;row++)for(let col=0;col<15;col++)contact(`mbus-male-pin-${row}-${col}`,[0,0,1]);
   if(plan.recipe.female)for(let row=0;row<2;row++)for(let col=0;col<15;col++)contact(`mbus-female-contact-${row}-${col}`,[0,0,-1]);
   if(id.endsWith('m127')){
    for(let n=0;n<2;n++)for(let i=0;i<2;i++)contact(`k-contact-${n}-${i}`,[-1,0,0]);contact('dc5521-center-contact',[0,-1,0]);
   }
   if(id.endsWith('m036')){
    for(const[name,count]of[['power',2],['phase',3],['encoder',5]])for(let i=0;i<count;i++)contact(name+'-contact-'+i,[-1,0,0]);
    for(const[name,count]of[['included-power-plug-2p',2],['included-phase-plug-3p',3],['included-encoder-plug-5p',5]])for(let i=0;i<count;i++)contact(name+'-wire-clamp-'+i,[1,0,0]);
    for(const z of[11.1,11.8]){const hits=ray(model.group.children,[-10.5,-100,z],[0,1,0]),expected=z<11.5?'usb-c-rear':'usb-c-tongue';expect(hits[0]?.object===native(expected),'Real USB cavity atZ'+z,{actualPart:hits[0]?.object.name||null,allEntitiesIncluded:true});}
   }
   if(id.endsWith('m031-b'))contact('dc5521-center-contact',[0,-1,0]);
   if(id.endsWith('a014-c-v13')){
    for(const name of['port-b','port-c']){const socket=native(name),normal=new THREE.Vector3(0,0,1).transformDirection(socket.matrixWorld),roof=new THREE.Vector3(0,1,0).transformDirection(socket.matrixWorld);expect(normal.distanceTo(new THREE.Vector3(0,1,0))<1e-9&&roof.distanceTo(new THREE.Vector3(0,0,-1))<1e-9,'Target Grove mouth/roof '+name);for(let i=0;i<4;i++)contact('socket-pin-'+i,[0,1,0],socket);}
    for(const x of[-16,16])for(const y of[-8,0,8]){const h=ray(model.group.children,[x,y,-100],[0,0,1])[0];expect(h?.object===native('shell-base-floor')&&Math.abs(h.point.z-4)<.005,'Outer blind well '+x+','+y,{actualPart:h?.object.name,firstZMm:h?.point.z});}
    for(const x of[-4,4])for(const y of[-4,4]){const h=ray(model.group.children,[x,y,-100],[0,0,1])[0];expect(h?.object===native('shell-base-floor')&&Math.abs(h.point.z-1.5)<.005,'Central blind well '+x+','+y,{actualPart:h?.object.name,firstZMm:h?.point.z});}
    for(const x of[-14,14])for(const y of[-18,18]){const h=ray(model.group.children,[x,y,-100],[0,0,1])[0];expect(h?.object===native(`black-bottom-cap-${x}-${y}`),'Visible source black cap '+x+','+y,{actualPart:h?.object.name,firstZMm:h?.point.z});}
    for(const x of[-3.75,-1.25,1.25,3.75]){const h=ray(model.group.children,[x,-20.8,-100],[0,0,1])[0];expect(h?.object===native('floor-charge-contact-'+x),'Visible source charge end '+x,{actualPart:h?.object.name,firstZMm:h?.point.z});}
   }
   if(id.endsWith('m148')){const h=ray(model.group.children,[7.4,100,3.4],[0,-1,0])[0];expect(h?.object===native('visible-coax-route'),'SMA cavity reaches observed coax behind flange',{actualPart:h?.object.name||null,pointMm:h?.point.toArray()||null,allEntitiesIncluded:true});}
   if(id.endsWith('m127'))for(const[x,z]of[[-9,10],[11,10.5]]){const h=ray(model.group.children,[x,-100,z],[0,1,0])[0];expect(h&&h.point.y>-24,'Source DC-side real clearance '+x+','+z,{actualPart:h?.object.name||null,pointMm:h?.point.toArray()||null});}
   if(id.endsWith('a014-c-v13')){const h=ray(model.group.children,[1.55,22,-100],[0,0,1])[0];expect(h?.object===native('source-brass-insert'),'Visible source brass annulus',{actualPart:h?.object.name||null,firstZMm:h?.point.z});}
   if(id.endsWith('m031-b')){const radio=new THREE.Box3().setFromObject(native('sim7020-radio-module')),carrier=new THREE.Box3().setFromObject(native('sim7020-daughter-carrier'));expect(Math.abs(radio.max.z-carrier.min.z)<.02,'Source-visible SIM7020 package meets daughtercarrier',{packageUpperZMm:radio.max.z,carrierLowerZMm:carrier.min.z,gapMm:carrier.min.z-radio.max.z,scope:'Own sourcehero shows fitted module, not a floating radio. Hiddenlead/circuit layout remains unknown.'});}
   if(id.endsWith('m031-b')||id.endsWith('m036')){expect(native('pcb-main').material.color.getHexString()==='1b211d','Own source dark PCB reverse/edge material',{actualHex:native('pcb-main').material.color.getHexString(),sourceId:'photo-1',scope:'Source-backed dark versus white appearance only; no calibratedRGB/material metrology.'});}
   // Every source mounting bore must actually pass all real geometry.
   for(const x of[-22,22])for(const y of[-22,22])for(const[dx,dy]of[[0,0],[-1.3,0],[1.3,0],[0,-1.3],[0,1.3],[-.9,-.9],[-.9,.9],[.9,-.9],[.9,.9]]){const h=ray(model.group.children,[x+dx,y+dy,-100],[0,0,1])[0];expect(!h,'Full-assembly source mount bore '+x+','+y+' offset '+dx+','+dy,{actualPart:h?.object.name||null,pointMm:h?.point.toArray()||null});}
   for(const h of plan.freshMeasurement.holes){const p=h.centerMm;const hits=ray(model.group.children,[...p,plan.recipe.pcbTopZ+.01],[0,0,-1]);expect(!hits.some(v=>v.object===native('pcb-main')||v.object.name.startsWith('pcb-main-white-front')),'Real PCB source hole '+p.join(','),{sourcePixel:h.sourcePixel,allEntitiesIncluded:true});}
   for(const part of meta.derivedParts.filter(p=>p.kind==='label'&&p.basis!=='unknown')){const paper=native(part.id),normal=new THREE.Vector3(0,0,1).transformDirection(paper.matrixWorld),solids=[];model.group.traverse(o=>{if(o.isMesh&&o!==paper)solids.push(o);});for(const[u,v]of[[0,0],[-.48,0],[.48,0],[0,-.45],[0,.45],[-.45,-.4],[.45,.4]]){const point=paper.localToWorld(new THREE.Vector3(u*part.geometry.sizeMm[0],v*part.geometry.sizeMm[1],0)),origin=point.clone().addScaledVector(normal,.1),h=ray(solids,origin.toArray(),normal.clone().negate().toArray())[0];expect(h&&Math.abs(h.distance-.1)<.04,'Source label supported '+part.id+' at '+u+','+v,{actualPart:h?.object.name||null,supportGapMm:h?h.distance-.1:null,samplePointMm:point.toArray(),normal:normal.toArray(),exclusions:'Only tested zero-thickness source label itself; all other actual entities included.'});}}
   // Material variants must not recolour source paper/PCB/contacts/guide/antenna.
   const shells=new Set(model.group.userData.shellMeshes||[]),unchanged=[];model.group.traverse(o=>{if(o.isMesh&&!shells.has(o))unchanged.push([o,o.material.color.getHex(),o.material.opacity]);});
   for(const shell of shells)applyShellAppearance(shell,{shell:{color:'#8456cf',opacity:.36,finish:'plastic'}});expect(unchanged.every(([o,h,a])=>o.material.color.getHex()===h&&o.material.opacity===a),'Non-shell material isolation');
   const carrier=native('pcb-main'),attached=native('mbus-male-insulator'),before=attached.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3()));const original=attached.getWorldPosition(new THREE.Vector3());model.group.userData.inspection.setProgress(1);model.group.updateMatrixWorld(true);expect(attached.getWorldPosition(new THREE.Vector3()).sub(carrier.getWorldPosition(new THREE.Vector3())).distanceTo(before)<1e-9,'Soldered assembly rigid in inspection');model.group.userData.inspection.setProgress(0);model.group.updateMatrixWorld(true);expect(attached.getWorldPosition(new THREE.Vector3()).distanceTo(original)<1e-9,'Inspection reset exact');
   foreign=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});await foreign.ready;foreign.group.position.z=80;foreign.group.updateMatrixWorld(true);const pin=native('mbus-male-pin-0-0'),fake=foreign.group.getObjectByName(pin.name),p=new THREE.Box3().setFromObject(pin).getCenter(new THREE.Vector3()),hits=ray([...model.group.children,...foreign.group.children],[p.x,p.y,200],[0,0,-1]);expect(hits[0]?.object===fake&&hits[0].object.name===pin.name&&hits[0].object!==pin,'Foreign instance same-name contact rejected by identity',{sameNameWouldPassNaiveCheck:hits[0]?.object.name===pin.name,foreignFirstHit:hits[0]?.object===fake,targetAccepted:hits[0]?.object===pin,allEntitiesIncluded:true});
   const bounds=new THREE.Box3().setFromObject(model.group);rows.push({id,modelSha256:sha(bytes),boundsMm:{min:bounds.min.toArray(),max:bounds.max.toArray(),size:bounds.getSize(new THREE.Vector3()).toArray()},checks,errors,limits:'Actual Three fullscene; texture decode doubles. Separate new CPU review required. No browser/GPU/guest/fit/1:1 claim.'});console.log(id,checks.length,'checks,',errors.length,'failures');
  }finally{foreign?.dispose();model.dispose();}
 }
}finally{globalThis.fetch=save.fetch;globalThis.document=save.document;THREE.TextureLoader.prototype.loadAsync=save.load;}
const report={schemaVersion:'1',method:'Actual createManufacturerModel/Three complete-scene first intersections with exact contact Object3D identity and actual foreign-loader-instance negative. No physical entity excluded.',results:rows};if(out)await writeFile(out,JSON.stringify(report,null,2)+'\n');else console.log(JSON.stringify(report,null,2));if(rows.some(r=>r.errors.length))process.exitCode=1;

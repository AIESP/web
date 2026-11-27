// Source-photo counts and native-case clearance, through the actual model loader.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const voice='m5stack-atomic-voice-base-a149',abc='m5stack-atomic-portabc-a130';
async function withModel(id,check){
  const original={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
  let model;
  try{
    globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
    globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};
    THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
    model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}},null);
    await model.ready;model.group.updateMatrixWorld(true);await check(model);
  }finally{model?.dispose();globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.texture;}
}
const ray=(origin,direction,objects)=>new THREE.Raycaster(new THREE.Vector3(...origin),new THREE.Vector3(...direction)).intersectObjects(objects,true);
test('A149 has source-photo 4+5 male pins inside the native case slots and four open underside sockets',()=>withModel(voice,model=>{
  const shells=['housing-main','cover-front'].map(n=>model.parts[n]);
  const pinNames=Object.keys(model.parts).filter(n=>/^(left|right)-header-pin-/.test(n));assert.equal(pinNames.length,9);
  // Exact slot centers are constrained independently by the retained manufacturer STL.
  for(const [side,x,ys]of [['left',-7.62,[-7.62,-5.08,-2.54,0]],['right',7.62,[-7.62,-5.08,-2.54,0,2.54]]]){
    for(const [i,y]of ys.entries()){
      const pin=model.parts[`${side}-header-pin-${i}`],box=new THREE.Box3().setFromObject(pin),center=box.getCenter(new THREE.Vector3());
      assert.ok(Math.abs(center.x-x)<1e-5&&Math.abs(center.y-y)<1e-5);
      assert.ok(Math.abs(box.max.z-14.14)<.001,'Drawing full pin height is14.14mm');
      const shellHits=ray([x,y,25],[0,0,-1],shells);assert.ok(shellHits.every(h=>h.point.z<7),'Pins must not emerge through solid native case atZ10');
      assert.ok(ray([x,y,25],[0,0,-1],[pin]).length);
    }
    // Source-photo spacers have edge notches between adjacent pin cells.
    const carrier=model.parts[`${side}-header-insulator`];
    assert.equal(ray([x+1,(ys[0]+ys[1])/2,25],[0,0,-1],[carrier]).length,0);
  }
  for(const y of [-7.62,-5.08,-2.54,0]){
    const mouth=ray([-7.62,y,-10],[0,0,1],[model.group]);
    assert.equal(mouth[0]?.object.name,'io-ext-rear','Underside socket centers must be open to their recessed black floor');
    assert.ok(mouth[0].point.z>2,'No flush plate across the socket mouth');
    const sleeve=ray([-7.62+.48,y,-10],[0,0,1],[model.group]);
    assert.match(sleeve[0]?.object.name||'',/^io-ext-contact-/,'Each open mouth has a separate metal sleeve');
  }
  const fixedNames=[...pinNames,'io-ext-housing','io-ext-rear',...Array.from({length:4},(_,i)=>`io-ext-contact-${i}`)],before=fixedNames.map(n=>model.parts[n].position.clone());
  for(const p of [.5,1,0]){model.group.userData.inspection.setProgress(p);fixedNames.forEach((n,i)=>assert.deepEqual(model.parts[n].position,before[i],'Electrical terminals stay fixed with PCB during inspection'));}
  const size=new THREE.Box3().setFromObject(model.group).getSize(new THREE.Vector3()).toArray();[24,24,14.14].forEach((v,i)=>assert.ok(Math.abs(size[i]-v)<.001));
  assert.equal(Object.keys(model.connectors).length,0,'Visual correction grants no unverified mating anchors');
}));
test('A130 upright Grove mouths expose all12 pins without case occlusion or shared housing faces',()=>withModel(abc,model=>{
  const ports=['port-a','port-b','port-c'].map(n=>model.parts[n]),boxes=ports.map(p=>new THREE.Box3().setFromObject(p));
  assert.ok(boxes[1].min.x-boxes[0].max.x>.2&&boxes[2].min.x-boxes[1].max.x>.2,'Distinct sockets have a physical separation');
  assert.deepEqual(ports.map(p=>p.position.x),[-5.45,0,5.45],'The official rear photo is blue/black/red when viewed from+Y with+Z up');
  for(const port of ports){
    assert.ok(24-port.position.y>=.39,'Mouth is recessed from rear case plane');
    for(let i=0;i<4;i++){
      const pin=port.getObjectByName(`socket-pin-${i}`),target=pin.getWorldPosition(new THREE.Vector3()),hits=ray([target.x,40,target.z],[0,-1,0],[model.group]);
      assert.equal(hits[0]?.object,pin,'Rear case/hood must not hide connector pins');
    }
    assert.ok(Math.abs(new THREE.Box3().setFromObject(port).min.z-2.5)<1e-5,'Socket body rests on retained template PCB top');
  }
  const initial=ports.map(p=>p.position.clone());
  for(const progress of [.5,1,0]){model.group.userData.inspection.setProgress(progress);ports.forEach((p,i)=>assert.deepEqual(p.position,initial[i]));}
  assert.equal(Object.keys(model.connectors).length,0,'Pin1 and insertion dimensions are still unverified');
}));

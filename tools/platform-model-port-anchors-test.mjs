import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {attachModelPortAnchors} from '../web/platform/model-port-anchors.js';
import {portViewSamples} from '../web/platform/viewer-camera.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {createAssemblyPreview,normalizeAssemblyPresentation} from '../web/platform/assembly-preview.js';

const record=()=>({id:'physical-a',type:'HY2.0-4P',parentPart:'board',positionMm:[1,2,3],normal:[0,-1,0],tangent:[1,0,0],sourceIds:['photo'],allowConnections:false});
test('source-bound anchors and explicit aliases follow the carrier without new geometry or physical sockets',async()=>{
 const old=globalThis.fetch,binary=new Float32Array([-2,-2,0,0,0,1,2,-2,0,0,0,1,0,2,0,0,0,1]);
 globalThis.fetch=async url=>new Response(String(url).includes('model.json')?JSON.stringify({unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'board',role:'pcb',byteOffset:0,vertexCount:3}],connectorAnchors:[record()]}):binary);
 const model=createManufacturerModel({id:'port-fixture',model:{url:'./assets/port-fixture/model.json'},interfaces:[{id:'stable-1',type:'HY2.0-4P',modelAnchorId:'physical-a',sourceIds:['photo']}]},null),scene=new THREE.Group(),parent=new THREE.Group(),preview=createAssemblyPreview();
 try{
  await model.ready;scene.add(model.group,parent);assert.equal(Object.keys(model.connectors).length,0);assert.equal(model.parts.board.children.filter(o=>o.isMesh).length,0);
  const anchor=model.group.getObjectByName('connector:stable-1:mouth'),carrier=model.parts.board;assert.equal(anchor.parent,carrier);
  const presentation=normalizeAssemblyPresentation({graph:{devices:[],links:[]},ports:[{id:'device:host',ports:[{id:'stable-1',connector:'HY2.0-4P',direction:'unknown'}]}]});
  const before=anchor.getWorldPosition(new THREE.Vector3());
  for(const pose of [[10,4,12],[0,0,0]]){
   carrier.position.set(...pose);carrier.rotation.y=pose[0]?Math.PI/3:0;scene.updateMatrixWorld(true);
   const state=preview.update({parent,relativeTo:scene,presentation,models:new Map([['device:host',{root:model.group,ready:true,connectors:model.connectors,bounds:new THREE.Box3().setFromObject(model.group)}]]),selected:{nodeId:'device:host',portId:'stable-1'}});
   assert.equal(state.ports[0].positionStatus,'source-anchor');assert.ok(new THREE.Vector3(...state.ports[0].position).distanceTo(anchor.getWorldPosition(new THREE.Vector3()))<1e-6);assert.equal(state.links.length,0);
  }
  assert.ok(anchor.getWorldPosition(new THREE.Vector3()).distanceTo(before)<1e-6);
 }finally{preview.dispose();model.dispose();globalThis.fetch=old;}
});

test('invalid carrier frames, invented mating and ambiguous aliases are rejected',()=>{
 for(const mutate of [a=>a.parentPart='absent',a=>a.positionMm=[NaN,0,0],a=>a.allowConnections=true,a=>a.normal=[0,0,0],a=>a.tangent=[0,-1,0],a=>a.sourceIds=[],a=>a.mouthViewSamplesMm=[],a=>a.mouthViewSamplesMm=[[Infinity,0,0]],a=>a.mouthViewSamplesMm=Array.from({length:641},()=>[0,0,0])]){
  const root=new THREE.Group(),board=new THREE.Group();board.name='board';root.add(board);const anchor=record();mutate(anchor);assert.throws(()=>attachModelPortAnchors(root,{connectorAnchors:[anchor]}));
 }
 const root=new THREE.Group(),board=new THREE.Group();board.name='board';root.add(board);
 attachModelPortAnchors(root,{connectorAnchors:[record()]});
 assert.throws(()=>attachModelPortAnchors(root,{},[{id:'legacy',type:'USB-C',modelAnchorId:'physical-a',sourceIds:['photo']}]));
 attachModelPortAnchors(root,{},[{id:'explicit-electrical-role',type:'GPIO',modelAnchorType:'HY2.0-4P',modelAnchorId:'physical-a',sourceIds:['photo']}]);assert.ok(root.getObjectByName('connector:explicit-electrical-role:mouth'));
 assert.throws(()=>attachModelPortAnchors(root,{},[{id:'legacy',type:'HY2.0-4P',modelAnchorId:'missing',sourceIds:['photo']}]));
 assert.throws(()=>attachModelPortAnchors(root,{connectorAnchors:[record()]}));
 const legacy=new THREE.Group();attachModelPortAnchors(legacy,{connectorAnchors:[{id:'old-review',centerMm:[0,0,0],allowConnections:false}]});assert.equal(legacy.children.length,0,'old records need an established carrier before runtime use');
});
test('source-declared composite mouth samples use absolute carrier coordinates through aliases and reset',()=>{
 const root=new THREE.Group(),board=new THREE.Group();board.name='board';root.add(board);const declared=record();declared.mouthViewSamplesMm=[[-3,2,3],[5,2,3]];attachModelPortAnchors(root,{connectorAnchors:[declared]},[{id:'stable-composite',type:declared.type,modelAnchorId:declared.id,sourceIds:['photo']}]);
 const original=structuredClone(declared.mouthViewSamplesMm);declared.mouthViewSamplesMm[0][0]=999;
 for(const pose of [[0,0,0],[7,-4,9],[0,0,0]]){
  board.position.fromArray(pose);board.rotation.y=pose[0]===0?0:.6;root.updateMatrixWorld(true);const a=portViewSamples(root.getObjectByName('connector:physical-a:mouth'),root),b=portViewSamples(root.getObjectByName('connector:stable-composite:mouth'),root);assert.deepEqual(a,b);
  for(let i=0;i<a.length;i++){const expected=root.worldToLocal(board.localToWorld(new THREE.Vector3(...original[i])));assert.ok(new THREE.Vector3(...a[i]).distanceTo(expected)<1e-8);}
 }
 assert.deepEqual(portViewSamples(root.getObjectByName('connector:stable-composite:mouth'),root),original,'reset restores the source points, without adding anchor position or rotating twice');
});

test('position-only carrier anchors support camera inference without inventing a normal',()=>{
 const root=new THREE.Group(),board=new THREE.Mesh(new THREE.BoxGeometry(80,128,12),new THREE.MeshBasicMaterial());board.name='board';root.add(board);
 const recordOnly=record();recordOnly.positionMm=[0,.6,-5.85];delete recordOnly.normal;delete recordOnly.tangent;
 attachModelPortAnchors(root,{connectorAnchors:[recordOnly]});const preview=createAssemblyPreview(),parent=new THREE.Group();root.add(parent);
 try{
  const presentation=normalizeAssemblyPresentation({graph:{devices:[],links:[]},ports:[{id:'device:host',ports:[{id:'physical-a',connector:'HY2.0-4P',direction:'unknown'}]}]}),state=preview.update({parent,relativeTo:root,presentation,models:new Map([['device:host',{root:board,ready:true,connectors:{},bounds:new THREE.Box3().setFromObject(board)}]]),selected:{nodeId:'device:host',portId:'physical-a'}}),port=state.ports[0];
  assert.equal(port.positionStatus,'source-anchor');assert.equal(port.normal,undefined);assert.ok(new THREE.Vector3(...port.focusDirection).dot(new THREE.Vector3(0,0,-1))>.99);
 }finally{preview.dispose();board.geometry.dispose();board.material.dispose();}
});


test('multi-hole header observation samples follow actual apertures rather than the solid grid between pins',async()=>{
 const old=globalThis.fetch,binary=new Float32Array([-2,-2,0,0,0,1,2,-2,0,0,0,1,0,2,0,0,0,1]),metadata={unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'board',role:'pcb',byteOffset:0,vertexCount:3}],derivedParts:[{id:'header',kind:'connector-visual',connectorType:'2.54mm-female-header',geometry:{centerMm:[0,0,3],rows:2,cols:10,pitchMm:2.54},sourceIds:['cad'],allowConnections:false}]};
 globalThis.fetch=async url=>new Response(String(url).includes('model.json')?JSON.stringify(metadata):binary);const model=createManufacturerModel({id:'header-fixture',model:{url:'./assets/header-fixture/model.json'}},null);
 try{await model.ready;const anchor=model.group.getObjectByName('connector:header:mouth'),samples=portViewSamples(anchor,model.group);assert.equal(samples.length,100);for(const p of samples){assert.equal(p[2],3);assert.ok(Math.abs(p[1])>.8,'sample must lie in a row aperture, not the central solid web');}assert.deepEqual(samples[0],[-11.43,-1.27,3]);model.parts.header.position.y=7;const moved=portViewSamples(anchor,model.group);assert.ok(Math.abs(moved[0][1]-5.73)<1e-8);assert.equal(model.connectors.header.allowConnections,false,'aperture observations do not grant physical connection permission');}
 finally{globalThis.fetch=old;model.dispose();}
});

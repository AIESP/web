// Measure actual declared target geometry in the current loader/camera; no GPU.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {createModelFocus} from '../web/platform/model-focus.js';
import {frameAssembly} from '../web/platform/viewer-camera.js';
const ids=process.argv.slice(2);
assert.ok(ids.length&&ids.length<=32&&ids.every(id=>/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)),'Pass explicit local model IDs');
const old={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync},rows=[],sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function projection(root,camera,width,height){
 const box=new THREE.Box2(),point=new THREE.Vector3();root.updateWorldMatrix(true,true);
 root.traverseVisible(mesh=>{if(!mesh.isMesh||mesh.userData.pickIgnore||mesh.userData.framingIgnore||![].concat(mesh.material||[]).some(material=>material.visible))return;const attribute=mesh.geometry.getAttribute('position');for(let i=0;i<attribute.count;i++){point.fromBufferAttribute(attribute,i).applyMatrix4(mesh.matrixWorld).project(camera);box.expandByPoint(new THREE.Vector2(point.x,point.y));}});
 assert.ok(!box.isEmpty());return{widthPx:box.getSize(new THREE.Vector2()).x*width/2,heightPx:box.getSize(new THREE.Vector2()).y*height/2,centreNdc:box.getCenter(new THREE.Vector2()).toArray()};
}
try{
 globalThis.fetch=async input=>new Response(await readFile(new URL(input)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const url=new URL(`../web/platform/assets/${id}/model.json`,import.meta.url),bytes=await readFile(url),metadata=JSON.parse(bytes);assert.ok(metadata.presentation?.focusTargets?.length,'Model must explicitly opt in');
  for(const[file,expected]of Object.entries(metadata.artifacts||{}))assert.equal(sha(await readFile(new URL(file,url))),expected,'Changed source/runtime artifact '+file);
  const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}}),orbit=new THREE.Group();orbit.add(model.group);
  try{
   await model.ready;const focus=createModelFocus();focus.setModel(model.group,model.parts,metadata.presentation.focusTargets);const targets=focus.getTargets();assert.equal(targets.length,metadata.presentation.focusTargets.length,'Every declared target must resolve to one local visible real object');const measurements=[];
   for(const[width,height]of[[800,450],[360,720]])for(const[orientation,angles]of[['initial',[-.13,-.25,.025]],['back',[0,Math.PI,0]]]){
    orbit.rotation.set(...angles);const camera=new THREE.PerspectiveCamera(32,width/height,2,3000);focus.reset();frameAssembly(camera,orbit,{zoom:1,fill:.86});const wholeCamera={position:camera.position.toArray(),projection:camera.projectionMatrix.toArray()};
    for(const target of targets){
     focus.select(target.id);const object=focus.getObject();frameAssembly(camera,orbit,{zoom:1,fill:.86});const before=projection(object,camera,width,height);frameAssembly(camera,object,{zoom:1,fill:.86});const after=projection(object,camera,width,height);assert.ok(Math.hypot(...after.centreNdc)<1e-5);assert.ok(Number.isFinite(after.widthPx)&&after.widthPx>0&&after.heightPx>0);measurements.push({targetId:target.id,viewport:[width,height],orientation,wholeAssembly:before,focused:after});
    }
    focus.reset();frameAssembly(camera,focus.getObject()||orbit,{zoom:1,fill:.86});assert.deepEqual(camera.position.toArray(),wholeCamera.position);assert.deepEqual(camera.projectionMatrix.toArray(),wholeCamera.projection);
   }
   rows.push({id,modelSha256:sha(bytes),targets,measurements,resetCameraExact:true});
  }finally{model.dispose();}
 }
 console.log(JSON.stringify({method:'Actual createManufacturerModel objects and unchanged frameAssembly projection. Full model remains present; only camera framing changes. Image decoding uses a test double; geometric carrier pixel coverage does not establish glyph contrast, occlusion, physical fit, browser or GPU acceptance. Select appropriate front/back/inspection state for a rear surface.',rows},null,2));
}finally{globalThis.fetch=old.fetch;globalThis.document=old.document;THREE.TextureLoader.prototype.loadAsync=old.load;}

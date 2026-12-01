// Measure actual declared target geometry in the current loader/camera; no GPU.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {createModelFocus} from '../web/platform/model-focus.js';
import {frameAssembly} from '../web/platform/viewer-camera.js';
import {measureFocusProjection as projection,assertFocusedProjection} from './model-focus-projection-measurements.mjs';
const ids=process.argv.slice(2);
assert.ok(ids.length&&ids.length<=32&&ids.every(id=>/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)),'Pass explicit local model IDs');
const old={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync},rows=[],sha=bytes=>createHash('sha256').update(bytes).digest('hex');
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
     focus.select(target.id);const object=focus.getObject();frameAssembly(camera,orbit,{zoom:1,fill:.86});const before=projection(object,camera,width,height);frameAssembly(camera,object,{zoom:1,fill:.86});const after=assertFocusedProjection(projection(object,camera,width,height));measurements.push({targetId:target.id,viewport:[width,height],orientation,wholeAssembly:before,focused:after});
    }
    focus.reset();frameAssembly(camera,focus.getObject()||orbit,{zoom:1,fill:.86});assert.deepEqual(camera.position.toArray(),wholeCamera.position);assert.deepEqual(camera.projectionMatrix.toArray(),wholeCamera.projection);
   }
   rows.push({id,modelSha256:sha(bytes),targets,measurements,resetCameraExact:true});
  }finally{model.dispose();}
 }
 console.log(JSON.stringify({method:'Actual createManufacturerModel objects and unchanged frameAssembly projection. Centering uses the exact local-AABB corner envelope used by the viewer; real vertex silhouette offsets remain reported. Finite actual vertices must remain inside viewport and clip range. Zero-area edge-on targets are reported, not accepted as readable. Full model remains present; image decoding uses a test double and geometric projection do not establish alpha support, glyph contrast, occlusion, physical fit, browser/GPU or guest behavior.',rows},null,2));
}finally{globalThis.fetch=old.fetch;globalThis.document=old.document;THREE.TextureLoader.prototype.loadAsync=old.load;}

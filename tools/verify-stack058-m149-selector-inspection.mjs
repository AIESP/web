// Actual complete public scene: each visible DIP actuator, assembled and expanded.
import assert from 'node:assert/strict';
import{readFile,writeFile}from'node:fs/promises';
import{createHash}from'node:crypto';
import{resolve}from'node:path';
import{pathToFileURL}from'node:url';
import*as T from'../web/platform/vendor/three.module.min.js';
import{createManufacturerModel}from'../web/platform/manufacturer-model.js';
const[output,negativeDirectory]=process.argv.slice(2);assert.ok(output&&negativeDirectory);
const ID='m5stack-module-lora1262-m149',asset=new URL(`../web/platform/assets/${ID}/`,import.meta.url),old={fetch:globalThis.fetch,document:globalThis.document,load:T.TextureLoader.prototype.loadAsync};
const sha=b=>createHash('sha256').update(b).digest('hex');
const first=hits=>hits.find(h=>{for(let p=h.object;p;p=p.parent)if(!p.visible)return false;return[].concat(h.object.material||[]).some(m=>m.visible&&m.opacity>0)});
const belongs=(object,root)=>{for(let p=object;p;p=p.parent)if(p===root)return true;return false};
async function inspect(directory){
 const folder=directory?pathToFileURL(resolve(directory)+'/'):asset,bytes=await readFile(new URL('model.json',folder)),meta=JSON.parse(bytes);
 for(const[name,hash]of Object.entries(meta.artifacts))assert.equal(sha(await readFile(new URL(name,folder))),hash);
 globalThis.fetch=async value=>{const url=new URL(value);return new Response(await readFile(url.href.startsWith(asset.href)?new URL(url.pathname.split('/').at(-1),folder):url));};
 globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
 const model=createManufacturerModel({id:ID,model:{url:`./assets/${ID}/model.json`},controls:[]});
 try{
  await model.ready;const scene=new T.Group();scene.add(model.group);const rows=[];
  for(const progress of[0,1]){
   model.group.userData.inspection.setProgress(progress);scene.updateMatrixWorld(true);const foreign=model.group.clone(true);foreign.visible=false;scene.add(foreign);const samples=[];
   model.group.traverse(o=>{if(!o.isMesh||!o.name.includes('-visible-key-'))return;o.geometry.computeBoundingBox();const box=o.geometry.boundingBox,c=box.getCenter(new T.Vector3()),sz=box.getSize(new T.Vector3());for(const[x,y]of[[0,0],[-.4,0],[.4,0],[0,-.4],[0,.4]]){const point=o.localToWorld(new T.Vector3(c.x+x*sz.x,c.y+y*sz.y,box.min.z));samples.push({name:o.name,target:o,point});}});
   assert.equal(samples.length,65);let own=0,rejected=0;const failures=[];
   for(const sample of samples){
    foreign.visible=false;scene.updateMatrixWorld(true);const ray=new T.Raycaster(sample.point.clone().add(new T.Vector3(0,0,-50)),new T.Vector3(0,0,1),1e-5,100),hit=first(ray.intersectObject(scene,true));
    if(hit?.object===sample.target)own++;else failures.push({target:sample.name,first:hit?.object.name||hit?.object.parent?.name||null,worldPointMm:sample.point.toArray()});
    foreign.visible=true;foreign.position.copy(model.group.position).add(new T.Vector3(0,0,-.8));scene.updateMatrixWorld(true);const bad=first(ray.intersectObject(scene,true));assert.ok(bad&&belongs(bad.object,foreign),sample.name+'/closerforeign');assert.equal(bad.object===sample.target,false);rejected++;
   }
   scene.remove(foreign);rows.push({progress,samples:samples.length,ownFirstObjectHits:own,completeCloserForeignRejected:rejected,failures});
  }
  scene.remove(model.group);return{modelSha256:sha(bytes),geometrySha256:meta.artifacts[meta.binary],rows};
 }finally{model.dispose();}
}
try{
 const current=await inspect(),prior=await inspect(negativeDirectory);assert.ok(current.rows.every(r=>r.ownFirstObjectHits===r.samples));assert.ok(prior.rows.some(r=>r.ownFirstObjectHits<r.samples));assert.equal(current.geometrySha256,prior.geometrySha256,'Only inspection placement and metadata changed');
 const report={current,priorRejected:prior,method:'Actual untrimmed public createManufacturerModel. Five face samples on all13DIP actuators at progress0/1, exterior-Z direction; target object identity and complete closer same-name foreign instance. Old tray actually replayed. No physical route/mating/GPU/guest claim.'};await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({current:current.rows.map(r=>r.ownFirstObjectHits),prior:prior.rows.map(r=>r.ownFirstObjectHits),samplesPerPose:65,geometryUnchanged:true}));
}finally{globalThis.fetch=old.fetch;globalThis.document=old.document;T.TextureLoader.prototype.loadAsync=old.load;}

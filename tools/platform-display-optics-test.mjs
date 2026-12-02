import test from 'node:test';import assert from 'node:assert/strict';
import * as T from '../web/platform/vendor/three.module.min.js';
import {readModelOpticalLayer,traceDisplayOpticalPath} from '../web/platform/display-optics.js';
import {pickVisibleSurface} from '../web/platform/scene-interaction.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const declaration={kind:'transmissive-cover',sourceIds:['photo'],notes:'Qualitative clear cover; optical coefficients unknown.',rendering:{opacity:.08,basis:'visual-estimate'}},sources=[{id:'photo'}];
function fixture(layer=declaration,{opacity=.08,alphaTest=0,alpha=255}={}){
 const root=new T.Group(),target=new T.Mesh(new T.PlaneGeometry(10,10),new T.MeshBasicMaterial());target.name='actual-AA';root.add(target);
 const material=new T.MeshStandardMaterial({opacity,transparent:opacity<1,depthWrite:opacity===1,alphaTest});
 if(alphaTest){material.map=new T.DataTexture(new Uint8Array([255,255,255,alpha]),1,1);}
 const cover=new T.Mesh(new T.PlaneGeometry(12,12),material);cover.name='physical-cover';cover.position.z=2;cover.userData.inputOccluder=true;if(layer)cover.userData.opticalLayer=readModelOpticalLayer(layer,sources);root.add(cover);
 const ray=new T.Raycaster(new T.Vector3(0,0,10),new T.Vector3(0,0,-1),0,20);return {root,target,cover,ray};
}
test('optical fields are optional, sourced, cloned and tightly bounded',()=>{
 assert.equal(readModelOpticalLayer(undefined),null);const r=readModelOpticalLayer(declaration,sources);assert.deepEqual(r,declaration);r.sourceIds[0]='changed';assert.equal(declaration.sourceIds[0],'photo');
 for(const value of [null,{},[],{...declaration,sourceIds:[]},{...declaration,sourceIds:['missing']},{...declaration,sourceIds:['photo','photo']},{...declaration,notes:''},{...declaration,kind:'glass'},{...declaration,extra:true}])assert.throws(()=>readModelOpticalLayer(value,sources));
 for(const opacity of [0,1,-1,Infinity,NaN,'0.1'])assert.throws(()=>readModelOpticalLayer({...declaration,rendering:{...declaration.rendering,opacity}},sources));
 for(const rendering of [null,{},[],{opacity:.1,basis:'measured'},{...declaration.rendering,extra:true}])assert.throws(()=>readModelOpticalLayer({...declaration,rendering},sources));
 assert.throws(()=>readModelOpticalLayer({...declaration,kind:'opaque'},sources));
});
test('clear optical path retains actual cover intersections and physical picking',()=>{
 const f=fixture(),r=traceDisplayOpticalPath(f.ray,f.root,f.target);assert.equal(r.status,'transmitted');assert(r.reachedTarget);assert(r.hits.some(h=>h.object===f.cover&&h.beforeTarget&&h.status==='transmitted'));assert(r.hits.some(h=>h.object===f.target&&h.status==='target'));assert(r.renderingIsApproximate);assert.equal(pickVisibleSurface(f.ray,f.root).object,f.cover);
});
test('opaque and unknown intermediate layers never become optical clear',()=>{
 for(const [layer,opacity,status]of[[null,1,'blocked'],[null,.4,'unknown'],[{kind:'unknown',sourceIds:['photo'],notes:'Unknown material.'},1,'unknown'],[{kind:'opaque',sourceIds:['photo'],notes:'Printed mask.'},1,'blocked']]){
  const f=fixture(layer,{opacity});assert.equal(traceDisplayOpticalPath(f.ray,f.root,f.target).status,status);
 }
 const f=fixture();const baffle=new T.Mesh(new T.PlaneGeometry(5,5),new T.MeshBasicMaterial());baffle.name='opaque-baffle';baffle.position.z=1;f.root.add(baffle);const r=traceDisplayOpticalPath(f.ray,f.root,f.target);assert.equal(r.status,'blocked');assert.equal(r.obstruction.object,baffle);assert(r.hits.some(h=>h.object===f.cover));
});
test('alpha holes obey existing cutout rule, unreadable textures remain blocked',()=>{
 const f=fixture(null,{opacity:1,alphaTest:.5,alpha:0});assert.equal(traceDisplayOpticalPath(f.ray,f.root,f.target).status,'transmitted');assert.equal(pickVisibleSurface(f.ray,f.root).object,f.target);
 f.cover.material.map=null;assert.equal(traceDisplayOpticalPath(f.ray,f.root,f.target).status,'blocked');
});
test('hiding or changing declared material cannot counterfeit transmission',()=>{
 const f=fixture();for(const opacity of [0,1]){f.cover.material.opacity=opacity;assert.equal(traceDisplayOpticalPath(f.ray,f.root,f.target).status,'unknown');}f.cover.material.opacity=.08;f.cover.visible=false;assert.equal(traceDisplayOpticalPath(f.ray,f.root,f.target).status,'unknown');f.cover.visible=true;f.cover.material.depthWrite=true;assert.equal(traceDisplayOpticalPath(f.ray,f.root,f.target).status,'unknown');
});
test('zero opacity and alpha-only disappearance do not grant optical evidence',()=>{
 const f=fixture(null,{opacity:0,alphaTest:.5,alpha:0});assert.equal(traceDisplayOpticalPath(f.ray,f.root,f.target).status,'unknown');
 const g=fixture();g.cover.material.alphaTest=.5;assert.equal(traceDisplayOpticalPath(g.ray,g.root,g.target).status,'unknown');
});
test('finite target intersection, closed covers, rigid transforms and ray bounds',()=>{
 const f=fixture();f.root.position.set(7,-3,4);f.root.rotation.set(.4,.2,-.3);f.root.updateMatrixWorld(true);const eye=new T.Vector3(0,0,10).applyMatrix4(f.root.matrixWorld),end=new T.Vector3().applyMatrix4(f.root.matrixWorld);f.ray.set(eye,end.clone().sub(eye).normalize());assert.equal(traceDisplayOpticalPath(f.ray,f.root,f.target).status,'transmitted');
 f.ray.far=1;assert.equal(traceDisplayOpticalPath(f.ray,f.root,f.target).status,'unknown');f.ray.far=Infinity;assert.throws(()=>traceDisplayOpticalPath(f.ray,f.root,f.target));
 const g=fixture(null,{opacity:1}),box=new T.Mesh(new T.BoxGeometry(8,8,1),new T.MeshBasicMaterial());box.position.z=3;g.root.add(box);assert.equal(traceDisplayOpticalPath(g.ray,g.root,g.target).status,'blocked');
});
const metadata=layer=>({schemaVersion:'1',unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'arbitrary-carrier',role:'shell',byteOffset:0,vertexCount:6,...(layer?{opticalLayer:layer}:{})}],provenance:{sources},presentation:{screen:{sizeMm:[8,8],positionMm:[0,0,-1]}}});
const values=new Float32Array([-5,-5,0,0,0,1,5,-5,0,0,0,1,5,5,0,0,0,1,-5,-5,0,0,0,1,5,5,0,0,0,1,-5,5,0,0,0,1]);
async function load(meta){const old=globalThis.fetch;try{globalThis.fetch=async url=>new Response(String(url).includes('model.json')?JSON.stringify(meta):values);const model=createManufacturerModel({id:'generic-fixture',model:{url:'./assets/generic-fixture/model.json'},display:{width:80,height:80},runtime:{touch:false}},null);await model.ready;return model;}finally{globalThis.fetch=old;}}
test('actual factory opt-in preserves triangles and physical flags while excluding color customization',async()=>{
 const old=await load(metadata()),after=await load(metadata(declaration));try{const a=old.parts['arbitrary-carrier'],b=after.parts['arbitrary-carrier'];assert.deepEqual(a.geometry.attributes.position.data.array,b.geometry.attributes.position.data.array);assert.deepEqual(a.position,b.position);assert.equal(a.material.opacity,1);assert.equal(b.material.opacity,.08);assert.equal(b.material.transparent,true);assert.equal(b.material.depthWrite,false);assert(b.userData.inputOccluder);assert.equal(after.group.userData.shellMeshes.length,0);assert.equal(old.group.userData.shellMeshes.length,1);assert(!after.screen.userData.control);assert.equal(after.screen.userData.screen,true);}finally{old.dispose();after.dispose();}
});
test('glass role alone and opaque source layer do not confer transparent rendering',async()=>{
 for(const meta of [{...metadata(),parts:[{...metadata().parts[0],role:'glass'}]},metadata({kind:'opaque',sourceIds:['photo'],notes:'Printed mask.'})]){const model=await load(meta);try{assert.equal(model.parts['arbitrary-carrier'].material.opacity,1);assert.equal(model.parts['arbitrary-carrier'].material.transparent,false);}finally{model.dispose();}}
});

test('opaque source declarations reject conflicting alpha and retain strict material keys',async()=>{
 for(const surface of [{opacity:.3},{opacity:0},{opacity:.999},{opacity:1,transparent:true},{opacity:1,transparent:false},{opacity:1,transmission:.8},{opacity:1,transmission:0}]){
  const m=metadata({kind:'opaque',sourceIds:['photo'],notes:'Opaque source.'});m.parts[0].material=surface;
  await assert.rejects(load(m),/Opaque optical layer conflicts|Invalid model part material/);
 }
 const m=metadata({kind:'opaque',sourceIds:['photo'],notes:'Opaque source.'});m.parts[0].material={opacity:1};const model=await load(m);try{assert.equal(model.parts['arbitrary-carrier'].material.opacity,1);assert.equal(model.parts['arbitrary-carrier'].material.transparent,false);}finally{model.dispose();}
});
test('runtime opaque material conflicts become unknown without changing physical picking',()=>{
 for(const mutation of [{opacity:.3,transparent:true,depthWrite:false},{transparent:true},{transmission:.8},{depthWrite:false}]){
  const f=fixture({kind:'opaque',sourceIds:['photo'],notes:'Opaque source.'},{opacity:1});Object.assign(f.cover.material,mutation);const r=traceDisplayOpticalPath(f.ray,f.root,f.target);assert.equal(r.status,'unknown');assert.equal(r.reason,'opaque-rendering-mismatch');assert.equal(pickVisibleSurface(f.ray,f.root).object,f.cover);
 }
});
test('nonfinite, zero, nonunit and overflowing ray segments are rejected before Three intersections',()=>{
 const f=fixture();
 for(const [origin,direction,far]of [[new T.Vector3(NaN,0,10),new T.Vector3(0,0,-1),20],[new T.Vector3(0,Infinity,10),new T.Vector3(0,0,-1),20],[new T.Vector3(0,0,10),new T.Vector3(0,NaN,-1),20],[new T.Vector3(0,0,10),new T.Vector3(Infinity,0,-1),20],[new T.Vector3(0,0,10),new T.Vector3(),20],[new T.Vector3(0,0,10),new T.Vector3(0,0,-2),20],[new T.Vector3(0,0,10),new T.Vector3(0,0,-1e-300),20],[new T.Vector3(0,0,Number.MAX_VALUE),new T.Vector3(0,0,1),Number.MAX_VALUE]]){
  const ray=new T.Raycaster(origin,direction,0,far);let calls=0;ray.intersectObject=()=>{calls++;throw Error('Invalid ray reached Three');};assert.throws(()=>traceDisplayOpticalPath(ray,f.root,f.target),/finite segment, unit direction/);assert.equal(calls,0);
 }
 const valid=new T.Raycaster(new T.Vector3(.01,.02,10),new T.Vector3(0,0,-1),0,20);assert.equal(traceDisplayOpticalPath(valid,f.root,f.target).status,'transmitted');
});

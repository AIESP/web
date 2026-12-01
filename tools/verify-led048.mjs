// Actual loader, public focus, closed-part normals and exact-port/foreign-instance negatives.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {createModelFocus} from '../web/platform/model-focus.js';
import {frameAssembly} from '../web/platform/viewer-camera.js';
const ids=process.argv.includes('--ids')?process.argv[process.argv.indexOf('--ids')+1].split(','):['m5stack-unit-rgb-led-strip-a093','m5stack-unit-rgb-led-strip-a093-b','m5stack-unit-rgb-led-strip-a093-c'];
const platform=new URL('../web/platform/',import.meta.url),sha=b=>createHash('sha256').update(b).digest('hex');
const validatorText=await readFile(new URL('./platform-knowledge-test.mjs',import.meta.url),'utf8'),validatorBody=validatorText.slice(validatorText.indexOf('export function validateKnowledge'),validatorText.indexOf('\nconst index =')).replace('export ',''),utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v)&&Number.isFinite(Date.parse(v)),validateKnowledge=new Function('assert','utc',validatorBody+';return validateKnowledge;')(assert,utc);
const saved={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
const meshes=root=>{const out=[];root.traverse(o=>{if(o.isMesh)out.push(o);});return out;};
const hasAncestor=(o,p)=>{for(let a=o;a;a=a.parent)if(a===p)return true;return false;};
const hit=(scene,p,n)=>new THREE.Raycaster(new THREE.Vector3(...p).addScaledVector(new THREE.Vector3(...n),100),new THREE.Vector3(...n).negate()).intersectObjects(scene,false)[0];
const exact=(result,target)=>assert.ok(result?.object===target,'Closest object '+result?.object?.name+' must be actual target '+target?.name);
try{
 globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){}})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  assert.ok(/^m5stack-unit-rgb-led-strip-a093(?:-[bc])?$/.test(id));const folder=new URL('assets/'+id+'/',platform),bytes=await readFile(new URL('model.json',folder)),meta=JSON.parse(bytes),plan=JSON.parse(await readFile(new URL('model-plan.json',folder)));
  const model=createManufacturerModel({id,model:{url:'./assets/'+id+'/model.json'}},null);
  try{
   await model.ready;validateKnowledge(JSON.parse(await readFile(new URL('knowledge/'+id+'.json',platform))));model.group.updateMatrixWorld(true);assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.buttons.length,0);assert.equal(Object.keys(model.connectors).length,0);assert.equal(model.group.userData.shellMeshes.length,0);assert.equal(meta.completeness.fullIncludedProductModeled,false);assert.match(meta.limitations[0],/有限预览/);
   for(const [name,expected] of Object.entries(meta.artifacts))assert.equal(sha(await readFile(new URL(name,folder))),expected,name);
   for(const p of [...meta.parts,...meta.derivedParts])for(const key of ['controlId','encoderId','ledIndex'])assert.equal(p[key],undefined);
   const list=meshes(model.group),bbox=new THREE.Box3().setFromObject(model.group),size=bbox.getSize(new THREE.Vector3()).toArray(),expected=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth];size.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<.001));
   const pcbBox=new THREE.Box3().setFromObject(model.parts['pcb-main']).union(new THREE.Box3().setFromObject(model.parts['pcb-main-remainder']));assert.deepEqual(pcbBox.getSize(new THREE.Vector3()).toArray().slice(0,2),[plan.nominal.activeStripLengthMm,10]);
   // The complete exported normals face outward and each disconnected component has positive volume.
   let triangles=0;const normals=[];
   for(const p of meta.parts){const m=model.parts[p.name],pos=m.geometry.attributes.position,nor=m.geometry.attributes.normal;let volume=0;
    for(let i=0;i<pos.count;i+=3){const a=new THREE.Vector3().fromBufferAttribute(pos,i),b=new THREE.Vector3().fromBufferAttribute(pos,i+1),c=new THREE.Vector3().fromBufferAttribute(pos,i+2),cross=b.clone().sub(a).cross(c.clone().sub(a));assert.ok(cross.length()>1e-12);const n=new THREE.Vector3().fromBufferAttribute(nor,i);assert.ok(cross.normalize().dot(n)>.99999);volume+=a.dot(b.clone().cross(c))/6;triangles++;}
    assert.ok(volume>0,p.name);assert.equal(m.material.side,THREE.FrontSide);normals.push({part:p.name,signedVolumeMm3:volume});
   }
   const contacts=[],negative=[];
   for(const [name,sign] of [['a',-1],['b',1]])for(let i=0;i<3;i++){
    const target=model.parts['end-'+name+'-contact-'+i],p=new THREE.Box3().setFromObject(target).getCenter(new THREE.Vector3()).toArray(),n=[sign,0,0];exact(hit(list,p,n),target);const anchor=meta.connectorAnchors.find(a=>a.id==='end-'+name);assert.equal(anchor.allowConnections,false);assert.equal(anchor.pin1Orientation,'unknown');
    const mouth=anchor.centerMm.slice();mouth[1]=p[1];mouth[2]=p[2];const inside=new THREE.Raycaster(new THREE.Vector3(...mouth),new THREE.Vector3(-sign,0,0)).intersectObjects(list,false)[0];exact(inside,target);assert.ok(name==='a'?inside.distance>.9&&inside.distance<2:inside.distance>.1&&inside.distance<.4,'Source-specific recessed socket versus visibly projecting contact, no facade cap');contacts.push({port:'end-'+name,part:target.name,mouthDepthMm:inside.distance,nearestObjectId:target.id});
   }
   const target=model.parts['end-a-contact-0'],point=new THREE.Box3().setFromObject(target).getCenter(new THREE.Vector3()).toArray(),other=model.parts['end-b-contact-0'];assert.throws(()=>exact(hit(list,point,[-1,0,0]),other));negative.push('Other endpoint rejected by exact target object');
   const foreign=model.group.clone(true);foreign.position.x=-.2;foreign.updateMatrixWorld(true);const wrong=hit([...list,...meshes(foreign)],point,[-1,0,0]);assert.ok(hasAncestor(wrong.object,foreign));assert.equal(wrong.object.name,target.name);assert.throws(()=>exact(wrong,target));negative.push('Same-name contact in translated independent complete model rejected');
   const before=list.map(m=>({id:m.id,visible:m.visible,matrix:m.matrixWorld.toArray()}));const focus=createModelFocus();focus.setModel(model.group,model.parts,meta.presentation.focusTargets);assert.equal(focus.getTargets().length,3);focus.select('first-section');assert.equal(focus.getObject(),model.parts['pcb-main']);
   const focusRows=[];for(const flip of [false,true]){
    model.group.rotation.y=flip?Math.PI:0;model.group.updateMatrixWorld(true);const camera=new THREE.PerspectiveCamera(40,1,.1,3000);frameAssembly(camera,focus.getObject());const marker=model.parts['pcb-unknown-back'];const local=[[-7.5,-1.7,0],[7.5,1.7,0]].map(v=>new THREE.Vector3(...v).applyMatrix4(marker.matrixWorld).project(camera));const projectedSize=[Math.abs(local[1].x-local[0].x),Math.abs(local[1].y-local[0].y)];assert.ok(projectedSize[0]>.7&&projectedSize[1]>.15,'Public first-section focus retains readable marker size');focusRows.push({flip,markerProjectedNdcSize:projectedSize,cameraPosition:camera.position.toArray()});
   }
   model.group.rotation.y=0;model.group.updateMatrixWorld(true);focus.reset();assert.deepEqual(list.map(m=>({id:m.id,visible:m.visible,matrix:m.matrixWorld.toArray()})),before,'Focus and flip reset exact, no hidden parts');
   const marker=model.parts['pcb-unknown-back'];assert.equal(hit(list,[plan.nominal.activeStripLengthMm/-2+15,0,-.09],[0,0,-1])?.object,marker,'UNKNOWN is visible on actual back face');
   const report={schemaVersion:'1',id,modelSha256:sha(bytes),geometrySha256:meta.artifacts['geometry.bin'],completeSizeMm:size,activeFPCSizeMm:pcbBox.getSize(new THREE.Vector3()).toArray(),outwardNormalTriangles:triangles,positiveParts:normals,contacts,negative,publicFocus:focusRows,reset:'exact',method:'Actual current047 Three loader/Object3D/FrontSide first-hit identity, public createModelFocus and frameAssembly. Texture decoding stubbed; no browser/guest/photo-fit claim.'};
   if(process.argv.includes('--write')){const out=new URL('../docs/platform/evidence/led048-assembly/',import.meta.url);await mkdir(out,{recursive:true});await writeFile(new URL(id+'.json',out),JSON.stringify(report,null,2)+'\n');}
   console.log(JSON.stringify({id,sizeMm:size,triangles,contacts:contacts.length,negative:negative.length,focus:focusRows,status:'passed'}));
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.texture;}

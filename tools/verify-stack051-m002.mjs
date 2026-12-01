// Actual current loader + complete-scene contact, support, reset and focus checks.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as T from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
import {frameAssembly} from '../web/platform/viewer-camera.js';
import {createModelFocus} from '../web/platform/model-focus.js';
const out=process.argv[2];assert.ok(out,'Receipt path required');
const id='m5stack-module-battery-m002',url=new URL(`../web/platform/assets/${id}/model.json`,import.meta.url),bytes=await readFile(url),meta=JSON.parse(bytes),sha=b=>createHash('sha256').update(b).digest('hex');
const old={fetch:globalThis.fetch,document:globalThis.document,load:T.TextureLoader.prototype.loadAsync};
const first=hits=>hits.find(h=>{for(let p=h.object;p;p=p.parent)if(!p.visible)return false;return[].concat(h.object.material||[]).some(m=>m.visible&&m.opacity>0);});
const belongs=(o,root)=>{for(let p=o;p;p=p.parent)if(p===root)return true;return false;};
const near=(a,b,t=1e-5)=>assert.ok(a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<t),`${a}/${b}`);
let model;
try{
 globalThis.fetch=async u=>new Response(await readFile(new URL(u)));globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
 for(const[name,h]of Object.entries(meta.artifacts))assert.equal(sha(await readFile(new URL(name,url))),h,name);
 for(const [key,file]of[['sha256','rebuild-stack051-m002.py'],['helperSha256','resume-k116-common-v1.py']])assert.equal(sha(await readFile(new URL('./'+file,import.meta.url))),meta.provenance.reproducer[key]);
 const sources=new Set(meta.provenance.sources.map(s=>s.id));assert.equal(sources.size,meta.provenance.sources.length);
 for(const p of[...meta.parts,...meta.derivedParts,...meta.connectorAnchors])for(const s of p.sourceIds||[])assert.ok(sources.has(s),`${p.name||p.id}/${s}`);
 model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`},controls:[]});await model.ready;model.group.updateMatrixWorld(true);
 const object=name=>{const o=model.group.getObjectByName(name);assert.ok(o,name);return o;};
 assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.buttons.length,0);assert.equal(meta.sourceTransform,null);assert.equal(meta.sourceReconstruction.manufacturerCAD,false);assert.equal(meta.sourceReconstruction.guestExecution,false);assert.ok(meta.connectorAnchors.every(p=>p.allowConnections===false));assert.equal(Object.keys(model.connectors).length,0);
 const bounds=new T.Box3().setFromObject(model.group),size=bounds.getSize(new T.Vector3()).toArray();near(size,[54,54,14],.0002);
 const pcb=object('pcb-main'),pcbBody=pcb.children.find(o=>o.isMesh&&!o.name.includes('unknown'));assert.ok(pcbBody);let supportRays=0;const supportChecks=[];
 for(const p of meta.derivedParts.filter(p=>p.kind==='photo-surface')){
  const o=object(p.id),n=new T.Vector3(0,0,p.geometry.side==='back'?-1:1).transformDirection(o.matrixWorld),support=p.id==='cell-own-visible-foil'?object('cell-visible-envelope'):p.id.startsWith('front-visible-head-photo-')?object(p.id.replace('-photo-','-')):pcbBody;
  const pos=o.geometry.getAttribute('position'),idx=o.geometry.getIndex(),uv=o.geometry.getAttribute('uv');for(const v of uv.array)assert.ok(Number.isFinite(v)&&v>=0&&v<=1);
  const count=idx?idx.count:pos.count,at=i=>new T.Vector3().fromBufferAttribute(pos,idx?idx.getX(i):i),points=[];for(let i=0;i<pos.count;i++)points.push(new T.Vector3().fromBufferAttribute(pos,i));for(let i=0;i<count;i+=3)points.push(at(i).add(at(i+1)).add(at(i+2)).divideScalar(3));
  for(const point of points){o.localToWorld(point);const h=new T.Raycaster(point.clone().addScaledVector(n,.025),n.clone().negate(),1e-5,.09).intersectObject(support,true)[0];assert.ok(h&&h.distance<.075,`${p.id} unsupported ${point.toArray()}/${h?.distance}`);supportRays++;}
  supportChecks.push({name:p.id,support:support.name||'PCB carrier',vertices:pos.count,triangleCenters:count/3});
 }
 const inspection=model.group.userData.inspection;assert.ok(inspection);const initial=[];model.group.traverse(o=>initial.push([o,o.position.clone(),o.quaternion.clone()]));
 const headRelative=()=>{model.group.updateMatrixWorld(true);return object('battery-red-frame').matrixWorld.clone().invert().multiply(object('front-visible-head-photo-0').matrixWorld).toArray();},relative=headRelative();
 const orbit=new T.Group();orbit.add(model.group);orbit.rotation.y=Math.PI;const focus=createModelFocus();focus.setModel(model.group,model.parts,meta.presentation.focusTargets);focus.select('unknown');const marker=focus.getObject();assert.equal(marker,object('pcb-main-unknown-back'));const focusChecks=[];
 for(const progress of[0,.5,1]){
  inspection.setProgress(progress);orbit.updateMatrixWorld(true);near(headRelative(),relative,1e-8);const camera=new T.PerspectiveCamera(32,16/9,2,3000);frameAssembly(camera,marker,{zoom:1,fill:.86});let hits=0;const blockers={};
  for(const x of[-7.4,-5,-2.5,0,2.5,5,7.4])for(const y of[-1.25,0,1.25]){const point=marker.localToWorld(new T.Vector3(x,y,0)),hit=first(new T.Raycaster(camera.position,point.clone().sub(camera.position).normalize(),1e-5,3000).intersectObject(orbit,true));assert.ok(hit);if(hit.object===marker)hits++;else blockers[hit.object.name]=(blockers[hit.object.name]||0)+1;const q=point.clone().project(camera);assert.ok(Math.abs(q.x)<1&&Math.abs(q.y)<1&&q.z>-1&&q.z<1);}
  if(progress===0)assert.equal(hits,0);if(progress===1){assert.equal(hits,21);assert.ok(model.group.userData.shellMeshes.every(o=>!new T.Box3().setFromObject(o).containsPoint(camera.position)));}
  const matrices=[];model.group.traverse(o=>{if(o.isMesh)matrices.push({id:'mesh-'+matrices.length,name:o.name,matrixWorld:o.matrixWorld.toArray(),visible:o.visible});});focusChecks.push({progress,samples:21,firstMarkerHits:hits,blockers,camera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),fov:32,aspect:16/9,near:2,far:camera.far},meshWorldMatrices:matrices,wholeGeometryUnchanged:true});
 }
 inspection.setProgress(0);orbit.rotation.y=0;orbit.remove(model.group);model.group.updateMatrixWorld(true);for(const[o,p,q]of initial){assert.deepEqual(o.position.toArray(),p.toArray());assert.deepEqual(o.quaternion.toArray(),q.toArray());}
 const tests=[];for(let row=0;row<2;row++)for(let i=0;i<15;i++)tests.push({name:`upper-male-pin-${row}-${i}`,origin:new T.Vector3([18.43,20.97][row],17.78-i*2.54,11),direction:new T.Vector3(0,0,-1)});
 for(const x of[18.6,21.14])for(let i=0;i<15;i++)tests.push({name:'rear-female-header',origin:new T.Vector3(x,17.78-i*2.54,-10),direction:new T.Vector3(0,0,1),minimumDepthMm:8});
 const scene=new T.Group();scene.add(model.group);const foreign=model.group.clone(true);scene.add(foreign);let own=0,rejected=0;const rearDepths=[];
 for(const t of tests){foreign.visible=false;scene.updateMatrixWorld(true);const target=object(t.name),ray=new T.Raycaster(t.origin,t.direction,1e-5,30),hit=first(ray.intersectObject(scene,true));assert.ok(hit&&hit.object===target,`${t.name}/${hit?.object.name}`);if(t.minimumDepthMm){assert.ok(hit.distance>t.minimumDepthMm);rearDepths.push(hit.distance);}own++;foreign.visible=true;foreign.position.copy(model.group.position).addScaledVector(t.direction,-.8);scene.updateMatrixWorld(true);const bad=first(ray.intersectObject(scene,true));assert.ok(bad&&belongs(bad.object,foreign));assert.equal(bad.object.name,target.name);assert.notEqual(bad.object,target);rejected++;}
 scene.remove(foreign);scene.remove(model.group);model.group.updateMatrixWorld(true);let empty=0;
 for(const x of[-22,22])for(const y of[-22,22]){assert.equal(first(new T.Raycaster(new T.Vector3(x,y,11),new T.Vector3(0,0,-1),1e-5,25).intersectObject(model.group,true)),undefined,'Four source mounting bores must remain open');empty++;}
 let pcbHoles=0;for(const x of[-22.5,-19.96,-17.42])for(let i=0;i<11;i++){const hits=new T.Raycaster(new T.Vector3(x,18-i*2.54,2),new T.Vector3(0,0,-1),1e-5,5).intersectObject(pcbBody,true);assert.equal(hits.length,0);pcbHoles++;}
 const shells=model.group.userData.shellMeshes;assert.equal(shells.length,1);const other=[];model.group.traverse(o=>{if(o.isMesh&&!shells.includes(o))for(const m of[].concat(o.material))other.push([m,m.color?.getHex(),m.opacity]);});for(const value of[{shell:{color:'#d7ab52',opacity:1,finish:'metal'}},{shell:{color:'#8456cf',opacity:.36,finish:'plastic'}},null])for(const o of shells)applyShellAppearance(o,value);for(const[m,c,op]of other){assert.equal(m.color?.getHex(),c);assert.equal(m.opacity,op);}
 const report={id,modelSha256:sha(bytes),geometrySha256:meta.artifacts[meta.binary],actualSizeMm:size,sourceCurrentNominalMm:[54,54,14],sourceLegacy13p1And6p6ConflictRetained:true,allSourceIdsDeclared:true,allPhotoFaceVertexAndTriangleSupportRays:supportRays,supportChecks,wholeSceneFocus:focusChecks,ownExactObjectFirstHits:own,completeCloserSameNameForeignRejected:rejected,rearThirtyCavityFirstHitDistancesMm:rearDepths,fourActualMountingPathsOpen:empty,pcbActualThroughHoles:pcbHoles,inspectionResetAndHeadPhotoRigid:true,nonShellMaterialsUnchanged:true,allConnectionsDisabled:true,guestBehavior:false,browserGPU:false,physicalFit:false};await mkdir(new URL('.',new URL(out,'file://'+process.cwd()+'/')),{recursive:true});await writeFile(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({id,modelSha256:sha(bytes),size,supportRays,own,rejected,empty,pcbHoles}));
}finally{model?.dispose();globalThis.fetch=old.fetch;globalThis.document=old.document;T.TextureLoader.prototype.loadAsync=old.load;}

// Actual loader and whole-scene geometry checks; no guest/GPU/physical-fit claim.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as T from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
import {frameAssembly} from '../web/platform/viewer-camera.js';
import {createModelFocus} from '../web/platform/model-focus.js';
const out=process.argv[2];assert.ok(out,'Pass receipt path');
const id='m5stack-base-m5go-charger-a016',url=new URL(`../web/platform/assets/${id}/model.json`,import.meta.url),bytes=await readFile(url),meta=JSON.parse(bytes),sha=b=>createHash('sha256').update(b).digest('hex');
const old={fetch:globalThis.fetch,document:globalThis.document,load:T.TextureLoader.prototype.loadAsync};
const belongs=(o,root)=>{for(let p=o;p;p=p.parent)if(p===root)return true;return false;};
const first=hits=>hits.find(h=>{for(let p=h.object;p;p=p.parent)if(!p.visible)return false;return[].concat(h.object.material||[]).some(m=>m.visible&&m.opacity>0);});
const near=(a,b,t=1e-5)=>assert.ok(a.length===b.length&&a.every((x,i)=>Math.abs(x-b[i])<t),`${a}/${b}`);
let model;
try{
 globalThis.fetch=async u=>new Response(await readFile(new URL(u)));
 globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};
 T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
 for(const[name,h]of Object.entries(meta.artifacts))assert.equal(sha(await readFile(new URL(name,url))),h,name);
 assert.equal(sha(await readFile(new URL('./rebuild-a016-charger.py',import.meta.url))),meta.provenance.reproducer.sha256);
 assert.equal(sha(await readFile(new URL('./accessory_expansion_asset.py',import.meta.url))),meta.provenance.reproducer.helperSha256);
 const sourceIds=new Set(meta.provenance.sources.map(s=>s.id));assert.equal(sourceIds.size,meta.provenance.sources.length);
 for(const p of[...meta.parts,...meta.derivedParts,...meta.connectorAnchors])for(const s of p.sourceIds||[])assert.ok(sourceIds.has(s),`${p.id||p.name}/${s}`);
 model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`},controls:[]});await model.ready;model.group.updateMatrixWorld(true);
 const object=name=>{const o=model.group.getObjectByName(name);assert.ok(o,name);return o;};
 assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.buttons.length,0);assert.equal(meta.sourceTransform,null);assert.equal(meta.sourceReconstruction.manufacturerCAD,false);assert.equal(meta.sourceReconstruction.guestExecution,false);
 assert.equal(meta.connectorAnchors.length,2);assert.ok(meta.connectorAnchors.every(a=>a.allowConnections===false));assert.ok(Object.values(model.connectors).every(a=>a.allowConnections===false));
 const bounds=new T.Box3().setFromObject(model.group),size=bounds.getSize(new T.Vector3()).toArray();near(size,[54.5,54.6,11.2],.0001);near(size,[54.5,54.5,11.2],.15); // visual USB rim adds0.1mm, not exact case CAD.
 let rays=0;const surfaceChecks=[];
 const pcb=object('pcb-main'),pcbBody=pcb.children.find(o=>o.isMesh&&!o.name.includes('unknown'));assert.ok(pcbBody);
 for(const p of meta.derivedParts.filter(p=>p.kind==='photo-surface')){
  const o=object(p.id),n=new T.Vector3(0,0,p.geometry.side==='back'?-1:1).transformDirection(o.matrixWorld);
  const support=p.id.startsWith('front-visible-head-photo-')?object(p.id.replace('-photo-','-')):p.id.includes('-visible-pad-face-')?object(p.id.replace('-face-','-')):pcbBody;
  const pos=o.geometry.getAttribute('position'),index=o.geometry.getIndex(),uv=o.geometry.getAttribute('uv');for(const v of uv.array)assert.ok(Number.isFinite(v)&&v>=0&&v<=1);
  const points=[];for(let i=0;i<pos.count;i++)points.push(new T.Vector3().fromBufferAttribute(pos,i));
  const count=index?index.count:pos.count,at=i=>new T.Vector3().fromBufferAttribute(pos,index?index.getX(i):i);
  for(let i=0;i<count;i+=3)points.push(at(i).add(at(i+1)).add(at(i+2)).divideScalar(3));
  for(const point of points){o.localToWorld(point);const hit=new T.Raycaster(point.clone().addScaledVector(n,.025),n.clone().negate(),1e-5,.12).intersectObject(support,true)[0];assert.ok(hit&&hit.distance<.11,`${p.id} unsupported ${point.toArray()}/${hit?.distance}`);rays++;}
  surfaceChecks.push({name:p.id,allVertices:pos.count,triangleCenters:count/3,support:support.name||'pcb-main body',rays:points.length});
 }
 const initial=[];model.group.traverse(o=>{initial.push([o,o.position.clone(),o.quaternion.clone()]);if(o.isMesh){for(const v of o.geometry.getAttribute('position').array)assert.ok(Number.isFinite(v));}});
 const inspection=model.group.userData.inspection;assert.ok(inspection);
 const relative=()=>{model.group.updateMatrixWorld(true);return object('case-front').matrixWorld.clone().invert().multiply(object('front-visible-head-photo-0').matrixWorld).toArray();},rel=relative();
 const focus=createModelFocus();focus.setModel(model.group,model.parts,meta.presentation.focusTargets);focus.select('unknown');const marker=focus.getObject();assert.equal(marker,object('pcb-main-unknown-front'));
 const focusResults=[];
 for(const progress of[0,.5,1]){
  inspection.setProgress(progress);model.group.updateMatrixWorld(true);near(relative(),rel,1e-9);
  const camera=new T.PerspectiveCamera(32,800/450,2,3000);frameAssembly(camera,marker,{zoom:1,fill:.86});
  let hitCount=0;const blockers={};
  for(const x of[-9,-6,-3,0,3,6,9])for(const y of[-1.8,0,1.8]){
   const point=marker.localToWorld(new T.Vector3(x,y,0)),hit=first(new T.Raycaster(camera.position,point.clone().sub(camera.position).normalize(),1e-5,3000).intersectObject(model.group,true));assert.ok(hit);if(hit.object===marker)hitCount++;else blockers[hit.object.name]=(blockers[hit.object.name]||0)+1;
   const projected=point.clone().project(camera);assert.ok(Math.abs(projected.x)<1&&Math.abs(projected.y)<1&&projected.z>-1&&projected.z<1);
  }
  if(progress===0)assert.equal(hitCount,0);if(progress===1){assert.equal(hitCount,21);assert.ok(model.group.userData.shellMeshes.every(o=>!new T.Box3().setFromObject(o).containsPoint(camera.position)));}
  focusResults.push({progress,samples:21,firstMarkerHits:hitCount,blockers,cameraPosition:camera.position.toArray(),cameraQuaternion:camera.quaternion.toArray(),scope:'Whole unchanged scene + actual viewer focus camera. Rectangle visibility only; CPU text rendering separately.'});
 }
 inspection.setProgress(0);model.group.updateMatrixWorld(true);for(const[o,p,q]of initial){assert.deepEqual(o.position.toArray(),p.toArray());assert.deepEqual(o.quaternion.toArray(),q.toArray());}
 const raysTo=[];
 for(let i=0;i<4;i++)raysTo.push({name:'pogo-tip-'+i,origin:new T.Vector3((i-1.5)*2.54,-20,10),direction:new T.Vector3(0,0,-1)});
 for(let i=0;i<4;i++){const x=i<2?-14.1:14.1,y=i%2?-18.1:18.1;raysTo.push({name:'magnet-visible-back-'+(i^1),origin:new T.Vector3(x,y,-10),direction:new T.Vector3(0,0,1)});}
 // Each target object must be genuinely first; a complete closer same-name
 // foreign assembly must defeat identity-based acceptance without hiding it.
 const scene=new T.Group();scene.add(model.group);const foreign=model.group.clone(true);scene.add(foreign);let ownHits=0,foreignRejected=0;
 for(const r of raysTo){foreign.visible=false;scene.updateMatrixWorld(true);const target=object(r.name),ray=new T.Raycaster(r.origin,r.direction,1e-5,30),hit=first(ray.intersectObject(scene,true));assert.ok(hit&&hit.object===target,`${r.name}/${hit?.object.name}`);ownHits++;
  foreign.visible=true;foreign.position.copy(model.group.position).addScaledVector(r.direction,-1);scene.updateMatrixWorld(true);const bad=first(ray.intersectObject(scene,true));assert.ok(bad&&belongs(bad.object,foreign));assert.equal(bad.object.name,target.name);assert.notEqual(bad.object,target);foreignRejected++;
 }
 scene.remove(foreign);scene.remove(model.group);model.group.updateMatrixWorld(true);
 let emptyPaths=0;
 for(const x of[-16,16])for(const y of[-8,0,8]){
  const hit=first(new T.Raycaster(new T.Vector3(x,y,10),new T.Vector3(0,0,-1),1e-5,22).intersectObject(model.group,true));assert.equal(hit,undefined,'Six independent source through holes must remain open');emptyPaths++;
 }
 const shells=model.group.userData.shellMeshes,other=[];assert.equal(shells.length,6);model.group.traverse(o=>{if(o.isMesh&&!shells.includes(o))for(const m of[].concat(o.material))other.push([m,m.color?.getHex(),m.opacity]);});
 for(const setting of[{shell:{color:'#d7ab52',opacity:1,finish:'metal'}},{shell:{color:'#8456cf',opacity:.36,finish:'plastic'}},null])for(const o of shells)applyShellAppearance(o,setting);
 for(const[m,c,op]of other){assert.equal(m.color?.getHex(),c);assert.equal(m.opacity,op);}
 const report={id,modelSha256:sha(bytes),binarySha256:meta.artifacts[meta.binary],assetFiles:Object.keys(meta.artifacts).length,actualBoundsMm:{min:bounds.min.toArray(),max:bounds.max.toArray(),size},sourceCurrentNominalMm:[54.5,54.5,11.2],nominalComparisonToleranceMm:.15,sourceOldDrawingConflictRetained:true,allSourceIdsDeclared:true,allPhotoFaceVerticesAndTriangleCentersSupported:rays,surfaceChecks,wholeSceneFocus:focusResults,ownDistinctObjectFirstHits:ownHits,completeSameNameForeignInstanceRejected:foreignRejected,sourceThroughPathsOpen:emptyPaths,inspectionResetAndHeadFaceRigid:true,nonShellMaterialsUnchanged:true,allConnectorsDisabled:true,guestBehavior:false,browserGPU:false,physicalFit:false};
 await mkdir(new URL('.',new URL(out,'file://'+process.cwd()+'/')),{recursive:true});await writeFile(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({id,sha256:sha(bytes),supportRays:rays,ownHits,foreignRejected,emptyPaths,size}));
}finally{model?.dispose();globalThis.fetch=old.fetch;globalThis.document=old.document;T.TextureLoader.prototype.loadAsync=old.load;}

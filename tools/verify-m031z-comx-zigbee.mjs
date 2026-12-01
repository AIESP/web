// Actual complete M031-Z scene: all parts retained for support/identity/focus tests.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {createHash} from 'node:crypto';
import * as T from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
import {frameAssembly} from '../web/platform/viewer-camera.js';
const id='m5stack-comx-zigbee-m031-z',output=process.argv[2];assert.ok(output);
const url=new URL(`../web/platform/assets/${id}/model.json`,import.meta.url),bytes=await readFile(url),meta=JSON.parse(bytes);
const sha=b=>createHash('sha256').update(b).digest('hex'),saved={fetch:globalThis.fetch,document:globalThis.document,load:T.TextureLoader.prototype.loadAsync};
const first=hits=>hits.find(h=>{for(let p=h.object;p;p=p.parent)if(!p.visible)return false;return [].concat(h.object.material||[]).some(m=>m.visible&&m.opacity>0);});
const belongs=(o,r)=>{for(let p=o;p;p=p.parent)if(p===r)return true;return false;};let model;
try {
 globalThis.fetch=async u=>new Response(await readFile(new URL(u)));
 globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
 for(const[n,h]of Object.entries(meta.artifacts))assert.equal(sha(await readFile(new URL(n,url))),h,n);
 for(const[file,h]of[[meta.provenance.reproducer.file,meta.provenance.reproducer.sha256],[meta.provenance.reproducer.helperFile,meta.provenance.reproducer.helperSha256]])assert.equal(sha(await readFile(new URL('../'+file,import.meta.url))),h,file);
 const sources=new Set(meta.provenance.sources.map(x=>x.id));for(const p of[...meta.parts,...meta.derivedParts,...meta.connectorAnchors])for(const s of p.sourceIds||[])assert.ok(sources.has(s),`${p.name||p.id}/${s}`);
 model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`},controls:[]});await model.ready;model.group.updateMatrixWorld(true);
 assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.buttons.length,0);assert.equal(Object.keys(model.connectors).length,0);
 assert.equal(meta.sourceTransform,null);assert.equal(meta.sourceReconstruction.manufacturerCAD,false);assert.equal(meta.sourceReconstruction.observedBoardCarriers,3);assert.equal(meta.sourceReconstruction.totalHiddenBoardCountKnown,false);
 assert.deepEqual(meta.sourceReconstruction.internalVisibleBanks,[3,2,4,2,2]);assert.deepEqual(meta.sourceReconstruction.dipPhysicalSwitches,[6,6]);assert.equal(meta.sourceReconstruction.guestExecution,false);assert.ok(meta.connectorAnchors.every(x=>x.allowConnections===false));
 const object=name=>{const o=model.group.getObjectByName(name);assert.ok(o,name);return o;};
 const bounds=new T.Box3().setFromObject(model.group),meshList=[];let finiteScalars=0;
 model.group.traverse(o=>{if(!o.isMesh)return;meshList.push(o);for(const a of[o.geometry.getAttribute('position'),o.geometry.getAttribute('normal')])for(const v of a?.array||[]){assert.ok(Number.isFinite(v));finiteScalars++;}});assert.equal(meshList.length,106);
 const supportBindings=[['own-black-main-source-face','pcb-main',[0,0,1]],['own-white-main-source-face','pcb-main',[0,0,-1]],['own-main-electrolytic-source-print','own-main-electrolytic-aluminium-lid',[0,0,1]],['own-drf-actual-shield-print','own-drf-source-stepped-rf-shield',[0,0,1]],['own-green-adapter-source-face','pcb-green-adapter',[0,0,1]],['own-side-com-zigbee-paper','own-comx-black-open-frame',[-1,0,0]]];
 for(const n of ['source-main-inductor','source-main-regulator-package','source-main-diode-a','source-main-diode-b'])supportBindings.push([n+'-source-top',n,[0,0,1]]);
 for(const n of ['linear-regulator','small-inductor','small-regulator','status-driver'])supportBindings.push(['own-adapter-'+n+'-actual-top','own-adapter-'+n,[0,0,1]]);
 for(const o of meshList)if(o.name.startsWith('own-black-main-source-face-island-'))supportBindings.push([o.name,'pcb-main',[0,0,1]]);
 let supportSamples=0;
 for(const[name,carrierName,normal]of supportBindings){
  const o=object(name),group=object(carrierName),carrier=group.isMesh?group:group.children.find(c=>c.isMesh&&!/unknown/.test(c.name)),p=o.geometry.getAttribute('position'),ix=o.geometry.getIndex(),count=ix?ix.count:p.count;
  const at=i=>new T.Vector3().fromBufferAttribute(p,ix?ix.getX(i):i),points=[];for(let i=0;i<p.count;i++)points.push(new T.Vector3().fromBufferAttribute(p,i));for(let i=0;i<count;i+=3)points.push(at(i).add(at(i+1)).add(at(i+2)).divideScalar(3));
  for(const point of points){o.localToWorld(point);const n=new T.Vector3(...normal),hit=new T.Raycaster(point.clone().addScaledVector(n,.03),n.clone().negate(),.00001,.09).intersectObject(carrier,true)[0];assert.ok(hit&&hit.distance<.08,`${name} unsupported ${point.toArray()}/${hit?.distance}`);supportSamples++;}
 }
 const checks=[];
 // Source visible 30 upper recesses and 30 protruding lower ends.
 for(let row=0;row<2;row++)for(let j=0;j<15;j++){
  const x=-20+(row-.5)*2.54,y=(j-7)*2.54;
  checks.push({name:'own-m5bus30-recessed-contacts-30',origin:[x,y,40],direction:[0,0,-1]},{name:'own-m5bus30-male-thirty-actual-ends',origin:[x,y,-30],direction:[0,0,1]});
 }
 // Own independently registered visible green-carrier banks; no pin1 inference.
 const reg=meta.sourceRegistration.adapter,xy=(x,y)=>[(x-reg.originPx[0])/reg.scalePixelsPerMm[0],(reg.originPx[1]-y)/reg.scalePixelsPerMm[1]];
 for(const[label,n,px,py]of[['top-left',3,302,258],['top-middle',2,398,258],['top-right',4,488,258],['bottom-left',2,290,610],['bottom-right',2,488,610]]){
  const[cx,cy]=xy(px,py);for(let j=0;j<n;j++)checks.push({name:'own-adapter-bank-'+label+'-recessed-contacts',origin:[cx+(j-(n-1)/2)*2.54,cy,40],direction:[0,0,-1]});
 }
 checks.push({name:'own-dc5521-centre-positive-pin',origin:[55,-14,2.45],direction:[-1,0,0]},
 {name:'own-dc5521-black-open-socket',origin:[55,-14+2.25,2.45],direction:[-1,0,0]},
 {name:'own-sma-recessed-contact-annulus',origin:[-5+.4,55,4.2],direction:[0,-1,0]},
 {name:'own-side-com-zigbee-paper',origin:[-55,0,6.4],direction:[1,0,0]},
 {name:'own-main-electrolytic-source-print',origin:[...xy(570,465),40],direction:[0,0,-1]},
 {name:'own-drf-actual-shield-print',origin:[...xy(440,360),40],direction:[0,0,-1]},
 {name:'included-own-antenna-black-rod',origin:[100,0,35],direction:[0,0,-1]},
 {name:'included-own-antenna-visible-sma-coupling',origin:[44,20,4.5],direction:[0,-1,0]});
 const meshBounds=meshList.map(o=>({name:o.name,bounds:new T.Box3().setFromObject(o)}));
 for(const c of checks){const p=new T.Vector3(...c.origin);assert.ok(meshBounds.every(b=>!b.bounds.containsPoint(p)),`${c.name}: origin within ${meshBounds.filter(b=>b.bounds.containsPoint(p)).map(b=>b.name)}`);}
 const complete=new T.Group();complete.add(model.group);const foreign=model.group.clone(true);complete.add(foreign);let own=0,rejected=0;
 for(const c of checks){foreign.visible=false;complete.updateMatrixWorld(true);const p=new T.Vector3(...c.origin),d=new T.Vector3(...c.direction),ray=new T.Raycaster(p,d,.00001,300),target=object(c.name),hit=first(ray.intersectObject(complete,true));assert.equal(hit?.object,target,`${c.name}: first ${hit?.object.name}`);own++;
  foreign.visible=true;foreign.position.copy(model.group.position).addScaledVector(d,-.8);complete.updateMatrixWorld(true);const bad=first(ray.intersectObject(complete,true));assert.ok(bad&&belongs(bad.object,foreign));assert.equal(bad.object.name,target.name);assert.notEqual(bad.object,target);rejected++;
 }
 complete.remove(foreign);complete.remove(model.group);model.group.updateMatrixWorld(true);
 const inspection=model.group.userData.inspection;assert.ok(inspection);const rest=[];model.group.traverse(o=>rest.push([o,o.position.toArray(),o.quaternion.toArray()]));
 const focus=[];
 for(const spec of [{name:'internal-unknown-nonphysical-space-tag',xs:[-6,-4,-2,0,2,4,6],ys:[-1.3,0,1.3],nonphysical:true},{name:'pcb-drf1609h-unknown-front',xs:[-6,-4,-2,0,2,4,6],ys:[-1.2,0,1.2],nonphysical:false}]){
  const states=[];
  for(const progress of[0,.5,1]){
   inspection.setProgress(progress);model.group.updateMatrixWorld(true);const marker=object(spec.name),camera=new T.PerspectiveCamera(32,16/9,2,3000);frameAssembly(camera,marker,{zoom:1,fill:.86});
   let hits=0;const blockers={};
   for(const x of spec.xs)for(const y of spec.ys){const point=marker.localToWorld(new T.Vector3(x,y,0)),hit=first(new T.Raycaster(camera.position,point.clone().sub(camera.position).normalize(),.00001,3000).intersectObject(model.group,true));assert.ok(hit);if(hit.object===marker)hits++;else blockers[hit.object.name||hit.object.parent?.name]=(blockers[hit.object.name||hit.object.parent?.name]||0)+1;const screen=point.clone().project(camera);assert.ok(Math.abs(screen.x)<1&&Math.abs(screen.y)<1&&screen.z>-1&&screen.z<1);}
   const inside=meshList.filter(o=>new T.Box3().setFromObject(o).containsPoint(camera.position));assert.equal(inside.length,0,`${spec.name}/${progress} camera inside ${inside.map(x=>x.name)}`);
   if(progress===0)assert.equal(hits,0,`${spec.name} closed/${JSON.stringify(blockers)}`);if(progress===1)assert.equal(hits,21,`${spec.name} expanded/${JSON.stringify(blockers)}`);
   states.push({progress,firstMarkerHits:hits,samples:21,blockers,cameraOutsideEveryMeshAABB:true,camera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),fov:32,aspect:16/9,near:2,far:3000},meshWorldMatrices:meshList.map(o=>({name:o.name||o.parent?.name,matrixWorld:o.matrixWorld.toArray(),visible:o.visible})),all106MeshesRetained:true});
  }
  focus.push({name:spec.name,nonphysical:spec.nonphysical,states});inspection.setProgress(0);model.group.updateMatrixWorld(true);
 }
 for(const[o,p,q]of rest){assert.deepEqual(o.position.toArray(),p);assert.deepEqual(o.quaternion.toArray(),q);}
 const paper=object('own-side-com-zigbee-paper'),paperSamples=[];
 for(const x of[-17,-11,-5,0,5,11,17])for(const y of[-3,0,3]){const point=paper.localToWorld(new T.Vector3(x,y,0)),direction=new T.Vector3(-1,0,1.4).normalize(),origin=point.clone().addScaledVector(direction,240),hit=first(new T.Raycaster(origin,direction.negate(),.00001,300).intersectObject(model.group,true));assert.equal(hit?.object,paper,`paper ${x}/${y} first ${hit?.object.name}`);paperSamples.push({localPoint:[x,y],firstObject:hit.object.name});}
 const shell=model.group.userData.shellMeshes,protectedMaterials=[];model.group.traverse(o=>{if(o.isMesh&&!shell.includes(o))for(const m of[].concat(o.material))protectedMaterials.push([m,m.color?.getHex(),m.opacity]);});
 for(const state of[{shell:{color:'#d7ab52',opacity:1,finish:'metal'}},{shell:{color:'#8456cf',opacity:.36,finish:'plastic'}},null])for(const o of shell)applyShellAppearance(o,state);
 for(const[m,c,opacity]of protectedMaterials){assert.equal(m.color?.getHex(),c);assert.equal(m.opacity,opacity);}
 const report={id,modelSha256:sha(bytes),geometrySha256:meta.artifacts[meta.binary],actualLoaderMeshes:meshList.length,generatedSolids:meta.parts.length,finiteVertexAndNormalScalars:finiteScalars,completeResourceBoundsMm:{min:bounds.min.toArray(),max:bounds.max.toArray(),size:bounds.getSize(new T.Vector3()).toArray()},photoCarrierSupportSamples:supportSamples,ownExactObjectFirstHits:own,completeCloserSameNameForeignRejected:rejected,ownRayOriginsOutsideEveryMeshAABB:true,wholeSceneUnknownFocus:focus,paperCompleteSceneFirstHitSamples:paperSamples,inspectionAndMaterialReset:true,disabledConnectors:meta.connectorAnchors.length,browserGPU:false,guestBehavior:false,physicalFit:false};
 await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({modelSha256:sha(bytes),meshes:meshList.length,supportSamples,own,rejected}));
} finally {model?.dispose();globalThis.fetch=saved.fetch;globalThis.document=saved.document;T.TextureLoader.prototype.loadAsync=saved.load;}

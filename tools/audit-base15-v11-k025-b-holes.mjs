// Full assembled-kit bore rays and exact per-surface deduplication accounting.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as T from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const [probePath,output]=process.argv.slice(2);assert.ok(probePath&&output);
const id='m5stack-base15-v11-k025-b',root=new URL('../web/platform/',import.meta.url),sha=b=>createHash('sha256').update(b).digest('hex');
const bytes=await readFile(new URL(`assets/${id}/model.json`,root)),meta=JSON.parse(bytes),probeBytes=await readFile(probePath),probe=JSON.parse(probeBytes);assert.equal(probe.modelSha256,sha(bytes));
const saved={fetch:globalThis.fetch,document:globalThis.document,load:T.TextureLoader.prototype.loadAsync};let model;
try{
 globalThis.fetch=async value=>{const url=new URL(value),expected=url.searchParams.get('sha256'),data=await readFile(url);if(expected)assert.equal(sha(data),expected);return new Response(data);};
 globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};T.TextureLoader.prototype.loadAsync=async value=>{await readFile(new URL(value));return new T.Texture();};
 model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`},controls:[]});await model.ready;assert.equal(model.group.userData.inspectionError,undefined);model.group.updateMatrixWorld(true);
 const objects=[];model.group.traverse(o=>{if(o.isMesh)objects.push(o);});assert.equal(objects.length,170);
 const visible=h=>{for(let o=h.object;o;o=o.parent)if(!o.visible)return false;return[].concat(h.object.material||[]).some(m=>m.visible&&m.opacity>0);};
 const rays=[];
 for(const x of[-22,22])for(const y of[-22,22])for(const side of[-1,1])for(const dx of[-.6,0,.6])for(const dy of[-.6,0,.6]){
  const origin=[x+dx,y+dy,side===1?35:-15],direction=[0,0,-side],hits=new T.Raycaster(new T.Vector3(...origin),new T.Vector3(...direction),0,50).intersectObjects(objects,true).filter(visible);
  assert.equal(hits.length,0,'Assembled mount bore blocked');rays.push({mountCenterMm:[x,y],originMm:origin,direction,nearMm:0,farMm:50,completeSceneMeshes:objects.length,firstObject:null,visibleHits:0});
 }
 const dedup=[];
 for(const d of meta.derivedParts.filter(x=>x.kind==='photo-surface')){
  const matches=objects.filter(o=>o.name===d.id);assert.equal(matches.length,1);const o=matches[0],a=o.geometry.getAttribute('position'),idx=o.geometry.index,vertices=[];
  for(let i=0;i<a.count;i++)vertices.push(new T.Vector3().fromBufferAttribute(a,i));const samples=vertices.slice();
  for(let i=0;i<(idx?.count||a.count);i+=3){const v=[0,1,2].map(j=>vertices[idx?idx.getX(i+j):i+j]);samples.push(v[0].clone().add(v[1]).add(v[2]).multiplyScalar(1/3));}
  const unique=new Map(samples.map(p=>[p.toArray().join(','),p])),actual=probe.supportReports.find(r=>r.part===d.id);assert.ok(actual);assert.equal(unique.size,actual.actualUniqueVertexAndTriangleSamples);assert.equal(samples.length,actual.coveredOriginalVertexAndTriangleEntries);
  const normal=new T.Vector3(0,0,d.geometry.side==='back'?-1:1).transformDirection(o.matrixWorld).toArray();
  dedup.push({part:d.id,expectedCarrier:actual.expectedCarrier,normal,worldMatrix:o.matrixWorld.toArray(),rawVertexAndTriangleEntries:samples.length,actualUniqueRays:unique.size,identicalRayReuse:samples.length-unique.size});
 }
 const raw=dedup.reduce((n,r)=>n+r.rawVertexAndTriangleEntries,0),unique=dedup.reduce((n,r)=>n+r.actualUniqueRays,0);assert.equal(raw,43920);assert.equal(unique,21548);assert.equal(probe.ownExactObjectFirstHits,170);assert.equal(probe.completeCloserSameNameForeignRejected,170);
 const result={id,modelSha256:sha(bytes),actualOriginalProbeSha256:sha(probeBytes),auditorSha256:sha(await readFile(new URL(import.meta.url))),consumerSha256:sha(await readFile(new URL('manufacturer-model.js',root))),mountBores:{scope:'All170 assembled visible meshes, both axial directions,9points per bore. No object removed or filtered by semantic ID.',distinctBores:4,totalRays:rays.length,allNoVisibleHit:true,rays},dedup:{scope:'One independent Map per derived source surface; no cross-part/source-plane/carrier merging. Exact decimal string of actual local JS coordinate tuple, no epsilon or toFixed. Same part matrix/normal/carrier for every reused ray.',key:"per-part Map(localVector3.toArray().join(','))",rawEntries:raw,uniqueRays:unique,reusedIdenticalRays:raw-unique,perSurface:dedup,allActualOriginalEntriesAccounted:true,ownAndCompleteForeignPerObject:[170,170]},gpu:false,guest:false,physicalFit:false};
 await writeFile(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({modelSha256:result.modelSha256,wholeSceneBoreRays:rays.length,rawEntries:raw,uniqueRays:unique,reused:raw-unique}));
}finally{model?.dispose();globalThis.fetch=saved.fetch;globalThis.document=saved.document;T.TextureLoader.prototype.loadAsync=saved.load;}

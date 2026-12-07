import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const args=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,x)=>i%2?a:[...a,[v.slice(2),x[i+1]]],[]));
for(const k of ['formal-root','evidence'])assert.ok(args[k]);
const formal=path.resolve(args['formal-root']),evidence=path.resolve(args.evidence),pid='seeed-xiao-epaper-ee03-p103-mono',moduleRoot=path.join(formal,'materials/seeed'),asset=path.join(evidence,'payload/web/platform/assets',pid);
const H=b=>createHash('sha256').update(b).digest('hex'),read=async p=>JSON.parse(await fs.readFile(p,'utf8')),imp=rel=>import(pathToFileURL(path.join(formal,rel)));
const THREE=await imp('web/platform/vendor/three.module.min.js');
const {readModelBinary}=await imp('web/platform/model-binary.js');
const {readModelOpticalLayer}=await imp('web/platform/display-optics.js');
const {createModelInspection}=await imp('web/platform/model-inspection.js');
const {attachModelPortAnchors}=await imp('web/platform/model-port-anchors.js');
const {createManufacturerDisplayGeometry}=await imp('web/platform/manufacturer-model.js');
const before=await read(path.join(moduleRoot,'runtime/models',pid,'model.json')),after=await read(path.join(asset,'model.json')),plan=await read(path.join(evidence,'selected-change-plan.json'));
const currentCoreRevision=execFileSync('git',['rev-parse','HEAD'],{cwd:formal,encoding:'utf8'}).trim();
assert.equal(currentCoreRevision,plan.formalBeforeCoreRevision,'Exact current formal before revision required');
const oldPlan=await read(path.join(moduleRoot,'sources/models',pid,'model-plan.json')),newPlan=await read(path.join(asset,'model-plan.json'));
for(const key of ['parts','derivedParts','connectorAnchors','dimensions','presentation','sourceTransform','referencePhotos','reviewViews','omittedComponents','limitations','sharedArtifacts','binary','strideFloats','unit'])assert.deepEqual(after[key],before[key],key+' must remain exact');
for(const key of ['parts','derivedParts','dimensions','presentation','matrixRows','assemblyNotes'])assert.deepEqual(newPlan[key],oldPlan[key],key+' plan must remain exact');
assert.equal(after.parts.length,297);assert.equal(after.derivedParts.length,2);assert.equal(after.connectorAnchors.length,5);
assert.equal(after.artifacts[after.binary],before.artifacts[before.binary]);
const wirePath='distribution/v1/geometry/gzip-split-indexed-12/676e5cdc7d02eeab81a569d7ca20db0cb6769e8528d13c12a5f72cd15b4f2803.bin.gz';
const wire=await fs.readFile(path.join(moduleRoot,wirePath));assert.equal(H(wire),'676e5cdc7d02eeab81a569d7ca20db0cb6769e8528d13c12a5f72cd15b4f2803');
const binary=await readModelBinary(new Response(wire),'gzip-split-indexed-12');assert.equal(H(Buffer.from(binary)),before.artifacts[before.binary]);assert.equal(binary.byteLength,5161392);
const source=await fs.readFile(path.join(formal,'web/platform/manufacturer-model.js'),'utf8');
const rawStart=source.indexOf('    for(const part of metadata.parts) {'),rawEnd=source.indexOf('    if(!shells.length',rawStart),rawLoop=source.slice(rawStart,rawEnd);
const derivedStart=source.indexOf('    for(const part of metadata.derivedParts || []) {'),derivedEnd=source.indexOf('    for(const knob of metadata.presentation?.potentiometers || []) {',derivedStart),derivedLoop=source.slice(derivedStart,derivedEnd);
assert.ok(rawStart>=0&&rawEnd>rawStart&&derivedStart>=0&&derivedEnd>derivedStart);
const vector=(v,f=[0,0,0])=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)?v:f;
const geometry=new Function('THREE',source.split('\n').find(l=>l.startsWith('function geometry(values)'))+';return geometry;')(THREE);
const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor;
const product= (await read(path.join(formal,'web/platform/catalog/products.json'))).items.find(x=>x.id===pid);assert.equal(product.interfaces.length,5);
async function build(metadata){
 const group=new THREE.Group(),parts={},shells=[],buttons=[],textures=[],connectors={};
 await new AsyncFunction('THREE','metadata','binary','group','parts','shells','buttons','readModelOpticalLayer','geometry',rawLoop)(THREE,metadata,binary,group,parts,shells,buttons,readModelOpticalLayer,geometry);
 assert.ok(metadata.derivedParts.every(p=>p.kind==='label'));
 // CPU label construction executes the current branch with empty Texture objects;
 // it does not load pixels, run WebGL, or prove textured visual acceptance.
 await new AsyncFunction('THREE','metadata','group','parts','shells','buttons','textures','connectors','vector','loadBrandTexture','asset','aborter','disposed',derivedLoop)(THREE,metadata,group,parts,shells,buttons,textures,connectors,vector,async()=>new THREE.Texture(),n=>new URL('https://example.invalid/'+n),new AbortController(),false);
 const display=metadata.presentation.screen,screen=new THREE.Mesh(createManufacturerDisplayGeometry(display),new THREE.MeshBasicMaterial({polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-32}));screen.position.set(...vector(display.positionMm));screen.rotation.set(...vector(display.rotation));screen.name='live-display';group.add(screen);
 attachModelPortAnchors(group,metadata,product.interfaces);
 const inspection=createModelInspection(group,metadata.presentation.inspectionGroups,metadata.provenance.sources);
 return{group,inspection,textures};
}
const b=await build(before),a=await build(after),observations=[];
const snapshot=g=>{const out=[];g.traverse(o=>{if(o===g)return;out.push({name:o.name,type:o.type,world:o.matrixWorld.toArray(),visible:o.visible,geometry:o.geometry?H(Buffer.from(o.geometry.attributes.position.array.buffer)):null,material:o.material?{opacity:o.material.opacity,depthWrite:o.material.depthWrite,transparent:o.material.transparent,color:o.material.color?.getHexString()}:null,userData:o.userData});});return out;};
for(const angle of [0,Math.PI/3])for(const progress of [0,.5,1,0]){
 for(const v of [b,a]){v.group.rotation.set(angle/2,angle,angle/3);v.inspection.setProgress(progress);v.group.updateMatrixWorld(true);}
 const sb=snapshot(b.group),sa=snapshot(a.group);assert.deepEqual(sa,sb);
 const anchors=sa.filter(o=>o.userData.kind==='connector-anchor');assert.deepEqual(anchors.map(o=>o.name),sb.filter(o=>o.userData.kind==='connector-anchor').map(o=>o.name));
 const frameId='ed103tc2-flat-free-end-reference';assert.equal(a.group.getObjectByName(frameId),undefined);assert.equal(a.group.getObjectByName('connector:'+frameId+':mouth'),undefined);
 const fpc=sa.filter(o=>/panel-fpc|flat-free-end|flat-fpc-reference/.test(o.name));assert.equal(fpc.length,0);
 const glass=a.group.getObjectByName('panel-glass-backing'),box=new THREE.Box3().setFromObject(glass);
 observations.push({rootAngle:angle,inspectionProgress:progress,beforeAfterSceneSnapshotSHA256:H(JSON.stringify(sa)),objects:sa.length,meshes:sa.filter(o=>o.type==='Mesh').length,connectorAnchorObjects:anchors.length,connectorAnchorNames:anchors.map(o=>o.name),referenceSceneObjects:fpc.length,referenceGlassPairsIntroduced:0,glassWorldBoundsMm:[box.min.toArray(),box.max.toArray()],allSceneObjectsAndMaterialsExact:true});
}
const manifestBefore=await read(path.join(moduleRoot,'runtime/models',pid,'source-manifest.json')),manifestAfter=await read(path.join(asset,'source-manifest.json'));
assert.deepEqual(manifestAfter.slice(0,-2),manifestBefore);assert.deepEqual(after.provenance.sources.slice(0,-2),before.provenance.sources);
assert.deepEqual(newPlan.sources.slice(0,-2),oldPlan.sources);
const sourceIds=new Set(manifestAfter.map(x=>x.id));assert.equal(sourceIds.size,manifestAfter.length);
for(const s of manifestAfter.slice(-2)){
 assert.ok(after.provenance.sources.some(x=>x.id===s.id)&&newPlan.sources.some(x=>x.id===s.id));for(const id of s.sourceIds)assert.ok(sourceIds.has(id));
 const bytes=await fs.readFile(path.join(asset,s.file));assert.equal(H(bytes),s.sha256);assert.equal(bytes.length,s.bytes);assert.equal(after.artifacts[s.file],s.sha256);
}
for(const name of ['model-plan.json','source-manifest.json'])assert.equal(H(await fs.readFile(path.join(asset,name))),after.artifacts[name]);
const sourceFrames=await read(path.join(asset,'ed103tc2-flat-fpc-sourceframes.json'));assert.equal(sourceFrames.sourceFrames.length,1);assert.equal(sourceFrames.sourceFrames[0].observationOnly,true);assert.ok(!Object.hasOwn(after,'sourceFrames'));
const ks=await fs.readFile(path.join(formal,'tools/platform-knowledge-test.mjs'),'utf8'),start=ks.indexOf('export function validateKnowledge(record) {'),end=ks.indexOf('\n}\n',start)+3,fn=ks.slice(start,end).replace('export function','function');assert.ok(start>=0&&end>start);
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(v)&&Number.isFinite(Date.parse(v));const validate=new Function('assert','URL','utc',fn+';return validateKnowledge;')(assert,URL,utc);
const kbBefore=await read(path.join(formal,'web/platform/knowledge',pid+'.json')),kbAfter=await read(path.join(evidence,'payload/web/platform/knowledge',pid+'.json'));validate(kbBefore);validate(kbAfter);
assert.deepEqual(kbAfter.facts.slice(0,-1),kbBefore.facts);for(const key of ['sources','unknowns','revisions','assets'])assert.deepEqual(kbAfter[key],kbBefore[key]);
const bytesByPath=new Map(),mapActual=p=>p.endsWith('/model-plan.json')?path.join(moduleRoot,'sources/models',pid,'model-plan.json'):p.startsWith('web/platform/assets/')?path.join(moduleRoot,'runtime/models',pid,path.basename(p)):path.join(formal,p);
for(const change of plan.changes){const filename=mapActual(change.logicalPath);let bytes=null;try{bytes=await fs.readFile(filename);}catch(error){if(error.code!=='ENOENT')throw error;}if(change.before.absent)assert.equal(bytes,null);else assert.equal(H(bytes),change.before.sha256);const payload=await fs.readFile(path.join(evidence,change.payloadPath));assert.equal(H(payload),change.after.sha256);bytesByPath.set(change.logicalPath,bytes);}
// Use hash states for the prepare-only CAS simulation; no disk/global writes.
const hashState=new Map([...bytesByPath].map(([k,v])=>[k,v===null?null:H(v)]));
const applyHash=state=>{const out=new Map(state);let changes=0;for(const x of plan.changes){const h=out.get(x.logicalPath);if(h===x.after.sha256)continue;assert.equal(h,x.before.absent?null:x.before.sha256,'Reject wrong selected before');out.set(x.logicalPath,x.after.sha256);changes++;}return{out,changes};};
const first=applyHash(hashState),again=applyHash(first.out);assert.equal(first.changes,6);assert.equal(again.changes,0);const wrong=new Map(hashState);wrong.set(plan.changes[0].logicalPath,'0'.repeat(64));assert.throws(()=>applyHash(wrong),/Reject wrong selected before/);
const index=await read(path.join(formal,'web/platform/knowledge/index.json')),entry=index.entries.find(x=>x.id===pid);assert.deepEqual(entry,plan.knowledgeIndex.before);assert.equal(plan.knowledgeIndex.after.updatedAt,kbAfter.updatedAt);
const bodies=[];for(const f of ['web/platform/manufacturer-model.js','web/platform/model-binary.js','web/platform/display-optics.js','web/platform/model-inspection.js','web/platform/model-port-anchors.js','web/platform/vendor/three.module.min.js','web/platform/vendor/three.core.min.js','tools/platform-knowledge-test.mjs']){const bytes=await fs.readFile(path.join(formal,f));const gitBlob=execFileSync('git',['rev-parse',currentCoreRevision+':'+f],{cwd:formal,encoding:'utf8'}).trim();assert.deepEqual(bytes,execFileSync('git',['cat-file','blob',gitBlob],{cwd:formal,maxBuffer:8*1024*1024}));bodies.push({path:f,coreRevision:currentCoreRevision,gitBlob,sha256:H(bytes),bytes:bytes.length,diskEqualsGit:true});}
const report={schemaVersion:1,status:'CPU_SOURCE_REFERENCE_ONLY_ASSEMBLY_UNCHANGED',scope:'Actual current raw-part construction, label geometry branch with empty texture objects, display geometry, port attachment and inspection functions; CPU only. No pixel/texture/WebGL/browser/GPU acceptance.',afterModelSHA256:H(await fs.readFile(path.join(asset,'model.json'))),actualDecodedGeometrySHA256:H(Buffer.from(binary)),geometryBytes:binary.byteLength,geometryPayloadAdded:false,all297Parts2Labels5AnchorsAAPresentationAndBinaryExact:true,catalogProductAndInterfacesUnchanged:true,sourceFramesOnlyInDocumentaryProvenanceAndPlan:true,sourceFrameDoesNotEnterSceneOrAnchorRegistry:true,actualStateCases:observations.length,observations,renderedReferenceObjectsAdded:0,referenceGlassIntersectionPairsIntroduced:0,oldFlatMeshNegative:{modelSHA256:'624336b179f70e9c7cc6a5498a6549e27ceb740bc051312eea63542cd2a1b658',intersectionMm3:18.757234115850583,status:'HOLD_UNCHANGED_NOT_APPLIED'},modelPlanProvenanceManifestReferenceClosure:true,allOldSourcesAndKBFactsUnknownsPreserved:true,currentKnowledgeFunctionBeforeAfterValid:true,selectedCAS:{scope:'Six file-hash states and selected index-leaf before check, prepare-only in memory',firstChanges:first.changes,repeatChanges:again.changes,wrongBeforeRejected:true,actualDiskWrites:0,fullGlobalMaterialization:false,foreignRawTokenProof:false},actualHelperBodies:bodies,actualRawLoopSHA256:H(rawLoop),actualDerivedLoopSHA256:H(derivedLoop),remainingUnknowns:['Installed folds/route/root Z, physical contact/copper side and pin1 correspondence.','Stiffener side, optical stack and production/shipped revision.','Full product/electrical/firmware and actual browser/GPU acceptance.'],wholeInstalledAssemblyRecovered:false};
await fs.writeFile(path.join(evidence,'cpu-checks.json'),JSON.stringify(report,null,2)+'\n');
for(const v of [b,a]){v.group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});for(const t of v.textures)t.dispose();}
console.log(JSON.stringify({status:report.status,afterModelSHA256:report.afterModelSHA256,actualStateCases:observations.length,rawParts:297,derivedLabels:2,anchorRecords:5,anchorObjects:observations[0].connectorAnchorObjects,newReferenceSceneObjects:0,geometryChanged:false,knowledgeValid:true,firstCASChanges:6,repeatCASChanges:0,wrongBeforeRejected:true,wholeInstalledAssemblyRecovered:false},null,2));

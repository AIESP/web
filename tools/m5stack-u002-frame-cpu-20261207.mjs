#!/usr/bin/env node
// Actual pinned loader/anchor/inspection code in CPU Three.js; texture raster is not decoded.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const [repoArg,evidenceArg]=process.argv.slice(2);
if(!repoArg||!evidenceArg)throw Error('Usage: frame-cpu.mjs formal-source-root evidence-folder');
const repo=resolve(repoArg),E=resolve(evidenceArg),core='9bfed30348b06daf3aa2806cbad1becd0300f66a',id='m5stack-unit-ir-u002';
const asset=resolve(repo,'web/platform/assets',id),output=resolve(E,'payload/platform/assets',id),hash=b=>createHash('sha256').update(b).digest('hex'),json=p=>JSON.parse(readFileSync(p));
const sourceFiles=['manufacturer-model.js','model-port-anchors.js','model-inspection.js','grove-geometry.js','pcb-placeholder.js','plate-geometry.js','model-scale.js','model-binary.js','geometry-transport.js','display-contact.js','display-optics.js','vendor/three.module.min.js','vendor/three.core.min.js'];
const runtimeBindings=sourceFiles.map(name=>{const path='web/platform/'+name,b=readFileSync(resolve(repo,path)),pinned=execFileSync('git',['-C',repo,'show',core+':'+path],{maxBuffer:8*1024*1024});if(!b.equals(pinned))throw Error('Pinned runtime mismatch: '+path);return{path,sha256:hash(b),bytes:b.length};});
const T=await import(pathToFileURL(resolve(repo,'web/platform/vendor/three.module.min.js')));
const {brandAssets}=await import(pathToFileURL(resolve(repo,'web/platform/brand-assets.js')));
const {readModelBinary}=await import(pathToFileURL(resolve(repo,'web/platform/model-binary.js')));
const {createManufacturerModel}=await import(pathToFileURL(resolve(repo,'web/platform/manufacturer-model.js')));
const {modelPortViewAnchor}=await import(pathToFileURL(resolve(repo,'web/platform/model-port-anchors.js')));
const before=json(resolve(asset,'model.json')),after=json(resolve(output,'model.json')),formal=json(resolve(E,'formal-before.json')),calibration=json(resolve(E,'calibration.json'));
if(hash(readFileSync(resolve(asset,'model.json')))!=='789f80b3b303eb43d4105a2acae54875edc56d71df557835bd215ef8c02b2bf3')throw Error('Formal source model changed');
const rawGeometry=readFileSync(resolve(asset,'geometry.bin.gz'));
if(hash(rawGeometry)!==before.artifacts[before.binary])throw Error('Geometry hash mismatch');
const originalFetch=globalThis.fetch,originalGeometry=brandAssets.geometry,originalMapped=brandAssets.mapped,originalTextureLoad=T.TextureLoader.prototype.loadAsync;
let active;
globalThis.fetch=async url=>{if(basename(new URL(url).pathname)!=='model.json')throw Error('Unexpected CPU fixture fetch');return new Response(JSON.stringify(active));};
brandAssets.geometry=async(url,compression,expected)=>{if(expected!==hash(rawGeometry)||compression!=='gzip')throw Error('Geometry binding mismatch');return readModelBinary(new Response(rawGeometry),compression);};
brandAssets.mapped=async()=>null;
T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
const models=[];
try {
  const checks=[];
  for(const [stage,metadata,profile] of [['before',before,formal.profileBefore],['after',after,formal.profileAfter]]) {
    active=metadata;
    const product={id,model:{url:'./assets/'+id+'/model.json'},dimensions:{width:24,height:32,depth:8,unit:'mm'},interfaces:profile.ports.map(p=>({...p,type:p.connector,external:true})),controls:[]};
    const model=createManufacturerModel(product,null);models.push(model);await model.ready;
    if(model.group.userData.inspectionError||!model.group.userData.inspection)throw Error('Inspection unavailable');
    if(Object.keys(model.connectors).length)throw Error('Visual-only Grove entered connector registry');
    const socket=model.group.getObjectByName('grove-main'),mouth=model.group.getObjectByName('connector:grove-main:mouth'),pcb=model.group.getObjectByName('pcb-main'),mapped=modelPortViewAnchor(model.group,'in');
    if(!socket||!mouth||!pcb||pcb.userData.label!=='UNKNOWN')throw Error('Missing original socket or UNKNOWN PCB');
    if(stage==='before'&&mapped)throw Error('Baseline missing alias not reproduced');
    if(stage==='after'&&(!mapped||mapped.userData.modelAnchorId!=='grove-carrier'||mapped.parent!==pcb||mapped.userData.visualOnly!==true))throw Error('After source carrier alias not resolved');
    model.group.updateMatrixWorld(true);
    const bounds=new T.Box3().setFromObject(socket),normal=new T.Vector3(0,0,1).transformDirection(mouth.matrixWorld),tangent=new T.Vector3(1,0,0).transformDirection(mouth.matrixWorld),initialVisual=mouth.getWorldPosition(new T.Vector3());
    if(normal.distanceTo(new T.Vector3(0,-1,0))>1e-6||tangent.distanceTo(new T.Vector3(1,0,0))>1e-6)throw Error('Wrong source-facing socket frame');
    const sourceBottom=2.8,bottomResidual=Math.abs(bounds.min.z-sourceBottom);
    if(stage==='before'&&bottomResidual<.69||stage==='after'&&bottomResidual>1e-6)throw Error('Source sill residual mismatch');
    const frameRows=[],rotations=[[0,0,0],[.4,.7,-.2],[-.9,.15,1.2],[Math.PI,0,0]];
    for(const rotation of rotations)for(const progress of [0,.5,1,.25,0]) {
      model.group.rotation.set(...rotation);model.group.position.set(11,-7,3);model.group.userData.inspection.setProgress(progress);model.group.updateMatrixWorld(true);
      const actual=mouth.getWorldPosition(new T.Vector3()),target=model.group.localToWorld(initialVisual.clone()),relative=pcb.worldToLocal(actual.clone()),relativeExpected=new T.Vector3(0,-16,stage==='after'?3.8:3.1),visualError=actual.distanceTo(target),carrierError=relative.distanceTo(relativeExpected);
      let aliasError=null,orthogonalityError=null,determinant=null;
      if(mapped) {
        aliasError=mapped.getWorldPosition(new T.Vector3()).distanceTo(actual);
        const n=new T.Vector3(...mapped.userData.normal).transformDirection(mapped.matrixWorld),t=new T.Vector3(...mapped.userData.tangent).transformDirection(mapped.matrixWorld),b=new T.Vector3().crossVectors(n,t);
        orthogonalityError=Math.max(Math.abs(n.dot(t)),Math.abs(n.length()-1),Math.abs(t.length()-1));determinant=new T.Matrix3().set(t.x,b.x,n.x,t.y,b.y,n.y,t.z,b.z,n.z).determinant();
        if(aliasError>1e-6||orthogonalityError>1e-6||Math.abs(determinant-1)>1e-6)throw Error('Mapped frame drift or mirror');
      }
      if(visualError>1e-6||carrierError>1e-6||!mouth.matrixWorld.elements.every(Number.isFinite))throw Error('Visual/carrier drift');
      frameRows.push({rotation,progress,visualErrorMm:visualError,carrierErrorMm:carrierError,aliasErrorMm:aliasError,orthogonalityError,frameDeterminant:determinant});
    }
    model.group.rotation.set(0,0,0);model.group.position.set(0,0,0);model.group.userData.inspection.setProgress(0);model.group.updateMatrixWorld(true);
    const corridor=[];
    for(const x of [-2,0,2])for(const z of [4.4,5.4,6.4]) {
      const origin=new T.Vector3(x,-16.1,z),hit=new T.Raycaster(origin,new T.Vector3(0,1,0),0,1.5).intersectObject(model.group,true)[0];
      corridor.push({originMm:origin.toArray(),direction:[0,1,0],distanceMm:1.5,first:hit?{partId:hit.object.name,pointMm:hit.point.toArray()}:null});
    }
    if(stage==='after'&&corridor.some(p=>p.first))throw Error('Source central entrance corridor blocked');
    checks.push({stage,modelSha256:hash(readFileSync(resolve(stage==='after'?output:asset,'model.json'))),sourceTarget:calibration.sourceTarget,actualSocketBoundsMm:[bounds.min.toArray(),bounds.max.toArray()],actualSocketBottomResidualMm:bottomResidual,actualMouthAssembledMm:initialVisual.toArray(),outwardNormal:normal.toArray(),tangent:tangent.toArray(),physicalGroveRegistryIds:Object.keys(model.connectors),inAliasFound:!!mapped,frameRows,centralEntranceCorridor: corridor});
  }
  const report={schemaVersion:1,itemId:id,status:'PASS_BOUNDED_ACTUAL_LOADER_CPU_FRAME_CHECK_NOT_GPU',sourceCore:core,runtimeBindings,modelSha256:hash(readFileSync(resolve(output,'model.json'))),checks,poseRows:checks.reduce((s,x)=>s+x.frameRows.length,0),scope:'Actual pinned manufacturer loader, Grove factory, alias and inspection helpers in CPU Three.js. Fixture substitutes hash-checked local gzip transport and undecoded empty texture objects only; no network/CDN, pixel raster, browser, camera visibility, whole-product mating or guest execution was tested. Position target is own U002 source drawing/native sill; not derived from candidate. Nine central entrance rays establish a short empty corridor only, not complete plug clearance, stop, pin1 or manufacturing tolerance.'};
  writeFileSync(resolve(E,'cpu-frame-check.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({status:report.status,poseRows:report.poseRows,beforeBottomResidualMm:checks[0].actualSocketBottomResidualMm,afterBottomResidualMm:checks[1].actualSocketBottomResidualMm,registryAfter:checks[1].physicalGroveRegistryIds,aliasAfter:checks[1].inAliasFound}));
} finally {
  for(const model of models){model.dispose();model.group.traverse(o=>{o.geometry?.dispose();for(const m of [].concat(o.material||[]))m.dispose();});}
  globalThis.fetch=originalFetch;brandAssets.geometry=originalGeometry;brandAssets.mapped=originalMapped;T.TextureLoader.prototype.loadAsync=originalTextureLoad;
}

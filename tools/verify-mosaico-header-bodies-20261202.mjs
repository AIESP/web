#!/usr/bin/env node
// Actual production constructor comparison for a source-visible body correction.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const [rootArg,beforeArg,outputArg]=process.argv.slice(2);
assert(rootArg&&beforeArg&&outputArg,'Usage: <assembled-root> <before-model.json> <new-report.json>');
const root=resolve(rootArg),beforePath=resolve(beforeArg),output=resolve(outputArg),read=p=>readFile(join(root,p)),hash=b=>createHash('sha256').update(b).digest('hex');
const T=await import(pathToFileURL(join(root,'web/platform/vendor/three.module.min.js')));
const {createManufacturerModel}=await import(pathToFileURL(join(root,'web/platform/manufacturer-model.js')));
const modelPath='web/platform/assets/espressif-esp-mosaico/model.json',beforeBytes=await readFile(beforePath),afterBytes=await read(modelPath),before=JSON.parse(beforeBytes),after=JSON.parse(afterBytes),photoPlan=JSON.parse(await read('web/platform/assets/espressif-esp-mosaico/header-body-photo-plan.json'));
assert.equal(photoPlan.beforeModelSha256,hash(beforeBytes));
assert.equal(after.artifacts['header-body-photo-plan.json'],hash(await read('web/platform/assets/espressif-esp-mosaico/header-body-photo-plan.json')));
const product=JSON.parse(await read('web/platform/catalog/products.json')).items.find(x=>x.id===after.id);
const originalFetch=globalThis.fetch,originalTexture=T.TextureLoader.prototype.loadAsync,models=[];
const rows=[];let selectedBytes;
const ids=['back-pads','module-left','module-right','usb-c'],anchor=(m,id)=>m.group.getObjectByName(`connector:${id}:mouth`),allowed=(m,id,meta)=>m.connectors[id]?.allowConnections??meta.connectorAnchors.find(p=>p.id===id)?.allowConnections;
try{
 globalThis.fetch=async url=>{const name=new URL(url).pathname.split('/platform/')[1];return new Response(name==='assets/espressif-esp-mosaico/model.json'?selectedBytes:await read('web/platform/'+name));};
 T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
 for(const bytes of [beforeBytes,afterBytes]){selectedBytes=bytes;const model=createManufacturerModel(product,new T.Texture());await model.ready;models.push(model);}
 const [oldModel,newModel]=models;
 assert.deepEqual(after.parts,before.parts);assert.deepEqual(after.connectorAnchors,before.connectorAnchors);assert.deepEqual(after.presentation,before.presentation);
 assert.equal(after.derivedParts.length,641);assert.equal(before.derivedParts.length,641);
 assert.equal(hash(await read('web/platform/assets/espressif-esp-mosaico/geometry.bin')),photoPlan.geometrySha256);
 const baselineStates=models.map((m,index)=>Object.fromEntries(ids.map(id=>{const a=anchor(m,id);assert(a);return[id,{position:a.position.toArray(),quaternion:a.quaternion.toArray(),scale:a.scale.toArray(),allowConnections:allowed(m,id,index?after:before)}];})));
 assert.deepEqual(baselineStates[0],baselineStates[1]);
 assert.deepEqual(product.interfaces.filter(p=>p.external).map(p=>p.id).sort(),ids);
 for(const id of ['module-left','module-right']){
  const beforeBody=oldModel.parts[id].getObjectByName('header-housing'),afterBody=newModel.parts[id].getObjectByName('header-housing');
  beforeBody.geometry.computeBoundingBox();afterBody.geometry.computeBoundingBox();
  const a=beforeBody.geometry.boundingBox,b=afterBody.geometry.boundingBox;
  assert(Math.abs(a.max.z)<1e-6&&Math.abs(b.max.z)<1e-6,'Physical mouth plane must stay fixed');
  assert(Math.abs(a.min.z+4)<1e-6&&Math.abs(b.min.z+6.2)<1e-6);
  assert(Math.abs(a.min.x-b.min.x)<1e-6&&Math.abs(a.max.x-b.max.x)<1e-6&&Math.abs(a.min.y-b.min.y)<1e-6&&Math.abs(a.max.y-b.max.y)<1e-6);
  assert.deepEqual(oldModel.parts[id].userData.mouthViewSamples,newModel.parts[id].userData.mouthViewSamples);
 }
 for(const progress of [0,.5,1,0]){
  for(const m of models){m.group.userData.inspection.setProgress(progress);m.group.updateMatrixWorld(true);}
  for(const id of ids){
   const oldAnchor=anchor(oldModel,id),newAnchor=anchor(newModel,id);
   const op=oldAnchor.getWorldPosition(new T.Vector3()),np=newAnchor.getWorldPosition(new T.Vector3());
   const on=new T.Vector3(...(oldAnchor.userData.normal||[0,0,1])).transformDirection(oldAnchor.matrixWorld),nn=new T.Vector3(...(newAnchor.userData.normal||[0,0,1])).transformDirection(newAnchor.matrixWorld);
   const distance=op.distanceTo(np),normalError=on.distanceTo(nn);assert(distance<1e-10&&normalError<1e-10);
   assert.equal(allowed(oldModel,id,before),false);assert.equal(allowed(newModel,id,after),false);
   rows.push({id,progress,positionDeltaMm:distance,normalDelta:normalError,position:np.toArray(),normal:nn.toArray(),allowConnections:false});
  }
  const cover=newModel.parts['front-cover'],screen=newModel.screen,oldScreen=oldModel.screen;
  assert.deepEqual(screen.matrixWorld.toArray(),oldScreen.matrixWorld.toArray());
  const delta=cover.getWorldPosition(new T.Vector3()).sub(screen.getWorldPosition(new T.Vector3())).toArray();
  const oldDelta=oldModel.parts['front-cover'].getWorldPosition(new T.Vector3()).sub(oldScreen.getWorldPosition(new T.Vector3())).toArray();assert.deepEqual(delta,oldDelta);
 }
 assert.deepEqual(models.map(m=>Object.fromEntries(ids.map(id=>[id,anchor(m,id).position.toArray()])))[0],models.map(m=>Object.fromEntries(ids.map(id=>[id,anchor(m,id).position.toArray()])))[1]);
 const cad=after.parts.filter(p=>p.basis==='manufacturer-cad');assert.equal(cad.length,5);assert.equal(cad.reduce((n,p)=>n+p.vertexCount/3,0),23732);
 const report={status:'passed-actual-production-constructor-bounded-comparison',productId:after.id,beforeModelSha256:hash(beforeBytes),afterModelSha256:hash(afterBytes),factorySha256:hash(await read('web/platform/manufacturer-model.js')),geometrySha256:photoPlan.geometrySha256,retainedPartRecords:after.parts.length,manufacturerCadParts:cad.length,manufacturerCadTriangles:23732,derivedPartCount:after.derivedParts.length,ports:rows,screenCoverRelativePoseIdenticalAtAllFourSamples:true,sourceAnchorAndHoleFramesUnchanged:true,changes:'Only two housing bodies extend inward from4 to6.2mm; all mouth/normal/width/height/100 multi-aperture samples retain existing values.',limits:['Offline textures are controlled emptyTexture fixtures; no GPU or guest frame is asserted.','Body depth is a source-photo estimate with explicit series-drawing conflict; no physical mating/electrical/runtime acceptance.']};
 await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,ports:rows.length,after:report.afterModelSha256}));
}finally{globalThis.fetch=originalFetch;T.TextureLoader.prototype.loadAsync=originalTexture;for(const m of models)m.dispose();}

// Inventory-wide binary and provenance checks. They do not claim physical fit
// or factory-firmware execution; those need independent per-device evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
const root=new URL('../',import.meta.url),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=async path=>JSON.parse(await readFile(new URL(path,root)));
const patches=await read('docs/platform/research/lilygo-model-catalog-patches-2026-11-22.json');
const products=(await read('web/platform/catalog/products.json')).items;
function validateBuildReceipt(check,{model,modelBytes,storedGeometry,geometry,installedReview}){
  assert.equal(check.modelSha256,hash(modelBytes));
  if(typeof check.geometrySha256==='string'){
    assert.equal(check.geometrySha256,hash(geometry));assert.equal(check.exportPassed,true);
  }else if(check.installedArtifactStdlibCheckSha256){
    // The installed-source review checks real retained triangles and source files;
    // it does not claim the former CAD exporter contract.
    assert.ok(installedReview);assert.equal(installedReview.modelSha256,hash(modelBytes));
    assert.equal(installedReview.geometrySha256,hash(storedGeometry));
    assert.equal(installedReview.allFiniteCompleteRangesNondegenerate,true);
    assert.equal(check.partCount,model.parts.length);
    assert.equal(check.readonlyObservationFrames,installedReview.observers.length);
    assert.equal(check.sourceHoleVoidCount,installedReview.sourceContactPowerApertures);
    assert.equal(check.actualStoredTriangleVoidRays,installedReview.actualStoredTriangleVoidRays);
    assert.equal(check.actualStoredTriangleRimRays,installedReview.actualStoredTriangleRimRays);
    assert.equal(check.coldCadOrGeometryRebuildClaimed,false);
    assert.equal(check.runtimeValidation,false);assert.equal(check.fullyCalibrated,false);
  }else{
    // Source geometry receipts bind stored bytes; they do not claim the older
    // exportPassed contract or a new firmware/physical calibration result.
    const source=check.sourceGeometryChecks;assert.ok(source);
    assert.equal(check.storedGeometrySha256,hash(storedGeometry));
    assert.equal(source.geometrySha256,hash(storedGeometry));assert.equal(source.modelSha256,hash(modelBytes));
    assert.equal(source.rawBytes,geometry.length);assert.equal(source.storedBytes,storedGeometry.length);
    assert.equal(source.meshParts,model.parts.length);assert.equal(source.triangles,model.parts.reduce((sum,p)=>sum+p.vertexCount/3,0));
    assert.equal(check.finiteCoordinates,true);assert.equal(check.completeByteRanges,true);
    assert.equal(source.allFinite,true);assert.equal(source.completeRanges,true);
    assert.equal(check.runtimeValidation,false);assert.equal(check.fullyCalibrated,false);
  }
  if(model.binaryCompression==='gzip')assert.equal(check.storedGeometrySha256,hash(storedGeometry));
}
test('all 122 previously missing LilyGO previews have intact geometry and explicit reconstruction limits',async()=>{
  assert.equal(patches.items.length,122);assert.equal(new Set(patches.items.map(item=>item.id)).size,122);
  for(const patch of patches.items){
    const product=products.find(item=>item.id===patch.id);assert.ok(product);
    assert.equal(product.model.url,patch.model.url);
    const base=new URL(`web/platform/assets/${patch.id}/`,root);
    const modelBytes=await readFile(new URL('model.json',base)),model=JSON.parse(modelBytes);
    const storedGeometry=await readFile(new URL(model.binary,base));
    assert.equal(hash(storedGeometry),model.artifacts[model.binary],patch.id+' stored geometry identity');
    assert([undefined,'gzip'].includes(model.binaryCompression));
    const geometry=model.binaryCompression==='gzip'?gunzipSync(storedGeometry,{maxOutputLength:64*1024*1024}):storedGeometry;
    for(const [file,digest] of Object.entries(model.artifacts))if(file!==model.binary)assert.equal(hash(await readFile(new URL(file,base))),digest,patch.id+' retained source '+file);
    assert.equal(model.id,patch.id);assert.equal(model.strideFloats,6);assert.equal(model.unit,'mm');
    const view=new DataView(geometry.buffer,geometry.byteOffset,geometry.byteLength);let end=0;
    for(const part of model.parts){
      assert.equal(part.byteOffset,end);assert.equal(part.vertexCount%3,0);
      end+=part.vertexCount*24;assert(end<=geometry.length);
      for(let at=part.byteOffset;at<end;at+=4)assert(Number.isFinite(view.getFloat32(at,true)),patch.id+' finite mesh');
    }
    assert.equal(end,geometry.length);assert(model.limitations.length>0);
    const check=JSON.parse(await readFile(new URL('build-check.json',base)));
    let installedReview;
    if(check.installedArtifactStdlibCheckSha256){
      const plan=JSON.parse(await readFile(new URL('model-plan.json',base))),review=plan.portableReview;
      assert.match(check.installedArtifactStdlibCheckSha256,/^[a-f0-9]{64}$/);
      assert.match(review.standardLibraryChecker,/^tools\/[a-z0-9-]+\.py$/i);
      const checker=new URL(review.standardLibraryChecker,root);
      assert.equal(hash(await readFile(checker)),review.standardLibraryCheckerSha256);
      assert.equal(hash(await readFile(new URL(review.sourceArtifactManifest,base))),review.sourceArtifactManifestSha256);
      const temp=await mkdtemp(join(tmpdir(),'lilygo-installed-review-')),report=join(temp,'review.json');
      try{
        execFileSync('python3',['-I','-B',fileURLToPath(checker),'--model',fileURLToPath(new URL('model.json',base)),'--geometry',fileURLToPath(new URL(model.binary,base)),'--ports',fileURLToPath(new URL('port-calibration.json',base)),'--source-root',fileURLToPath(new URL('source-artifacts/',base)),'--manifest',fileURLToPath(new URL(review.sourceArtifactManifest,base)),'--report',report],{stdio:'pipe',maxBuffer:1024*1024});
        installedReview=JSON.parse(await readFile(report));
      }finally{await rm(temp,{recursive:true,force:true});}
    }
    validateBuildReceipt(check,{model,modelBytes,storedGeometry,geometry,installedReview});
    if(['screen-only','debug-placeholder'].includes(patch.mode)){
      assert.notEqual(model.debugPreview?.isPhysicalReplica,true);
      if(product.dimensions)assert.equal(product.dimensions.basis,'official','Only independently sourced physical dimensions may accompany a debug preview');
    }
    if(product.runtime.board && product.display){
      assert(model.presentation?.screen,patch.id+' runtime display needs a real framebuffer surface');
      const [w,h]=model.presentation.screen.sizeMm;
      const ratio=product.display.width/product.display.height;
      assert(Math.abs(w/h-ratio)<.02||Math.abs(h/w-ratio)<.02,patch.id+' live screen aspect ratio');
    }
  }
});

test('source geometry receipt rejects changed byte identity, size and range claims',()=>{
  const model={parts:[{vertexCount:3}]},modelBytes=Buffer.from(JSON.stringify(model)),geometry=Buffer.alloc(72),storedGeometry=geometry;
  const check={modelSha256:hash(modelBytes),storedGeometrySha256:hash(storedGeometry),finiteCoordinates:true,completeByteRanges:true,runtimeValidation:false,fullyCalibrated:false,
    sourceGeometryChecks:{modelSha256:hash(modelBytes),geometrySha256:hash(storedGeometry),rawBytes:72,storedBytes:72,meshParts:1,triangles:1,allFinite:true,completeRanges:true}};
  const actual={model,modelBytes,geometry,storedGeometry};validateBuildReceipt(check,actual);
  for(const change of [c=>c.sourceGeometryChecks.geometrySha256='0'.repeat(64),c=>c.sourceGeometryChecks.rawBytes++,c=>c.sourceGeometryChecks.triangles++,c=>c.completeByteRanges=false]){
    const changed=structuredClone(check);change(changed);assert.throws(()=>validateBuildReceipt(changed,actual));
  }
});

test('T4-S3 and T5 S3 Pro place their live display on the assembled cover', async () => {
  const covers = {'lilygo-t4-s3':'display-glass','lilygo-t5-e-paper-s3-pro':'display-cover'};
  for (const [id, coverName] of Object.entries(covers)) {
    const model = await read(`web/platform/assets/${id}/model.json`);
    const cover = model.parts.find(part => part.name === coverName);
    assert.equal(cover?.basis, 'manufacturer-cad', id);
    assert.ok(model.parts.some(part => part.role === 'shell'), id);
    assert.ok(model.parts.some(part => part.role === 'pcb'), id);
    assert.ok(!model.parts.some(part => part.name === 'debug-screen-frame'), id);

    const {sizeMm, positionMm, rotation} = model.presentation.screen;
    const [x, y, z] = positionMm, angle = rotation[2];
    const width = Math.abs(Math.cos(angle)) * sizeMm[0] + Math.abs(Math.sin(angle)) * sizeMm[1];
    const height = Math.abs(Math.sin(angle)) * sizeMm[0] + Math.abs(Math.cos(angle)) * sizeMm[1];
    const [[left, bottom], [right, top, front]] = cover.boundsMm;
    assert.ok(left < x - width / 2 && right > x + width / 2, id);
    assert.ok(bottom < y - height / 2 && top > y + height / 2, id);
    assert.ok(z > front && z - front < 0.05, id);

    const offsetOf = partName => model.presentation.inspectionGroups
      .find(group => group.parts.includes(partName))?.offsetMm ?? [0, 0, 0];
    assert.deepEqual(offsetOf('live-display'), offsetOf(coverName), id);
    assert.deepEqual(offsetOf('main-pcb'), offsetOf(id === 'lilygo-t4-s3' ? 'expansion-header' : 'usb-c'), id);
    if (id === 'lilygo-t4-s3') {
      assert.deepEqual(offsetOf('live-display'), offsetOf('main-pcb'), id);
      assert.ok(offsetOf('printed-front-housing')[2] > offsetOf('main-pcb')[2], id);
      assert.ok(offsetOf('printed-rear-housing')[2] < offsetOf('main-pcb')[2], id);
    } else {
      assert.ok(offsetOf('live-display')[2] > offsetOf('main-pcb')[2], id);
      assert.ok(offsetOf('enclosure')[2] < offsetOf('main-pcb')[2], id);
    }
  }
});

import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {checkSeeedRound02Model} from './fixtures/seeed-round02-check-20261201.js';

export const round02RuntimeFiles=['manufacturer-model.js','viewer-camera.js','assembly-preview.js','model-port-anchors.js','model-inspection.js','scene-interaction.js','servo-view.js','model-scale.js','pcb-placeholder.js','plate-geometry.js','model-binary.js','geometry-transport.js','grove-geometry.js'];
export async function runSeeedRound02({sourceRoot,evidence,output,productIds=null}) {
 const root=path.resolve(sourceRoot),e=path.resolve(evidence),out=path.resolve(output),sha=b=>createHash('sha256').update(b).digest('hex'),read=p=>readFile(path.join(root,p)),planBytes=await readFile(path.join(e,'seeed-round02-after-plan.json')),plan=JSON.parse(planBytes),products=JSON.parse(await read('web/platform/catalog/products.json')).items,catalogHash=sha(await read('web/platform/catalog/products.json')),rows=[];
 assert(!out.startsWith(e+path.sep),'Rechecks require a separate output outside frozen evidence');
 const items=plan.files.filter(p=>!productIds||productIds.includes(p.productId));assert(items.length>0);
 for(const item of items)for(const f of item.files){assert.equal(f.beforeSha256,f.afterSha256,'Round02 is verification-only after-to-after');assert.equal(sha(await read(f.path)),f.afterSha256,'Adopted asset differs from frozen final candidate: '+f.path);}
 const runtimeHashes=Object.fromEntries(await Promise.all(round02RuntimeFiles.map(async f=>[f,sha(await read('web/platform/'+f))]))),base=pathToFileURL(path.join(root,'web/platform/'));
 const T=await import(new URL('vendor/three.module.min.js',base)),{createManufacturerModel}=await import(new URL('manufacturer-model.js',base)),{createAssemblyPreview,normalizeAssemblyPresentation}=await import(new URL('assembly-preview.js',base)),{planVisiblePortCamera,frameAssembly}=await import(new URL('viewer-camera.js',base)),{visibleRaycastMaterial}=await import(new URL('scene-interaction.js',base));
 const oldFetch=globalThis.fetch,oldLoad=T.TextureLoader.prototype.loadAsync;
 try {
  globalThis.fetch=async u=>{const url=new URL(u);url.search='';return new Response(await readFile(url));};T.TextureLoader.prototype.loadAsync=async()=>{throw Error('Unexpected external model texture; frozen candidates declare none. Decode actual pixels before a Node alpha claim.');};
  for(const item of items){
   const product=products.find(p=>p.id===item.productId);assert(product,'Adopted product missing');
   const modelPath='web/platform/assets/'+product.id+'/model.json',modelBytes=await read(modelPath),model=JSON.parse(modelBytes),geometry=await read('web/platform/assets/'+product.id+'/geometry.bin'),values=new Float32Array(geometry.buffer,geometry.byteOffset,geometry.byteLength/4);assert([...values].every(Number.isFinite));assert.equal(sha(geometry),model.artifacts['geometry.bin']);
   const result=await checkSeeedRound02Model(product,{THREE:T,createManufacturerModel,createAssemblyPreview,normalizeAssemblyPresentation,planVisiblePortCamera,frameAssembly,visibleRaycastMaterial});rows.push({modelSha256:sha(modelBytes),geometrySha256:sha(geometry),finiteCoordinateValues:values.length,externalModelTextureAssets:[],...result});
  }
  for(const item of items)for(const f of item.files)assert.equal(sha(await read(f.path)),f.afterSha256,'Asset changed during run');
  for(const f of round02RuntimeFiles)assert.equal(sha(await read('web/platform/'+f)),runtimeHashes[f],'Runtime changed during run');assert.equal(sha(await read('web/platform/catalog/products.json')),catalogHash,'Catalog changed during run');
  const report={schemaVersion:1,mode:'actual-production-loader-node-geometry',runtime:{node:process.version,three:T.REVISION},afterPlanSha256:sha(planBytes),catalogProductsSha256:catalogHash,runtimeHashes,checkerSha256:sha(await readFile(new URL('./fixtures/seeed-round02-check-20261201.js',import.meta.url))),rows,summary:{products:rows.length,anchors:rows.reduce((n,r)=>n+r.summary.anchors,0),viewportChecks:rows.reduce((n,r)=>n+r.summary.viewportChecks,0),sampleRays:rows.reduce((n,r)=>n+r.summary.sampleRays,0),targetFirstHits:rows.reduce((n,r)=>n+r.summary.targetFirstHits,0),framebufferRays:rows.reduce((n,r)=>n+r.summary.framebufferRays,0),unresolved:rows.flatMap(r=>r.unresolved.map(v=>({productId:r.productId,...v})))},limits:'Frozen two-product candidates load no external bitmap/SVG textures; the Node loader rejects any unexpected external image instead of substituting pixels. No DOM-generated UNKNOWN labels in this Node pass. The separate WebGL browser receipt covers those real label planes and the same complete finite-eye checks. No lip/mating/pin/firmware/hardware claim.'};await mkdir(path.dirname(out),{recursive:true});await writeFile(out,JSON.stringify(report,null,2)+'\n');assert(rows.every(r=>r.status==='pass'),'Visibility unresolved; preserved report is not a pass');console.log(JSON.stringify(report.summary));return report;
 }finally{globalThis.fetch=oldFetch;T.TextureLoader.prototype.loadAsync=oldLoad;}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const opts=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,all)=>i%2===0?[...a,[v.replace(/^--/,''),all[i+1]]]:a,[]));for(const k of ['source-root','evidence','output'])assert(opts[k],'Required --'+k);
 await runSeeedRound02({sourceRoot:opts['source-root'],evidence:opts.evidence,output:opts.output,productIds:opts['product-id']?[opts['product-id']]:null});
}

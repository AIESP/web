// Real shared dispatch contract; synthetic geometry, no product reconstruction.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const args=process.argv.slice(2),at=name=>args.includes(name)?args[args.indexOf(name)+1]:null,repo=at('--repo')||fileURLToPath(new URL('../',import.meta.url)),root=pathToFileURL(resolve(repo)+'/');
const {createSceneProductModel}=await import(new URL('web/platform/scene-model-factory.js',root));
const calibration={status:'uncalibrated',scope:'isolated-preview-only',physicalDimensionsMm:null,leadLengthMm:null,normalization:'Synthetic helper contract fixture only, not A024/product geometry.'};
const m={schemaVersion:'1',id:'synthetic-display-shared-helper',unit:'displayUnits',dimensions:null,scaleCalibration:calibration,strideFloats:6,binary:'geometry.bin',parts:[{name:'synthetic-triangle-not-product',role:'source-visible-component',byteOffset:0,vertexCount:3,boundsDisplayUnits:[[0,0,0],[1,1,0]]}],derivedParts:[],connectorAnchors:[],presentation:{bodySizeDisplayUnits:[1,1,1]}};
const product={id:m.id,model:{url:`./assets/${m.id}/model.json`,unit:'displayUnits',scaleCalibration:calibration},dimensions:null,controls:[],runtime:{}},geometry=new Float32Array([0,0,0,0,0,1,1,0,0,0,0,1,0,1,0,0,0,1]);
const saved=globalThis.fetch,checks=[];let binaryFetches=0;
try{
 globalThis.fetch=async url=>String(url).includes('model.json')?Response.json(m):(binaryFetches++,new Response(geometry));
 const refused=createSceneProductModel(product,null);try{await assert.rejects(refused.ready,/isolated appearance preview/);assert.equal(binaryFetches,0);checks.push('actual shared helper default context rejects display before binary fetch');}finally{refused.dispose();}
 const preview=createSceneProductModel(product,null,{isolatedPreview:true});try{await preview.ready;assert.equal(binaryFetches,1);assert.equal(preview.group.children.filter(x=>x.isMesh).length,1);assert.equal(preview.group.userData.provenance.unit,'displayUnits');assert.deepEqual(preview.group.userData.scaleCalibration,calibration);assert.equal(Object.keys(preview.connectors).length,0);assert.equal(preview.buttons.length,0);checks.push('actual shared helper forwards explicit isolated context to generic factory and retains uncalibrated metadata');}finally{preview.dispose();}
 for(const id of['m5stack-stopwatch','m5stack-papermono','m5stack-gps-u032-v11'])for(const unit of['displayUnits','cm','canvas']){assert.throws(()=>createSceneProductModel({...product,id,model:{...product.model,unit}},null,{isolatedPreview:true}),/established physical model units/);checks.push('special factory '+id+' refuses '+unit+' unit declaration');}
 const hashes={};for(const f of['web/platform/scene-model-factory.js','web/platform/scene-view.js','web/platform/manufacturer-model.js','web/platform/model-scale.js'])hashes[f]=createHash('sha256').update(await readFile(new URL(f,root))).digest('hex');const report={scope:'Actual current shared helper forwarding and special-factory unit declarations. Synthetic fixture only; no A024 geometry, SKU/count, physical/GPU/guest or GPS21mesh acceptance.',checks:checks.length,passed:checks,currentFileSha256:hashes};const out=at('--report');if(out){const path=resolve(out);await mkdir(new URL('.',pathToFileURL(path)),{recursive:true});await writeFile(path,JSON.stringify(report,null,2)+'\n');}console.log(`PASS: ${checks.length} current shared helper unit checks`);
}finally{globalThis.fetch=saved;}

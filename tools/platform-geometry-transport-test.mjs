import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,access,rm,unlink,symlink,link} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {modelJson} from './reference-photo-transport.mjs';
import {deduplicateGeneratedGeometry} from './pages-geometry-transport.mjs';
import {geometryAssetName,geometryAssetUrl} from '../web/platform/geometry-transport.js';
import {fingerprintAsset,fingerprintRenderer,assetFiles} from '../web/platform/adaptation-score.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {readModelBinary} from '../web/platform/model-binary.js';
const stage=new URL('./stage-platform-pages.mjs',import.meta.url),checker=new URL('./check-staged-model-assets.mjs',import.meta.url),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=async url=>new Uint8Array(await readFile(url));
const vertices=new Float32Array([-1,-1,-0,0,0,1,1,-1,0,0,0,1,0,1,0,0,0,1]);

test('compact model JSON preserves nested signed zeros, marker-like text and Unicode',()=>{
 const value={zero:-0,nested:[-0,{zero:-0,text:'__model_negative_zero__',collision:'__model_negative_zero__0',label:'尺寸与来源'}]};
 const compact=modelJson(value,{compact:true});assert.equal(compact.split('\n').length,2);assert.ok(compact.length<modelJson(value).length);
 assert.deepEqual(JSON.parse(compact),value);assert.ok(Object.is(JSON.parse(compact).nested[1].zero,-0));
});

test('reserved geometry aliases bind the exact mode, filename, digest and local assets root',()=>{
 const digest='a'.repeat(64),binary=`../_pages-geometry/gzip/${digest}.pages.gz`,metadata={binary,binaryCompression:'gzip',artifacts:{[binary]:digest}},url=new URL('https://test.invalid/web/platform/assets/a/model.json');
 const resolved=geometryAssetUrl(metadata,url);assert.equal(resolved.href,`https://test.invalid/web/platform/assets/_pages-geometry/gzip/${digest}.pages.gz?sha256=${digest}`);assert.deepEqual(assetFiles(metadata),[binary]);
 for(const name of ['../escape.bin','../../outside.bin','/absolute.bin','https://example.org/a.bin','//example.org/a.bin','..\\escape.bin','%2e%2e/escape.bin','geometry%2f.bin','geometry.bin?x=1','geometry.bin#x','./geometry.bin',`../_pages-geometry/gzip/${digest.toUpperCase()}.pages.gz`,`../_pages-geometry/gzip/${digest}.pages.gz/extra`])assert.throws(()=>geometryAssetName({...metadata,binary:name}),/geometry|Geometry/);
 for(const patch of [{artifacts:{}},{artifacts:{[binary]:'b'.repeat(64)}},{binaryCompression:'gzip-xor-shuffle-24'}])assert.throws(()=>geometryAssetUrl({...metadata,...patch},url),/binding/);
 for(const model of ['https://test.invalid/web/other/a/model.json','https://test.invalid/web/platform/assets/a/nested/model.json','https://test.invalid/web/platform/assets/%2e%2e/model.json'])assert.throws(()=>geometryAssetUrl(metadata,new URL(model)),/platform\/assets/);
 for(const texture of [binary,'../escape.png','%2e%2e/escape.png'])assert.throws(()=>assetFiles({...metadata,parts:[{texture}]}),/路径/);
 assert.equal(geometryAssetUrl({binary:'nested/geometry.bin'},url).href,'https://test.invalid/web/platform/assets/a/nested/geometry.bin');
});

test('byte-identical generated data stays isolated by compression mode',async()=>{
 const root=await mkdtemp(join(tmpdir(),'geometry-mode-')),bytes=gzipSync(Buffer.alloc(288)),records=[],uses=[];
 try{
  for(const [id,compression]of [['a','gzip'],['b','gzip'],['c','gzip-xor-shuffle-24'],['d','gzip-xor-shuffle-24']]){
   const publishedPath=`platform/assets/${id}/geometry.bin.pages.gz`,file=join(root,publishedPath);await mkdir(dirname(file),{recursive:true});await writeFile(file,bytes);
   const record={path:`platform/assets/${id}/geometry.bin`,publishedPath,publishedBytes:bytes.length,publishedSha256:hash(bytes),compression,expandedBytes:288,expandedSha256:hash(Buffer.alloc(288))};records.push(record);
   uses.push({modelPath:`platform/assets/${id}/model.json`,model:{binary:'geometry.bin.pages.gz',binaryCompression:compression,artifacts:{}},record,sourceBinary:'geometry.bin'});
  }
  const mismatch=Buffer.from(bytes);mismatch[mismatch.length-1]^=1;
  await writeFile(join(root,records[1].publishedPath),mismatch);
  await assert.rejects(deduplicateGeneratedGeometry({destination:root,records,uses}),/identical regular-file bytes/,'A claimed matching hash cannot replace the full byte comparison');
  for(const record of records)await access(join(root,record.publishedPath));
  await writeFile(join(root,records[1].publishedPath),bytes);
  const receipt=await deduplicateGeneratedGeometry({destination:root,records,uses});assert.equal(receipt.canonicalFiles,2);assert.equal(receipt.removedFiles,4);assert.equal(receipt.savedBytes,bytes.length*2);
  assert.equal(uses[0].model.binary,uses[1].model.binary);assert.equal(uses[2].model.binary,uses[3].model.binary);assert.notEqual(uses[0].model.binary,uses[2].model.binary);
  for(const use of uses){const canonical=geometryAssetUrl(use.model,pathToFileURL(join(root,use.modelPath)));assert.deepEqual(Buffer.from(await readModelBinary(new Response(await readFile(canonical)),use.model.binaryCompression)),Buffer.alloc(288));}
 }finally{await rm(root,{recursive:true,force:true});}
});

test('Pages shares generated bytes, loads the alias, fingerprints actual bytes and rejects tampering offline',async()=>{
 const root=await mkdtemp(join(tmpdir(),'geometry-stage-')),source=join(root,'web'),published=join(root,'public'),assets=join(published,'platform/assets'),originals=new Map();
 const put=async(name,body)=>{const file=join(source,name);await mkdir(dirname(file),{recursive:true});await writeFile(file,body);originals.set(name,Buffer.from(body));};
 const metadata=new Map(),photo=Buffer.from('unmodified official reference photo\n'.repeat(32)),ids=['a','b','c','different','catalog-download','literal-download','declared-download','m5stack-stopwatch'];
 try{
  await put('platform/catalog/products.json',JSON.stringify({items:[]}));await put('platform/catalog/firmwares.json',JSON.stringify({items:[]}));await put('platform/catalog/accessories.json',JSON.stringify({items:[{id:'direct',download:'./assets/catalog-download/geometry.bin.pages.gz'}]}));await put('wasm/fw/public/public.bin','public');
  await put('index.html','<a href="platform/assets/literal-download/geometry.bin.pages.gz">Geometry download</a>');
  for(const id of ids){
   const data=Buffer.from(vertices.buffer.slice(0));if(id==='different')data.writeFloatLE(-2,0);
   const value={unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'case',role:'shell',byteOffset:0,vertexCount:3}],referencePhotos:[{file:'photo.png',sourceId:'official-'+id,view:'front',rights:'manufacturer retained'}],provenance:{source:id,transform:[-0,1,2],nested:[{zero:-0,text:'__model_negative_zero__',label:'原始模型'}]},artifacts:{'geometry.bin':hash(data),'photo.png':hash(photo)}};
   if(id==='declared-download')value.downloads=[{file:'geometry.bin.pages.gz?download=1'}];
   metadata.set(id,value);await put(`platform/assets/${id}/model.json`,modelJson(value));await put(`platform/assets/${id}/geometry.bin`,data);await put(`platform/assets/${id}/photo.png`,photo);await put(`platform/assets/${id}/RIGHTS.txt`,'manufacturer retained');
  }
  const receipt=JSON.parse(execFileSync(process.execPath,[stage.pathname,source,published],{encoding:'utf8'}));assert.equal(receipt.geometryTransport.canonicalFiles,1);assert.equal(receipt.geometryTransport.removedFiles,3);assert.equal(receipt.geometryTransport.groups[0].uses.length,3);assert.equal(receipt.compactedModels.models,ids.length);assert.ok(receipt.compactedModels.savedBytes>0);
  const models=new Map();for(const id of ids)models.set(id,JSON.parse(await readFile(join(assets,id,'model.json'))));
  const model=models.get('a'),canonical=geometryAssetUrl(model,pathToFileURL(join(assets,'a/model.json'))),canonicalBytes=await readFile(canonical);
  for(const id of ['a','b','c']){
   assert.equal(models.get(id).binary,model.binary);assert.equal(models.get(id).artifacts['geometry.bin'],metadata.get(id).artifacts['geometry.bin']);assert.ok(Object.is(models.get(id).provenance.nested[0].zero,-0));
   assert.deepEqual(Buffer.from(await readModelBinary(new Response(canonicalBytes),models.get(id).binaryCompression)),Buffer.from(vertices.buffer));await assert.rejects(access(join(assets,id,'geometry.bin.pages.gz')),{code:'ENOENT'});
  }
  for(const id of ['different','catalog-download','literal-download','declared-download']){assert.equal(models.get(id).binary,'geometry.bin.pages.gz');await access(join(assets,id,'geometry.bin.pages.gz'));}
  assert.equal(models.get('m5stack-stopwatch').binary,'geometry.bin');assert.deepEqual(await readFile(join(assets,'m5stack-stopwatch/geometry.bin')),Buffer.from(vertices.buffer));
  for(const [name,bytes]of originals)assert.equal(hash(await readFile(join(source,name))),hash(bytes),'All source input bytes remain immutable');
  const checked=JSON.parse(execFileSync(process.execPath,[checker.pathname,source,published],{encoding:'utf8'}));assert.equal(checked.models,ids.length);assert.equal(checked.references,ids.length);assert.equal(checked.transportChanges.sharedGeometryAliases,3);assert.equal(checked.allDecodedGeometryBytesIdentical,true);assert.equal(checked.allReferencePhotoBytesIdentical,true);assert.equal(checked.metadataAndProvenancePreserved,true);
  const fingerprints=new Map();for(const id of ['a','b','c']){const url=pathToFileURL(join(assets,id,'model.json'));const value=await fingerprintAsset(url,{read,hashBytes:hash});fingerprints.set(id,value);assert.equal(value.files.find(file=>file.file===model.binary).sha256,hash(canonicalBytes));assert.equal(value.files.find(file=>file.file==='model.json').sha256,hash(await readFile(url)));}
  const nativeFetch=globalThis.fetch;let loaded;
  try{
   const requested=[];globalThis.fetch=async url=>{const target=new URL(url);requested.push(target);return new Response(target.pathname.endsWith('model.json')?modelJson(model,{compact:true}):canonicalBytes);};
   loaded=createManufacturerModel({id:'a',model:{url:'./assets/a/model.json'}},null);await loaded.ready;assert.equal(requested.length,2);assert.equal(requested[1].pathname.split('/platform/assets/')[1],canonical.pathname.split('/platform/assets/')[1]);assert.equal(requested[1].searchParams.get('sha256'),hash(canonicalBytes));
   const values=loaded.parts.case.geometry.getAttribute('position').data.array;assert.deepEqual(Buffer.from(values.buffer),Buffer.from(vertices.buffer));
   const badTexture=structuredClone(model);badTexture.parts[0].texture={file:model.binary,projection:'xy',boundsMm:[-2,-2,2,2],side:'front'};globalThis.fetch=async url=>new Response(new URL(url).pathname.endsWith('model.json')?JSON.stringify(badTexture):canonicalBytes);const rejected=createManufacturerModel({id:'a',model:{url:'./assets/a/model.json'}},null);try{await assert.rejects(rejected.ready,/Invalid local model asset/);}finally{rejected.dispose();}
  }finally{loaded?.dispose();globalThis.fetch=nativeFetch;}
  const renderer=await fingerprintRenderer(new URL('../web/platform/',import.meta.url),{read,hashBytes:hash});assert.ok(renderer.files.some(file=>file.file==='geometry-transport.js'),'The renderer fingerprint includes the geometry URL validator');
  const bad=expected=>assert.throws(()=>execFileSync(process.execPath,['--max-old-space-size=128',checker.pathname,source,published],{stdio:'pipe',timeout:10000,maxBuffer:32768}),error=>{assert.equal(error.signal,null);assert.equal(error.status,1);const diagnostic=String(error.stderr);assert.ok(Buffer.byteLength(diagnostic)<8192);if(expected)assert.match(diagnostic,expected);return true;});
  for(const changed of [Buffer.from('different length'),Buffer.from(canonicalBytes)]){
   if(changed.length===canonicalBytes.length)changed[changed.length-1]^=1;await writeFile(canonical,changed);bad(/canonical geometry hash/);
   for(const id of ['a','b','c'])assert.notEqual((await fingerprintAsset(pathToFileURL(join(assets,id,'model.json')),{read,hashBytes:hash})).sha256,fingerprints.get(id).sha256,'Mutating the canonical file invalidates every affected fingerprint');await writeFile(canonical,canonicalBytes);
  }
  const descriptorPath=join(assets,'a/model.json'),descriptor=await readFile(descriptorPath);
  for(const patch of [{binary:'../escape.bin'},{binary:model.binary+'?redirect=1'},{artifacts:{...model.artifacts,[model.binary]:'0'.repeat(64)}},{binaryCompression:'gzip'===model.binaryCompression?'gzip-xor-shuffle-24':'gzip'}]){await writeFile(descriptorPath,modelJson({...model,...patch},{compact:true}));bad();await writeFile(descriptorPath,descriptor);}
  await unlink(canonical);await symlink(join(source,'platform/assets/a/geometry.bin'),canonical);bad(/symlinks/);await unlink(canonical);await writeFile(canonical,canonicalBytes);
  const linked=join(root,'hardlinked-geometry');await writeFile(linked,canonicalBytes);await unlink(canonical);await link(linked,canonical);bad(/hardlinks/);await unlink(canonical);await writeFile(canonical,canonicalBytes);
 }finally{await rm(root,{recursive:true,force:true});}
});

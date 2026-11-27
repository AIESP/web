import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,access,rm,unlink,symlink,link} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {referenceAssetPath} from './reference-photo-transport.mjs';
const stage=new URL('./stage-platform-pages.mjs',import.meta.url),checker=new URL('./check-staged-model-assets.mjs',import.meta.url),hash=bytes=>createHash('sha256').update(bytes).digest('hex');

test('Pages aliases only identical unprotected reference bytes and verifies every source reference offline',async()=>{
 const root=await mkdtemp(join(tmpdir(),'reference-photo-transport-')),source=join(root,'web'),published=join(root,'public'),assets=join(published,'platform/assets');
 const put=async(name,body)=>{const path=join(source,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,body);};
 // A few KiB also catches unbounded assertion diffs without making a regression
 // deliberately allocate tens of GiB in the hosted runner.
 const bytes=Buffer.from('identical official photo bytes\n'.repeat(256)),different=Buffer.from('same filename, different photograph\n'.repeat(2048)),originals=new Map();
 try{
  await put('platform/catalog/products.json',JSON.stringify({items:[]}));await put('platform/catalog/firmwares.json',JSON.stringify({items:[]}));await put('platform/catalog/accessories.json',JSON.stringify({items:[{id:'catalog',image:'./assets/catalog/photo.png'}]}));await put('wasm/fw/public/public.bin','public');
  await put('index.html','<img src="platform/assets/direct/photo.png">');await put('platform/review-lane-01.js',"const id='m5stack-legacy-photo';");
  for(const id of ['a','b','different','texture','direct','catalog','m5stack-legacy-photo','shared']){
   const photo={file:'photo.png',view:'original front',sourceId:'official-'+id,sourceSha256:hash(id==='different'?different:bytes),license:'retained manufacturer rights'};
   if(id==='shared')photo.sharedAssetProductId='catalog';
   const model={unit:'mm',binary:'geometry.bin',parts:id==='texture'?[{texture:{file:'photo.png'}}]:[],referencePhotos:[photo],provenance:{source:'official source',sha256:'1'.repeat(64)},artifacts:{'photo.png':photo.sourceSha256}};
   const descriptor=Buffer.from(JSON.stringify(model,null,2)+'\n');originals.set(id,descriptor);await put(`platform/assets/${id}/model.json`,descriptor);await put(`platform/assets/${id}/geometry.bin`,Buffer.alloc(288,3));await put(`platform/assets/${id}/RIGHTS.txt`,photo.license);
   if(id!=='shared')await put(`platform/assets/${id}/photo.png`,id==='different'?different:bytes);
  }
  const result=JSON.parse(execFileSync(process.execPath,[stage.pathname,source,published],{encoding:'utf8'}));
  assert.equal(result.referencePhotoTransport.omittedFiles,3);assert.equal(result.referencePhotoTransport.omittedBytes,bytes.length*3);assert.equal(result.referencePhotoTransport.aliases,3);assert.ok(result.referencePhotoTransport.omittedBytes>result.referencePhotoTransport.bytes);
  const mapPath=join(assets,'reference-photo-transport.json'),mapBytes=await readFile(mapPath),map=JSON.parse(mapBytes);assert.equal(hash(mapBytes),result.referencePhotoTransport.sha256);
  const checked=JSON.parse(execFileSync(process.execPath,[checker.pathname,source,published],{encoding:'utf8'}));assert.equal(checked.references,8);assert.equal(checked.allReferencePhotoBytesIdentical,true);assert.equal(checked.transportChanges.referencePhotoAliases,3);assert.equal(checked.transportChanges.referencePhotoMapSha256,hash(mapBytes));
  for(const [id,descriptor]of originals){assert.deepEqual(await readFile(join(source,'platform/assets',id,'model.json')),descriptor,'Source metadata is immutable');assert.equal(await readFile(join(assets,id,'RIGHTS.txt'),'utf8'),'retained manufacturer rights');}
  for(const id of ['a','b','shared'])await assert.rejects(access(join(assets,id,'photo.png')),{code:'ENOENT'});
  for(const id of ['texture','direct','catalog','m5stack-legacy-photo']){assert.deepEqual(await readFile(join(assets,id,'photo.png')),bytes);assert.equal(JSON.parse(await readFile(join(assets,id,'model.json'))).referencePhotos[0].file,'photo.png');}
  assert.deepEqual(await readFile(join(assets,'different/photo.png')),different,'Same filenames cannot merge different image bytes');
  const bad=expected=>assert.throws(()=>execFileSync(process.execPath,['--max-old-space-size=128',checker.pathname,source,published],{stdio:'pipe',timeout:10000,maxBuffer:32768}),error=>{
   assert.equal(error.signal,null,'Validation must reject normally, without a timeout or killed child');assert.equal(error.status,1);
   const diagnostic=String(error.stderr);assert.ok(Buffer.byteLength(diagnostic)<8192,'Validation errors must not dump source bytes');if(expected)assert.match(diagnostic,expected);return true;
  });
  const alias=map.references[0],modelPath=join(assets,alias.model),descriptor=await readFile(modelPath),model=JSON.parse(descriptor),canonical=referenceAssetPath(assets,dirname(modelPath),alias.publishedFile),canonicalBytes=await readFile(canonical);
  await writeFile(canonical,'tampered image');bad(/exact reference bytes.*expected \d+ bytes sha256=/);await writeFile(canonical,canonicalBytes);
  const changed=Buffer.from(canonicalBytes);changed[0]^=1;await writeFile(canonical,changed);bad(/exact reference bytes.*expected \d+ bytes sha256=/);await writeFile(canonical,canonicalBytes);
  model.referencePhotos[0].sourceId='forged source';await writeFile(modelPath,JSON.stringify(model));bad();await writeFile(modelPath,descriptor);
  const escaped=structuredClone(map);escaped.references[0].publishedFile='../../../escaped.png';await writeFile(mapPath,JSON.stringify(escaped));bad();await writeFile(mapPath,mapBytes);
  const forged=structuredClone(map);forged.references[0].sha256='0'.repeat(64);const forgedBytes=Buffer.from(JSON.stringify(forged));await writeFile(mapPath,forgedBytes);
  const saved=new Map();for(const entry of map.references){const file=join(assets,entry.model),raw=await readFile(file),value=JSON.parse(raw);saved.set(file,raw);value.referencePhotoTransport.sha256=hash(forgedBytes);await writeFile(file,JSON.stringify(value));}bad();for(const [file,raw]of saved)await writeFile(file,raw);await writeFile(mapPath,mapBytes);
  await unlink(canonical);await symlink(join(source,'platform/assets/catalog/photo.png'),canonical);bad();await unlink(canonical);await writeFile(canonical,canonicalBytes);
  const other=join(root,'hardlinked-photo.png');await writeFile(other,canonicalBytes);await unlink(canonical);await link(other,canonical);bad();await unlink(canonical);await writeFile(canonical,canonicalBytes);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('reference paths reject external, encoded and escaping targets while allowing local sibling folders',()=>{
 const root=join(tmpdir(),'reference-asset-root'),base=join(root,'model');
 for(const name of ['https://example.org/photo.png','//example.org/photo.png','../../outside.png','%2e%2e/photo.png','..\\outside.png','photo.png?redirect=1'])assert.throws(()=>referenceAssetPath(root,base,name));
 assert.equal(referenceAssetPath(root,base,'../canonical/photo.png'),join(root,'canonical/photo.png'));
});

#!/usr/bin/env node
// Compare actual source and published model dependencies after transport packing.
import assert from 'node:assert/strict';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve,join,relative,dirname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {readModelBinary} from '../web/platform/model-binary.js';
import {geometryAssetUrl} from '../web/platform/geometry-transport.js';
import {assetFiles} from '../web/platform/adaptation-score.js';
import {readReferencePhotoTransport,readReferenceAsset,readOriginalReference,referenceTransportDescriptor,referenceAssetPath} from './reference-photo-transport.mjs';
import {readIntermediate,verifiedPublicationDistribution} from './brand-asset-publication.mjs';
const argv=process.argv.slice(2),option=name=>{const i=argv.indexOf(name);return i<0?null:argv[i+1];},positional=argv.filter((v,i)=>v!=='--allow-intermediate'&&v!=='--brand-index'&&argv[i-1]!=='--brand-index');
const [sourceArg,publishedArg,outputArg]=positional;
if(!sourceArg||!publishedArg)throw Error('Usage: node tools/check-staged-model-assets.mjs <source-web> <published-web> [receipt.json]');
const source=resolve(sourceArg,'platform/assets'),published=resolve(publishedArg,'platform/assets');
if(await readIntermediate(resolve(publishedArg))&&!argv.includes('--allow-intermediate'))throw Error('NOT_DEPLOYABLE intermediate requires explicit --allow-intermediate for checking only');
const distribution=option('--brand-index')?(await verifiedPublicationDistribution(resolve(publishedArg,'platform'),option('--brand-index'))).loader:null;
const remoteAsset=async(base,model,name,kind)=>distribution?.mapped(name===model.binary?geometryAssetUrl(model,pathToFileURL(base)):new URL(name,pathToFileURL(base)),kind,model.artifacts?.[name]);
const walk=async function*(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())yield*walk(path);else if(entry.isFile())yield path;}};
const hash=data=>createHash('sha256').update(data).digest('hex'),rows=[];
// Large Buffer assertion diffs can allocate far more memory than the inputs.
// Keep the exact comparison while reporting only bounded content receipts.
const assertBytes=(actual,expected,message)=>{
  const a=Buffer.isBuffer(actual)?actual:Buffer.from(actual),b=Buffer.isBuffer(expected)?expected:Buffer.from(expected);
  if(!a.equals(b))assert.fail(`${message}; expected ${b.length} bytes sha256=${hash(b)}; received ${a.length} bytes sha256=${hash(a)}`);
};
const transport=await readReferencePhotoTransport(published),usedAliases=new Set();
let textures=0,references=0,geometryTransports=0,geometryAliases=0;
for await(const file of walk(source)){
  if(!file.endsWith('/model.json'))continue;
  const path=relative(source,file).split(sep).join('/'),target=referenceAssetPath(published,published,path),original=JSON.parse(await readFile(file,'utf8')),staged=JSON.parse(await readReferenceAsset(published,published,path,{published:true}));
  assert.ok(!Object.hasOwn(original,'referencePhotoTransport'),path+' source descriptor must not contain publication metadata');
  const {binary:_oldBinary,binaryCompression:_oldCompression,artifacts:oldArtifacts,...oldRest}=original;
  const {binary:_newBinary,binaryCompression:_newCompression,artifacts:newArtifacts,referencePhotoTransport:descriptor,...stagedRest}=staged;
  const newRest=structuredClone(stagedRest),mapped=[...(transport?.aliases.values()||[])].filter(entry=>entry.model===path);
  if(mapped.length)assert.deepEqual(descriptor,referenceTransportDescriptor(path,transport.sha256),path+' reference transport map binding');
  else assert.equal(descriptor,undefined,path+' unneeded reference transport descriptor');
  for(const [name,digest]of Object.entries(oldArtifacts||{}))assert.equal(newArtifacts?.[name],digest,path+' original source digest');
  assetFiles(original);assetFiles(staged);
  const read=async(root,base,model,isPublished)=>{
    geometryAssetUrl(model,pathToFileURL(base));
    const remote=isPublished?await remoteAsset(base,model,model.binary,'geometry'):null,bytes=remote?remote.bytes:await readReferenceAsset(root,dirname(base),model.binary,{published:isPublished});
    if(isPublished&&model.binary.startsWith('../_pages-geometry/')){assert.equal(remote?remote.entry.source.sha256:hash(bytes),model.artifacts[model.binary],path+' canonical geometry hash');geometryAliases++;}
    return remote?remote.binary:readModelBinary(new Response(bytes),model.binaryCompression);
  };
  const a=Buffer.from(await read(source,file,original,false)),b=Buffer.from(await read(published,target,staged,true));
  assertBytes(b,a,path+' decoded vertex bytes');
  if(original.binary!==staged.binary||original.binaryCompression!==staged.binaryCompression)geometryTransports++;
  const declared=[...[...(original.parts||[]),...(original.derivedParts||[]),...(original.derivedSurfaces||[])].map(part=>typeof part.texture==='string'?part.texture:part.texture?.file),...(original.textures||[]).map(texture=>texture.file)].filter(Boolean);
  for(const name of new Set(declared)){const remote=await remoteAsset(target,staged,name,'texture');assertBytes(remote?remote.bytes:await readReferenceAsset(published,dirname(target),name,{published:true}),await readReferenceAsset(source,dirname(file),name),path+' texture '+name);textures++;}
  for(const [index,photo]of (original.referencePhotos||[]).entries())if(photo?.file){
    const bytes=await readOriginalReference(source,file,photo),key=path+'\0'+index,alias=transport?.aliases.get(key),publishedPhoto=staged.referencePhotos?.[index];
    if(alias){
      assert.equal(alias.sourceFile,photo.file,path+' source reference filename');assert.equal(alias.bytes,bytes.length,path+' reference byte receipt');assert.equal(alias.sha256,hash(bytes),path+' reference hash receipt');
      assert.equal(publishedPhoto?.file,alias.publishedFile,path+' reference alias');usedAliases.add(key);
      newRest.referencePhotos[index].file=photo.file;
    }else assert.equal(publishedPhoto?.file,photo.file,path+' unmapped reference path');
    assertBytes(await readReferenceAsset(published,dirname(target),publishedPhoto.file,{published:true}),bytes,path+' exact reference bytes '+photo.file);references++;
  }
  assert.deepEqual(newRest,oldRest,path+' model geometry, transforms and all nontransport provenance');
  const remote=await remoteAsset(target,staged,staged.binary,'geometry'),packed=remote?null:await readReferenceAsset(published,dirname(target),staged.binary,{published:true});
  if(newArtifacts?.[staged.binary])assert.equal(remote?remote.entry.source.sha256:hash(packed),newArtifacts[staged.binary],path+' published geometry hash');
  rows.push({path,expandedSha256:hash(a),sourceMetadataSha256:hash(await readFile(file)),publishedMetadataSha256:hash(await readFile(target))});
}
assert.equal(usedAliases.size,transport?.aliases.size||0,'Every reference transport alias must match an actual source reference');
rows.sort((a,b)=>a.path.localeCompare(b.path));
const result={models:rows.length,remoteTransports:distribution?.getTransfers()||[],textures,references,allDecodedGeometryBytesIdentical:true,allReferencePhotoBytesIdentical:true,metadataAndProvenancePreserved:true,transportChanges:{geometryModels:geometryTransports,sharedGeometryAliases:geometryAliases,referencePhotoAliases:usedAliases.size,referencePhotoMapSha256:transport?.sha256||null},metadataComparison:'All original fields are equal after validating only declared geometry transport and reference-photo file aliases plus their explicit map binding.',sourceAndPublishedManifestSha256:hash(JSON.stringify(rows)),source:sourceArg,published:publishedArg};
if(outputArg)await writeFile(outputArg,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));

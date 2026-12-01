// Pages-only aliases for byte-identical reference photographs. Source models stay untouched.
import assert from 'node:assert/strict';
import {readFile,writeFile,unlink,lstat} from 'node:fs/promises';
import {resolve,relative,dirname,sep,extname} from 'node:path';
import {createHash} from 'node:crypto';

export const REFERENCE_PHOTO_TRANSPORT='reference-photo-transport.json';
const format='pages-reference-photo-transport',hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const portable=path=>path.split(sep).join('/');
const images=new Set(['.png','.jpg','.jpeg','.webp','.gif','.avif','.svg']);
export function modelJson(model,{compact=false}={}){
  const text=JSON.stringify(model);let marker='__model_negative_zero__';while(text.includes(marker))marker+='0';
  return JSON.stringify(model,(_key,value)=>Object.is(value,-0)?marker:value,compact?undefined:2).replaceAll(JSON.stringify(marker),'-0')+'\n';
}
export function referenceAssetPath(root,base,name){
  if(typeof name!=='string'||!name||name.includes('\\')||/[\x00-\x1f%?#:]/.test(name)||name.startsWith('/'))throw Error('Invalid local reference asset path');
  const path=resolve(base,name);
  if(!path.startsWith(resolve(root)+sep))throw Error('Reference asset must stay inside platform/assets');
  return path;
}
export async function readReferenceAsset(root,base,name,{published=false}={}){
  const path=referenceAssetPath(root,base,name);let current=resolve(root);
  for(const part of ['',...relative(current,path).split(sep)]){
    if(part)current=resolve(current,part);
    const info=await lstat(current);
    if(info.isSymbolicLink())throw Error('Reference transport cannot use symlinks');
    if(current===path&&(!info.isFile()||published&&info.nlink!==1))throw Error('Published reference must be a regular file without hardlinks');
  }
  return readFile(path);
}
export async function readOriginalReference(root,model,photo){
  try{return await readReferenceAsset(root,dirname(model),photo.file);}
  catch(error){
    if(error.code!=='ENOENT'||!/^[a-z0-9][a-z0-9-]*$/.test(photo.sharedAssetProductId||''))throw error;
    const bytes=await readReferenceAsset(root,resolve(root,photo.sharedAssetProductId),photo.file);
    assert.equal(hash(bytes),photo.sourceSha256,'Shared source reference SHA-256');return bytes;
  }
}
export function referenceTransportDescriptor(modelPath,mapSha256){
  return {format,schemaVersion:1,file:portable(relative(dirname(modelPath),REFERENCE_PHOTO_TRANSPORT)),sha256:mapSha256};
}

export async function deduplicateReferencePhotos({sourceAssetsRoot,publishedAssetsRoot,models,protectedFiles=new Set()}){
  // A source descriptor or receipt from a previous publication must not be silently repacked.
  try{await lstat(resolve(sourceAssetsRoot,REFERENCE_PHOTO_TRANSPORT));throw Error('Source contains a published reference transport map');}catch(error){if(error.code!=='ENOENT')throw error;}
  const photos=new Map(),groups=new Map();
  for(const {path,model}of models){
    if(Object.hasOwn(model,'referencePhotoTransport'))throw Error('Source model contains published reference transport metadata');
    const modelPath=portable(relative(sourceAssetsRoot,path));
    for(const [index,photo]of (model.referencePhotos||[]).entries()){
      if(!photo?.file||!images.has(extname(photo.file).toLowerCase()))continue;
      const file=referenceAssetPath(publishedAssetsRoot,dirname(resolve(publishedAssetsRoot,modelPath)),photo.file),name=portable(relative(publishedAssetsRoot,file));
      let record=photos.get(name);
      if(!record){
        const bytes=await readReferenceAsset(publishedAssetsRoot,dirname(file),file.split(sep).at(-1),{published:true});
        record={name,sha256:hash(bytes),bytes:bytes.length,uses:[]};photos.set(name,record);
        const group=groups.get(record.sha256)||[];group.push(record);groups.set(record.sha256,group);
      }
      record.uses.push({model,modelPath,index,sourceFile:photo.file});
    }
  }
  const aliases=[],removed=[],changed=new Map();let omittedBytes=0;
  for(const group of groups.values()){
    if(group.length<2)continue;
    group.sort((a,b)=>a.name.localeCompare(b.name,'en'));
    const canonical=group.find(item=>protectedFiles.has(item.name))||group[0];
    const canonicalBytes=await readReferenceAsset(publishedAssetsRoot,publishedAssetsRoot,canonical.name,{published:true});
    for(const record of group){
      if(record===canonical||protectedFiles.has(record.name))continue;
      const bytes=await readReferenceAsset(publishedAssetsRoot,publishedAssetsRoot,record.name,{published:true});
      assert.deepEqual(bytes,canonicalBytes,'Reference photographs must have identical bytes');
      for(const {model,modelPath,index,sourceFile}of record.uses){
        const publishedFile=portable(relative(dirname(resolve(publishedAssetsRoot,modelPath)),resolve(publishedAssetsRoot,canonical.name)));
        referenceAssetPath(publishedAssetsRoot,dirname(resolve(publishedAssetsRoot,modelPath)),publishedFile);
        aliases.push({model:modelPath,referenceIndex:index,sourceFile,publishedFile,sha256:record.sha256,bytes:record.bytes});
        model.referencePhotos[index].file=publishedFile;changed.set(modelPath,model);
      }
      removed.push(record.name);omittedBytes+=record.bytes;
    }
  }
  if(!aliases.length)return null;
  aliases.sort((a,b)=>a.model.localeCompare(b.model,'en')||a.referenceIndex-b.referenceIndex);
  const map={format,schemaVersion:1,references:aliases},mapBytes=Buffer.from(JSON.stringify(map,null,2)+'\n'),sha256=hash(mapBytes);
  await writeFile(resolve(publishedAssetsRoot,REFERENCE_PHOTO_TRANSPORT),mapBytes);
  for(const [path,model]of changed){model.referencePhotoTransport=referenceTransportDescriptor(path,sha256);await writeFile(resolve(publishedAssetsRoot,path),modelJson(model));}
  for(const name of removed)await unlink(referenceAssetPath(publishedAssetsRoot,publishedAssetsRoot,name));
  return {file:'platform/assets/'+REFERENCE_PHOTO_TRANSPORT,sha256,bytes:mapBytes.length,aliases:aliases.length,models:changed.size,omittedFiles:removed.length,omittedBytes};
}

export async function readReferencePhotoTransport(root){
  let bytes;
  try{bytes=await readReferenceAsset(root,root,REFERENCE_PHOTO_TRANSPORT,{published:true});}catch(error){if(error.code==='ENOENT')return null;throw error;}
  const map=JSON.parse(bytes),aliases=new Map();
  assert.deepEqual(Object.keys(map).sort(),['format','references','schemaVersion']);
  assert.equal(map.format,format);assert.equal(map.schemaVersion,1);assert.ok(Array.isArray(map.references)&&map.references.length>0,'Reference transport map must declare aliases');
  for(const entry of map.references){
    assert.deepEqual(Object.keys(entry).sort(),['bytes','model','publishedFile','referenceIndex','sha256','sourceFile']);
    assert.ok(typeof entry.model==='string'&&entry.model.endsWith('/model.json')&&!entry.model.split('/').some(part=>!part||part==='.'||part==='..'),'Invalid reference transport model');
    const model=referenceAssetPath(root,root,entry.model);
    referenceAssetPath(root,dirname(model),entry.sourceFile);referenceAssetPath(root,dirname(model),entry.publishedFile);
    assert.ok(Number.isSafeInteger(entry.referenceIndex)&&entry.referenceIndex>=0&&Number.isSafeInteger(entry.bytes)&&entry.bytes>=0&&/^[a-f0-9]{64}$/.test(entry.sha256),'Invalid reference transport receipt');
    assert.notEqual(entry.sourceFile,entry.publishedFile,'An alias must change the reference path');
    const key=entry.model+'\0'+entry.referenceIndex;assert.ok(!aliases.has(key),'Duplicate reference transport alias');aliases.set(key,entry);
  }
  return {aliases,sha256:hash(bytes),bytes:bytes.length};
}

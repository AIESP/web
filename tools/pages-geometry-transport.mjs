// Share generated transport bytes only; manufacturer inputs are never rewritten.
import {readFile,writeFile,mkdir,unlink,lstat} from 'node:fs/promises';
import {resolve,dirname,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {geometryAssetUrl} from '../web/platform/geometry-transport.js';
import {pathToFileURL} from 'node:url';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),portable=path=>path.split(sep).join('/');
export async function deduplicateGeneratedGeometry({destination,records,uses,protectedFiles=new Set()}){
  const groups=new Map(),shared=[];let removedBytes=0,canonicalBytes=0,removedFiles=0;
  for(const record of records){
    if(protectedFiles.has(record.publishedPath))continue;
    const key=record.compression+'\0'+record.publishedSha256,group=groups.get(key)||[];group.push(record);groups.set(key,group);
  }
  for(const group of groups.values()){
    if(group.length<2)continue;
    group.sort((a,b)=>a.publishedPath.localeCompare(b.publishedPath,'en'));
    const first=group[0],canonicalPath=`platform/assets/_pages-geometry/${first.compression}/${first.publishedSha256}.pages.gz`,canonical=resolve(destination,canonicalPath);
    const bytes=await readFile(resolve(destination,first.publishedPath));
    if(hash(bytes)!==first.publishedSha256||bytes.length!==first.publishedBytes)throw Error('Generated geometry receipt mismatch');
    for(const record of group){
      const path=resolve(destination,record.publishedPath),info=await lstat(path),copy=await readFile(path);
      if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1||!copy.equals(bytes)||copy.length!==record.publishedBytes||record.compression!==first.compression)throw Error('Shared generated geometry must have identical regular-file bytes and compression');
    }
    // Refuse an accidental collision with source assets or a previous transport.
    try{await lstat(canonical);throw Error('Reserved geometry transport target already exists');}catch(error){if(error.code!=='ENOENT')throw error;}
    await mkdir(dirname(canonical),{recursive:true});await writeFile(canonical,bytes);
    const modelUses=[];
    for(const use of uses.filter(use=>group.includes(use.record))){
      const publishedModel=resolve(destination,use.modelPath),name=portable(relative(dirname(publishedModel),canonical));
      const updated={...use.model,binary:name,artifacts:{...use.model.artifacts,[name]:first.publishedSha256}};
      geometryAssetUrl(updated,pathToFileURL(publishedModel));
      use.model.binary=name;use.model.artifacts=updated.artifacts;
      modelUses.push({model:use.modelPath,sourcePath:use.record.path,generatedPath:use.record.publishedPath,sourceBinary:use.sourceBinary});
    }
    if(!modelUses.length)throw Error('Generated geometry group has no model uses');
    for(const record of group){await unlink(resolve(destination,record.publishedPath));removedBytes+=record.publishedBytes;removedFiles++;record.canonicalPath=canonicalPath;}
    canonicalBytes+=bytes.length;
    shared.push({canonicalPath,compression:first.compression,publishedBytes:bytes.length,publishedSha256:first.publishedSha256,expandedBytes:first.expandedBytes,expandedSha256:first.expandedSha256,generatedPaths:group.map(record=>record.publishedPath),uses:modelUses});
  }
  return {canonicalFiles:shared.length,removedFiles,removedBytes,canonicalBytes,savedBytes:removedBytes-canonicalBytes,groups:shared};
}

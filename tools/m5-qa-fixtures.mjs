// Fixed historical QA bytes; commit labels are provenance, never Git commands.
import {readFileSync,realpathSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,relative,isAbsolute} from 'node:path';

export const bundlePath='docs/platform/evidence/m5-accessory-batch38/portable-qa-fixtures.json.gz';
export const bundleSha256='cb61377270bfc8759ff6245eca732b67867d3dee2c245601931852ffd8425cb8';
const root=fileURLToPath(new URL('../',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
export function relativePath(path){
 if(typeof path!=='string'||!path||path.includes('\\')||isAbsolute(path)||path.split('/').some(p=>!p||p==='.'||p==='..'))throw new Error('Invalid QA fixture relative path');
 return path;
}
export class FixtureStore{
 constructor(directory=root){
  this.root=realpathSync(directory);
  const bytes=readFileSync(resolve(this.root,bundlePath));
  if(sha(bytes)!==bundleSha256)throw new Error('Historical QA fixture bundle SHA-256 mismatch');
  const doc=JSON.parse(gunzipSync(bytes));
  if(doc.schemaVersion!=='1'||!doc.entries||typeof doc.entries!=='object'||Array.isArray(doc.entries))throw new Error('Invalid historical QA fixture bundle');
  this.entries=doc.entries;
 }
 blob(commit,path){
  relativePath(path);
  if(typeof commit!=='string'||!/^[0-9a-f]{40}$/.test(commit))throw new Error('Invalid QA fixture provenance commit');
  const key=commit+':'+path,row=this.entries[key];
  if(!row)throw new Error('Historical QA bytes were not retained for '+key);
  if(row.commit!==commit||row.path!==path)throw new Error('Historical QA fixture identity mismatch');
  if(Object.hasOwn(row,'retainedPath')===Object.hasOwn(row,'base64'))throw new Error('Historical QA fixture requires exactly one byte source');
  let bytes;
  if(Object.hasOwn(row,'retainedPath')){
   const file=realpathSync(resolve(this.root,relativePath(row.retainedPath))),rel=relative(this.root,file);
   if(rel==='..'||rel.startsWith('../')||isAbsolute(rel))throw new Error('Historical QA fixture escapes source root');
   bytes=readFileSync(file);
  }else{
   if(typeof row.base64!=='string'||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(row.base64))throw new Error('Invalid QA fixture base64');
   bytes=Buffer.from(row.base64,'base64');
  }
  if(bytes.length!==row.bytes||sha(bytes)!==row.sha256)throw new Error('Historical QA fixture byte/SHA-256 mismatch: '+key);
  return bytes;
 }
}
let store;
export const historicalBlob=(commit,path)=>(store??=new FixtureStore()).blob(commit,path);

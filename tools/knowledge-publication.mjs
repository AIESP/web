// Ordinary JSON URLs retain every token except insignificant ASCII whitespace.
import assert from 'node:assert/strict';
import {readFile,writeFile,readdir,lstat,stat,realpath} from 'node:fs/promises';
import {resolve,join,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {modelJson} from './reference-photo-transport.mjs';
export const KNOWLEDGE_PUBLICATION_MAP='platform/knowledge-publication-map.json';
const hash=b=>createHash('sha256').update(b).digest('hex'),missing=e=>e.code==='ENOENT',safeFile=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]*\.json$/.test(x),readJson=async p=>JSON.parse(await readFile(p,'utf8'));
export function compactJsonWhitespace(raw){
  const input=Buffer.from(raw),text=input.toString('utf8');assert.ok(Buffer.from(text).equals(input),'Generated JSON must be valid UTF-8');const original=JSON.parse(text);let quoted=false,escaped=false,out='';
  for(const c of text){if(quoted){out+=c;if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;}else if(c==='"'){quoted=true;out+=c;}else if(c!==' '&&c!=='\n'&&c!=='\r'&&c!=='\t')out+=c;}
  assert.deepStrictEqual(JSON.parse(out),original,'JSON values changed');const result=Buffer.from(out);assert.ok(result.length<=input.length);return result;
}
async function inventory(source){
  const root=join(source,'platform/knowledge');let bytes;try{bytes=await readFile(join(root,'index.json'));}catch(e){if(missing(e))return null;throw e;}
  const index=JSON.parse(bytes);if(!Array.isArray(index.entries))throw Error('Knowledge index needs entries');const files=['index.json'];
  for(const row of index.entries){if(typeof row.url!=='string'||!row.url.startsWith('./')||!safeFile(row.url.slice(2))||row.url==='./index.json')throw Error('Unsafe generated knowledge URL');files.push(row.url.slice(2));}
  if(new Set(files).size!==files.length)throw Error('Duplicate generated knowledge URL');return files.sort();
}
async function assertAbsent(p,message){try{await lstat(p);}catch(e){if(missing(e))return;throw e;}throw Error(message);}
async function safeDestination(source,destination){
  const a=await realpath(source),b=await realpath(destination),rel=relative(a,b);if(!rel||!rel.startsWith('..'+sep)&&rel!=='..')throw Error('Knowledge publication destination must be outside source');
  for(const path of [destination,join(destination,'platform'),join(destination,'platform/knowledge')]){const s=await lstat(path);if(s.isSymbolicLink()||!s.isDirectory())throw Error('Knowledge publication requires ordinary destination directories');}
}
async function regularTarget(source,destination,file){
  const target=join(destination,'platform/knowledge',file),s=await lstat(target),original=await stat(join(source,'platform/knowledge',file));if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.dev===original.dev&&s.ino===original.ino)throw Error('Knowledge publication must not write symlinks or shared source inodes');return target;
}
export async function compactPublishedKnowledge({source,destination}){
  source=resolve(source);destination=resolve(destination);const files=await inventory(source);if(!files)return {applied:false,files:0,savedBytes:0,netSavedBytes:0};
  await safeDestination(source,destination);await assertAbsent(join(source,KNOWLEDGE_PUBLICATION_MAP),'Reserved knowledge publication map exists in source');await assertAbsent(join(destination,KNOWLEDGE_PUBLICATION_MAP),'Reserved knowledge publication map already exists');const rows=[],outputs=[];
  for(const file of files){const original=await readFile(join(source,'platform/knowledge',file)),target=await regularTarget(source,destination,file),staged=await readFile(target);if(!staged.equals(original))throw Error('Knowledge was modified before publication compaction: '+file);const compact=compactJsonWhitespace(original);rows.push({file,originalBytes:original.length,originalSha256:hash(original),publishedBytes:compact.length,publishedSha256:hash(compact)});outputs.push({target,bytes:compact});}
  const map={schemaVersion:1,transform:'json-whitespace-v1',baseUrl:'platform/knowledge/',entries:rows},mapBytes=Buffer.from(JSON.stringify(map)+'\n'),originalBytes=rows.reduce((n,r)=>n+r.originalBytes,0),publishedBytes=rows.reduce((n,r)=>n+r.publishedBytes,0),savedBytes=originalBytes-publishedBytes;
  if(savedBytes<=mapBytes.length)return {applied:false,reason:'provenance-map-would-not-save-bytes',files:files.length,originalBytes,publishedBytes:originalBytes,savedBytes:0,netSavedBytes:0};
  for(const row of outputs)await writeFile(row.target,row.bytes);await writeFile(join(destination,KNOWLEDGE_PUBLICATION_MAP),mapBytes);
  return {applied:true,files:files.length,originalBytes,publishedBytes,savedBytes,mapPath:KNOWLEDGE_PUBLICATION_MAP,mapBytes:mapBytes.length,mapSha256:hash(mapBytes),netSavedBytes:savedBytes-mapBytes.length};
}
const knowledgeFile=url=>{if(typeof url!=='string'||!/^\.\/knowledge\/[a-z0-9][a-z0-9-]*\.json$/.test(url))throw Error('Unsafe audit knowledge URL');return url.slice('./knowledge/'.length);};
export async function rebindPublishedKnowledgeAudit(destination){
  const map=await readJson(join(destination,KNOWLEDGE_PUBLICATION_MAP)),rows=new Map(map.entries.map(r=>[r.file,r])),path=join(destination,'platform/catalog/adaptation-audit.json');let audit;try{audit=await readJson(path);}catch(e){if(missing(e))return {subjects:0};throw e;}
  if(audit.artifactScope!=='published-tree'||!Array.isArray(audit.subjects))throw Error('Only a completed published audit can be rebound');const expected=structuredClone(audit);let subjects=0;
  for(const row of expected.subjects)if(row.knowledge?.status==='available'){const binding=rows.get(knowledgeFile(row.knowledge.url));if(!binding||row.knowledge.sha256!==binding.originalSha256)throw Error('Audit original knowledge digest mismatch: '+row.id);row.knowledge.sha256=binding.publishedSha256;subjects++;}
  const directory=await lstat(join(destination,'platform/catalog')),file=await lstat(path);if(!directory.isDirectory()||directory.isSymbolicLink()||!file.isFile()||file.isSymbolicLink()||file.nlink!==1)throw Error('Audit rebinding requires ordinary unshared files and directories');
  const bytes=Buffer.from(modelJson(expected,{compact:true}));assert.deepStrictEqual(JSON.parse(bytes),expected);await writeFile(path,bytes);return {subjects};
}
async function jsonFiles(root,prefix=''){const out=[];for(const e of await readdir(join(root,prefix),{withFileTypes:true})){const p=join(prefix,e.name);if(e.isDirectory())out.push(...await jsonFiles(root,p));else if(e.isFile()&&p.endsWith('.json'))out.push(p.split(sep).join('/'));else if(e.isSymbolicLink())throw Error('Published knowledge must not contain symlinks');}return out.sort();}
export async function checkPublishedKnowledge({source,destination}){
  source=resolve(source);destination=resolve(destination);const files=await inventory(source);if(!files){await assertAbsent(join(destination,KNOWLEDGE_PUBLICATION_MAP),'Unexpected publication map without knowledge');return {files:0,applied:false,allParsedValuesExact:true};}
  const a=await jsonFiles(join(source,'platform/knowledge')),b=await jsonFiles(join(destination,'platform/knowledge'));assert.deepStrictEqual(b,a,'Knowledge file set changed');let map=null,mapBytes;try{mapBytes=await readFile(join(destination,KNOWLEDGE_PUBLICATION_MAP));map=JSON.parse(mapBytes);}catch(e){if(!missing(e))throw e;}
  if(map){assert.equal(map.schemaVersion,1);assert.equal(map.transform,'json-whitespace-v1');assert.equal(map.baseUrl,'platform/knowledge/');assert.ok(Array.isArray(map.entries));assert.deepStrictEqual(map.entries.map(r=>r.file),files,'Map must cover every indexed record and index exactly once');}
  const mapped=new Map((map?.entries||[]).map(r=>[r.file,r]));let originalBytes=0,publishedBytes=0;
  for(const file of a){const original=await readFile(join(source,'platform/knowledge',file)),published=await readFile(join(destination,'platform/knowledge',file));assert.deepStrictEqual(JSON.parse(published),JSON.parse(original),file+' parsed values');const row=mapped.get(file);if(row){assert.equal(row.originalBytes,original.length);assert.equal(row.originalSha256,hash(original));assert.equal(row.publishedBytes,published.length);assert.equal(row.publishedSha256,hash(published));assert.ok(published.equals(compactJsonWhitespace(original)),file+' exact whitespace transform');}else assert.ok(published.equals(original),file+' untransformed bytes');originalBytes+=original.length;publishedBytes+=published.length;}
  let auditSubjects=0;try{const audit=await readJson(join(destination,'platform/catalog/adaptation-audit.json'));for(const row of audit.subjects||[])if(row.knowledge?.status==='available'){const file=knowledgeFile(row.knowledge.url),bytes=await readFile(join(destination,'platform/knowledge',file));assert.equal(row.knowledge.sha256,hash(bytes),row.id+' published knowledge digest');auditSubjects++;}}catch(e){if(!missing(e))throw e;}
  return {files:files.length,allKnowledgeJsonFiles:a.length,applied:!!map,allParsedValuesExact:true,originalBytes,publishedBytes,mapBytes:mapBytes?.length||0,netSavedBytes:originalBytes-publishedBytes-(mapBytes?.length||0),auditSubjects};
}

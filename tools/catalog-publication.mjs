// Project catalogs only; manufacturer JSON is outside this explicit whitelist.
import assert from 'node:assert/strict';
import {readFile,writeFile,lstat,stat,realpath,readdir} from 'node:fs/promises';
import {join,resolve,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {compactJsonWhitespace} from './knowledge-publication.mjs';
import {modelJson} from './reference-photo-transport.mjs';
export const CATALOG_FILES=Object.freeze(['products.json','accessories.json','accessory-connections.json','accessory-official-pinmaps.json','accessory-audit.json','accessory-progress.json','firmwares.json','firmware-watchlist.json','firmware-catalog-sync-report.json','adaptation-inventories.json','appearance-reviews.json','firmware-release-snapshot.json','adaptation-audit.json'].sort());
export const CATALOG_PUBLICATION_MAP='platform/catalog-publication-map.json';
const AUDIT='adaptation-audit.json',hash=b=>createHash('sha256').update(b).digest('hex'),missing=e=>e.code==='ENOENT',filePath=(root,file)=>join(root,'platform/catalog',file),readJson=async p=>JSON.parse(await readFile(p,'utf8'));
async function absent(path){try{await lstat(path);}catch(e){if(missing(e))return;throw e;}throw Error('Reserved catalog publication map already exists');}
async function safeRoots(source,destination){const a=await realpath(source),b=await realpath(destination),r=relative(a,b);if(!r||r!=='..'&&!r.startsWith('..'+sep))throw Error('Catalog destination must be outside source');for(const p of [destination,join(destination,'platform'),join(destination,'platform/catalog')]){const s=await lstat(p);if(s.isSymbolicLink()||!s.isDirectory())throw Error('Catalog publication requires ordinary directories');}await absent(join(source,CATALOG_PUBLICATION_MAP));await absent(join(destination,CATALOG_PUBLICATION_MAP));}
async function target(source,destination,file){const path=filePath(destination,file),a=await stat(filePath(source,file)),b=await lstat(path);if(!b.isFile()||b.isSymbolicLink()||b.nlink!==1||a.dev===b.dev&&a.ino===b.ino)throw Error('Catalog publication refuses symlinks or source-shared inodes');return path;}
const entry=(file,source,before,published,origin)=>({file,sourceBytes:source.length,sourceSha256:hash(source),beforeBytes:before.length,beforeSha256:hash(before),publishedBytes:published.length,publishedSha256:hash(published),origin});
const mapFor=entries=>({schemaVersion:1,transform:'json-whitespace-v1',baseUrl:'platform/catalog/',entries:entries.slice().sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:0)}),encodeMap=entries=>Buffer.from(JSON.stringify(mapFor(entries))+'\n');
export function assertAuditHasNoSelfHash(audit){assert.ok(Array.isArray(audit.inputs),'Published audit needs input receipts');for(const input of audit.inputs){assert.equal(typeof input.path,'string');assert.ok(!input.path.endsWith('/catalog/'+AUDIT)&&!input.path.endsWith('/catalog-publication-map.json'),'Audit must not hash itself or its publication map');}}
export async function prepareCatalogPublication({source,destination}){
 source=resolve(source);destination=resolve(destination);let exists;try{exists=await lstat(join(source,'platform/catalog'));}catch(e){if(missing(e))return {applied:false,files:0,netSavedBytes:0};throw e;}assert.ok(exists.isDirectory());await safeRoots(source,destination);
 const rows=[],writes=[];let auditSource=null;
 for(const file of CATALOG_FILES){let original;try{original=await readFile(filePath(source,file));}catch(e){if(missing(e))continue;throw e;}const path=await target(source,destination,file),copy=await readFile(path);assert.ok(copy.equals(original),'Catalog changed before compaction: '+file);if(file===AUDIT){auditSource=original;continue;}const compact=compactJsonWhitespace(original);rows.push(entry(file,original,original,compact,'source-generated-catalog'));writes.push({path,bytes:compact});}
 const projected=rows.slice();if(auditSource)projected.push({file:AUDIT,sourceBytes:auditSource.length,sourceSha256:hash(auditSource),beforeBytes:Number.MAX_SAFE_INTEGER,beforeSha256:'0'.repeat(64),publishedBytes:Number.MAX_SAFE_INTEGER,publishedSha256:'0'.repeat(64),origin:'rebuilt-published-audit'});
 const gross=rows.reduce((n,r)=>n+r.beforeBytes-r.publishedBytes,0),maxMapBytes=encodeMap(projected).length;if(gross<=maxMapBytes)return {applied:false,files:rows.length+(auditSource?1:0),netSavedBytes:0,reason:'map-overhead-would-not-save-bytes'};
 for(const w of writes)await writeFile(w.path,w.bytes);return {applied:true,source,destination,rows,auditSource,maxMapBytes};
}
export async function finishCatalogPublication(state){
 if(!state.applied)return state;const {source,destination,rows,auditSource}=state;
 if(auditSource){const path=await target(source,destination,AUDIT),before=await readFile(path),audit=JSON.parse(before);assert.equal(audit.artifactScope,'published-tree');assertAuditHasNoSelfHash(audit);assert.ok(before.equals(Buffer.from(modelJson(audit,{compact:true}))),'Audit producer serialization changed; inspect its contract');const compact=compactJsonWhitespace(before);rows.push(entry(AUDIT,auditSource,before,compact,'rebuilt-published-audit'));await writeFile(path,compact);}
 const bytes=encodeMap(rows);assert.ok(bytes.length<=state.maxMapBytes,'Catalog map exceeded its safe size projection');const gross=rows.reduce((n,r)=>n+r.beforeBytes-r.publishedBytes,0);assert.ok(gross>bytes.length);await writeFile(join(destination,CATALOG_PUBLICATION_MAP),bytes);return {applied:true,files:rows.length,savedBytes:gross,mapBytes:bytes.length,mapSha256:hash(bytes),netSavedBytes:gross-bytes.length};
}
// A previously completed private publication can exercise the same phases without
// repacking geometry. Bind only catalog input digests; every other audit value stays.
export async function compactExistingPublishedCatalogs({source,destination}){
 let originalAudit;try{originalAudit=await readFile(filePath(resolve(source),AUDIT));}catch(e){if(!missing(e))throw e;}if(originalAudit){const a=JSON.parse(originalAudit);assert.equal(a.artifactScope,'published-tree');assertAuditHasNoSelfHash(a);assert.ok(originalAudit.equals(Buffer.from(modelJson(a,{compact:true}))),'Completed audit must be the canonical producer output');}
 const state=await prepareCatalogPublication({source,destination});if(!state.applied)return state;
 if(state.auditSource){const path=filePath(state.destination,AUDIT),audit=JSON.parse(await readFile(path));assert.equal(audit.artifactScope,'published-tree');assertAuditHasNoSelfHash(audit);for(const input of audit.inputs){const row=state.rows.find(r=>input.path==='$PUBLISH_ROOT/platform/catalog/'+r.file);if(row){assert.equal(input.sha256,row.beforeSha256,'Prior audit catalog input mismatch');input.sha256=row.publishedSha256;}}await writeFile(path,modelJson(audit,{compact:true}));}
 return finishCatalogPublication(state);
}
async function catalogFiles(root){return (await readdir(join(root,'platform/catalog'),{withFileTypes:true})).filter(e=>e.isFile()&&e.name.endsWith('.json')).map(e=>e.name).sort();}
export async function checkPublishedCatalogs({source,destination}){
 source=resolve(source);destination=resolve(destination);const a=await catalogFiles(source),b=await catalogFiles(destination);assert.deepStrictEqual(b,a,'Catalog file set changed');let map=null,bytes;try{bytes=await readFile(join(destination,CATALOG_PUBLICATION_MAP));map=JSON.parse(bytes);}catch(e){if(!missing(e))throw e;}
 if(map){assert.equal(map.schemaVersion,1);assert.equal(map.transform,'json-whitespace-v1');assert.equal(map.baseUrl,'platform/catalog/');assert.deepStrictEqual(map.entries.map(r=>r.file),CATALOG_FILES.filter(f=>a.includes(f)),'Map must cover every present exact-whitelist catalog');}
 const rows=new Map((map?.entries||[]).map(r=>[r.file,r]));let checked=0,untransformed=0;
 for(const file of a){const original=await readFile(filePath(source,file)),published=await readFile(filePath(destination,file)),r=rows.get(file);if(!r){assert.ok(original.equals(published)||file===AUDIT,'Untransformed catalog bytes changed');untransformed++;continue;}assert.equal(r.sourceBytes,original.length);assert.equal(r.sourceSha256,hash(original));assert.equal(r.publishedBytes,published.length);assert.equal(r.publishedSha256,hash(published));let before;
  if(file===AUDIT){assert.equal(r.origin,'rebuilt-published-audit');const audit=JSON.parse(published);assertAuditHasNoSelfHash(audit);before=Buffer.from(modelJson(audit,{compact:true}));}else{assert.equal(r.origin,'source-generated-catalog');before=original;assert.deepStrictEqual(JSON.parse(published),JSON.parse(original),file+' catalog values');}assert.equal(r.beforeBytes,before.length);assert.equal(r.beforeSha256,hash(before));assert.ok(published.equals(compactJsonWhitespace(before)),file+' exact lexical transform');checked++;
 }
 if(a.includes(AUDIT)){const audit=await readJson(filePath(destination,AUDIT));assertAuditHasNoSelfHash(audit);for(const input of audit.inputs)if(input.path.startsWith('$PUBLISH_ROOT/platform/catalog/')){const file=input.path.slice('$PUBLISH_ROOT/platform/catalog/'.length);assert.ok(CATALOG_FILES.includes(file));assert.equal(input.sha256,hash(await readFile(filePath(destination,file))),'Final audit actual catalog body SHA');}}
 return {applied:!!map,files:checked,untransformedCatalogFiles:untransformed,ordinaryCatalogValuesExact:true,rebuiltAuditValuesExactAtWhitespaceStep:true,catalogTokenStreamsPreserved:true,auditRebuiltAndInputDigestsExact:true,auditSelfHashAbsent:true,mapBytes:bytes?.length||0};
}

// Only the rebuilt audit changes after raw assembly. Other map rows were checked
// against the original source before this step and are preserved byte for byte.
export async function rebindPublishedCatalogAudit({source,destination}){
 const path=join(destination,CATALOG_PUBLICATION_MAP);let map;try{map=JSON.parse(await readFile(path));}catch(e){if(missing(e))return {applied:false};throw e;}
 const previous=map.entries.find(r=>r.file===AUDIT);if(!previous)throw Error('Published catalog map lacks audit row');const original=await readFile(filePath(source,AUDIT)),before=await readFile(filePath(destination,AUDIT)),audit=JSON.parse(before);assert.equal(audit.artifactScope,'published-tree');assertAuditHasNoSelfHash(audit);assert.ok(before.equals(Buffer.from(modelJson(audit,{compact:true}))),'Audit producer serialization changed');const compact=compactJsonWhitespace(before);map.entries=map.entries.map(r=>r.file===AUDIT?entry(AUDIT,original,before,compact,'rebuilt-published-audit'):r);await writeFile(filePath(destination,AUDIT),compact);const body=encodeMap(map.entries);await writeFile(path,body);return{applied:true,mapBytes:body.length,mapSha256:hash(body)};
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {mkdtemp,mkdir,readFile,writeFile,cp,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import * as tool from './brand-assets.mjs';
import {packModelGeometry} from './model-geometry-pack.mjs';
import {modelJson} from './reference-photo-transport.mjs';
import {readModelBinary} from '../web/platform/model-binary.js';

const hash=b=>createHash('sha256').update(b).digest('hex'),receipt=b=>({sha256:hash(b),bytes:b.length});
const raw=Buffer.from(new Float32Array([-1,-1,-0,0,0,1,1,-1,0,0,0,1,0,1,0,0,0,1]).buffer);
const native=delta=>{const b=Buffer.from(raw);b.writeFloatLE(delta,0);return b;};
const git=(root,args)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-C',root,...args],{stdio:['ignore','pipe','pipe'],env:{...process.env,GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1',GIT_AUTHOR_DATE:'2026-12-03T00:00:00Z',GIT_COMMITTER_DATE:'2026-12-03T00:00:00Z'}});
const commit=(root,message)=>{git(root,['add','.']);git(root,['-c','user.name=Fixture','-c','user.email=fixture','commit','-qm',message]);return git(root,['rev-parse','HEAD']).toString().trim();};
async function put(path,body){await mkdir(dirname(path),{recursive:true});await writeFile(path,body);}
async function fixture(callback,variant='normal'){
 const base=process.env.BRAND_ASSET_TEST_ROOT||tmpdir();await mkdir(base,{recursive:true});const root=await mkdtemp(join(base,'history-'+variant+'-'));
 try{
  const core=join(root,'core'),brand=join(core,'materials/m5stack'),web=join(root,'web'),ids=['fixture-a','fixture-c','fixture-d','fixture-e'];await mkdir(brand,{recursive:true});git(brand,['init','-q']);
  const extra=native(3),unused=native(7),packed=packModelGeometry(raw),other=packModelGeometry(extra),sentinel=packModelGeometry(unused),wirePath=p=>`distribution/v1/geometry/${p.compression}/${hash(p.data)}.bin.gz`,sharedPath=wirePath(packed),sentinelPath=wirePath(sentinel),records=[];
  for(const id of ids){const b=id==='fixture-e'?extra:raw,path='objects/'+hash(b)+'.bin',m={unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'pcb',byteOffset:0,vertexCount:3}],artifacts:{'geometry.bin':hash(b)}},mb=Buffer.from(modelJson(m));
   records.push({path:`web/platform/assets/${id}/model.json`,...receipt(mb),storage:{module:'m5stack-runtime',path:`models/${id}/model.json`}},{path:`web/platform/assets/${id}/geometry.bin`,...receipt(b),storage:{module:'m5stack-runtime',path}});
   await put(join(brand,'runtime/models',id,'model.json'),mb);await put(join(brand,'runtime',path),b);await put(join(web,'platform/assets',id,'model.json'),mb);await put(join(web,'platform/assets',id,'geometry.bin'),b);
  }
  const runtime=Buffer.from(modelJson({schemaVersion:1,id:'m5stack-runtime',files:records}));await put(join(brand,'runtime/manifest.json'),runtime);const nativeCommit=commit(brand,'fixed native fixture input');
  const a={logicalPath:'fixture-a/geometry.bin',logicalSource:{...receipt(raw),compression:null},materialSource:{brand:'m5stack',commit:nativeCommit,path:'runtime/objects/'+hash(raw)+'.bin',...receipt(raw)}};
  const b={...a,owner:'m5stack-sources',fetchedAt:'2026-11-23T00:00:00.000001Z',note:null};
  const shared={path:sharedPath,wire:{...receipt(packed.data),compression:packed.compression,audit:{retained:true}},decoded:{...receipt(raw),coordinateTag:'native'},sources:[a,structuredClone(a),b],objectAnnotation:{variant:'retained',missingVsNull:null,signed:-0}};
  if(variant==='wire-conflict')shared.wire.sha256='f'.repeat(64);
  if(variant==='decoded-conflict')shared.decoded.sha256='f'.repeat(64);
  if(variant==='sources-null')shared.sources=null;
  const sentinelObject={path:sentinelPath,wire:{...receipt(sentinel.data),compression:sentinel.compression},decoded:receipt(unused),sources:[],untouched:{flag:true}};
  const previous={schemaVersion:1,encoderSha256:'e'.repeat(64),releaseAnnotation:{retained:true,zero:-0,text:'__model_negative_zero__',nullable:null},objects:[sentinelObject,shared]};
  if(variant==='duplicate-path')previous.objects.push({...shared,collisionAnnotation:true});
  await put(join(brand,sharedPath),packed.data);await put(join(brand,sentinelPath),sentinel.data);await put(join(brand,'distribution/v1/manifest.json'),modelJson(previous));const pin=commit(brand,'fixed distribution history fixture');
  git(core,['init','-q']);await put(join(core,'config/material-workspace.json'),modelJson({modules:[{id:'m5stack-runtime',path:'materials/m5stack/runtime',manifestSha256:hash(runtime),gitlinkPath:'materials/m5stack'}]}));git(core,['add','config/material-workspace.json']);git(core,['update-index','--add','--cacheinfo',`160000,${pin},materials/m5stack`]);git(core,['-c','user.name=Fixture','-c','user.email=fixture','commit','-qm','fixed core fixture']);const coreCommit=git(core,['rev-parse','HEAD']).toString().trim();
  const gz=gzipSync(raw),alias=`../_pages-geometry/gzip/${hash(gz)}.pages.gz`;
  for(const id of ['fixture-c','fixture-d']){const path=join(web,'platform/assets',id,'model.json'),m=JSON.parse(await readFile(path));m.binary=alias;m.binaryCompression='gzip';m.artifacts[alias]=hash(gz);await put(path,modelJson(m));}
  await put(join(web,'platform/assets/_pages-geometry/gzip',hash(gz)+'.pages.gz'),gz);
  const prepare=output=>tool.prepareDistribution({root:core,sourceWeb:web,coreCommit,output:join(root,output),modelIds:ids,transport:'packed'});
  await callback({root,core,brand,web,ids,coreCommit,pin,previous,shared,sharedPath,sentinelObject,extra,packed,other,prepare});
 }finally{if(process.env.BRAND_HISTORY_KEEP_FIXTURES!=='1')await rm(root,{recursive:true,force:true});}
}

test('public packed prepare preserves the historical multiset and metadata, and real pending binds exact wire bytes',async()=>fixture(async f=>{
 const draft=await f.prepare('prepared'),mb=await readFile(join(f.root,'prepared/payload/m5stack/distribution/v1/manifest.json')),after=JSON.parse(mb),object=after.objects.find(o=>o.path===f.sharedPath),added=draft.payloads.find(p=>p.path===f.sharedPath).sources;
 await put(join(f.root,'public-observation.json'),modelJson({oldSources:f.shared.sources,addedSources:added,actualSources:object.sources,oldObject:f.shared,actualObject:object,oldTop:f.previous.releaseAnnotation,actualTop:after.releaseAnnotation,draftReceipts:draft.distributionManifests}));
 assert.equal(added.length,3,'two selected models genuinely emit the same shared .pages source association');assert.deepEqual(added[1],added[2]);
 assert.equal(object.sources.length,6,'old three rows plus three distinct-current-commit/multiset additions');
 assert.deepEqual(object.sources.slice(0,3),f.shared.sources,'old prefix including identical duplicate rows remains exact');assert.deepEqual(object.sources.slice(3),added,'all actual new association multiplicities survive');
 assert.deepEqual({...object,sources:f.shared.sources},f.shared,'same-wire object fields and nested receipt annotations survive');assert.deepEqual(after.releaseAnnotation,f.previous.releaseAnnotation,'top-level extra metadata survives including negative zero');assert(Object.is(after.releaseAnnotation.zero,-0));
 assert.deepEqual(after.objects.find(o=>o.path===f.sentinelObject.path),f.sentinelObject,'unselected prior object survives');
 assert.equal(after.encoderSha256,hash(await readFile(new URL('./model-geometry-pack.mjs',import.meta.url))),'existing managed encoder receipt still reflects current fixed encoder');assert.notEqual(after.encoderSha256,f.previous.encoderSha256);
 assert.deepEqual(after.objects.map(o=>o.path),after.objects.map(o=>o.path).sort((a,b)=>a.localeCompare(b)),'original path sorting policy retained');
 const again=await f.prepare('prepared-again');assert.deepEqual(await readFile(join(f.root,'prepared-again/payload/m5stack/distribution/v1/manifest.json')),mb,'same fixed input produces the same manifest bytes');assert.deepEqual(again.distributionManifests,draft.distributionManifests);
 for(const p of draft.payloads){const body=await readFile(join(f.root,'prepared/payload',p.brand,p.path)),decoded=Buffer.from(await readModelBinary(new Response(body),p.wire.compression));assert.equal(hash(body),p.wire.sha256);assert.equal(hash(decoded),p.decoded.sha256);assert.equal(decoded.length,p.decoded.bytes);assert(decoded.equals(p.path===f.sharedPath?raw:f.extra));}
 await cp(join(f.root,'prepared/payload/m5stack/distribution'),join(f.brand,'distribution'),{recursive:true});const wireCommit=commit(f.brand,'actual prepared wire and retained history');
 const pending=await tool.createPendingDistribution({draft,materialsRoot:f.core,commits:{m5stack:wireCommit},output:join(f.root,'pending.json')});assert.equal(pending.status,'PENDING_PUBLIC_VERIFICATION');assert.equal(Object.keys(pending.index.entries).length,3);assert.equal(pending.localCommitProof.length,3);
 const committed=await tool.prepareDistribution({root:f.core,sourceWeb:f.web,coreCommit:f.coreCommit,output:join(f.root,'committed-prepare'),modelIds:f.ids,transport:'committed',commits:{m5stack:wireCommit}});assert.equal(committed.payloads.length,0);for(const {entry}of Object.values(committed.entries))assert.equal(entry.commit,wireCommit);
 const broken=structuredClone(draft),key=Object.keys(broken.entries)[0];broken.entries[key].entry.wire.bytes+=1;await assert.rejects(tool.createPendingDistribution({draft:broken,materialsRoot:f.core,commits:{m5stack:wireCommit}}),/exact distribution object/);
 const decodedBad=structuredClone(draft);decodedBad.entries[key].entry.decoded.sha256='f'.repeat(64);await assert.rejects(tool.createPendingDistribution({draft:decodedBad,materialsRoot:f.core,commits:{m5stack:wireCommit}}),/expanded mismatch/);
 const sourceBad=structuredClone(draft);for(const use of sourceBad.uses)if(use.key===key)use.pinnedMaterial.path='runtime/objects/unrelated.bin';await assert.rejects(tool.createPendingDistribution({draft:sourceBad,materialsRoot:f.core,commits:{m5stack:wireCommit}}),/receipt\/source binding mismatch/);
}));

test('full-record stable multiset merging preserves multiplicity and is idempotent',()=>{
 assert.equal(typeof tool.mergeDistributionSources,'function');const a={path:'same',owner:'one',fetchedAt:'2026-11-23T00:00:00Z'},b={...a,owner:'two'},c={...a,fetchedAt:'2026-11-23T00:00:00.000001Z'},old=[a,structuredClone(a),b],added=[a,c,structuredClone(c)],merged=tool.mergeDistributionSources(old,added);assert.deepEqual(merged,[...old,c,c]);assert.deepEqual(tool.mergeDistributionSources(merged,added),merged);assert.deepEqual(old,[a,a,b]);
 const missing={path:'same'},nullValue={path:'same',optional:null},positive={path:'same',offset:0},negative={path:'same',offset:-0},reordered={fetchedAt:a.fetchedAt,owner:a.owner,path:a.path};
 assert.deepEqual(tool.mergeDistributionSources([missing,positive],[nullValue,negative,reordered]),[missing,positive,nullValue,negative,reordered]);assert.throws(()=>tool.mergeDistributionSources(null,[]),/must be arrays/);
});
for(const variant of ['wire-conflict','decoded-conflict'])test('public prepare refuses prior '+variant,async()=>fixture(async f=>{await assert.rejects(f.prepare('must-reject'),/Existing distribution object receipt conflict/);},variant));
test('public prepare refuses duplicate old paths rather than silently dropping a prior object',async()=>fixture(async f=>{await assert.rejects(f.prepare('must-reject'),/Duplicate previous distribution object path/);},'duplicate-path'));
test('public prepare refuses malformed old source history rather than replacing it',async()=>fixture(async f=>{await assert.rejects(f.prepare('must-reject'),/sources must be arrays/);},'sources-null'));

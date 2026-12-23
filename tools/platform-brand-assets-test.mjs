import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {mkdtemp,mkdir,writeFile,readFile,rm,access,cp,unlink} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {verifiedPublicationDistribution} from './brand-asset-publication.mjs';
import {execFileSync} from 'node:child_process';
import {validateBrandAssetIndex,brandAssetRawUrl,createBrandAssetLoader,loadBrandTexture,assertSelfContainedBrandSvg} from '../web/platform/brand-assets.js';
import {prepareDistribution,bindDistribution,assembleDistribution,createPendingDistribution,verifyPublicDistribution} from './brand-assets.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex'),bytes=b=>({sha256:hash(b),bytes:b.length}),pin='1'.repeat(40),raw=Buffer.from(new Float32Array([-1,-1,-0,0,0,1,1,-1,0,0,0,1,0,1,0,0,0,1]).buffer),image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const geometry=(wire=raw,compression=null)=>({brand:'m5stack',commit:pin,path:`runtime/objects/${hash(wire).slice(0,2)}/${hash(wire)}${compression?'.bin.gz':'.bin'}`,kind:'geometry',source:{...bytes(raw),compression:null},wire:{...bytes(wire),compression},decoded:bytes(raw)});
const texture=()=>({brand:'cloudzao',commit:pin,path:`runtime/objects/${hash(image).slice(0,2)}/${hash(image)}.png`,kind:'texture',source:bytes(image),wire:bytes(image)});
const index=e=>({schemaVersion:1,entries:e}),descriptor=b=>({url:'./brand-assets.json',...bytes(b)}),response=(b,url,init)=>{const r=new Response(b,{...init,headers:{'access-control-allow-origin':'*',...init?.headers}});Object.defineProperty(r,'url',{value:String(url)});return r;};
function fixtureLoader(entries,wire=raw,handler){const body=Buffer.from(JSON.stringify(index(entries))),calls=[],fetchImpl=async(url,options)=>{calls.push({url:String(url),options});if(new URL(url).pathname.endsWith('/brand-assets.json'))return response(body,url);return handler?handler(url,options):response(wire,url);};return{loader:createBrandAssetLoader({descriptor:descriptor(body),platformUrl:'https://local.invalid/web/platform/',fetchImpl}),calls};}

test('only six brands, immutable commits, supported CAS paths and exact byte schemas are accepted',()=>{
 const g=geometry();assert.equal(brandAssetRawUrl(g).href,`https://raw.githubusercontent.com/AIESP/m5stack/${pin}/${g.path}`);const valid=validateBrandAssetIndex(index({'m/geometry.bin':g}));assert.throws(()=>{valid.entries['m/geometry.bin'].source.bytes=1;},TypeError);
 for(const patch of[{brand:'unknown'},{commit:'main'},{commit:'A'.repeat(40)},{path:'../runtime/x.bin'},{path:'runtime/objects/ab/../x.bin'},{path:'runtime/objects/ab/%2e%2e.bin'},{path:'https://evil.invalid/x.bin'},{path:'runtime/objects/ab/x.bin?token=x'},{url:'https://evil.invalid/'}])assert.throws(()=>validateBrandAssetIndex(index({'m/geometry.bin':{...g,...patch}})));
 for(const key of['../outside.bin','m/../outside.bin','/absolute.bin','m/%2e.bin','m/a\\b.bin','m/model.json'])assert.throws(()=>validateBrandAssetIndex(index({[key]:g})));
 for(const patch of[{wire:{...g.wire,bytes:64*1024*1024+1}},{decoded:{...g.decoded,bytes:25}},{wire:{...g.wire,compression:'br'}},{source:{...g.source,compression:'zip'}}])assert.throws(()=>validateBrandAssetIndex(index({'m/g.bin':{...g,...patch}})));
 assert.throws(()=>validateBrandAssetIndex({status:'UNBOUND-BRAND-ASSET-DRAFT',schemaVersion:1,entries:{'m/g.bin':g}}));
 const t=texture();assert.throws(()=>validateBrandAssetIndex(index({'m/t.png':{...t,wire:bytes(Buffer.from('changed'))}})));
});

test('absent index preserves local behavior without index request; unlisted files stay local',async()=>{
 const calls=[],loader=createBrandAssetLoader({descriptor:null,fetchImpl:async(url,options)=>{calls.push({url:String(url),options});return new Response(raw);}});assert.deepEqual(Buffer.from(await loader.geometry(new URL('https://local.invalid/web/platform/assets/m/g.bin'))),raw);assert.equal(calls.length,1);assert.equal(calls[0].options.signal,undefined);
 const f=fixtureLoader({'m/g.bin':geometry()},raw);await assert.rejects(f.loader.geometry(new URL('https://other.invalid/assets/m/g.bin')),/Logical asset/);assert.equal(f.calls.length,0);
 const same=fixtureLoader({},raw);assert.deepEqual(Buffer.from(await same.loader.geometry(new URL('https://local.invalid/web/platform/assets/m/local.bin'))),raw);assert.equal(same.calls.length,2);assert.equal(same.calls[1].url,'https://local.invalid/web/platform/assets/m/local.bin');
});

test('remote gzip restores original vertex/normal bytes and checks source binding, actual wire and expanded hashes',async()=>{
 const gz=gzipSync(raw),f=fixtureLoader({'m/g.bin':geometry(gz,'gzip')},gz),url=new URL('https://local.invalid/web/platform/assets/m/g.bin');const b=await f.loader.geometry(url,undefined,hash(raw));assert(Buffer.from(b).equals(raw));assert(Object.is(new Float32Array(b)[2],-0));assert.equal(new URL(f.calls[0].url).search,'?sha256='+hash(Buffer.from(JSON.stringify(index({'m/g.bin':geometry(gz,'gzip')})))));assert.equal(f.calls[1].options.credentials,'omit');assert.equal(f.calls[1].options.redirect,'error');assert.equal(f.calls[1].options.mode,'cors');assert.equal(f.loader.getTransfers()[0].wire.sha256,hash(gz));
 const binding=fixtureLoader({'m/g.bin':geometry()},raw);await assert.rejects(binding.loader.geometry(url,undefined,'f'.repeat(64)),/source artifact/);assert.equal(binding.calls.length,1,'mismatch rejected before remote request');
 for(const changed of[Buffer.from(raw.subarray(1)),Buffer.from(raw).fill(0)]){const bad=fixtureLoader({'m/g.bin':geometry()},changed);await assert.rejects(bad.loader.geometry(url),/length|integrity/);assert.equal(bad.calls.length,2,'no local or thirdparty fallback');}
 const g=geometry();g.decoded.sha256='f'.repeat(64);await assert.rejects(fixtureLoader({'m/g.bin':g},raw).loader.geometry(url),/expanded geometry/);
});

test('redirect, wrong response URL, header/body limits, cancellation and bad index fail closed',async()=>{
 const url=new URL('https://local.invalid/web/platform/assets/m/g.bin');for(const redirected of[true,false]){const f=fixtureLoader({'m/g.bin':geometry()},raw,u=>{const r=response(raw,redirected?u:'https://evil.invalid/a.bin');Object.defineProperty(r,'redirected',{value:redirected});return r;});await assert.rejects(f.loader.geometry(url),/HTTP\/redirect/);}
 let cancelled=false;const over=fixtureLoader({'m/g.bin':geometry()},raw,u=>response(new ReadableStream({pull(c){c.enqueue(new Uint8Array(raw.length+1));},cancel(){cancelled=true;}}),u));await assert.rejects(over.loader.geometry(url),/exceeds declared/);assert(cancelled);
 const header=fixtureLoader({'m/g.bin':geometry()},raw,u=>response(raw,u,{headers:{'content-length':String(64*1024*1024+1)}}));await assert.rejects(header.loader.geometry(url),/Content-Length/);
 const httpCompressed=fixtureLoader({'m/g.bin':geometry()},raw,u=>response(raw,u,{headers:{'content-length':'20'}}));assert(Buffer.from(await httpCompressed.loader.geometry(url)).equals(raw),'HTTP-decoded file size need not equal CDN compressed Content-Length');
 const aborter=new AbortController();aborter.abort();const f=fixtureLoader({'m/g.bin':geometry()});await assert.rejects(f.loader.geometry(url,undefined,undefined,aborter.signal),/abort/i);assert.equal(f.calls.length,0);
 const broken=createBrandAssetLoader({descriptor:{url:'./brand-assets.json',bytes:2,sha256:'f'.repeat(64)},platformUrl:'https://local.invalid/web/platform/',fetchImpl:async u=>response('{}',u)});await assert.rejects(broken.geometry(url),/Local index SHA/);
 const body=Buffer.from(JSON.stringify(index({'m/g.bin':geometry()}))),withoutQuery=createBrandAssetLoader({descriptor:descriptor(body),platformUrl:'https://local.invalid/web/platform/',fetchImpl:async u=>response(body,String(u).split('?')[0])});await assert.rejects(withoutQuery.geometry(url),/Local index HTTP\/redirect/);const callerQuery=createBrandAssetLoader({descriptor:{...descriptor(body),url:'./brand-assets.json?sha256='+hash(body)},platformUrl:'https://local.invalid/web/platform/',fetchImpl:()=>{throw Error('must reject before fetch');}});await assert.rejects(callerQuery.geometry(url),/Invalid local index descriptor/);
});

test('verified texture Blob keeps MIME and revokes on success and abort; external SVG references are rejected',async()=>{
 const oldImage=globalThis.Image,oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL,created=[],revoked=[];let pendingImage;
 class FakeImage{set src(value){this.value=value;if(value)pendingImage=this;}}
 class Texture{constructor(image){this.image=image;this.userData={};}dispose(){this.disposed=true;}}
 globalThis.Image=FakeImage;URL.createObjectURL=blob=>{created.push(blob.type);return'blob:verified-'+created.length;};URL.revokeObjectURL=url=>revoked.push(url);
 try{const url=new URL('https://local.invalid/web/platform/assets/m/t.png'),mapped=async()=>({bytes:image,entry:texture(),receipt:{logicalPath:'m/t.png'}}),loader={mapped};const promise=loadBrandTexture({Texture},url,undefined,undefined,loader);await new Promise(r=>setImmediate(r));pendingImage.onload();const loadedTexture=await promise;assert.equal(loadedTexture.image.value,'blob:verified-1');assert.deepEqual(created,['image/png']);assert.equal(revoked.length,1);
 const c=new AbortController(),aborted=loadBrandTexture({Texture},url,undefined,c.signal,loader);await new Promise(r=>setImmediate(r));c.abort();await assert.rejects(aborted,/abort/i);assert.equal(revoked.length,2);
 assert.doesNotThrow(()=>assertSelfContainedBrandSvg(Buffer.from('<svg><use href="#shape"/><path fill="url(#paint)"/></svg>')));for(const text of['<svg><image href="https://third.invalid/x"/></svg>','<svg><image href="relative.png"/></svg>','<svg><script>1</script></svg>','<svg><style>@import "x.css"</style></svg>'])assert.throws(()=>assertSelfContainedBrandSvg(Buffer.from(text)),/image/);
 }finally{globalThis.Image=oldImage;URL.createObjectURL=oldCreate;URL.revokeObjectURL=oldRevoke;}
});

const runGit=(root,args)=>execFileSync('git',['-C',root,...args],{stdio:['ignore','pipe','pipe']});
async function put(path,body){await mkdir(dirname(path),{recursive:true});await writeFile(path,body);}
async function materialFixture(root){
 const core=join(root,'core'),brand=join(core,'materials/m5stack'),web=join(root,'web'),id='fixture-m5';await mkdir(brand,{recursive:true});runGit(brand,['init','-q']);const geoPath=`objects/${hash(raw).slice(0,2)}/${hash(raw)}.bin`,texPath=`objects/${hash(image).slice(0,2)}/${hash(image)}.png`,m={unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'pcb',byteOffset:0,vertexCount:3,texture:{file:'tex.png',projection:'xy',side:'front',boundsMm:[-1,-1,1,1]}}],derivedParts:[{id:'label',kind:'label',texture:'retained.png',geometry:{sizeMm:[1,1],centerMm:[0,0,1]}}],referencePhotos:[{file:'retained.png'}],artifacts:{'geometry.bin':hash(raw),'tex.png':hash(image),'retained.png':hash(image)}},mb=Buffer.from(JSON.stringify(m)+'\n');
 const records=[['model.json',`models/${id}/model.json`,mb],['geometry.bin',geoPath,raw],['tex.png',texPath,image],['retained.png',texPath,image]].map(([name,path,b])=>({name,path,b}));for(const r of records){await put(join(brand,'runtime',r.path),r.b);await put(join(web,'platform/assets',id,r.name),r.b);}const manifest={schemaVersion:1,id:'m5stack-runtime',files:records.map(r=>({path:`web/platform/assets/${id}/${r.name}`,...bytes(r.b),storage:{module:'m5stack-runtime',path:r.path}}))},manifestBytes=Buffer.from(JSON.stringify(manifest));await put(join(brand,'runtime/manifest.json'),manifestBytes);runGit(brand,['add','.']);runGit(brand,['-c','user.name=Fixture','-c','user.email=fixture','commit','-qm','fixture']);const commit=runGit(brand,['rev-parse','HEAD']).toString().trim();runGit(core,['init','-q']);await put(join(core,'config/material-workspace.json'),JSON.stringify({modules:[{id:'m5stack-runtime',path:'materials/m5stack/runtime',manifestSha256:hash(manifestBytes),gitlinkPath:'materials/m5stack'}]}));runGit(core,['add','config/material-workspace.json']);runGit(core,['update-index','--add','--cacheinfo',`160000,${commit},materials/m5stack`]);runGit(core,['-c','user.name=Fixture','-c','user.email=fixture','commit','-qm','core']);await put(join(web,'platform/catalog/products.json'),'{}\n');await put(join(web,'platform/manufacturer-model.js'),"import './brand-assets.js';\n");await put(join(web,'platform/brand-assets.js'),'// fixture runtime\n');await put(join(web,'platform/brand-asset-config.js'),'export const BRAND_ASSET_INDEX=null;\n');return{core,brand,web,id,mb,commit};
}

test('authoring binds real object commits, refuses uncommitted packed payload, and assembles immutable metadata with retained independent consumers',async()=>{
 const base=process.env.BRAND_ASSET_TEST_ROOT||tmpdir();await mkdir(base,{recursive:true});const root=await mkdtemp(join(base,'brand-assets-'));
 try{const f=await materialFixture(root),draft=await prepareDistribution({root:f.core,sourceWeb:f.web,output:join(root,'source-export'),modelIds:[f.id]}),publicFetch=async(u,o)=>{if(o.method==='HEAD')return{status:200,redirected:false,url:String(u),headers:new Headers({'access-control-allow-origin':'*'})};const path=new URL(u).pathname.split('/').slice(3),commit=path.shift();return response(runGit(f.brand,['show',commit+':'+path.join('/')]),u);},indexFile=join(root,'bound.json');const bound=await bindDistribution({draft,materialsRoot:f.core,output:indexFile,fetchImpl:publicFetch});assert.equal(Object.keys(bound.index.entries).length,3);assert.equal(bound.proof.length,3);assert.equal(bound.index.entries[f.id+'/geometry.bin'].commit,f.commit);
 const output=join(root,'slim');const result=await assembleDistribution({sourceWeb:f.web,indexFile,output,capabilityOnly:true});assert.equal(result.removed.length,2);assert.equal(result.retained.length,1);assert.equal(result.retained[0].path,`platform/assets/${f.id}/retained.png`);assert.deepEqual(await readFile(join(output,'platform/assets',f.id,'model.json')),f.mb);assert.deepEqual(await readFile(join(f.web,'platform/assets',f.id,'geometry.bin')),raw);await assert.rejects(access(join(output,'platform/assets',f.id,'geometry.bin')),{code:'ENOENT'});await access(join(output,'platform/assets',f.id,'retained.png'));
 const packed=await prepareDistribution({root:f.core,sourceWeb:f.web,output:join(root,'packed-export'),modelIds:[f.id],transport:'packed'});assert(packed.payloads.length);await assert.rejects(bindDistribution({draft:packed,materialsRoot:f.core,fetchImpl:publicFetch}),/commit/);await assert.rejects(bindDistribution({draft:packed,materialsRoot:f.core,commits:{m5stack:f.commit},fetchImpl:publicFetch}),/git|path|exist|Command failed/);
 const negativeHead=async u=>({status:404,redirected:false,url:String(u)});await assert.rejects(bindDistribution({draft,materialsRoot:f.core,fetchImpl:negativeHead}),/not publicly available/);
 const p=packed.payloads[0],body=await readFile(join(root,'packed-export/payload',p.brand,p.path));await put(join(f.brand,p.path),body);await put(join(f.brand,'distribution/v1/manifest.json'),await readFile(join(root,'packed-export/payload/m5stack/distribution/v1/manifest.json')));runGit(f.brand,['add','distribution/v1']);runGit(f.brand,['-c','user.name=Fixture','-c','user.email=fixture','commit','-qm','real packed object']);const next=runGit(f.brand,['rev-parse','HEAD']).toString().trim();const pending=await createPendingDistribution({draft:packed,materialsRoot:f.core,commits:{m5stack:next},output:join(root,'pending.json')});assert.equal(pending.status,'PENDING_PUBLIC_VERIFICATION');assert.throws(()=>validateBrandAssetIndex(pending));await assert.rejects(assembleDistribution({sourceWeb:f.web,indexFile:join(root,'pending.json'),output:join(root,'must-not-activate')}));const packedBound=await bindDistribution({draft:packed,materialsRoot:f.core,commits:{m5stack:next},fetchImpl:publicFetch});assert.equal(packedBound.index.entries[f.id+'/geometry.bin'].commit,next);assert.equal(packedBound.index.entries[f.id+'/geometry.bin'].source.sha256,hash(raw));
 const staged=join(root,'alternate-stage');await cp(f.web,staged,{recursive:true});const gza=gzipSync(raw);gza[9]=gza[9]===3?19:3;const sm=JSON.parse(f.mb),alias='../_pages-geometry/gzip/'+hash(gza)+'.pages.gz';sm.binary=alias;sm.binaryCompression='gzip';sm.artifacts[alias]=hash(gza);await put(join(staged,'platform/assets',f.id,'model.json'),JSON.stringify(sm));await put(join(staged,'platform/assets/_pages-geometry/gzip',hash(gza)+'.pages.gz'),gza);await unlink(join(staged,'platform/assets',f.id,'geometry.bin'));runGit(f.core,['update-index','--cacheinfo',`160000,${next},materials/m5stack`]);runGit(f.core,['-c','user.name=Fixture','-c','user.email=fixture','commit','-qm','pin actual distribution commit']);const committed=await prepareDistribution({root:f.core,sourceWeb:staged,output:join(root,'committed-export'),modelIds:[f.id],transport:'committed',commits:{m5stack:next}}),cb=await bindDistribution({draft:committed,materialsRoot:f.core,fetchImpl:publicFetch}),ce=cb.index.entries['_pages-geometry/gzip/'+hash(gza)+'.pages.gz'];assert.equal(ce.source.sha256,hash(gza));assert.equal(ce.wire.sha256,p.sha256);assert.equal(ce.commit,next);assert.equal(committed.payloads.length,0);assert(Buffer.from(await import('../web/platform/model-binary.js').then(m=>m.readModelBinary(new Response(body),p.wire.compression))).equals(raw));
 }finally{await rm(root,{recursive:true,force:true});}
});


test('published .pages geometry aliases bind unchanged logical artifacts to original public CAS bytes',async()=>{
 const base=process.env.BRAND_ASSET_TEST_ROOT||tmpdir();await mkdir(base,{recursive:true});const root=await mkdtemp(join(base,'brand-alias-'));
 try{const f=await materialFixture(root),stage=join(root,'stage');await cp(f.web,stage,{recursive:true});const gz=gzipSync(raw),alias=`../_pages-geometry/gzip/${hash(gz)}.pages.gz`,m=JSON.parse(f.mb);m.binary=alias;m.binaryCompression='gzip';m.artifacts[alias]=hash(gz);const metadata=Buffer.from(JSON.stringify(m)+'\n');await put(join(stage,'platform/assets',f.id,'model.json'),metadata);await put(join(stage,'platform/assets/_pages-geometry/gzip',hash(gz)+'.pages.gz'),gz);await unlink(join(stage,'platform/assets',f.id,'geometry.bin'));
 const draft=await prepareDistribution({root:f.core,sourceWeb:stage,output:join(root,'draft'),modelIds:[f.id]}),bound=await bindDistribution({draft,materialsRoot:f.core,fetchImpl:async(u,o)=>o.method==='HEAD'?{status:200,redirected:false,url:String(u),headers:new Headers({'access-control-allow-origin':'*'})}:response(runGit(f.brand,['show',new URL(u).pathname.split('/').slice(3).join('/').replace('/runtime/',':runtime/')]),u),output:join(root,'bound.json')}),key=`_pages-geometry/gzip/${hash(gz)}.pages.gz`,entry=bound.index.entries[key];assert.equal(entry.source.sha256,hash(gz));assert.equal(entry.wire.sha256,hash(raw));assert.equal(entry.source.compression,'gzip');assert.equal(entry.wire.compression,null);
 const client=fixtureLoader({[key]:entry},raw).loader,url=new URL('https://local.invalid/web/platform/assets/'+key);assert(Buffer.from(await client.geometry(url,'gzip',hash(gz))).equals(raw));const out=join(root,'slim');await assembleDistribution({sourceWeb:stage,indexFile:join(root,'bound.json'),output:out,capabilityOnly:true});assert.deepEqual(await readFile(join(out,'platform/assets',f.id,'model.json')),metadata);assert.equal(JSON.parse(metadata).artifacts['geometry.bin'],hash(raw));
 }finally{await rm(root,{recursive:true,force:true});}
});


test('one disposed consumer does not abort a shared index; disposing the final consumer cancels its fetch',async()=>{
 const body=Buffer.from(JSON.stringify(index({'m/g.bin':geometry()}))),url=new URL('https://local.invalid/web/platform/assets/m/g.bin');let release,started=0,cancelled=0;
 const fetchImpl=async(u,o)=>{if(new URL(u).pathname.endsWith('/brand-assets.json')){started++;return new Promise((resolve,reject)=>{release=()=>resolve(response(body,u));o.signal.addEventListener('abort',()=>{cancelled++;reject(o.signal.reason);},{once:true});});}return response(raw,u);};
 const loader=createBrandAssetLoader({descriptor:descriptor(body),platformUrl:'https://local.invalid/web/platform/',fetchImpl}),a=new AbortController(),b=new AbortController(),first=loader.geometry(url,undefined,undefined,a.signal),second=loader.geometry(url,undefined,undefined,b.signal);const rejected=assert.rejects(first,/abort/i);await new Promise(r=>setImmediate(r));assert.equal(started,1);a.abort();await rejected;assert.equal(cancelled,0);release();assert(Buffer.from(await second).equals(raw));
 const alone=createBrandAssetLoader({descriptor:descriptor(body),platformUrl:'https://local.invalid/web/platform/',fetchImpl}),c=new AbortController(),pending=alone.geometry(url,undefined,undefined,c.signal),rejectPending=assert.rejects(pending,/abort/i);await new Promise(r=>setImmediate(r));c.abort();await rejectPending;assert.equal(cancelled,1);
 const retry=alone.geometry(url);await new Promise(r=>setImmediate(r));assert.equal(started,3,'same loader starts a fresh index after last-consumer abort');release();assert(Buffer.from(await retry).equals(raw));assert.equal(cancelled,1);
});

test('intermediate inventory is exact, default checker refuses deployment and the final cap stays hard',async()=>{
 const {publicationInventory,verifyIntermediate,INTERMEDIATE_MARKER,assertPublicationBudget}=await import('./brand-asset-publication.mjs'),base=process.env.BRAND_ASSET_TEST_ROOT||tmpdir();await mkdir(base,{recursive:true});const root=await mkdtemp(join(base,'brand-intermediate-'));
 try{await put(join(root,'platform/assets/m/model.json'),'{}');const inventory=await publicationInventory(root),marker={schemaVersion:1,status:'NOT_DEPLOYABLE',originalSource:root,...inventory,checkedModels:{allDecodedGeometryBytesIdentical:true}};await put(join(root,INTERMEDIATE_MARKER),JSON.stringify(marker));assert.equal((await verifyIntermediate(root)).inventorySha256,inventory.inventorySha256);
 assert.throws(()=>execFileSync(process.execPath,[new URL('./check-staged-model-assets.mjs',import.meta.url).pathname,root,root],{stdio:'pipe'}),e=>/NOT_DEPLOYABLE intermediate/.test(e.stderr.toString()));await put(join(root,'platform/assets/m/model.json'),'changed');await assert.rejects(verifyIntermediate(root),/inventory mismatch/);
 assert.equal(assertPublicationBudget(1_000_000_000).publishedBytes,1_000_000_000);assert.throws(()=>assertPublicationBudget(1_000_000_001),/exceeds/);assert.throws(()=>assertPublicationBudget(1,1_000_000_001),/Invalid/);
 }finally{await rm(root,{recursive:true,force:true});}
});

// A directory may retain its canonical model and declare additional SKU metadata.
test('native distribution and final checker cover declared same-directory model and visual paths',async()=>{
 const base=process.env.BRAND_ASSET_TEST_ROOT||tmpdir();await mkdir(base,{recursive:true});const root=await mkdtemp(join(base,'brand-declared-'));
 try{
  const f=await materialFixture(root),manifestFile=join(f.brand,'runtime/manifest.json'),manifest=JSON.parse(await readFile(manifestFile)),extra=[];
  for(const [name,binary,offset]of [['model-alternate.json','geometry-alternate.bin',2],['model-visual.json','geometry-visual.bin',3]]){
   const geometry=Buffer.from(raw);geometry.writeFloatLE(offset,0);const m=JSON.parse(f.mb);m.binary=binary;m.artifacts={...m.artifacts,[binary]:hash(geometry)};
   for(const [file,body]of [[name,Buffer.from(JSON.stringify(m)+'\n')],[binary,geometry]]){const path=`objects/${hash(body).slice(0,2)}/${hash(body)}${file.endsWith('.json')?'.json':'.bin'}`;await put(join(f.brand,'runtime',path),body);await put(join(f.web,'platform/assets',f.id,file),body);manifest.files.push({path:`web/platform/assets/${f.id}/${file}`,...bytes(body),storage:{module:'m5stack-runtime',path}});}
   extra.push({name,binary});
  }
  await put(join(f.web,'platform/assets',f.id,'unrelated.json'),JSON.stringify({binary:'must-not-be-read.bin'}));
  const manifestBody=Buffer.from(JSON.stringify(manifest));await put(manifestFile,manifestBody);runGit(f.brand,['add','.']);runGit(f.brand,['-c','user.name=Fixture','-c','user.email=fixture','commit','-qm','declared same-directory fixture']);const next=runGit(f.brand,['rev-parse','HEAD']).toString().trim();
  const configFile=join(f.core,'config/material-workspace.json'),config=JSON.parse(await readFile(configFile));config.modules[0].manifestSha256=hash(manifestBody);await put(configFile,JSON.stringify(config));runGit(f.core,['add',configFile]);runGit(f.core,['update-index','--cacheinfo',`160000,${next},materials/m5stack`]);runGit(f.core,['-c','user.name=Fixture','-c','user.email=fixture','commit','-qm','pin declared fixture']);
  await put(join(f.web,'platform/catalog/products.json'),JSON.stringify({items:[{id:'alternate',model:{url:`./assets/${f.id}/model-alternate.json?v=fixed#part`}}]}));await put(join(f.web,'platform/catalog/accessories.json'),JSON.stringify({items:[{id:'visual',visual:{modelUrl:`assets/${f.id}/model-visual.json`}}]}));
  const draft=await prepareDistribution({root:f.core,sourceWeb:f.web,output:join(root,'draft'),modelIds:[f.id]});
  for(const e of extra)assert(draft.entries[`${f.id}/${e.binary}`],'Native prepare must include '+e.name);
  assert(draft.uses.slice(0,3).every(u=>u.modelMetadata.sha256===hash(f.mb)&&!Object.hasOwn(u,'modelPath')),'Canonical uses remain the unchanged original prefix');
  assert.equal(new Set(draft.uses.filter(u=>u.modelPath).map(u=>u.modelPath)).size,2,'Same physical directory needs complete metadata path provenance');
  const entries=Object.fromEntries(Object.entries(draft.entries).map(([key,value])=>[key,value.entry])),indexFile=join(root,'index.json'),indexBytes=Buffer.from(JSON.stringify({schemaVersion:1,entries}));await put(indexFile,indexBytes);await put(indexFile+'.receipt.json',JSON.stringify({status:'PUBLIC_VERIFIED',index:bytes(indexBytes)}));
  const output=join(root,'slim');await assembleDistribution({sourceWeb:f.web,indexFile,output,capabilityOnly:true});
  for(const e of extra)await assert.rejects(access(join(output,'platform/assets',f.id,e.binary)),{code:'ENOENT'});
  const checker=file=>JSON.parse(execFileSync(process.execPath,[new URL('./check-staged-model-assets.mjs',import.meta.url).pathname,f.web,file],{encoding:'utf8'}));
  assert.equal(checker(f.web).models,3,'Final checker includes canonical and both declared models');
  const path=join(f.web,'platform/assets',f.id,extra[0].binary),original=await readFile(path),wrong=Buffer.from(original);wrong[0]^=1;const published=join(root,'checker-copy');await cp(f.web,published,{recursive:true});await put(join(published,'platform/assets',f.id,extra[0].binary),wrong);
  assert.throws(()=>checker(published),/decoded vertex bytes|published geometry hash/,'Alternate model dependency corruption must be checked');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('publication retries only a reset of the same pinned object and verifies the full response again',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'staged-asset-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const entry=texture(),body=Buffer.from(JSON.stringify(index({'fixture/set.png':entry})));
  const file=join(dir,'brand-assets.json'),target=pathToFileURL(join(dir,'assets/fixture/set.png'));
  await writeFile(file,body);
  await writeFile(file+'.receipt.json',JSON.stringify({status:'PUBLIC_VERIFIED',index:bytes(body)}));
  await writeFile(join(dir,'brand-asset-config.js'),'export const BRAND_ASSET_INDEX='+JSON.stringify(descriptor(body))+';');
  const reset=()=>new TypeError('fetch failed',{cause:Object.assign(Error('connection reset'),{code:'ECONNRESET'})});
  const run=async(get,signal)=>{
    let count=0;
    const {loader}=await verifiedPublicationDistribution(dir,file,{fetchImpl:(url,options)=>{
      assert.equal(url.href,brandAssetRawUrl(entry).href);
      assert.equal(options.credentials,'omit');
      assert.equal(options.redirect,'error');
      return get(url,++count);
    }});
    const read=()=>loader.mapped(target,entry.kind,entry.source.sha256,signal);
    return {read,counts:()=>[count,loader.getTransfers().length]};
  };
  const ok=await run((url,n)=>{
    if(n===1)throw reset();
    if(n===2)return response(new ReadableStream({
      start(controller){controller.enqueue(image.subarray(0,3));},
      pull(controller){controller.error(reset());},
    }),url);
    return response(image,url);
  });
  assert.deepEqual(Buffer.from((await ok.read()).bytes),image);
  assert.deepEqual(ok.counts(),[3,1]);
  const lost=await run(()=>{throw reset();});
  await assert.rejects(lost.read(),/fetch failed/);
  assert.deepEqual(lost.counts(),[3,0]);
  const corrupt=await run((url,n)=>{
    if(n===1)throw reset();
    return response(Buffer.alloc(image.length),url);
  });
  await assert.rejects(corrupt.read(),/SHA-256/);
  assert.deepEqual(corrupt.counts(),[2,0]);
  const failed=await run(url=>response(image,url,{status:503}));
  await assert.rejects(failed.read(),/HTTP/);
  assert.deepEqual(failed.counts(),[1,0]);
  const ctl=new AbortController();
  const aborted=await run(()=>{setImmediate(()=>ctl.abort());throw reset();},ctl.signal);
  await assert.rejects(aborted.read(),{name:'AbortError'});
  assert.deepEqual(aborted.counts(),[1,0]);
});

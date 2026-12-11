import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {createProject,createProjectController,applyProjectChanges} from '../web/platform/v3/project.js';
import {createMemoryProjectMetadata,createProjectStore,hashProjectBytes} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {canRestoreStackomaV6Asset,restoreStackomaV6Assets} from '../web/platform/v3/examples/stackoma-v6/starter.js';
import {STACKOMA_RECOVERY_ASSETS} from '../web/platform/v3/examples/stackoma-v6/recovery-assets.js';

let sequence=0;
function harness() {
  const records=new Map(),files=new Map(),name='source-durability-'+(++sequence),removed=[];
  const metadata=()=>createMemoryProjectMetadata({name,records});
  const blobs={async put(hash,data){files.set(hash,data.slice());},async get(hash){return files.get(hash)?.slice()??null;},async remove(hash){removed.push(hash);files.delete(hash);}};
  const store=options=>createProjectStore({name,metadata:metadata(),blobs,...options});
  return {records,files,removed,blobs,store};
}
const base=(id='source-project')=>createProject({projectId:id,name:'Original work',scene:{schemaVersion:'1',productId:'example'},files:{'main/main.c':'// retained original source\n'}});
async function withAsset(h,input='original source input',id='source-project') {
  const store=h.store(),asset=await store.putAsset(input,{kind:'cache'}),project=base(id);
  project.resources=[{id:'original',storage:'local',sha256:asset.sha256,bytes:asset.bytes,mime:asset.mime}];
  await store.save(project);
  // This is the exact legacy receipt format, predating transactional sources.
  h.records.get('asset/'+asset.sha256).value.kind='source';
  return {store,asset,project};
}

test('new source bytes and receipt use one metadata transaction; cache and derived assets remain external',async()=>{
  const h=harness(),store=h.store();
  try {
    const source=await store.putAsset('unique CAD input'),cache=await store.putAsset('rebuildable cache',{kind:'cache'}),derived=await store.putAsset('rebuildable derived',{kind:'derived'});
    assert.equal(source.blobStorage,'metadata');assert.equal(cache.blobStorage,'external');assert.equal(derived.blobStorage,'external');
    assert.ok(h.records.has('blob/'+source.sha256));assert.ok(!h.files.has(source.sha256));assert.ok(h.files.has(cache.sha256));
    h.files.clear();
    assert.equal(new TextDecoder().decode(await store.getAsset(source.sha256)),'unique CAD input');
    await assert.rejects(store.getAsset(cache.sha256),{code:'STORAGE_CORRUPT'});
  } finally {store.close();}
});

test('legacy source save verifies/migrates exact bytes before retiring OPFS and survives independent store reopen',async()=>{
  const h=harness(),{store,asset,project}=await withAsset(h);
  const changed=applyProjectChanges(project,[{type:'writeFile',path:'main/main.c',content:'// user edit retained\n'}]).project;
  await store.save(changed);
  assert.equal(h.records.get('asset/'+asset.sha256).value.blobStorage,'metadata');
  assert.equal(h.files.has(asset.sha256),false);assert.deepEqual(h.removed,[asset.sha256]);
  assert.equal((await store.usage()).pendingFileCleanupBytes,0);
  store.close();const reopened=h.store({blobs:null});
  try {
    assert.equal((await reopened.load(project.projectId)).files['main/main.c'],'// user edit retained\n');
    assert.equal(new TextDecoder().decode(await reopened.getAsset(asset.sha256)),'original source input');
  } finally {reopened.close();}
});

test('legacy source read migrates to metadata and preserves the sole original when the metadata commit fails',async()=>{
  const h=harness(),{store,asset}=await withAsset(h);store.close();
  const metadata=createMemoryProjectMetadata({name:'source-failed-commit',records:h.records}),batch=metadata.batch;
  metadata.batch=async()=>{throw Object.assign(new Error('injected quota rejection'),{name:'QuotaExceededError'});};
  const failing=createProjectStore({metadata,blobs:h.blobs});
  await assert.rejects(failing.getAsset(asset.sha256),{code:'STORAGE_QUOTA'});
  assert.equal(h.files.has(asset.sha256),true);assert.equal(h.records.has('blob/'+asset.sha256),false);
  assert.equal(h.records.get('asset/'+asset.sha256).value.blobStorage,'external');
  metadata.batch=batch;
  assert.equal(new TextDecoder().decode(await failing.getAsset(asset.sha256)),'original source input');
  assert.equal(h.files.has(asset.sha256),false);failing.close();
});

test('a missing/corrupt legacy unique source rejects saving without advancing the saved project or discarding its receipt',async()=>{
  for(const corrupt of [false,true]) {
    const h=harness(),{store,asset,project}=await withAsset(h),before=structuredClone(h.records.get('project/'+project.projectId));
    if(corrupt)h.files.set(asset.sha256,new TextEncoder().encode('wrong bytes'));else h.files.clear();
    const changed=applyProjectChanges(project,[{type:'writeFile',path:'main/main.c',content:'// unsaved user edit\n'}]).project;
    await assert.rejects(store.save(changed),error=>error.code==='STORAGE_CORRUPT'&&error.assetSha256===asset.sha256&&error.assetKind==='source'&&/original project ZIP/u.test(error.message));
    assert.deepEqual(h.records.get('project/'+project.projectId),before);assert.ok(h.records.has('asset/'+asset.sha256));
    assert.equal(h.records.has('blob/'+asset.sha256),false);store.close();
  }
});

test('a failed OPFS retirement retains a retry receipt and does not leave a permanent double copy after cleanup',async()=>{
  const h=harness(),{store,asset,project}=await withAsset(h),remove=h.blobs.remove;
  h.blobs.remove=async()=>{throw Error('file temporarily locked');};
  const result=await store.save(project);
  assert.equal(result.warnings.length,1);assert.equal(h.files.has(asset.sha256),true);
  assert.equal(h.records.get('asset/'+asset.sha256).value.blobStorage,'metadata');
  assert.equal((await store.usage()).pendingFileCleanupBytes,asset.bytes);
  h.blobs.remove=remove;await store.collectGarbage();
  assert.equal(h.files.has(asset.sha256),false);assert.equal((await store.usage()).pendingFileCleanupBytes,0);
  assert.equal(new TextDecoder().decode(await store.getAsset(asset.sha256)),'original source input');store.close();
});

test('cleanup never unlinks the last good legacy file when its committed metadata replacement is damaged',async()=>{
  const h=harness(),{store,asset,project}=await withAsset(h),remove=h.blobs.remove;
  h.blobs.remove=async()=>{throw Error('temporary unlink failure');};await store.save(project);h.blobs.remove=remove;
  h.records.get('blob/'+asset.sha256).value[0]^=0xff;
  const blocked=await store.collectGarbage();assert.equal(blocked.warnings.length,1);assert.equal(h.files.has(asset.sha256),true);
  assert.equal(new TextDecoder().decode(await store.getAsset(asset.sha256)),'original source input');
  await store.collectGarbage();assert.equal(h.files.has(asset.sha256),false);store.close();
});

test('64 MiB source boundary is transactional, budgeted once, and readable without OPFS after reopening',async()=>{
  const h=harness(),store=h.store(),data=new Uint8Array(64*1024*1024);data[0]=7;data[data.length-1]=251;
  const asset=await store.putAsset(data);assert.equal(asset.bytes,data.length);assert.equal(asset.blobStorage,'metadata');
  assert.equal((await store.usage()).usedBytes,data.length);assert.equal(h.files.size,0);store.close();
  const reopened=h.store({blobs:null});
  const recovered=await reopened.getAsset(asset.sha256);assert.equal(recovered.byteLength,data.length);assert.equal(recovered[0],7);assert.equal(recovered.at(-1),251);
  assert.equal(await hashProjectBytes(recovered),asset.sha256);
  await assert.rejects(reopened.putAsset(new Blob([data,new Uint8Array(1)])),{code:'ASSET_LIMIT'});reopened.close();
});

test('transactional sources survive new-project saves, independent store reopen and project ZIP restoration with no OPFS',async()=>{
  const h=harness(),store=h.store(),asset=await store.putAsset('user CAD source'),p=base();
  p.resources=[{id:'cad',storage:'local',sha256:asset.sha256,bytes:asset.bytes,mime:asset.mime}];await store.save(p);
  await store.save(base('new-project'));store.close();h.files.clear();
  const reopened=h.store({blobs:null}),restored=createProjectStore({name:'source-zip-restored-'+(++sequence)});
  try {
    const loaded=await reopened.load(p.projectId),archive=await readProjectZip(await createProjectZip(loaded,{getAsset:reopened.getAsset}));
    await restored.importArchive(archive.project,archive.assets);
    assert.deepEqual((await restored.load(p.projectId)).files,p.files);
    assert.equal(new TextDecoder().decode(await restored.getAsset(asset.sha256)),'user CAD source');
  } finally {reopened.close();restored.close();}
});

test('default recovery is pinned to its archive and exact source receipts; unknown user sources never trigger a fetch',async()=>{
  const data=await readFile(new URL('../web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip',import.meta.url)),archive=await readProjectZip(data);
  assert.equal(data.length,STACKOMA_RECOVERY_ASSETS.archiveBytes);assert.equal(await hashProjectBytes(data),STACKOMA_RECOVERY_ASSETS.archiveSha256);
  assert.deepEqual(archive.assets.map(({sha256,bytes,mime})=>({sha256,bytes,mime})).sort((a,b)=>a.sha256.localeCompare(b.sha256)),STACKOMA_RECOVERY_ASSETS.assets);
  const target=STACKOMA_RECOVERY_ASSETS.assets[0],error={code:'STORAGE_CORRUPT',assetKind:'source',assetSha256:target.sha256,assetBytes:target.bytes,assetMime:target.mime};
  assert.equal(canRestoreStackomaV6Asset(archive.project,error),true);
  assert.equal(canRestoreStackomaV6Asset(archive.project,{...error,code:'STORAGE_UNAVAILABLE'}),true);
  let fetches=0;
  for(const invalid of [{...error,assetSha256:'f'.repeat(64)},{...error,assetKind:'cache'},{...error,assetBytes:1},{...error,assetMime:'text/plain'}]) {
    assert.equal(await restoreStackomaV6Assets(archive.project,{error:invalid,fetchImpl:()=>{fetches++;throw Error('must not fetch');}}),false);
  }
  assert.equal(await restoreStackomaV6Assets({...archive.project,projectId:'user-private'},{error,fetchImpl:()=>{fetches++;throw Error('must not fetch');}}),false);
  assert.equal(fetches,0);
});

test('pinned default recovery retains saved custom models and source changes and never replaces them with the seed project',async()=>{
  const data=await readFile(new URL('../web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip',import.meta.url)),archive=await readProjectZip(data),h=harness(),store=h.store();
  await store.importArchive(archive.project,archive.assets);
  const controller=createProjectController(archive.project);controller.apply([{type:'writeFile',path:'user/retained.c',content:'// user work\n'}]);await store.save(controller.get());
  const before=await store.load(archive.project.projectId),target=STACKOMA_RECOVERY_ASSETS.assets[0];
  h.records.delete('blob/'+target.sha256);
  let missing;try{await store.getAsset(target.sha256);}catch(error){missing=error;}
  assert.equal(missing.code,'STORAGE_CORRUPT');
  const response=()=>new Response(data,{status:200}),receipt=await restoreStackomaV6Assets(before,{store,error:missing,fetchImpl:response});
  assert.ok(receipt);
  assert.deepEqual(receipt.project,before);assert.equal((await store.load(before.projectId)).files['user/retained.c'],'// user work\n');
  assert.equal(await hashProjectBytes(await store.getAsset(target.sha256)),target.sha256);assert.equal(h.files.size,0);
  const corrupted=data.slice();corrupted[100]^=1;
  await assert.rejects(restoreStackomaV6Assets(before,{store,error:missing,fetchImpl:()=>new Response(corrupted)}),{code:'INVALID_EXAMPLE'});store.close();
});

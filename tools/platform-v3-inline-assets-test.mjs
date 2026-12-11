import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProject} from '../web/platform/v3/project.js';
import {createProjectStore,createMemoryProjectMetadata,hashProjectBytes,MAX_INLINE_ASSET_BYTES} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';

const mime='image/svg+xml',svg=new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><path d="M1 1h10v10H1z"/></svg>');
let sequence=0;
function fixture() {
  const records=new Map(),files=new Map(),calls={put:0,remove:0,removed:[]},name=`inline-assets-${++sequence}`;
  const metadata=createMemoryProjectMetadata({name,records});
  const blobs={scope:metadata.scope,async get(hash){return files.get(hash)?.slice()??null;},async put(hash,data){calls.put++;files.set(hash,data.slice());},async remove(hash){
    calls.remove++;calls.removed.push(hash);
    const active=records.get(`asset/${hash}`)?.value;
    if(active?.kind==='source') {
      assert.equal(active.blobStorage,'metadata','Source bytes may retire only after their metadata replacement commits.');
      const committed=records.get(`blob/${hash}`)?.value;
      assert.ok(committed,'A migrated source must have committed replacement bytes.');
      assert.equal(await hashProjectBytes(committed),hash,'Retirement requires the exact verified source.');
    }
    files.delete(hash);
  }};
  return {records,files,calls,metadata,blobs,store:createProjectStore({metadata,blobs})};
}
const projectFor=(asset,id=`inline-project-${++sequence}`)=>createProject({projectId:id,resources:[{id:'sticker',storage:'local',type:'svg-sticker',mime,sha256:asset.sha256,bytes:asset.bytes}]});
async function legacyExternalSource(f) {
  // Reconstruct a pre-migration database, not the new default-source backend.
  const asset=await f.store.putAsset(svg,{kind:'cache',mime}),project=projectFor(asset);
  await f.store.save(project);
  f.records.get(`asset/${asset.sha256}`).value.kind='source';
  assert.equal(f.records.get(`asset/${asset.sha256}`).value.blobStorage,'external');
  assert.equal(f.records.has(`blob/${asset.sha256}`),false);
  return {asset,project};
}

test('source and explicit inline bytes commit with their receipt; rebuildable binary caches stay OPFS',async()=>{
  const f=fixture(),base=f.metadata.batch,batches=[];
  f.metadata.batch=async changes=>{batches.push(changes.map(change=>change.key));return base(changes);};
  const binary=await f.store.putAsset(new Uint8Array([1,2,3]));
  assert.equal(binary.blobStorage,'metadata');assert.ok(!f.files.has(binary.sha256));
  assert.ok(batches.some(keys=>keys.includes(`asset/${binary.sha256}`)&&keys.includes(`blob/${binary.sha256}`)));
  const cache=await f.store.putAsset(new Uint8Array([3,2,1]),{kind:'cache'});
  assert.equal(cache.blobStorage,'external');assert.ok(f.files.has(cache.sha256));
  const asset=await f.store.putAsset(svg,{mime,blobStorage:'metadata'});
  assert.equal(asset.blobStorage,'metadata');assert.equal(f.calls.put,1);assert.equal(f.files.has(asset.sha256),false);
  assert.ok(batches.some(keys=>keys.includes(`asset/${asset.sha256}`)&&keys.includes(`blob/${asset.sha256}`)&&keys.includes('control/quota')));
  assert.deepEqual(await f.store.getAsset(asset.sha256),svg);
  await f.store.save(projectFor(asset));f.store.close();
  const reopened=createProjectStore({metadata:createMemoryProjectMetadata({records:f.records}),blobs:{...f.blobs,scope:undefined}});
  assert.deepEqual(await reopened.getAsset(asset.sha256),svg);
  assert.equal((await reopened.putAsset(svg,{mime})).blobStorage,'metadata');
  assert.equal(f.calls.put,1);reopened.close();
});

test('an oversized or invalid explicit inline request leaves no asset or quota receipt',async()=>{
  const f=fixture();
  await assert.rejects(f.store.putAsset(new Uint8Array(MAX_INLINE_ASSET_BYTES+1),{mime,blobStorage:'metadata'}),{code:'ASSET_LIMIT'});
  await assert.rejects(f.store.putAsset(svg,{mime,blobStorage:'arbitrary'}),{code:'INVALID_ASSET'});
  assert.equal(f.records.size,0);assert.equal(f.files.size,0);
  const boundary=await f.store.putAsset(new Uint8Array(MAX_INLINE_ASSET_BYTES),{blobStorage:'metadata'});
  assert.equal(boundary.bytes,MAX_INLINE_ASSET_BYTES);assert.equal(f.calls.put,0);f.store.close();
});

test('only genuine same-digest bytes repair a missing asset; existing project references and provenance survive',async()=>{
  const f=fixture(),asset=await f.store.putAsset(svg,{kind:'derived',mime,source:'original.svg',pinned:true}),project=projectFor(asset);
  await f.store.save(project);const used=(await f.store.usage()).usedBytes;f.files.delete(asset.sha256);
  await assert.rejects(f.store.getAsset(asset.sha256),{code:'STORAGE_CORRUPT'});
  const wrong=await f.store.putAsset(new TextEncoder().encode('<svg/>'),{mime,blobStorage:'metadata'});
  assert.notEqual(wrong.sha256,asset.sha256);await assert.rejects(f.store.getAsset(asset.sha256),{code:'STORAGE_CORRUPT'});
  const repaired=await f.store.putAsset(svg,{kind:'source',mime,blobStorage:'metadata'});
  assert.equal(repaired.repaired,true);assert.equal(repaired.deduplicated,true);assert.equal(repaired.kind,'source');
  assert.deepEqual(repaired.references,[project.projectId]);assert.equal(repaired.source,'original.svg');assert.equal(repaired.pinned,true);
  assert.deepEqual(await f.store.getAsset(asset.sha256),svg);assert.deepEqual(f.calls.removed,[asset.sha256]);
  assert.equal((await f.store.usage()).usedBytes,used+wrong.bytes);assert.equal((await f.store.load(project.projectId)).resources[0].sha256,asset.sha256);f.store.close();
});

test('a failed legacy-source repair keeps its receipt and external bytes until a verified replacement commits',async()=>{
  const f=fixture(),{asset}=await legacyExternalSource(f);
  const original=structuredClone(f.records.get(`asset/${asset.sha256}`)),corrupt=new Uint8Array([9,9]);f.files.set(asset.sha256,corrupt);
  const base=f.metadata.batch;f.metadata.batch=async()=>{throw Object.assign(Error('quota'),{name:'QuotaExceededError'});};
  await assert.rejects(f.store.putAsset(svg,{mime,blobStorage:'metadata'}),{code:'STORAGE_QUOTA'});
  assert.deepEqual(f.records.get(`asset/${asset.sha256}`),original);assert.equal(f.records.has(`blob/${asset.sha256}`),false);
  assert.deepEqual(f.files.get(asset.sha256),corrupt);assert.equal(f.calls.remove,0);f.metadata.batch=base;
  await assert.rejects(f.store.getAsset(asset.sha256),{code:'STORAGE_CORRUPT'});
  assert.deepEqual(f.files.get(asset.sha256),corrupt);assert.equal(f.calls.remove,0);
  const repaired=await f.store.putAsset(svg,{mime});assert.equal(repaired.repaired,true);
  assert.deepEqual(await f.store.getAsset(asset.sha256),svg);
  assert.equal(f.files.has(asset.sha256),false);assert.deepEqual(f.calls.removed,[asset.sha256]);f.store.close();
});

test('JSON and ZIP restore small SVG inline and repair dangling records atomically with the project',async()=>{
  const source=fixture(),asset=await source.store.putAsset(svg,{mime,blobStorage:'metadata'}),project=projectFor(asset);
  await source.store.save(project);
  const json=await source.store.exportBundle(project),zip=await createProjectZip(project,{getAsset:hash=>source.store.getAsset(hash)}),decoded=await readProjectZip(zip);
  assert.equal(decoded.assets[0].mime,mime);
  for(const format of ['json','zip']) {
    const f=fixture(),{asset:old,project:oldProject}=await legacyExternalSource(f);
    f.files.delete(old.sha256);
    const before=structuredClone([...f.records]),batch=f.metadata.batch;
    f.metadata.batch=async()=>{throw Object.assign(Error('quota'),{name:'QuotaExceededError'});};
    const restore=()=>format==='json'?f.store.importBundle(json):f.store.importArchive(decoded.project,decoded.assets);
    await assert.rejects(restore(),{code:'STORAGE_QUOTA'});assert.deepEqual([...f.records],before);
    f.metadata.batch=batch;await restore();
    assert.deepEqual(await f.store.getAsset(asset.sha256),svg);assert.equal(f.records.get(`asset/${asset.sha256}`).value.blobStorage,'metadata');
    assert.deepEqual(new Set(f.records.get(`asset/${asset.sha256}`).value.references),new Set([oldProject.projectId,project.projectId]));
    assert.deepEqual(f.calls.removed,[old.sha256]);assert.equal((await f.store.load(oldProject.projectId)).projectId,oldProject.projectId);
    f.store.close();
    const fresh=fixture();await (format==='json'?fresh.store.importBundle(json):fresh.store.importArchive(decoded.project,decoded.assets));
    assert.deepEqual(await fresh.store.getAsset(asset.sha256),svg);assert.equal(fresh.files.size,0);fresh.store.close();
  }
  source.store.close();
});

test('external cache deduplication repairs missing files; failed source and cache inserts preserve orphan bytes',async()=>{
  const f=fixture(),asset=await f.store.putAsset(svg,{mime,kind:'cache'});f.files.delete(asset.sha256);
  const repaired=await f.store.putAsset(svg,{mime,kind:'cache'});assert.equal(repaired.repaired,true);assert.equal(repaired.blobStorage,'external');
  assert.deepEqual(await f.store.getAsset(asset.sha256),svg);
  const data=new Uint8Array([7,7,7]),hash=await hashProjectBytes(data);f.files.set(hash,data.slice());
  const base=f.metadata.batch;f.metadata.batch=async()=>{throw Object.assign(Error('quota'),{name:'QuotaExceededError'});};
  await assert.rejects(f.store.putAsset(data,{kind:'cache'}),{code:'STORAGE_QUOTA'});
  await assert.rejects(f.store.putAsset(data),{code:'STORAGE_QUOTA'});
  assert.deepEqual(f.files.get(hash),data);assert.equal(f.calls.remove,0);assert.equal(f.records.has(`asset/${hash}`),false);assert.equal(f.records.has(`blob/${hash}`),false);
  f.metadata.batch=base;f.store.close();
});

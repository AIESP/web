import {assertSafeJson,validateProject,importProject,exportProject,projectError} from './project.js';
import {assertStoredControllerVersions,projectControllerContent} from './project-targets.js';

const clone=value=>structuredClone(value),encoder=new TextEncoder();
const hashPattern=/^[a-f0-9]{64}$/;
const memoryDatabases=new Map(),lockQueues=new Map();
const DEFAULT_QUOTA=256*1024*1024,MAX_ASSET_BYTES=64*1024*1024,MAX_BUNDLE_BYTES=128*1024*1024;
export const MAX_INLINE_ASSET_BYTES=64*1024;
const fail=(code,message)=>{throw projectError(code,message);};
const bytes=value=>value instanceof Uint8Array?value.slice():value instanceof ArrayBuffer?new Uint8Array(value.slice(0)):ArrayBuffer.isView(value)?new Uint8Array(value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength)):typeof value==='string'?encoder.encode(value):null;
const validKey=key=>{if(typeof key!=='string'||!key||key.length>300||/[\u0000-\u001f]/.test(key))fail('INVALID_STORAGE_KEY','Invalid project storage key.');return key;};
const validHash=hash=>{if(typeof hash!=='string'||!hashPattern.test(hash))fail('INVALID_RESOURCE','Invalid asset digest.');return hash;};
const canonical=value=>Array.isArray(value)?value.map(canonical):value!==null&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const versionOf=row=>row?.version??null;
const checkBatch=changes=>{
  if(!Array.isArray(changes)||!changes.length||changes.length>10000||new Set(changes.map(change=>change.key)).size!==changes.length)fail('INVALID_STORAGE_BATCH','A storage batch must use distinct keys.');
  for(const change of changes){validKey(change.key);if(change.expectedVersion!==null&&(!Number.isSafeInteger(change.expectedVersion)||change.expectedVersion<1))fail('INVALID_STORAGE_BATCH','A storage write needs an expected record version.');}
};
const storageFailure=error=>error?.code?error:projectError(error?.name==='QuotaExceededError'?'STORAGE_QUOTA':'STORAGE_FAILED','Project storage could not complete the operation. Existing data was retained.');
async function localLock(name,fn) {
  const previous=lockQueues.get(name)||Promise.resolve();let release;
  const turn=new Promise(resolve=>{release=resolve;});lockQueues.set(name,turn);
  await previous.catch(()=>{});
  try{return await fn();}finally{release();if(lockQueues.get(name)===turn)lockQueues.delete(name);}
}
export async function hashProjectBytes(value) {
  const data=bytes(value);if(!data)fail('INVALID_ASSET','Assets must contain bytes or text.');
  if(!globalThis.crypto?.subtle)fail('CRYPTO_UNAVAILABLE','SHA-256 requires a secure browser context.');
  return [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',data))].map(part=>part.toString(16).padStart(2,'0')).join('');
}

export function createMemoryProjectMetadata({name='aiesp-projects-v1',records}={}) {
  if(!records){if(!memoryDatabases.has(name))memoryDatabases.set(name,new Map());records=memoryDatabases.get(name);}
  const scope=`aiesp-projects:${name}`;
  return {
    backend:'memory',persistent:false,scope,
    async read(key){validKey(key);return clone(records.get(key)||null);},
    async list(prefix=''){return [...records.values()].filter(row=>row.key.startsWith(prefix)).map(clone);},
    async batch(changes) {
      checkBatch(changes);
      for(const change of changes)if(versionOf(records.get(change.key))!==change.expectedVersion)fail('STORAGE_CONFLICT','Stored data changed in another writer. Reload before saving.');
      const output=[];
      for(const change of changes){if(change.delete){records.delete(change.key);output.push(null);}else{const row={key:change.key,version:(change.expectedVersion||0)+1,value:clone(change.value)};records.set(change.key,row);output.push(clone(row));}}
      return output;
    },
    close(){},
  };
}

export function createIndexedDbProjectMetadata({indexedDB=globalThis.indexedDB,IDBKeyRange=globalThis.IDBKeyRange,name='aiesp-projects-v1',openTimeoutMs=3000}={}) {
  if(!indexedDB)fail('STORAGE_UNAVAILABLE','IndexedDB is not available. Choose an explicit session-only store.');
  let connection,opening,closed=false;
  const scope=`aiesp-projects:${name}`;
  const open=()=>{
    if(closed)return Promise.reject(projectError('STORAGE_CLOSED','Project storage is closed.'));
    if(connection)return Promise.resolve(connection);
    if(!opening)opening=new Promise((resolve,reject)=>{
      let settled=false;
      const done=(error,db)=>{if(settled){db?.close();return;}settled=true;clearTimeout(timer);if(error){opening=null;reject(error);}else if(closed){db.close();reject(projectError('STORAGE_CLOSED','Project storage is closed.'));}else{connection=db;db.onversionchange=()=>{db.close();connection=null;opening=null;};resolve(db);}};
      const timer=setTimeout(()=>done(projectError('STORAGE_UNAVAILABLE','Opening project storage timed out.')),openTimeoutMs);
      try{const request=indexedDB.open(name,1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('records'))request.result.createObjectStore('records',{keyPath:'key'});};request.onerror=()=>done(storageFailure(request.error));request.onsuccess=()=>done(null,request.result);}catch(error){done(storageFailure(error));}
    });return opening;
  };
  async function read(key) {
    validKey(key);const db=await open();
    return new Promise((resolve,reject)=>{const tx=db.transaction('records','readonly');let row;const request=tx.objectStore('records').get(key);request.onsuccess=()=>{row=request.result||null;};tx.oncomplete=()=>resolve(clone(row));tx.onerror=tx.onabort=()=>reject(storageFailure(tx.error));});
  }
  return {
    backend:'indexeddb',persistent:true,scope,read,
    async list(prefix='') {
      const db=await open();
      return new Promise((resolve,reject)=>{
        const tx=db.transaction('records','readonly'),rows=[],range=prefix&&IDBKeyRange?IDBKeyRange.bound(prefix,prefix+'\uffff'):null;
        const request=tx.objectStore('records').openCursor(range);
        request.onsuccess=()=>{const cursor=request.result;if(cursor){if(cursor.key.startsWith(prefix))rows.push(cursor.value);cursor.continue();}};
        tx.oncomplete=()=>resolve(clone(rows));tx.onerror=tx.onabort=()=>reject(storageFailure(tx.error));
      });
    },
    async batch(changes) {
      checkBatch(changes);const db=await open();
      return new Promise((resolve,reject)=>{
        const tx=db.transaction('records','readwrite'),store=tx.objectStore('records');let remaining=changes.length,cause;const current=new Map(),result=[];
        const apply=()=>{
          try {
            for(const change of changes)if(versionOf(current.get(change.key))!==change.expectedVersion)fail('STORAGE_CONFLICT','Stored data changed in another writer. Reload before saving.');
            for(const change of changes){if(change.delete){store.delete(change.key);result.push(null);}else{const row={key:change.key,version:(change.expectedVersion||0)+1,value:clone(change.value)};store.put(row);result.push(row);}}
          }catch(error){cause=error;tx.abort();}
        };
        for(const change of changes){const request=store.get(change.key);request.onsuccess=()=>{current.set(change.key,request.result||null);if(!--remaining)apply();};}
        tx.oncomplete=()=>resolve(clone(result));tx.onerror=tx.onabort=()=>reject(cause||storageFailure(tx.error));
      });
    },
    close(){closed=true;connection?.close();connection=null;},
  };
}

export function createOpfsProjectBlobs({directory,name='aiesp-projects-v1',getDirectory=()=>globalThis.navigator?.storage?.getDirectory?.()}={}) {
  if(typeof name!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(name))fail('INVALID_STORAGE_KEY','Use a stable OPFS project-storage namespace.');
  let opening;
  const root=()=>opening||=Promise.resolve(directory||getDirectory()).then(async parent=>{if(!parent)fail('STORAGE_UNAVAILABLE','OPFS is not available.');return (await parent.getDirectoryHandle('aiesp-project-assets-v1',{create:true})).getDirectoryHandle(name,{create:true});});
  const api={
    backend:'opfs',persistent:true,scope:`aiesp-projects:${name}`,
    async get(hash){validHash(hash);try{const handle=await (await root()).getFileHandle(hash);return new Uint8Array(await (await handle.getFile()).arrayBuffer());}catch(error){if(error.name==='NotFoundError')return null;throw storageFailure(error);}},
    async put(hash,input) {
      validHash(hash);const data=bytes(input);if(!data||await hashProjectBytes(data)!==hash)fail('ASSET_HASH_MISMATCH','Asset bytes do not match their digest.');
      const previous=await api.get(hash);
      if(previous){if(await hashProjectBytes(previous)!==hash)fail('STORAGE_CORRUPT','An existing asset is corrupt; keep the original input for recovery.');return;}
      let writer;
      try{const file=await (await root()).getFileHandle(hash,{create:true});writer=await file.createWritable();await writer.write(data);await writer.close();}catch(error){try{await writer?.abort();}catch{}throw storageFailure(error);}
    },
    async remove(hash){validHash(hash);try{await (await root()).removeEntry(hash);}catch(error){if(error.name!=='NotFoundError')throw storageFailure(error);}},
    async list(){const result=[];for await(const [name,handle] of (await root()).entries())if(handle.kind==='file'&&hashPattern.test(name))result.push(name);return result;},
  };return api;
}

function base64Encode(data) {
  let result='';for(let offset=0;offset<data.length;offset+=32766){let chunk='';for(const byte of data.subarray(offset,offset+32766))chunk+=String.fromCharCode(byte);result+=btoa(chunk);}return result;
}
function base64Decode(value) {
  if(typeof value!=='string'||value.length>Math.ceil(MAX_ASSET_BYTES/3)*4||value.length%4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))fail('INVALID_ASSET','Invalid bundled asset encoding.');
  const text=atob(value),result=new Uint8Array(text.length);for(let index=0;index<text.length;index++)result[index]=text.charCodeAt(index);return result;
}
function assetDefinition(input,{kind='source',mime='application/octet-stream',source=null,pinned=false,blobStorage}={}) {
  const data=bytes(input);
  if(!data||data.byteLength>MAX_ASSET_BYTES)fail('ASSET_LIMIT','Invalid asset or asset byte limit exceeded.');
  if(!['source','derived','cache'].includes(kind)||typeof mime!=='string'||mime.length>160||typeof pinned!=='boolean'||source!==null&&(typeof source!=='string'||source.length>4096))fail('INVALID_ASSET','Invalid asset metadata.');
  if(blobStorage!==undefined&&blobStorage!=='metadata')fail('INVALID_ASSET','The optional asset storage override must be metadata.');
  if(blobStorage==='metadata'&&data.byteLength>MAX_INLINE_ASSET_BYTES)fail('ASSET_LIMIT','Explicit inline assets must not exceed 64 KiB.');
  const definition={kind,mime,source,pinned,bytes:data.byteLength};assertSafeJson(definition,{maxBytes:8192});return {data,definition,blobStorage};
}
// Unique input bytes and their receipt commit in one IndexedDB transaction.
// OPFS remains an optional store for rebuildable derived/cache assets.
const importedBlobStorage=()=> 'metadata';

export function createProjectStore({metadata,indexedDB=globalThis.indexedDB,IDBKeyRange=globalThis.IDBKeyRange,name='aiesp-projects-v1',blobs=null,quotaBytes=DEFAULT_QUOTA,withLock,now=()=>new Date().toISOString()}={}) {
  metadata??=indexedDB?createIndexedDbProjectMetadata({indexedDB,IDBKeyRange,name}):createMemoryProjectMetadata({name});
  if(!Number.isSafeInteger(quotaBytes)||quotaBytes<1)fail('INVALID_QUOTA','Supply a positive project-storage byte budget.');
  if(blobs?.scope&&blobs.scope!==metadata.scope)fail('STORAGE_SCOPE_MISMATCH','Asset files and project metadata must use the same storage namespace.');
  if(blobs&&metadata.persistent&&!withLock&&!globalThis.navigator?.locks)fail('STORAGE_LOCK_UNAVAILABLE','OPFS project storage requires a cross-tab lock; IndexedDB-only storage remains available.');
  const locked=fn=>{const guarded=()=>{alive();return fn();};return withLock?withLock(guarded):globalThis.navigator?.locks?globalThis.navigator.locks.request(metadata.scope,guarded):localLock(metadata.scope,guarded);};
  const knownRevisions=new Map();let closed=false;
  const alive=()=>{if(closed)fail('STORAGE_CLOSED','Project storage is closed.');};
  const projectKey=id=>{if(typeof id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(id))fail('INVALID_PROJECT','Invalid stored project identity.');return `project/${id}`;};
  const assetKey=hash=>`asset/${validHash(hash)}`;
  const backend=()=>({backend:metadata.backend,persistent:!!metadata.persistent,warning:metadata.persistent?null:'Projects survive only this page session. Export a backup.'});
  const localHashes=project=>new Set(project.resources.filter(resource=>resource.storage==='local').map(resource=>resource.sha256));
  const projectBytes=project=>encoder.encode(exportProject(project)).byteLength;
  async function inventory() {
    const [projects,assets,control]=await Promise.all([metadata.list('project/'),metadata.list('asset/'),metadata.read('control/quota')]);
    const usedBytes=projects.reduce((sum,row)=>sum+row.value.bytes,0)+assets.reduce((sum,row)=>sum+row.value.bytes,0);
    if(!Number.isSafeInteger(usedBytes)||usedBytes<0||control&&control.value.usedBytes!==usedBytes)fail('STORAGE_CORRUPT','The project storage inventory is inconsistent.');
    return {projects,assets,control,usedBytes};
  }
  async function intactAsset(data,hash,value) {
    return !!data&&data.byteLength===value.bytes&&await hashProjectBytes(data)===hash;
  }
  async function storedAssetBytes(hash,value) {
    const reject=(code,message)=>{throw Object.assign(projectError(code,message),{assetSha256:hash,assetKind:value.kind,assetBytes:value.bytes,assetMime:value.mime});};
    const inline=value.blobStorage==='metadata'||value.kind==='source'?(await metadata.read(`blob/${hash}`))?.value:null;
    if(await intactAsset(inline,hash,value))return {data:inline,storage:'metadata'};
    if(blobs&&(value.blobStorage==='external'||value.kind==='source')) {
      const external=await blobs.get(hash);
      if(await intactAsset(external,hash,value))return {data:external,storage:'external'};
    }
    if(value.blobStorage==='external'&&!blobs)reject('STORAGE_UNAVAILABLE','The original project asset file store is not connected. Reconnect it or reimport the original project ZIP. Existing project metadata was retained.');
    reject('STORAGE_CORRUPT',value.kind==='source'
      ? 'Original project asset bytes are missing or damaged. Existing project metadata was retained. Reimport the original project ZIP or source file to recover them.'
      : 'Stored asset bytes do not match their receipt.');
  }
  async function unlinkRetiredFile(asset) {
    const active=await metadata.read(assetKey(asset.sha256));
    // A newer external import owns the filename. A metadata migration can retire
    // the old file only while its exact replacement bytes are safely committed.
    if(active) {
      if(active.value.blobStorage!=='metadata')return;
      const data=(await metadata.read(`blob/${asset.sha256}`))?.value;
      if(!await intactAsset(data,asset.sha256,active.value))fail('STORAGE_CORRUPT','A source migration has no verified replacement; its original file was retained.');
    }
    if(!blobs)fail('STORAGE_UNAVAILABLE','The asset file store is not connected.');
    await blobs.remove(asset.sha256);
  }
  async function budgetBatch(changes,delta,{exclude=[],retired=[]}={}) {
    const {assets,control,usedBytes}=await inventory(),evicted=[],excluded=new Set(exclude);let total=usedBytes+delta;
    const candidates=assets.filter(row=>!excluded.has(row.value.sha256)&&row.value.kind!=='source'&&!row.value.pinned&&row.value.references.length===0).sort((left,right)=>left.value.lastUsedAt.localeCompare(right.value.lastUsedAt));
    while(total>quotaBytes&&candidates.length) {
      const row=candidates.shift();evicted.push(row.value);total-=row.value.bytes;
      changes.push({key:row.key,expectedVersion:row.version,delete:true});
      if(row.value.blobStorage==='metadata'){const blob=await metadata.read(`blob/${row.value.sha256}`);if(blob)changes.push({key:blob.key,expectedVersion:blob.version,delete:true});}
    }
    if(total>quotaBytes&&delta>0)fail('STORAGE_QUOTA','The project storage budget is full. Source files, unique inputs and referenced assets were preserved.');
    if(total<0)fail('STORAGE_CORRUPT','The project storage inventory is inconsistent.');
    // A failed OPFS unlink keeps a recovery receipt. A later import of the same hash
    // takes precedence over garbage collection, so a reused source is never unlinked.
    const external=[...evicted,...retired].filter(asset=>asset.blobStorage==='external');
    for(const asset of external){const key=`garbage/${asset.sha256}`,previous=await metadata.read(key);changes.push({key,expectedVersion:versionOf(previous),value:{...asset,retiredAt:now()}});}
    changes.push({key:'control/quota',expectedVersion:versionOf(control),value:{usedBytes:total}});
    await metadata.batch(changes);
    const warnings=[];
    for(const asset of external)try{await unlinkRetiredFile(asset);const row=await metadata.read(`garbage/${asset.sha256}`);if(row)await metadata.batch([{key:row.key,expectedVersion:row.version,delete:true}]);}catch{warnings.push('An unlinked asset is pending file cleanup; its recovery receipt was retained.');}
    return {evicted:evicted.map(asset=>asset.sha256),warnings,usedBytes:total};
  }
  async function load(id) {
    alive();const row=await metadata.read(projectKey(id));if(!row)return null;
    const project=importProject(row.value.project);if(project.projectId!==id||row.value.bytes!==projectBytes(project))fail('STORAGE_CORRUPT','The stored project identity or byte receipt is invalid.');
    knownRevisions.set(id,project.revision);return project;
  }
  function expectedFor(project,options) {return Object.hasOwn(options,'expectedRevision')?options.expectedRevision:knownRevisions.get(project.projectId)??null;}
  async function stageAssetBytes(hash,data,storage,changes,written,existing) {
    // The caller verified these supplied bytes against the digest. Inline repair and
    // the asset receipt commit together; no older file or reference is discarded.
    if(storage==='metadata') {
      const key=`blob/${hash}`,row=await metadata.read(key),previous=row?.value;
      const intact=previous&&previous.byteLength===data.byteLength&&await hashProjectBytes(previous)===hash;
      if(!intact)changes.push({key,expectedVersion:versionOf(row),value:data});
      return !!existing&&(!intact||existing.value.blobStorage!=='metadata');
    }
    if(!blobs)fail('STORAGE_UNAVAILABLE','The project asset file store is not connected.');
    const previous=await blobs.get(hash);
    if(previous) {
      if(previous.byteLength!==data.byteLength||await hashProjectBytes(previous)!==hash)fail('STORAGE_CORRUPT','An existing asset is corrupt; keep the original input for recovery.');
      return false;
    }
    await blobs.put(hash,data);written.push(hash);return !!existing;
  }
  async function saveLocked(project,options={},staged=[]) {
    const expectedRevision=expectedFor(project,options),key=projectKey(project.projectId),previous=await metadata.read(key);
    if(previous?previous.value.project.revision!==expectedRevision:expectedRevision!==null)fail('PROJECT_CONFLICT','This project was changed or removed by another writer. Reload before saving.');
    if(previous) {
      const before=previous.value.project;
      if(project.revision<before.revision||project.epoch<before.epoch)fail('PROJECT_ROLLBACK','Apply an old version as a new change instead of rolling back its revision or running epoch.');
      if(project.createdAt!==before.createdAt)fail('PROJECT_IDENTITY_MISMATCH','An existing project must retain its original creation identity.');
      assertStoredControllerVersions(before,project);
      if(project.revision===before.revision) {
        const content=value=>({...value,epoch:0,updatedAt:'',workspace:{},...(value.controllers?{controllers:projectControllerContent(value)}:{})});
        if(JSON.stringify(canonical(content(project)))!==JSON.stringify(canonical(content(before))))fail('PROJECT_REVISION_REQUIRED','Source and executable configuration changes need a new project revision.');
      }
    }
    const oldHashes=previous?localHashes(previous.value.project):new Set(),newHashes=localHashes(project),allHashes=new Set([...oldHashes,...newHashes,...staged.map(item=>item.sha256)]),changes=[],written=[],retired=[];
    // A linked firmware build can be the only currently selected boot image.
    // Commit its bytes in the same IndexedDB transaction as the project, even
    // if unreferenced build outputs were first staged in the external cache.
    const builds=new Set(project.resources.filter(item=>item.type==='firmware-file'&&item.group==='build'&&item.storage==='local').map(item=>item.sha256));
    let delta=projectBytes(project)-(previous?.value.bytes||0);
    try {
      for(const hash of allHashes) {
        const row=await metadata.read(assetKey(hash)),imported=staged.find(item=>item.sha256===hash);
        if(!row&&!imported)fail('MISSING_ASSET','A referenced local asset is missing. Import its original bytes before saving.');
        let value=row?clone(row.value):{...imported.definition,sha256:hash,references:[],lastUsedAt:now(),blobStorage:imported.blobStorage||(imported.definition.kind==='source'?'metadata':blobs?'external':'metadata')};
        if(imported)value.kind='source';
        for(const resource of project.resources)if(resource.storage==='local'&&resource.sha256===hash&&resource.bytes!==undefined&&resource.bytes!==value.bytes)fail('ASSET_HASH_MISMATCH','A local resource size does not match its stored asset.');
        if(imported) {
          if(value.bytes!==imported.data.byteLength)fail('STORAGE_CORRUPT','The stored asset byte receipt is invalid.');
          if(imported.blobStorage==='metadata'||value.kind==='source')value.blobStorage='metadata';
          await stageAssetBytes(hash,imported.data,value.blobStorage,changes,written,row);
        } else if(newHashes.has(hash)) {
          const loaded=await storedAssetBytes(hash,value);
          if(value.kind==='source'||builds.has(hash)&&value.kind==='derived') {
            value.blobStorage='metadata';
            if(loaded.storage!=='metadata')await stageAssetBytes(hash,loaded.data,'metadata',changes,written,row);
          }
        }
        if(row?.value.blobStorage==='external'&&value.blobStorage==='metadata')retired.push(row.value);
        if(!row)delta+=value.bytes;
        value.references=value.references.filter(id=>id!==project.projectId);if(newHashes.has(hash))value.references.push(project.projectId);
        changes.push({key:assetKey(hash),expectedVersion:versionOf(row),value});
      }
      changes.push({key,expectedVersion:versionOf(previous),value:{project:clone(project),bytes:projectBytes(project)}});
      const result=await budgetBatch(changes,delta,{exclude:[...allHashes],retired});knownRevisions.set(project.projectId,project.revision);
      return {project:clone(project),...backend(),...result};
    } catch(error) {
      // Only this failed, uncommitted import is removed; no previously referenced source is touched.
      for(const hash of written)if(!await metadata.read(assetKey(hash)))try{await blobs.remove(hash);}catch{}
      throw storageFailure(error);
    }
  }
  const api={
    info:backend,
    load,
    async list(){alive();return (await metadata.list('project/')).map(row=>({projectId:row.value.project.projectId,name:row.value.project.name,revision:row.value.project.revision,updatedAt:row.value.project.updatedAt,bytes:row.value.bytes})).sort((left,right)=>right.updatedAt.localeCompare(left.updatedAt));},
    async save(project,options={}){alive();const candidate=importProject(project,options);return locked(()=>saveLocked(candidate,options));},
    async remove(id,options={}) {
      alive();return locked(async()=>{
        const key=projectKey(id),row=await metadata.read(key);if(!row)return false;
        const expected=Object.hasOwn(options,'expectedRevision')?options.expectedRevision:knownRevisions.get(id);
        if(row.value.project.revision!==expected)fail('PROJECT_CONFLICT','Read the latest project before removing it.');
        const changes=[{key,expectedVersion:row.version,delete:true}];
        for(const hash of localHashes(row.value.project)){const asset=await metadata.read(assetKey(hash));if(!asset)fail('STORAGE_CORRUPT','A project asset reference is missing.');changes.push({key:asset.key,expectedVersion:asset.version,value:{...asset.value,references:asset.value.references.filter(projectId=>projectId!==id)}});}
        await budgetBatch(changes,-row.value.bytes,{exclude:[...localHashes(row.value.project)]});knownRevisions.delete(id);return true;
      });
    },
    async putAsset(input,options={}) {
      if(typeof Blob!=='undefined'&&input instanceof Blob){if(input.size>MAX_ASSET_BYTES)fail('ASSET_LIMIT','The asset byte limit was exceeded.');options={mime:input.type||'application/octet-stream',...options};input=await input.arrayBuffer();}
      alive();const {data,definition,blobStorage}=assetDefinition(input,options),sha256=await hashProjectBytes(data);
      return locked(async()=>{
        const key=assetKey(sha256),existing=await metadata.read(key);
        if(existing) {
          if(existing.value.bytes!==data.byteLength)fail('STORAGE_CORRUPT','The stored asset byte receipt is invalid.');
          // A source import upgrades a rebuildable cache so LRU cannot discard the user's unique input.
          const value={...existing.value,kind:definition.kind==='source'?'source':existing.value.kind,pinned:definition.pinned||existing.value.pinned,lastUsedAt:now()},changes=[],written=[];
          if(blobStorage==='metadata'||value.kind==='source')value.blobStorage='metadata';
          try {
            const repaired=await stageAssetBytes(sha256,data,value.blobStorage,changes,written,existing);
            changes.push({key,expectedVersion:existing.version,value});
            const retired=existing.value.blobStorage==='external'&&value.blobStorage==='metadata'?[existing.value]:[];
            const result=await budgetBatch(changes,0,{exclude:[sha256],retired});
            return {...clone(value),storage:'local',deduplicated:true,repaired,...result};
          }catch(error){throw storageFailure(error);}
        }
        const value={...definition,sha256,references:[],lastUsedAt:now(),blobStorage:blobStorage||(definition.kind==='source'?'metadata':blobs?'external':'metadata')};
        const changes=[{key,expectedVersion:null,value}],written=[];
        try {
          await stageAssetBytes(sha256,data,value.blobStorage,changes,written,null);
          const result=await budgetBatch(changes,data.byteLength,{exclude:[sha256]});return {...clone(value),storage:'local',deduplicated:false,...result};
        }catch(error){if(written.length&&!await metadata.read(key))try{await blobs.remove(sha256);}catch{}throw storageFailure(error);}
      });
    },
    async getAsset(hash) {
      alive();return locked(async()=>{
        const row=await metadata.read(assetKey(hash));if(!row)return null;
        const {data,storage}=await storedAssetBytes(hash,row.value),value={...row.value,lastUsedAt:now()},changes=[],written=[];
        if(value.kind==='source') {
          value.blobStorage='metadata';
          if(storage!=='metadata')await stageAssetBytes(hash,data,'metadata',changes,written,row);
        }
        changes.push({key:row.key,expectedVersion:row.version,value});
        if(row.value.blobStorage==='external'&&value.blobStorage==='metadata')await budgetBatch(changes,0,{exclude:[hash],retired:[row.value]});
        else await metadata.batch(changes);
        return bytes(data);
      }).catch(error=>{throw storageFailure(error);});
    },
    async removeAsset(hash,{allowSource=false,allowPinned=false}={}) {
      alive();return locked(async()=>{
        const row=await metadata.read(assetKey(hash));if(!row)return false;
        if(row.value.references.length||row.value.kind==='source'&&!allowSource||row.value.pinned&&!allowPinned)fail('ASSET_IN_USE','Referenced, unique or pinned assets require an explicit preservation decision.');
        if(row.value.blobStorage==='external'&&!blobs)fail('STORAGE_UNAVAILABLE','The asset file store is not connected.');
        const changes=[{key:row.key,expectedVersion:row.version,delete:true}];
        if(row.value.blobStorage==='metadata'){const blob=await metadata.read(`blob/${hash}`);if(blob)changes.push({key:blob.key,expectedVersion:blob.version,delete:true});}
        await budgetBatch(changes,-row.value.bytes,{exclude:[hash],retired:[row.value]});return true;
      });
    },
    async usage(){alive();return locked(async()=>{const state=await inventory(),garbage=await metadata.list('garbage/');return {...backend(),usedBytes:state.usedBytes,quotaBytes,projects:state.projects.length,assets:state.assets.length,sourceBytes:state.assets.filter(row=>row.value.kind==='source').reduce((sum,row)=>sum+row.value.bytes,0),rebuildableBytes:state.assets.filter(row=>row.value.kind!=='source'&&!row.value.pinned&&!row.value.references.length).reduce((sum,row)=>sum+row.value.bytes,0),pendingFileCleanupBytes:garbage.reduce((sum,row)=>sum+row.value.bytes,0)};});},
    async collectGarbage(){alive();return locked(async()=>{let removed=0;const warnings=[];for(const row of await metadata.list('garbage/')){try{await unlinkRetiredFile(row.value);await metadata.batch([{key:row.key,expectedVersion:row.version,delete:true}]);removed++;}catch{warnings.push('An asset file is still pending cleanup; its recovery receipt remains.');}}return {removed,warnings};});},
    async exportBundle(projectOrId,{includeAssets=true,forbiddenValues=[]}={}) {
      alive();const project=typeof projectOrId==='string'?await load(projectOrId):importProject(projectOrId,{forbiddenValues});if(!project)fail('PROJECT_NOT_FOUND','This project is not stored.');validateProject(project,{forbiddenValues});
      const assets=[];
      if(includeAssets)for(const hash of localHashes(project)){const row=await metadata.read(assetKey(hash)),data=await api.getAsset(hash);if(!row||!data)fail('MISSING_ASSET','A local project input is missing.');assets.push({sha256:hash,bytes:data.byteLength,mime:row.value.mime,kind:'source',base64:base64Encode(data)});}
      const bundle={kind:'aiesp-project-bundle',schemaVersion:1,project,assets,includesLocalAssets:includeAssets};
      const text=JSON.stringify(bundle);if(encoder.encode(text).byteLength>MAX_BUNDLE_BYTES)fail('BUNDLE_LIMIT','The project bundle exceeds its byte budget.');return text+'\n';
    },
    async importBundle(input,options={}) {
      alive();let value=input;
      if(typeof input==='string'){if(encoder.encode(input).byteLength>MAX_BUNDLE_BYTES)fail('BUNDLE_LIMIT','The project bundle exceeds its byte budget.');try{value=JSON.parse(input);}catch{fail('INVALID_JSON','Cannot parse the project bundle.');}}
      assertSafeJson(value,{maxBytes:MAX_BUNDLE_BYTES});
      if(value?.kind!=='aiesp-project-bundle')return api.save(importProject(value,options),options);
      if(value.schemaVersion!==1||!Array.isArray(value.assets)||value.assets.length>2048)fail('INVALID_BUNDLE','Unsupported or invalid project bundle.');
      const project=importProject(value.project,options),staged=[],seen=new Set();
      for(const item of value.assets) {
        assertSafeJson(item,{maxBytes:Math.ceil(MAX_ASSET_BYTES/3)*4+8192});validHash(item.sha256);
        if(seen.has(item.sha256))fail('INVALID_BUNDLE','Duplicate bundled asset.');seen.add(item.sha256);
        const {data,definition}=assetDefinition(base64Decode(item.base64),{kind:'source',mime:item.mime});
        if(item.bytes!==data.byteLength||await hashProjectBytes(data)!==item.sha256)fail('ASSET_HASH_MISMATCH','A bundled asset does not match its receipt.');
        if(!localHashes(project).has(item.sha256))fail('INVALID_BUNDLE','The bundle contains an unrelated asset.');staged.push({sha256:item.sha256,data,definition,blobStorage:importedBlobStorage({data,definition})});
      }
      return locked(()=>saveLocked(project,options,staged));
    },
    async importArchive(input,assets,options={}) {
      alive();const project=importProject(input,options),references=localHashes(project),staged=[],seen=new Set();
      if(!Array.isArray(assets)||assets.length>2048)fail('INVALID_BUNDLE','Invalid project archive asset list.');
      for(const item of assets) {
        validHash(item?.sha256);
        if(seen.has(item.sha256)||!references.has(item.sha256))fail('INVALID_BUNDLE','The archive contains duplicate or unrelated assets.');
        seen.add(item.sha256);
        const {data,definition}=assetDefinition(item.data,{kind:'source',mime:item.mime});
        if(item.bytes!==data.byteLength||await hashProjectBytes(data)!==item.sha256)fail('ASSET_HASH_MISMATCH','An archived asset does not match its receipt.');
        staged.push({sha256:item.sha256,data,definition,blobStorage:importedBlobStorage({data,definition})});
      }
      return locked(()=>saveLocked(project,options,staged));
    },
    close(){closed=true;metadata.close();},
  };
  return api;
}

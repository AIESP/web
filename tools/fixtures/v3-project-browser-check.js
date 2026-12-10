// Invoke in a task-owned browser, reload the page, then invoke phase "reload".
// No emulator, user Flash/TF, public model service or manufacturer assets are used.
import {createProject,applyProjectChanges} from '../../web/platform/v3/project.js';
import {createProjectStore,createIndexedDbProjectMetadata,createOpfsProjectBlobs} from '../../web/platform/v3/project-storage.js';
const sessionKey='aiesp-v3-project-browser-check';
const assert=(condition,message)=>{if(!condition)throw Error(message);};
const deletes=name=>new Promise((resolve,reject)=>{const request=indexedDB.deleteDatabase(name);request.onsuccess=()=>resolve();request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('Task-owned test database is still open.'));});

export async function runV3ProjectBrowserCheck({phase='write'}={}) {
  assert(isSecureContext&&!!indexedDB&&!!navigator.storage?.getDirectory&&!!navigator.locks,'The browser needs real IndexedDB, OPFS and Web Locks support.');
  const stores=[],metadata=[],checks=[];
  const close=()=>{for(const store of stores)store.close();for(const adapter of metadata)adapter.close();};
  if(phase==='write') {
    const namespace=`aiesp-v3-browser-${crypto.randomUUID()}`,root=await navigator.storage.getDirectory(),directory=await root.getDirectoryHandle(namespace,{create:true}),names=[namespace,`${namespace}-bundle`,`${namespace}-opfs`,`${namespace}-cache`];
    try {
      const store=createProjectStore({name:names[0]}),other=createProjectStore({name:names[0]});stores.push(store,other);
      assert(store.info().backend==='indexeddb'&&store.info().persistent,'The project store did not select actual IndexedDB.');
      const model=await store.putAsset('model input'),project=createProject({projectId:'browser-project',name:'Browser project',files:{'main/main.c':'initial'},resources:[{id:'model',storage:'local',sha256:model.sha256,bytes:model.bytes}]});
      await store.save(project);const first=await store.load(project.projectId),second=await other.load(project.projectId);
      await store.save(applyProjectChanges(first,[{type:'writeFile',path:'main/main.c',content:'writer-a'}]).project);
      let conflict=false;try{await other.save(applyProjectChanges(second,[{type:'writeFile',path:'main/main.c',content:'writer-b'}]).project);}catch(error){conflict=error.code==='PROJECT_CONFLICT';}
      assert(conflict,'An independent browser store overwrote another source writer.');checks.push('indexeddb-writer-conflict');
      const adapter=createIndexedDbProjectMetadata({name:names[0]});metadata.push(adapter);
      await adapter.batch([{key:'transaction-check/a',expectedVersion:null,value:'original-a'},{key:'transaction-check/b',expectedVersion:null,value:'original-b'}]);
      let aborted=false;try{await adapter.batch([{key:'transaction-check/a',expectedVersion:1,value:'changed-a'},{key:'transaction-check/b',expectedVersion:null,value:'changed-b'}]);}catch(error){aborted=error.code==='STORAGE_CONFLICT';}
      assert(aborted&&(await adapter.read('transaction-check/a')).value==='original-a','IndexedDB failed to roll back a conflicting multi-record transaction.');checks.push('indexeddb-atomic-abort');
      const imported=createProjectStore({name:names[1]});stores.push(imported);await imported.importBundle(await store.exportBundle(project.projectId));
      assert(new TextDecoder().decode(await imported.getAsset(model.sha256))==='model input','The browser bundle did not restore its original asset.');checks.push('indexeddb-portable-bundle');
      const opfsBlobs=createOpfsProjectBlobs({name:names[2],directory}),opfs=createProjectStore({name:names[2],blobs:opfsBlobs});stores.push(opfs);
      const opfsAsset=await opfs.putAsset(new Uint8Array([7,4,2,8])),opfsProject=createProject({projectId:'opfs-project',name:'OPFS project',resources:[{id:'part',storage:'local',sha256:opfsAsset.sha256,bytes:4}]});
      await opfs.save(opfsProject);assert((await opfsBlobs.list()).includes(opfsAsset.sha256),'The source asset was not written to actual OPFS.');checks.push('opfs-source-persistence');
      const cacheBlobs=createOpfsProjectBlobs({name:names[3],directory}),cache=createProjectStore({name:names[3],blobs:cacheBlobs,quotaBytes:3});stores.push(cache);
      const old=await cache.putAsset(new Uint8Array([1,1,1]),{kind:'cache'}),fresh=await cache.putAsset(new Uint8Array([2,2,2]));
      assert(fresh.evicted.includes(old.sha256)&&!(await cacheBlobs.list()).includes(old.sha256),'OPFS LRU did not unlink its unreferenced cache file.');checks.push('opfs-cache-eviction');
      sessionStorage.setItem(sessionKey,JSON.stringify({namespace,names,modelHash:model.sha256,opfsHash:opfsAsset.sha256,checks}));
      return {ok:true,phase,checks,indexeddb:true,opfs:true};
    } finally {close();}
  }
  if(phase!=='reload')throw Error('Unknown storage browser check phase.');
  const saved=JSON.parse(sessionStorage.getItem(sessionKey)||'null');assert(saved,'Run the write phase before reloading this page.');
  const root=await navigator.storage.getDirectory();
  try {
    const store=createProjectStore({name:saved.names[0]});stores.push(store);
    assert((await store.load('browser-project')).files['main/main.c']==='writer-a','Project source did not survive a full page reload.');
    assert(new TextDecoder().decode(await store.getAsset(saved.modelHash))==='model input','IndexedDB asset bytes did not survive a full page reload.');checks.push('indexeddb-after-page-reload');
    const directory=await root.getDirectoryHandle(saved.namespace),blobs=createOpfsProjectBlobs({name:saved.names[2],directory}),opfs=createProjectStore({name:saved.names[2],blobs});stores.push(opfs);
    assert((await opfs.load('opfs-project')).resources[0].sha256===saved.opfsHash,'OPFS project reference did not survive a full page reload.');
    assert(JSON.stringify([...await opfs.getAsset(saved.opfsHash)])==='[7,4,2,8]','OPFS asset bytes did not survive a full page reload.');checks.push('opfs-after-page-reload');
    return {ok:true,phase,checks:[...saved.checks,...checks],indexeddb:true,opfs:true};
  } finally {
    close();for(const name of saved.names)await deletes(name);await root.removeEntry(saved.namespace,{recursive:true});sessionStorage.removeItem(sessionKey);
  }
}

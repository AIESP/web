import {createProject} from '../../web/platform/v3/project.js';
import {createProjectStore,createIndexedDbProjectMetadata,createOpfsProjectBlobs} from '../../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../../web/platform/v3/project-zip.js';

const key='aiesp-inline-assets-browser-check',mime='image/svg+xml',encoder=new TextEncoder();
const svg=encoder.encode('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><path d="M1 1h10v10H1z"/></svg>');
const original=encoder.encode('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle cx="4" cy="4" r="3"/></svg>');
const assert=(value,message)=>{if(!value)throw Error(message);};
const same=(a,b)=>a?.byteLength===b.byteLength&&a.every((value,index)=>value===b[index]);
const deleteDatabase=name=>new Promise((resolve,reject)=>{const request=indexedDB.deleteDatabase(name);request.onsuccess=()=>resolve();request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('The test database is still open.'));});

export async function runV3InlineAssetsBrowserCheck({phase='write'}={}) {
  assert(isSecureContext&&indexedDB&&navigator.storage?.getDirectory&&navigator.locks,'Real IndexedDB, OPFS and Web Locks are required.');
  const root=await navigator.storage.getDirectory(),stores=[];
  const saved=phase==='write'?{namespace:`aiesp-inline-${crypto.randomUUID()}`,checks:[]}:JSON.parse(sessionStorage.getItem(key)||'null');
  assert(saved,'Run the write phase before reloading.');
  if(phase==='write')saved.names=[saved.namespace,`${saved.namespace}-json`,`${saved.namespace}-zip`];
  sessionStorage.setItem(key,JSON.stringify(saved));
  const directory=await root.getDirectoryHandle(saved.namespace,{create:phase==='write'});
  const connect=name=>{
    const metadata=createIndexedDbProjectMetadata({name}),blobs=createOpfsProjectBlobs({name,directory}),store=createProjectStore({metadata,blobs});stores.push(store);return {metadata,blobs,store};
  };
  let retain=false;
  try {
    if(phase==='write') {
      const {metadata,blobs,store}=connect(saved.names[0]),asset=await store.putAsset(svg,{mime,blobStorage:'metadata'}),legacy=await store.putAsset(original,{kind:'derived',mime,source:'original.svg',pinned:true}),binary=await store.putAsset(new Uint8Array([7,4,2,8]));
      assert(asset.blobStorage==='metadata'&&!(await blobs.list()).includes(asset.sha256),'The explicit SVG asset was stored externally.');
      assert(binary.blobStorage==='external'&&(await blobs.list()).includes(binary.sha256),'The default binary asset did not use OPFS.');
      saved.checks.push('inline-svg-and-default-opfs');
      const resources=[asset,legacy].map((value,index)=>({id:`sticker-${index}`,type:'svg-sticker',storage:'local',sha256:value.sha256,bytes:value.bytes,mime}));
      resources.push({id:'binary',storage:'local',sha256:binary.sha256,bytes:binary.bytes});
      const project=createProject({projectId:'inline-browser-project',resources});await store.save(project);
      // Remove only this test's own file, reproducing an asset receipt whose OPFS
      // payload is absent. A forced real IndexedDB conflict must abort the repair.
      await blobs.remove(legacy.sha256);let corrupt=false;
      try{await store.getAsset(legacy.sha256);}catch(error){corrupt=error.code==='STORAGE_CORRUPT';}
      assert(corrupt,'Missing OPFS bytes were accepted as a valid asset.');
      const before=await metadata.read(`asset/${legacy.sha256}`),base=metadata.batch;
      await base([{key:'inline-check/conflict',expectedVersion:null,value:'retained'}]);
      metadata.batch=changes=>base([...changes,{key:'inline-check/conflict',expectedVersion:null,value:'must abort'}]);
      let conflict=false;try{await store.putAsset(original,{kind:'source',mime,blobStorage:'metadata'});}catch(error){conflict=error.code==='STORAGE_CONFLICT';}
      metadata.batch=base;
      assert(conflict&&!await metadata.read(`blob/${legacy.sha256}`),'A failed transaction left repaired bytes behind.');
      assert(JSON.stringify(await metadata.read(`asset/${legacy.sha256}`))===JSON.stringify(before),'A failed transaction changed the original asset receipt.');
      saved.checks.push('real-indexeddb-repair-rollback');
      const repaired=await store.putAsset(original,{kind:'source',mime,blobStorage:'metadata'});
      assert(repaired.repaired&&repaired.references.includes(project.projectId)&&repaired.source==='original.svg'&&repaired.pinned,'Repair lost a project reference or provenance.');
      assert(same(await store.getAsset(legacy.sha256),original),'Exact supplied bytes were not restored.');saved.checks.push('exact-hash-missing-file-repair');
      const json=connect(saved.names[1]);await json.store.importBundle(await store.exportBundle(project));
      const zip=connect(saved.names[2]),decoded=await readProjectZip(await createProjectZip(project,{getAsset:hash=>store.getAsset(hash)}));
      await zip.store.importArchive(decoded.project,decoded.assets);
      for(const restored of [json,zip]) {
        assert(same(await restored.store.getAsset(asset.sha256),svg)&&same(await restored.store.getAsset(legacy.sha256),original),'Restored SVG differs from its original bytes.');
        assert((await restored.metadata.read(`asset/${asset.sha256}`)).value.blobStorage==='metadata','Restored small SVG was stored in OPFS.');
        assert((await restored.blobs.list()).length===1,'The restored binary and SVG storage policies changed.');
      }
      saved.checks.push('json-and-zip-inline-restore');
      Object.assign(saved,{hashes:[asset.sha256,legacy.sha256],binaryHash:binary.sha256});sessionStorage.setItem(key,JSON.stringify(saved));retain=true;
      return {ok:true,phase,checks:saved.checks};
    }
    assert(phase==='reload','Unknown check phase.');
    for(const name of saved.names) {
      const {metadata,blobs,store}=connect(name);
      assert((await store.load('inline-browser-project')).resources.length===3,'The project did not survive a full page reload.');
      for(const [index,hash] of saved.hashes.entries()) {
        assert(same(await store.getAsset(hash),index===0?svg:original),'Inline SVG bytes did not survive a full page reload.');
        assert((await metadata.read(`asset/${hash}`)).value.blobStorage==='metadata','An SVG lost its inline storage receipt.');
        assert(!(await blobs.list()).includes(hash),'An inline SVG unexpectedly depends on an external file.');
      }
      assert(same(await store.getAsset(saved.binaryHash),new Uint8Array([7,4,2,8])),'The default OPFS binary changed after reloading.');
    }
    saved.checks.push('full-page-reload-all-three-stores');
    return {ok:true,phase,checks:saved.checks};
  } finally {
    for(const store of stores)store.close();
    if(!retain){for(const name of saved.names)await deleteDatabase(name);await root.removeEntry(saved.namespace,{recursive:true});sessionStorage.removeItem(key);}
  }
}

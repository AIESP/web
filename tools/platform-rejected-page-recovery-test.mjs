import test from 'node:test';
import assert from 'node:assert/strict';
import {createPageStateStore,mountPageAutosave,PAGE_STATE_KEY} from '../web/platform/page-state.js';
import {mountPageRecovery} from '../web/platform/page-recovery-ui.js';
import {validateScene} from '../web/platform/catalog.js';
const mutex=()=>{let tail=Promise.resolve();return {request(name,options,callback){const next=tail.then(callback);tail=next.catch(()=>{});return next;}};};
const sharedLocks=mutex();
const memory=()=>{const rows=new Map();return {rows,get length(){return rows.size;},key:i=>[...rows.keys()][i]??null,getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,String(v))};};
const catalog={products:[{id:'test-host',controls:[],runtime:{status:'partial',board:'test'},interfaces:[{id:'expansion',external:true,pins:[{name:'G5',gpio:5},{name:'G38',gpio:38},{name:'3V3'}]}]}],accessories:[{id:'test-gps',model:{id:'uart-nmea'}}],firmwares:[]};
const good={schemaVersion:'1',productId:'test-host',firmware:null,accessories:[],keyMapping:{},view:{mode:'studio',deviceView:'3d'}},bad={...good,accessories:[{id:'gps',catalogId:'test-gps',parameters:{},wiring:{mode:'physical',port:'uart1',connectorId:'expansion',rx:47,tx:5}}]};
const valid=s=>validateScene(s,catalog).valid,value=marker=>({scene:structuredClone(good),ui:{marker}}),raw=(marker,identity='workbench')=>JSON.stringify({version:1,identity,savedAt:10,scene:bad,ui:{marker,text:'原稿\r\n保持字节'}},null,2)+'\n';
function rejectedFixture({tab='tab-original',persistent='persistent-original',locks=sharedLocks}={}){const storage=memory(),sessionStorage=memory();if(tab)sessionStorage.setItem(PAGE_STATE_KEY,raw(tab));if(persistent)storage.setItem(PAGE_STATE_KEY,raw(persistent));return {storage,sessionStorage,store:createPageStateStore({locks,storage,sessionStorage,validateScene:valid,now:()=>20})};}
class Node extends EventTarget{constructor(doc){super();this.ownerDocument=doc;this.children=[];this.style={};this.hidden=false;this.textContent='';}append(...nodes){this.children.push(...nodes);for(const n of nodes)n.parent=this;}after(node){this.parent?.append(node);}setAttribute(k,v){this[k]=v;}remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}}
class Document extends EventTarget{constructor(){super();this.hidden=false;}createElement(){return new Node(this);}}
function uiHarness(store,current=value('fallback')){const document=new Document(),window=new EventTarget();window.document=document;window.setTimeout=setTimeout;window.clearTimeout=clearTimeout;const parent=new Node(document),status=new Node(document),menu=new Node(document);parent.append(status,menu);const downloads=[],statuses=[];const autosave=mountPageAutosave({window,document,snapshot:()=>current,store,onError:e=>statuses.push(e.code)});const ui=mountPageRecovery({statusNode:status,menu,store,snapshot:()=>current,download:(name,content)=>downloads.push({name,content}),onStatus:s=>statuses.push(s),onContinue:()=>autosave.flush(),window});const find=id=>{const search=n=>n.id===id?n:n.children.map(search).find(Boolean);return search(parent);};return {ui,autosave,downloads,statuses,find};}

test('actual read → fallback autosave → export → explicit valid replacement retains both conflicting originals durably',async()=>{
 const{storage,sessionStorage,store}=rejectedFixture(),a=sessionStorage.getItem(PAGE_STATE_KEY),b=storage.getItem(PAGE_STATE_KEY);assert.equal(store.read(),null);assert.equal(store.readRejected().length,2);
 const h=uiHarness(store);h.autosave.flush();assert.equal(sessionStorage.getItem(PAGE_STATE_KEY),a);assert.equal(storage.getItem(PAGE_STATE_KEY),b);assert.equal(h.find('page-recovery').hidden,false);
 h.find('export-original-page').onclick();const exported=JSON.parse(h.downloads[0].content);assert.deepEqual(exported.pages.map(p=>p.raw),[a,b]);
 await h.find('use-current-page').onclick();assert.equal(h.find('page-recovery').hidden,true);assert.equal(store.readRejected().length,0);assert.deepEqual(store.read().scene,good);
 const reopened=createPageStateStore({locks:sharedLocks,storage,validateScene:valid}),archives=reopened.readArchived();assert.deepEqual(archives.map(p=>p.raw),[a,b]);assert.equal(h.find('export-retained-pages').hidden,false);h.find('export-retained-pages').onclick();assert.deepEqual(JSON.parse(h.downloads[1].content).pages.map(p=>p.raw),[a,b]);
 h.ui.dispose();h.autosave.dispose();
});
test('a single original export is byte-for-byte, and archives stay available after a normal page reload',async()=>{
 const{storage,store}=rejectedFixture({tab:null}),original=storage.getItem(PAGE_STATE_KEY),h=uiHarness(store);h.find('export-original-page').onclick();assert.equal(h.downloads[0].content,original);await h.find('use-current-page').onclick();h.ui.dispose();h.autosave.dispose();
 const reopened=createPageStateStore({locks:sharedLocks,storage,validateScene:valid}),next=uiHarness(reopened);assert.equal(next.find('page-recovery').hidden,true);assert.equal(next.find('export-retained-pages').hidden,false);next.find('export-retained-pages').onclick();assert.equal(next.downloads[0].content,original);next.ui.dispose();next.autosave.dispose();
});
test('same original present in tab and persistent storage is deduplicated without normalizing its raw bytes',async()=>{
 const{storage,sessionStorage,store}=rejectedFixture();sessionStorage.setItem(PAGE_STATE_KEY,storage.getItem(PAGE_STATE_KEY));assert.deepEqual(store.readRejected()[0].areas,['tab','persistent']);await store.replaceRejected(value('new'));assert.equal(store.readArchived().length,1);
});
test('a current-valid tab does not hide a rejected persistent version, and replacement archives it first',async()=>{
 const{storage,sessionStorage,store}=rejectedFixture();const original=storage.getItem(PAGE_STATE_KEY);sessionStorage.setItem(PAGE_STATE_KEY,JSON.stringify({version:1,identity:'workbench',savedAt:15,...value('valid-tab')}));assert.equal(store.read().ui.marker,'valid-tab');assert.equal(store.readRejected().length,1);assert.throws(()=>store.write(value('autosave')),e=>e.code==='PAGE_STATE_REVIEW_REQUIRED');await store.replaceRejected(value('chosen'));assert.equal(store.readArchived()[0].raw,original);
});
test('archive storage failure never replaces either active original',async()=>{
 const f=rejectedFixture(),a=f.sessionStorage.getItem(PAGE_STATE_KEY),b=f.storage.getItem(PAGE_STATE_KEY),set=f.storage.setItem;f.storage.setItem=(k,v)=>{if(k.includes(':rejected-pages:v1:'))throw Error('quota');set(k,v);};const h=uiHarness(f.store);await h.find('use-current-page').onclick();assert.equal(f.sessionStorage.getItem(PAGE_STATE_KEY),a);assert.equal(f.storage.getItem(PAGE_STATE_KEY),b);assert.equal(h.find('page-recovery').hidden,false);assert.equal(h.find('page-recovery').children.at(-1).hidden,false);h.ui.dispose();h.autosave.dispose();
});
test('catalog-invalid scenes cannot be accepted by the explicit replacement method',async()=>{
 const{storage,store}=rejectedFixture({tab:null}),original=storage.getItem(PAGE_STATE_KEY);await assert.rejects(()=>store.replaceRejected({scene:bad,ui:{}}),/no longer valid/);assert.equal(storage.getItem(PAGE_STATE_KEY),original);assert.equal(store.readArchived().length,0);
});
test('another identity cannot see rejected or archived data and does not inherit its warning',async()=>{
 const{storage,store}=rejectedFixture({tab:null});const other=createPageStateStore({locks:sharedLocks,storage,identity:'shared:another',validateScene:valid});assert.equal(other.read(),null);assert.deepEqual(other.readRejected(),[]);const h=uiHarness(other);assert.equal(h.find('page-recovery').hidden,true);assert.equal(h.find('export-retained-pages').hidden,true);h.ui.dispose();h.autosave.dispose();await store.replaceRejected(value('new'));assert.equal(other.readArchived().length,0);
});
test('a concurrent tab update during archive commit is not silently overwritten',async()=>{
 const{storage,sessionStorage,store}=rejectedFixture(),newOriginal=raw('changed-elsewhere'),b=storage.getItem(PAGE_STATE_KEY),set=storage.setItem;storage.setItem=(k,v)=>{set(k,v);if(k.includes(':rejected-pages:v1:'))sessionStorage.setItem(PAGE_STATE_KEY,newOriginal);};await assert.rejects(()=>store.replaceRejected(value('new')),e=>e.code==='PAGE_STATE_CONFLICT');assert.equal(sessionStorage.getItem(PAGE_STATE_KEY),newOriginal);assert.equal(storage.getItem(PAGE_STATE_KEY),b);assert.equal(store.readArchived().length,2);
});
test('a transient read error after detecting an original does not let fallback autosave overwrite it',async()=>{
 const{storage,store}=rejectedFixture({tab:null}),original=storage.getItem(PAGE_STATE_KEY),get=storage.getItem;store.read();storage.getItem=k=>{if(k===PAGE_STATE_KEY)throw Error('temporary');return get(k);};assert.throws(()=>store.write(value('fallback')),e=>e.code==='PAGE_STATE_REVIEW_REQUIRED');storage.getItem=get;assert.equal(storage.getItem(PAGE_STATE_KEY),original);
});
test('malformed, oversized and wrong-version envelopes do not create the targeted recovery prompt',async()=>{
 for(const value of ['{',JSON.stringify({version:2,identity:'workbench',savedAt:1,scene:bad,ui:{}}),'x'.repeat(524289)]){const storage=memory();storage.setItem(PAGE_STATE_KEY,value);const store=createPageStateStore({locks:sharedLocks,storage,validateScene:valid});assert.equal(store.read(),null);assert.deepEqual(store.readRejected(),[]);const h=uiHarness(store);assert.equal(h.find('page-recovery').hidden,true);h.ui.dispose();h.autosave.dispose();}
});
test('ordinary current-valid read/write/autosave flow has no recovery UI and does not create an archive',async()=>{
 const storage=memory(),store=createPageStateStore({locks:sharedLocks,storage,validateScene:valid,now:()=>1}),v=value('normal');store.write(v);assert.deepEqual(store.read(),v);const h=uiHarness(store,v);h.autosave.flush();assert.equal(h.find('page-recovery').hidden,true);assert.equal(h.find('export-retained-pages').hidden,true);assert.deepEqual(store.readArchived(),[]);h.ui.dispose();h.autosave.dispose();
});
test('append-only archives retain a record written by another tab during the same replacement',async()=>{
 const{storage,store}=rejectedFixture(),set=storage.setItem,other=raw('parallel-original');let inserted=false;
 storage.setItem=(key,value)=>{set(key,value);if(!inserted&&key.includes(':rejected-pages:v1:')){inserted=true;set(PAGE_STATE_KEY+':rejected-pages:v1:parallel',JSON.stringify({version:1,archivedAt:19,raw:other}));}};
 await store.replaceRejected(value('current'));assert.equal(store.readArchived().length,3);assert.ok(store.readArchived().some(record=>record.raw===other));
});
test('archive and rejected-data identities remain separate when two identities use the same storage key',async()=>{
 const{storage,store}=rejectedFixture({tab:null}),a=storage.getItem(PAGE_STATE_KEY);await store.replaceRejected(value('a'));
 const b=raw('another-identity','shared:another');storage.setItem(PAGE_STATE_KEY,b);const second=createPageStateStore({locks:sharedLocks,storage,identity:'shared:another',validateScene:valid});assert.equal(second.readRejected()[0].raw,b);assert.equal(second.readArchived().length,0);await second.replaceRejected(value('b'));assert.deepEqual(store.readArchived().map(r=>r.raw),[a]);assert.deepEqual(second.readArchived().map(r=>r.raw),[b]);
});
test('a full archive blocks replacement without evicting an earlier original',async()=>{
 const{storage,store}=rejectedFixture({tab:null}),original=storage.getItem(PAGE_STATE_KEY);
 for(let i=0;i<32;i++)storage.setItem(PAGE_STATE_KEY+':rejected-pages:v1:older-'+i,JSON.stringify({version:1,archivedAt:i,raw:raw('older-'+i)}));
 const first=storage.getItem(PAGE_STATE_KEY+':rejected-pages:v1:older-0');await assert.rejects(()=>store.replaceRejected(value('current')),e=>e.code==='PAGE_ARCHIVE_FULL');assert.equal(storage.getItem(PAGE_STATE_KEY),original);assert.equal(storage.getItem(PAGE_STATE_KEY+':rejected-pages:v1:older-0'),first);assert.equal(store.readArchived().length,32);
});

const archivePrefix=PAGE_STATE_KEY+':rejected-pages:v1:';
const fillArchive=(storage,count,size=0)=>{for(let i=0;i<count;i++)storage.setItem(archivePrefix+'old-'+i,JSON.stringify({version:1,archivedAt:i,raw:raw('old-'+i+'x'.repeat(size))}));};
const archiveBytes=storage=>[...storage.rows].filter(([key])=>key.startsWith(archivePrefix)).reduce((sum,[,value])=>sum+new TextEncoder().encode(value).length,0);

test('two concurrent replacements reserve the final archive slots under one shared lock',async()=>{
 const storage=memory(),a=memory(),b=memory(),locks=mutex(),original=raw('shared-original'),ra=raw('tab-a'),rb=raw('tab-b');storage.setItem(PAGE_STATE_KEY,original);a.setItem(PAGE_STATE_KEY,ra);b.setItem(PAGE_STATE_KEY,rb);fillArchive(storage,30);
 const before=new Map(storage.rows),first=createPageStateStore({storage,sessionStorage:a,validateScene:valid,locks}),second=createPageStateStore({storage,sessionStorage:b,validateScene:valid,locks}),results=await Promise.allSettled([first.replaceRejected(value('chosen-a')),second.replaceRejected(value('chosen-b'))]);
 assert.equal(results[0].status,'fulfilled');assert.equal(results[1].status,'rejected');assert.equal(results[1].reason.code,'PAGE_ARCHIVE_FULL');assert.equal(first.readArchived().length,32);assert.equal(b.getItem(PAGE_STATE_KEY),rb);assert.deepEqual(second.readRejected().map(x=>x.raw),[rb]);
 for(const[key,raw]of before)if(key.startsWith(archivePrefix))assert.equal(storage.getItem(key),raw);assert.ok(first.readArchived().some(x=>x.raw===ra));assert.ok(first.readArchived().some(x=>x.raw===original));assert.ok(archiveBytes(storage)<=2097152);
});
test('concurrent replacements share the byte budget across different page identities',async()=>{
 const storage=memory(),a=memory(),b=memory(),locks=mutex(),original=raw('shared-original','shared:second'),ra=raw('tab-a'+'x'.repeat(150000)),rb=raw('tab-b'+'x'.repeat(150000),'shared:second');storage.setItem(PAGE_STATE_KEY,original);a.setItem(PAGE_STATE_KEY,ra);b.setItem(PAGE_STATE_KEY,rb);fillArchive(storage,10,190000);
 const first=createPageStateStore({storage,sessionStorage:a,validateScene:valid,locks}),second=createPageStateStore({storage,sessionStorage:b,identity:'shared:second',validateScene:valid,locks}),results=await Promise.allSettled([first.replaceRejected(value('a')),second.replaceRejected(value('b'))]);
 assert.equal(results[0].status,'fulfilled');assert.equal(results[1].status,'rejected');assert.equal(results[1].reason.code,'PAGE_ARCHIVE_FULL');assert.ok(archiveBytes(storage)<=2097152);assert.equal(b.getItem(PAGE_STATE_KEY),rb);assert.ok(second.readRejected().some(x=>x.raw===rb));
});
test('a writer bypassing the lock cannot cause a successful replacement beyond the count limit',async()=>{
 const f=rejectedFixture({tab:null}),original=f.storage.getItem(PAGE_STATE_KEY);fillArchive(f.storage,31);const before=new Map(f.storage.rows),set=f.storage.setItem;let inserted=false;
 f.storage.setItem=(key,value)=>{set(key,value);if(!inserted&&key.startsWith(archivePrefix)){inserted=true;set(archivePrefix+'parallel',JSON.stringify({version:1,archivedAt:1,raw:raw('parallel')}));}};
 await assert.rejects(()=>f.store.replaceRejected(value('current')),e=>e.code==='PAGE_ARCHIVE_FULL');assert.equal(f.storage.getItem(PAGE_STATE_KEY),original);assert.equal(f.store.readArchived().length,33,'append-only originals are retained, never evicted to hide overflow from an uncoordinated writer');for(const[key,value]of before)assert.equal(f.storage.getItem(key),value);
});
test('a writer bypassing the lock cannot cause a successful replacement beyond the byte limit',async()=>{
 const f=rejectedFixture(),a=f.sessionStorage.getItem(PAGE_STATE_KEY),b=f.storage.getItem(PAGE_STATE_KEY);fillArchive(f.storage,10,200000);const set=f.storage.setItem;let inserted=false;
 f.storage.setItem=(key,value)=>{set(key,value);if(!inserted&&key.startsWith(archivePrefix)){inserted=true;set(archivePrefix+'parallel',JSON.stringify({version:1,archivedAt:1,raw:raw('parallel'+'x'.repeat(200000))}));}};
 await assert.rejects(()=>f.store.replaceRejected(value('current')),e=>e.code==='PAGE_ARCHIVE_FULL');assert.ok(archiveBytes(f.storage)>2097152);assert.equal(f.sessionStorage.getItem(PAGE_STATE_KEY),a);assert.equal(f.storage.getItem(PAGE_STATE_KEY),b);assert.ok(f.store.readArchived().some(x=>x.raw===raw('parallel'+'x'.repeat(200000))));
});
test('missing cross-tab locks preserves active originals and leaves targeted export available',async()=>{
 const f=rejectedFixture({locks:null}),a=f.sessionStorage.getItem(PAGE_STATE_KEY),b=f.storage.getItem(PAGE_STATE_KEY),h=uiHarness(f.store);await h.find('use-current-page').onclick();assert.equal(f.sessionStorage.getItem(PAGE_STATE_KEY),a);assert.equal(f.storage.getItem(PAGE_STATE_KEY),b);assert.equal(f.store.readArchived().length,0);assert.equal(h.find('page-recovery').hidden,false);assert.equal(h.find('use-current-page').disabled,false);h.find('export-original-page').onclick();assert.deepEqual(JSON.parse(h.downloads[0].content).pages.map(p=>p.raw),[a,b]);h.ui.dispose();h.autosave.dispose();
});
test('recovery UI waits for the archive lock before reporting success or allowing autosave',async()=>{
 let release;const wait=new Promise(resolve=>release=resolve),locks={async request(name,options,callback){await wait;return callback();}},f=rejectedFixture({locks}),a=f.sessionStorage.getItem(PAGE_STATE_KEY),b=f.storage.getItem(PAGE_STATE_KEY),h=uiHarness(f.store),pending=h.find('use-current-page').onclick();
 assert.equal(h.find('use-current-page').disabled,true);assert.equal(h.find('page-recovery').hidden,false);h.autosave.flush();assert.equal(f.sessionStorage.getItem(PAGE_STATE_KEY),a);assert.equal(f.storage.getItem(PAGE_STATE_KEY),b);release();await pending;assert.equal(h.find('use-current-page').disabled,false);assert.equal(h.find('page-recovery').hidden,true);assert.deepEqual(f.store.read().scene,good);assert.equal(f.store.readArchived().length,2);h.ui.dispose();h.autosave.dispose();
});

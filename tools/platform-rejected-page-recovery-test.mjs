import test from 'node:test';
import assert from 'node:assert/strict';
import {createPageStateStore,mountPageAutosave,PAGE_STATE_KEY} from '../web/platform/page-state.js';
import {mountPageRecovery} from '../web/platform/page-recovery-ui.js';
import {validateScene} from '../web/platform/catalog.js';
const memory=()=>{const rows=new Map();return {rows,get length(){return rows.size;},key:i=>[...rows.keys()][i]??null,getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,String(v))};};
const catalog={products:[{id:'test-host',controls:[],runtime:{status:'partial',board:'test'},interfaces:[{id:'expansion',external:true,pins:[{name:'G5',gpio:5},{name:'G38',gpio:38},{name:'3V3'}]}]}],accessories:[{id:'test-gps',model:{id:'uart-nmea'}}],firmwares:[]};
const good={schemaVersion:'1',productId:'test-host',firmware:null,accessories:[],keyMapping:{},view:{mode:'studio',deviceView:'3d'}},bad={...good,accessories:[{id:'gps',catalogId:'test-gps',parameters:{},wiring:{mode:'physical',port:'uart1',connectorId:'expansion',rx:47,tx:5}}]};
const valid=s=>validateScene(s,catalog).valid,value=marker=>({scene:structuredClone(good),ui:{marker}}),raw=(marker,identity='workbench')=>JSON.stringify({version:1,identity,savedAt:10,scene:bad,ui:{marker,text:'原稿\r\n保持字节'}},null,2)+'\n';
function rejectedFixture({tab='tab-original',persistent='persistent-original'}={}){const storage=memory(),sessionStorage=memory();if(tab)sessionStorage.setItem(PAGE_STATE_KEY,raw(tab));if(persistent)storage.setItem(PAGE_STATE_KEY,raw(persistent));return {storage,sessionStorage,store:createPageStateStore({storage,sessionStorage,validateScene:valid,now:()=>20})};}
class Node extends EventTarget{constructor(doc){super();this.ownerDocument=doc;this.children=[];this.style={};this.hidden=false;this.textContent='';}append(...nodes){this.children.push(...nodes);for(const n of nodes)n.parent=this;}after(node){this.parent?.append(node);}setAttribute(k,v){this[k]=v;}remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}}
class Document extends EventTarget{constructor(){super();this.hidden=false;}createElement(){return new Node(this);}}
function uiHarness(store,current=value('fallback')){const document=new Document(),window=new EventTarget();window.document=document;window.setTimeout=setTimeout;window.clearTimeout=clearTimeout;const parent=new Node(document),status=new Node(document),menu=new Node(document);parent.append(status,menu);const downloads=[],statuses=[];const autosave=mountPageAutosave({window,document,snapshot:()=>current,store,onError:e=>statuses.push(e.code)});const ui=mountPageRecovery({statusNode:status,menu,store,snapshot:()=>current,download:(name,content)=>downloads.push({name,content}),onStatus:s=>statuses.push(s),onContinue:()=>autosave.flush(),window});const find=id=>{const search=n=>n.id===id?n:n.children.map(search).find(Boolean);return search(parent);};return {ui,autosave,downloads,statuses,find};}

test('actual read → fallback autosave → export → explicit valid replacement retains both conflicting originals durably',()=>{
 const{storage,sessionStorage,store}=rejectedFixture(),a=sessionStorage.getItem(PAGE_STATE_KEY),b=storage.getItem(PAGE_STATE_KEY);assert.equal(store.read(),null);assert.equal(store.readRejected().length,2);
 const h=uiHarness(store);h.autosave.flush();assert.equal(sessionStorage.getItem(PAGE_STATE_KEY),a);assert.equal(storage.getItem(PAGE_STATE_KEY),b);assert.equal(h.find('page-recovery').hidden,false);
 h.find('export-original-page').onclick();const exported=JSON.parse(h.downloads[0].content);assert.deepEqual(exported.pages.map(p=>p.raw),[a,b]);
 h.find('use-current-page').onclick();assert.equal(h.find('page-recovery').hidden,true);assert.equal(store.readRejected().length,0);assert.deepEqual(store.read().scene,good);
 const reopened=createPageStateStore({storage,validateScene:valid}),archives=reopened.readArchived();assert.deepEqual(archives.map(p=>p.raw),[a,b]);assert.equal(h.find('export-retained-pages').hidden,false);h.find('export-retained-pages').onclick();assert.deepEqual(JSON.parse(h.downloads[1].content).pages.map(p=>p.raw),[a,b]);
 h.ui.dispose();h.autosave.dispose();
});
test('a single original export is byte-for-byte, and archives stay available after a normal page reload',()=>{
 const{storage,store}=rejectedFixture({tab:null}),original=storage.getItem(PAGE_STATE_KEY),h=uiHarness(store);h.find('export-original-page').onclick();assert.equal(h.downloads[0].content,original);h.find('use-current-page').onclick();h.ui.dispose();h.autosave.dispose();
 const reopened=createPageStateStore({storage,validateScene:valid}),next=uiHarness(reopened);assert.equal(next.find('page-recovery').hidden,true);assert.equal(next.find('export-retained-pages').hidden,false);next.find('export-retained-pages').onclick();assert.equal(next.downloads[0].content,original);next.ui.dispose();next.autosave.dispose();
});
test('same original present in tab and persistent storage is deduplicated without normalizing its raw bytes',()=>{
 const{storage,sessionStorage,store}=rejectedFixture();sessionStorage.setItem(PAGE_STATE_KEY,storage.getItem(PAGE_STATE_KEY));assert.deepEqual(store.readRejected()[0].areas,['tab','persistent']);store.replaceRejected(value('new'));assert.equal(store.readArchived().length,1);
});
test('a current-valid tab does not hide a rejected persistent version, and replacement archives it first',()=>{
 const{storage,sessionStorage,store}=rejectedFixture();const original=storage.getItem(PAGE_STATE_KEY);sessionStorage.setItem(PAGE_STATE_KEY,JSON.stringify({version:1,identity:'workbench',savedAt:15,...value('valid-tab')}));assert.equal(store.read().ui.marker,'valid-tab');assert.equal(store.readRejected().length,1);assert.throws(()=>store.write(value('autosave')),e=>e.code==='PAGE_STATE_REVIEW_REQUIRED');store.replaceRejected(value('chosen'));assert.equal(store.readArchived()[0].raw,original);
});
test('archive storage failure never replaces either active original',()=>{
 const f=rejectedFixture(),a=f.sessionStorage.getItem(PAGE_STATE_KEY),b=f.storage.getItem(PAGE_STATE_KEY),set=f.storage.setItem;f.storage.setItem=(k,v)=>{if(k.includes(':rejected-pages:v1:'))throw Error('quota');set(k,v);};const h=uiHarness(f.store);h.find('use-current-page').onclick();assert.equal(f.sessionStorage.getItem(PAGE_STATE_KEY),a);assert.equal(f.storage.getItem(PAGE_STATE_KEY),b);assert.equal(h.find('page-recovery').hidden,false);assert.equal(h.find('page-recovery').children.at(-1).hidden,false);h.ui.dispose();h.autosave.dispose();
});
test('catalog-invalid scenes cannot be accepted by the explicit replacement method',()=>{
 const{storage,store}=rejectedFixture({tab:null}),original=storage.getItem(PAGE_STATE_KEY);assert.throws(()=>store.replaceRejected({scene:bad,ui:{}}),/no longer valid/);assert.equal(storage.getItem(PAGE_STATE_KEY),original);assert.equal(store.readArchived().length,0);
});
test('another identity cannot see rejected or archived data and does not inherit its warning',()=>{
 const{storage,store}=rejectedFixture({tab:null});const other=createPageStateStore({storage,identity:'shared:another',validateScene:valid});assert.equal(other.read(),null);assert.deepEqual(other.readRejected(),[]);const h=uiHarness(other);assert.equal(h.find('page-recovery').hidden,true);assert.equal(h.find('export-retained-pages').hidden,true);h.ui.dispose();h.autosave.dispose();store.replaceRejected(value('new'));assert.equal(other.readArchived().length,0);
});
test('a concurrent tab update during archive commit is not silently overwritten',()=>{
 const{storage,sessionStorage,store}=rejectedFixture(),newOriginal=raw('changed-elsewhere'),b=storage.getItem(PAGE_STATE_KEY),set=storage.setItem;storage.setItem=(k,v)=>{set(k,v);if(k.includes(':rejected-pages:v1:'))sessionStorage.setItem(PAGE_STATE_KEY,newOriginal);};assert.throws(()=>store.replaceRejected(value('new')),e=>e.code==='PAGE_STATE_CONFLICT');assert.equal(sessionStorage.getItem(PAGE_STATE_KEY),newOriginal);assert.equal(storage.getItem(PAGE_STATE_KEY),b);assert.equal(store.readArchived().length,2);
});
test('a transient read error after detecting an original does not let fallback autosave overwrite it',()=>{
 const{storage,store}=rejectedFixture({tab:null}),original=storage.getItem(PAGE_STATE_KEY),get=storage.getItem;store.read();storage.getItem=k=>{if(k===PAGE_STATE_KEY)throw Error('temporary');return get(k);};assert.throws(()=>store.write(value('fallback')),e=>e.code==='PAGE_STATE_REVIEW_REQUIRED');storage.getItem=get;assert.equal(storage.getItem(PAGE_STATE_KEY),original);
});
test('malformed, oversized and wrong-version envelopes do not create the targeted recovery prompt',()=>{
 for(const value of ['{',JSON.stringify({version:2,identity:'workbench',savedAt:1,scene:bad,ui:{}}),'x'.repeat(524289)]){const storage=memory();storage.setItem(PAGE_STATE_KEY,value);const store=createPageStateStore({storage,validateScene:valid});assert.equal(store.read(),null);assert.deepEqual(store.readRejected(),[]);const h=uiHarness(store);assert.equal(h.find('page-recovery').hidden,true);h.ui.dispose();h.autosave.dispose();}
});
test('ordinary current-valid read/write/autosave flow has no recovery UI and does not create an archive',()=>{
 const storage=memory(),store=createPageStateStore({storage,validateScene:valid,now:()=>1}),v=value('normal');store.write(v);assert.deepEqual(store.read(),v);const h=uiHarness(store,v);h.autosave.flush();assert.equal(h.find('page-recovery').hidden,true);assert.equal(h.find('export-retained-pages').hidden,true);assert.deepEqual(store.readArchived(),[]);h.ui.dispose();h.autosave.dispose();
});
test('append-only archives retain a record written by another tab during the same replacement',()=>{
 const{storage,store}=rejectedFixture(),set=storage.setItem,other=raw('parallel-original');let inserted=false;
 storage.setItem=(key,value)=>{set(key,value);if(!inserted&&key.includes(':rejected-pages:v1:')){inserted=true;set(PAGE_STATE_KEY+':rejected-pages:v1:parallel',JSON.stringify({version:1,archivedAt:19,raw:other}));}};
 store.replaceRejected(value('current'));assert.equal(store.readArchived().length,3);assert.ok(store.readArchived().some(record=>record.raw===other));
});
test('archive and rejected-data identities remain separate when two identities use the same storage key',()=>{
 const{storage,store}=rejectedFixture({tab:null}),a=storage.getItem(PAGE_STATE_KEY);store.replaceRejected(value('a'));
 const b=raw('another-identity','shared:another');storage.setItem(PAGE_STATE_KEY,b);const second=createPageStateStore({storage,identity:'shared:another',validateScene:valid});assert.equal(second.readRejected()[0].raw,b);assert.equal(second.readArchived().length,0);second.replaceRejected(value('b'));assert.deepEqual(store.readArchived().map(r=>r.raw),[a]);assert.deepEqual(second.readArchived().map(r=>r.raw),[b]);
});
test('a full archive blocks replacement without evicting an earlier original',()=>{
 const{storage,store}=rejectedFixture({tab:null}),original=storage.getItem(PAGE_STATE_KEY);
 for(let i=0;i<32;i++)storage.setItem(PAGE_STATE_KEY+':rejected-pages:v1:older-'+i,JSON.stringify({version:1,archivedAt:i,raw:raw('older-'+i)}));
 const first=storage.getItem(PAGE_STATE_KEY+':rejected-pages:v1:older-0');assert.throws(()=>store.replaceRejected(value('current')),e=>e.code==='PAGE_ARCHIVE_FULL');assert.equal(storage.getItem(PAGE_STATE_KEY),original);assert.equal(storage.getItem(PAGE_STATE_KEY+':rejected-pages:v1:older-0'),first);assert.equal(store.readArchived().length,32);
});

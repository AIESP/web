import test from 'node:test';
import assert from 'node:assert/strict';
import {createPageStateStore,mountPageAutosave,pageStateIdentity,canRecoverPage,MAX_PAGE_STATE_BYTES,PAGE_STATE_KEY} from '../web/platform/page-state.js';
const memory=()=>{const rows=new Map();return {getItem:key=>rows.get(key)??null,setItem:(key,value)=>rows.set(key,value),rows};};
const value=id=>({scene:{productId:id,assembly:{devices:[{id:'relay',catalogId:'u097'}],positions3d:{'device:host':[12,-3,1]}}},ui:{firmwareTab:'remote',dom:{inputs:{'firmware-url':'https://example.invalid/fw.bin'}},assembly:{expanded:true,zoom:1.2,scroll:[40,15]}}});
const valid=scene=>scene.productId==='board-a'||scene.productId==='board-b';
test('F5 recovers committed scene, draft choices and presentation as independent copies',()=>{
 const storage=memory(),sessionStorage=memory(),store=createPageStateStore({storage,sessionStorage,validateScene:valid});
 const original=value('board-a');store.write(original);original.scene.assembly.positions3d['device:host'][0]=999;
 const saved=store.read();assert.equal(saved.scene.assembly.positions3d['device:host'][0],12);saved.ui.assembly.scroll[0]=999;assert.equal(store.read().ui.assembly.scroll[0],40);
});
test('same-tab state wins over another tab, and the latest durable state reopens in a new tab',()=>{
 const storage=memory(),a=createPageStateStore({storage,sessionStorage:memory()}),b=createPageStateStore({storage,sessionStorage:memory()});
 a.write(value('board-a'));b.write(value('board-b'));assert.equal(a.read().scene.productId,'board-a');assert.equal(b.read().scene.productId,'board-b');assert.equal(createPageStateStore({storage,sessionStorage:memory()}).read().scene.productId,'board-b');
});
test('shared-link drafts survive F5 but never replace a different explicit share',()=>{
 const storage=memory(),sessionStorage=memory(),identity=pageStateIdentity('#autostart=0&scene=one'),store=createPageStateStore({storage,sessionStorage,identity});store.write(value('board-a'));
 assert.equal(pageStateIdentity('#scene=one&autostart=0'),identity);assert.equal(store.read().scene.productId,'board-a');assert.equal(createPageStateStore({storage,sessionStorage,identity:pageStateIdentity('#scene=two')}).read(),null);assert.equal(createPageStateStore({storage,sessionStorage}).read(),null);
});
test('corruption, removed catalog entries, future versions and unsafe objects do not boot saved state',()=>{
 const storage=memory(),store=createPageStateStore({storage,validateScene:valid});store.write(value('board-a'));
 for(const raw of ['{',JSON.stringify({version:2,identity:'workbench',savedAt:1,...value('board-a')}),JSON.stringify({version:1,identity:'workbench',savedAt:1,...value('removed')}),'{"version":1,"identity":"workbench","savedAt":1,"scene":{"productId":"board-a"},"ui":{"__proto__":{"polluted":true}}}']){storage.setItem(PAGE_STATE_KEY,raw);assert.equal(store.read(),null);}
 assert.equal({}.polluted,undefined);assert.throws(()=>store.write({...value('board-a'),ui:{file:new Blob(['private'])}}),/JSON/);assert.throws(()=>store.write({...value('board-a'),ui:{zoom:Infinity}}),/JSON/);
});
test('UTF-8 bounds and unavailable storage retain the previous valid recovery',()=>{
 const storage=memory(),store=createPageStateStore({storage});store.write(value('board-a'));const before=storage.getItem(PAGE_STATE_KEY);
 assert.throws(()=>store.write({...value('board-b'),ui:{text:'中'.repeat(Math.ceil(MAX_PAGE_STATE_BYTES/3))}}),/limit/);assert.equal(storage.getItem(PAGE_STATE_KEY),before);
 const fail={getItem(){throw Error('denied');},setItem(){throw Error('quota');}};assert.equal(createPageStateStore({storage:fail}).read(),null);assert.throws(()=>createPageStateStore({storage:fail}).write(value('board-a')),/unavailable/);
 const tab=memory();assert.deepEqual(createPageStateStore({storage:fail,sessionStorage:tab}).write(value('board-a')),{tab:true,persistent:false});
});
test('optional omitted fields are harmless but executable values are rejected',()=>{
 const store=createPageStateStore({storage:memory()});store.write({...value('board-a'),ui:{optional:undefined}});assert.deepEqual(store.read().ui,{});assert.throws(()=>store.write({...value('board-a'),ui:{run(){}}}),/JSON/);
});
class Window extends EventTarget {document=new EventTarget();timers=new Map();next=1;setTimeout=fn=>{const id=this.next++;this.timers.set(id,fn);return id;};clearTimeout=id=>this.timers.delete(id);tick(){const pending=[...this.timers.values()];this.timers.clear();for(const fn of pending)fn();}}
test('latest edits flush synchronously before F5/pagehide and repeated unchanged events do not write',()=>{
 const window=new Window(),writes=[];let current=value('board-a');const auto=mountPageAutosave({window,snapshot:()=>current,store:{write:v=>writes.push(structuredClone(v))}});
 window.document.dispatchEvent(new Event('input'));assert.equal(writes.length,0);current=value('board-b');window.dispatchEvent(new Event('beforeunload'));assert.equal(writes[0].scene.productId,'board-b');window.tick();assert.equal(writes.length,1);
 current.ui.assembly.zoom=1.4;window.document.dispatchEvent(new Event('change'));window.tick();assert.equal(writes.length,2);window.dispatchEvent(new Event('pagehide'));auto.dispose();window.document.dispatchEvent(new Event('click'));window.tick();assert.equal(writes.length,2);
});
test('hidden-page flush and failed saves retry without repeated error spam',()=>{
 const window=new Window();let fail=true,errors=0,writes=0;const auto=mountPageAutosave({window,snapshot:()=>value('board-a'),store:{write(){if(fail)throw Error('quota');writes++;}},onError:()=>errors++});
 auto.flush();auto.flush();assert.equal(errors,1);fail=false;window.document.hidden=true;window.document.dispatchEvent(new Event('visibilitychange'));assert.equal(writes,1);auto.dispose();
});

test('new explicit shares override older drafts while reload and history restore the same page',()=>{assert.equal(canRecoverPage('#scene=one','navigate'),false);assert.equal(canRecoverPage('#scene=one','reload'),true);assert.equal(canRecoverPage('#scene=one','back_forward'),true);assert.equal(canRecoverPage('','navigate'),true);});

test('pagehide preserves presentation before teardown and ignores disposal callbacks',()=>{
 const window=new Window(),writes=[];let ready=false,current=value('board-a');const auto=mountPageAutosave({window,snapshot:()=>current,store:{write:v=>writes.push(structuredClone(v))},enabled:()=>ready});
 auto.flush();assert.equal(writes.length,0);ready=true;window.addEventListener('pagehide',()=>{current.ui.assembly.expanded=false;auto.schedule();auto.flush();});window.dispatchEvent(new Event('pagehide'));window.tick();assert.equal(writes.length,1);assert.equal(writes[0].ui.assembly.expanded,true);
});

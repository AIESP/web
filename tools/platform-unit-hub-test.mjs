import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDefaultScene,validateScene,encodeScene,decodeScene} from '../web/platform/catalog.js';
import {routedAccessories,MAX_HUB_DEPTH,accessoryPhysicalDestinations,insertPhysicalAccessory} from '../web/platform/accessory-routing.js';
import {accessoryDescendantIds,accessoryPathConnected,refreshAccessoryPaths} from '../web/platform/accessory-path.js';
import {createPlatformRuntime} from '../web/platform/runtime.js';
import {validateRecording} from '../web/platform/recording.js';
const catalog={};for(const key of ['products','accessories','firmwares'])catalog[key]=JSON.parse(await readFile(new URL(`../web/platform/catalog/${key}.json`,import.meta.url))).items;
const host=catalog.products.find(p=>p.id==='m5stack-stopwatch');
const scene=()=>({...createDefaultScene(catalog,host.id),accessories:[{id:'hub',catalogId:'m5stack-unit-hub-u006',parameters:{},wiring:{mode:'physical',interfaceId:'grove'}},{id:'button',catalogId:'m5stack-unit-button-u027',parameters:{},wiring:{mode:'physical',viaAccessoryId:'hub',portId:'port-1'}},{id:'rgb',catalogId:'m5stack-unit-rgb-u003',parameters:{},wiring:{mode:'physical',viaAccessoryId:'hub',portId:'port-3'}}]});
test('U006 shares original host wires without inventing new GPIOs; portable scene preserves topology',async()=>{
 const s=scene();assert.equal(validateScene(s,catalog).valid,true);assert.deepEqual(decodeScene(encodeScene(s)),s);
 const routes=routedAccessories(s,host,catalog);assert.deepEqual(routes.map(r=>[r.accessoryId,r.pin,r.viaAccessoryId]),[['hub',undefined,undefined],['button',11,'hub'],['rgb',10,'hub']]);
 const runtime=createPlatformRuntime({catalog});try{await runtime.configure(s);const caps=await runtime.capabilities();assert.equal(caps.input.accessories[0].hub,true);assert.deepEqual(caps.input.accessories[0].controls,[]);assert.equal(caps.input.accessories[1].viaAccessoryId,'hub');await runtime.configure({...s,accessories:[]});assert.deepEqual((await runtime.observe()).accessoryInputs,[]);}finally{await runtime.dispose();}
});
test('U006 rejects occupied sockets, shared-signal contention, orphan paths, unknown ports and cycles',()=>{
 const invalid=[s=>s.accessories[2].wiring.portId='port-1',s=>s.accessories[2].catalogId='m5stack-unit-angle-u005',s=>s.accessories[1].wiring.viaAccessoryId='missing',s=>s.accessories[1].wiring.viaAccessoryId='button',s=>s.accessories[1].wiring.portId='port-4',s=>s.accessories[1].wiring.interfaceId='grove',s=>s.accessories.push({id:'other',catalogId:'m5stack-unit-rgb-u003',parameters:{},wiring:{mode:'physical',interfaceId:'grove'}}),s=>s.accessories[0].wiring={mode:'visual'},s=>{s.productId='m5stack-c123';s.keyMapping={};s.firmware=null;}];
 for(const mutate of invalid){const s=scene();mutate(s);assert.equal(validateScene(s,catalog).valid,false,JSON.stringify(s.accessories));}
 const s=scene();s.accessories[1].catalogId='m5stack-unit-angle-u005';assert.equal(validateScene(s,catalog).valid,true);
});

const nestedScene=()=>{
 const s=scene();
 s.accessories.splice(1,0,{id:'branch',catalogId:'m5stack-unit-hub-u006',parameters:{},wiring:{mode:'physical',viaAccessoryId:'hub',portId:'port-2'}});
 s.accessories.find(i=>i.id==='button').wiring.viaAccessoryId='branch';
 return s;
};
test('nested U006 retains exact root pins and complete ancestry without granting another host or new peripheral',()=>{
 const s=nestedScene();assert.equal(validateScene(s,catalog).valid,true);assert.deepEqual(decodeScene(encodeScene(s)),s);
 const routes=routedAccessories(s,host,catalog),button=routes.find(r=>r.accessoryId==='button');
 assert.equal(button.pin,11);assert.deepEqual(button.viaAccessoryIds,['hub','branch']);
 assert.equal(button.viaAccessoryId,'branch');assert.equal(routes.find(r=>r.accessoryId==='rgb').pin,10);
 s.accessories.find(i=>i.id==='rgb').catalogId='m5stack-unit-angle-u005';assert.equal(validateScene(s,catalog).valid,false);
 s.accessories.find(i=>i.id==='rgb').catalogId='m5stack-unit-rgb-u003';s.productId='m5stack-c123';s.keyMapping={};s.firmware=null;assert.equal(validateScene(s,catalog).valid,false);
});
test('nested U006 accepts distinct known I2C addresses while duplicate addresses still conflict on the root bus',()=>{
 const s=nestedScene();s.accessories.find(i=>i.id==='button').catalogId='m5stack-unit-env4-u001d';s.accessories.find(i=>i.id==='rgb').catalogId='m5stack-unit-dlight-u136';
 assert.equal(validateScene(s,catalog).valid,true);
 const routes=routedAccessories(s,host,catalog).filter(r=>r.pins);assert.deepEqual(routes.map(r=>r.pins),[[10,11],[10,11]]);
 s.accessories.find(i=>i.id==='rgb').catalogId='m5stack-unit-env4-u001d';assert.equal(validateScene(s,catalog).valid,false);
});
test('nested U006 terminates cycles, duplicate parents and paths beyond the explicit eight-hub software bound',()=>{
 const s=nestedScene();s.accessories.find(i=>i.id==='branch').wiring.viaAccessoryId='button';assert.equal(validateScene(s,catalog).valid,false);
 const chain=scene();chain.accessories=Array.from({length:MAX_HUB_DEPTH},(_,i)=>({id:'hub-'+i,catalogId:'m5stack-unit-hub-u006',parameters:{},wiring:i?{mode:'physical',viaAccessoryId:'hub-'+(i-1),portId:'port-1'}:{mode:'physical',interfaceId:'grove'}}));
 chain.accessories.push({id:'button',catalogId:'m5stack-unit-button-u027',parameters:{},wiring:{mode:'physical',viaAccessoryId:'hub-'+(MAX_HUB_DEPTH-1),portId:'port-1'}});
 assert.equal(validateScene(chain,catalog).valid,true);
 chain.accessories.splice(-1,0,{id:'too-deep',catalogId:'m5stack-unit-hub-u006',parameters:{},wiring:{mode:'physical',viaAccessoryId:'hub-'+(MAX_HUB_DEPTH-1),portId:'port-1'}});
 chain.accessories.at(-1).wiring.viaAccessoryId='too-deep';assert.equal(validateScene(chain,catalog).valid,false);
});
test('upstream insertion state dominates a locally connected nested branch without changing its sibling',()=>{
 const routes=routedAccessories(nestedScene(),host,catalog).map(r=>({...r,connected:true}));
 routes.find(r=>r.accessoryId==='branch').connected=false;
 let current=refreshAccessoryPaths(routes);assert.equal(current.find(r=>r.accessoryId==='button').effectiveConnected,false);assert.equal(current.find(r=>r.accessoryId==='rgb').effectiveConnected,true);
 routes.find(r=>r.accessoryId==='hub').connected=false;routes.find(r=>r.accessoryId==='branch').connected=true;
 current=refreshAccessoryPaths(routes);assert.equal(current.find(r=>r.accessoryId==='button').effectiveConnected,false);
 assert.deepEqual(new Set(accessoryDescendantIds(routes,'hub')),new Set(['branch','button','rgb']));
 assert.deepEqual(accessoryDescendantIds(routes,'branch'),['button']);
 assert.equal(accessoryPathConnected([{id:'a',wiring:{viaAccessoryId:'b'}},{id:'b',wiring:{viaAccessoryId:'a'}}],'a'),false);
 assert.equal(accessoryPathConnected([{id:'a'},{id:'a'}],'a'),false);
});
test('the same attachment helpers used by the UI add a second hub and exclude occupied or cyclic destinations',()=>{
 const single=scene();single.accessories=single.accessories.filter(i=>i.id==='button');single.accessories[0].wiring={mode:'physical',interfaceId:'grove'};
 const original=structuredClone(single),hubDefinition=catalog.accessories.find(d=>d.id==='m5stack-unit-hub-u006');
 const hubInstance={id:'new-hub',catalogId:hubDefinition.id,parameters:{},wiring:{mode:'visual'}};
 const first=insertPhysicalAccessory(host,hubInstance,hubDefinition,single,catalog);
 assert.deepEqual(single,original);assert.equal(validateScene(first,catalog).valid,true);
 assert.deepEqual(first.accessories.find(i=>i.id==='button').wiring,{mode:'physical',viaAccessoryId:'new-hub',portId:'port-1'});
 const next=insertPhysicalAccessory(host,{...hubInstance,id:'inner-hub'},hubDefinition,first,catalog);
 assert.equal(validateScene(next,catalog).valid,true);
 assert.deepEqual(next.accessories.find(i=>i.id==='inner-hub').wiring,{mode:'physical',viaAccessoryId:'new-hub',portId:'port-2'});
 const root=next.accessories.find(i=>i.id==='new-hub'),choices=accessoryPhysicalDestinations(host,root,hubDefinition,next,catalog);
 assert.ok(choices.some(w=>w.interfaceId==='grove'));
 assert.ok(!choices.some(w=>w.viaAccessoryId==='new-hub'||w.viaAccessoryId==='inner-hub'));
 const button=next.accessories.find(i=>i.id==='button'),buttonDefinition=catalog.accessories.find(d=>d.id===button.catalogId);
 assert.ok(!accessoryPhysicalDestinations(host,button,buttonDefinition,next,catalog).some(w=>w.interfaceId==='grove'||w.viaAccessoryId==='new-hub'&&w.portId==='port-2'));
 const descendants=new Set(accessoryDescendantIds(next.accessories,'new-hub'));
 const removed={...next,accessories:next.accessories.filter(i=>i.id!=='new-hub').map(i=>descendants.has(i.id)?{...i,wiring:{mode:'visual'}}:i)};
 assert.equal(validateScene(removed,catalog).valid,true);
 assert.ok(removed.accessories.every(i=>i.wiring.mode==='visual'));
});
test('U006 recording treats parent disconnect as button release and requires effective connection for presses',()=>{
 const s=scene();s.firmware={url:'https://example.org/fixture.bin',sha256:'a'.repeat(64)};
 const r={schemaVersion:'1',scene:s,firmware:{source:'remote',manifestUrl:null,manifestHash:null,artifacts:[{kind:'flash',url:s.firmware.url,sha256:s.firmware.sha256,bytes:1024}],appDirect:false,stubs:[]},clock:{unit:'guest-seconds',origin:'reset',delivery:'worker-acknowledgement'},display:null,duration:3,events:[{at:1,type:'accessory-button',accessoryId:'button',id:'button',pressed:true},{at:2,type:'accessory-connection',accessoryId:'hub',connected:false}]};
 assert.equal(validateRecording(r).valid,true);r.events.push({at:3,type:'accessory-button',accessoryId:'button',id:'button',pressed:true});assert.equal(validateRecording(r).valid,false);
});

test('recordings release transitive holds and reject a reconnected inner branch while its ancestor is detached',()=>{
 const s=nestedScene();s.firmware={url:'https://example.org/fixture.bin',sha256:'a'.repeat(64)};
 const r={schemaVersion:'1',scene:s,firmware:{source:'remote',manifestUrl:null,manifestHash:null,artifacts:[{kind:'flash',url:s.firmware.url,sha256:s.firmware.sha256,bytes:1024}],appDirect:false,stubs:[]},clock:{unit:'guest-seconds',origin:'reset',delivery:'worker-acknowledgement'},display:null,duration:6,events:[{at:1,type:'accessory-button',accessoryId:'button',id:'button',pressed:true},{at:2,type:'accessory-connection',accessoryId:'hub',connected:false},{at:3,type:'accessory-connection',accessoryId:'branch',connected:true}]};
 assert.equal(validateRecording(r).valid,true);
 r.events.push({at:4,type:'accessory-button',accessoryId:'button',id:'button',pressed:true});assert.equal(validateRecording(r).valid,false);
 r.events.pop();r.events.push({at:4,type:'accessory-connection',accessoryId:'hub',connected:true},{at:5,type:'accessory-button',accessoryId:'button',id:'button',pressed:true},{at:6,type:'accessory-connection',accessoryId:'branch',connected:true});
 assert.equal(validateRecording(r).valid,true);
});

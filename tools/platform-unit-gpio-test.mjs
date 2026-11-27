import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDefaultScene,validateScene} from '../web/platform/catalog.js';
import {routedAccessories} from '../web/platform/accessory-routing.js';
import {createPlatformRuntime} from '../web/platform/runtime.js';
import {controlInput} from '../web/platform/control-input.js';
import {validateRecording} from '../web/platform/recording.js';
import {parseHardwareDiagnostics} from '../web/platform/hardware-diagnostics.js';
const catalog={};for(const key of ['products','accessories','firmwares'])catalog[key]=JSON.parse(await readFile(new URL(`../web/platform/catalog/${key}.json`,import.meta.url))).items;
// Runtime proof precedes promotion of shared catalog entries. Explicit exact IDs only.
for(const [id,model]of [['m5stack-unit-dual-button-u025','gpio-dual-button-u025-v11'],['m5stack-unit-relay-u023','gpio-relay-u023']])catalog.accessories.find(item=>item.id===id).model.id=model;
const instance=(id,catalogId,port)=>({id,catalogId,parameters:{},wiring:port?{mode:'physical',viaAccessoryId:'hub',portId:port}:{mode:'physical',interfaceId:'grove'}});
const host=catalog.products.find(item=>item.id==='m5stack-stopwatch');
const dual=()=>({...createDefaultScene(catalog,host.id),accessories:[instance('dual','m5stack-unit-dual-button-u025')]});
const shared=()=>({...createDefaultScene(catalog,host.id),accessories:[instance('hub','m5stack-unit-hub-u006'),instance('relay','m5stack-unit-relay-u023','port-1'),instance('button','m5stack-unit-button-u027','port-3')]});
test('U025 reserves both real pads; U023 yellow can coexist with white U027 through U006 only',async()=>{
 assert.equal(validateScene(dual(),catalog).valid,true);assert.equal(validateScene(shared(),catalog).valid,true);
 assert.deepEqual(routedAccessories(shared(),host,catalog).map(r=>[r.accessoryId,r.pin]),[['hub',undefined],['relay',10],['button',11]]);
 for(const catalogId of ['m5stack-unit-dual-button-u025','m5stack-unit-rgb-u003','m5stack-unit-relay-u023']){const s=shared();s.accessories[2].catalogId=catalogId;assert.ok(validateScene(s,catalog).errors.some(e=>e.code==='PIN_CONFLICT'));}
 const wrong=dual();wrong.productId='m5stack-c158';wrong.keyMapping={};wrong.firmware=null;assert.equal(validateScene(wrong,catalog).valid,false);
 const mismatched=structuredClone(catalog);mismatched.accessories.find(a=>a.id==='m5stack-unit-dual-button-u025').model.id='gpio-button-u027';assert.equal(validateScene(dual(),mismatched).valid,false);
 const runtime=createPlatformRuntime({catalog});try{await runtime.configure(dual());const caps=(await runtime.capabilities()).input.accessories[0];assert.deepEqual(caps.pins,[10,11]);assert.deepEqual(caps.controls,['red','blue']);assert.deepEqual((await runtime.observe()).accessoryInputs[0].pressed,{red:false,blue:false});await runtime.configure(shared());assert.equal((await runtime.observe()).accessoryOutputs[0].relay,null);await runtime.configure({...shared(),accessories:[]});assert.deepEqual((await runtime.observe()).accessoryOutputs,[]);}finally{await runtime.dispose();}
});
test('semantic red/blue inputs and recording hold tracking remain distinct and a Hub detach releases both',()=>{
 for(const id of ['red','blue'])assert.deepEqual(controlInput({type:'button',id:`accessory:dual:${id}`,pressed:true},{}),{type:'accessory-button',accessoryId:'dual',id,pressed:true});
 const s=dual();s.accessories=[instance('hub','m5stack-unit-hub-u006'),instance('dual','m5stack-unit-dual-button-u025','port-2')];s.firmware={url:'https://example.org/fixture.bin',sha256:'a'.repeat(64)};
 const r={schemaVersion:'1',scene:s,firmware:{source:'remote',manifestUrl:null,manifestHash:null,artifacts:[{kind:'flash',url:s.firmware.url,sha256:s.firmware.sha256,bytes:1024}],appDirect:false,stubs:[]},clock:{unit:'guest-seconds',origin:'reset',delivery:'worker-acknowledgement'},display:null,duration:4,events:[{at:1,type:'accessory-button',accessoryId:'dual',id:'red',pressed:true},{at:2,type:'accessory-button',accessoryId:'dual',id:'blue',pressed:true},{at:3,type:'accessory-button',accessoryId:'dual',id:'red',pressed:false}]};
 assert.equal(validateRecording(r).valid,false,'blue still held after releasing red');r.events.push({at:4,type:'accessory-connection',accessoryId:'hub',connected:false});assert.equal(validateRecording(r).valid,true);
 for(const id of ['button','yellow','red:blue']){const bad=structuredClone(r);bad.events[0].id=id;assert.equal(validateRecording(bad).valid,false);}
});
test('relay observations reject inconsistent coil/contacts and do not infer a relay for an old WASM',()=>{
 const snapshot={schemaVersion:1,board:'stopwatch',state:{powerLedEnabled:true,downloadLocked:false,pm1ConfiguredHz:100000,pm1LastBusHz:null,display:{sleepOut:false,displayOn:false,brightness:0,brightnessControlEnabled:null,visible:false}},findings:[],limits:[]};
 assert.equal(Object.hasOwn(parseHardwareDiagnostics(snapshot).state,'relayU023'),false);
 const relay={connected:true,powered:true,drivenHigh:true,energized:true,contacts:{comNo:true,comNc:false}};snapshot.state.relayU023=relay;
 const parsed=parseHardwareDiagnostics(snapshot);assert.deepEqual(parsed.state.relayU023,relay);parsed.state.relayU023.contacts.comNo=false;assert.equal(relay.contacts.comNo,true);
 for(const mutate of [r=>r.connected=false,r=>r.powered=false,r=>r.drivenHigh=false,r=>r.contacts.comNc=true,r=>r.energized=1]){const bad=structuredClone(snapshot);mutate(bad.state.relayU023);assert.equal(parseHardwareDiagnostics(bad),null);}
});

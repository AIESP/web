// Public runtime -> production Worker/WASM -> original LX7 SRAM guest -> pixels.
// No Rust implementation, UI animation, UART injection or factory image is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,basename} from 'node:path';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {createPlatformRuntime} from '../web/platform/runtime.js';
import {createDeviceStorage} from '../web/platform/device-storage.js';
import {createSdCardStorage} from '../web/platform/sd-card-storage.js';
import {createDefaultScene} from '../web/platform/catalog.js';
import {m5CardPowerProbe} from './fixtures/m5-card-power-probe.mjs';
import {POWER_DEFAULT} from '../web/platform/power-environment.js';
const root=new URL('../',import.meta.url),origin='https://m5-input-probe.invalid';
const hash=b=>createHash('sha256').update(b).digest('hex'),delay=ms=>new Promise(r=>setTimeout(r,ms));
const catalog=Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async k=>[k,JSON.parse(await readFile(new URL(`web/platform/catalog/${k}.json`,root))).items])));
const wasm=await readFile(process.env.ESP32SIM_WASM||new URL('web/wasm/esp32sim.wasm',root));
const romPath=process.env.ESP32SIM_ROM_DIR?resolve(process.env.ESP32SIM_ROM_DIR,'esp32s3_rev0_rom.elf'):new URL('web/wasm/fw/esp32s3_rev0_rom.elf',root),rom=await readFile(romPath);
const workerFactory=url=>{const source=`import {parentPort} from 'node:worker_threads';globalThis.onmessage=null;globalThis.postMessage=(d,t)=>parentPort.postMessage(d,t);await import(${JSON.stringify(new URL('web'+url.pathname,root).href)});parentPort.on('message',data=>globalThis.onmessage({data}));`;const thread=new Worker(new URL('data:text/javascript,'+encodeURIComponent(source)));const adapter={postMessage:(...a)=>thread.postMessage(...a),terminate:()=>thread.terminate()};thread.on('message',data=>adapter.onmessage?.({data}));thread.on('error',e=>adapter.onerror?.(e));return adapter;};
const serial=s=>s.serialByPort?.uart0||'';
async function wait(runtime,label,predicate){const end=Date.now()+30000;let state;while(Date.now()<end){state=await runtime.observe();if(predicate(state))return state;if(state.status==='error')throw Error(label+': '+JSON.stringify(state.lastError));await delay(10);}throw Error(label+': '+JSON.stringify({status:state?.status,serial:serial(state||{}),stats:state?.stats}));}
test('K146 power input reaches guest I2C voltage, SOC, signed current, charge status and absence',{timeout:120000},async t=>{
 const image=m5CardPowerProbe(),images=new Map([['/diagnostic/power.bin',image]]);
 const runtime=createPlatformRuntime({catalog,workerFactory,baseUrl:origin+'/platform/',assetBaseUrl:origin+'/',deviceStorage:createDeviceStorage({indexedDB:null,dbName:'power-test'}),sdStorage:createSdCardStorage({indexedDB:null,BroadcastChannel:null,dbName:'power-test'}),fetchImpl:async value=>{const url=new URL(value);assert.equal(url.origin,origin);if(images.has(url.pathname))return new Response(images.get(url.pathname));if(url.pathname.endsWith('/esp32sim.wasm'))return new Response(wasm);if(url.pathname.endsWith('/esp32s3_rev0_rom.elf'))return new Response(rom);return new Response(await readFile(new URL('web'+url.pathname,root)));}});
 const rows=[];
 try {
  const scene=createDefaultScene(catalog,'m5stack-k146');scene.firmware=null;await runtime.configure(scene);
  assert.equal((await runtime.capabilities()).environment.power.socRegister,true);
  await runtime.loadFirmware({url:origin+'/diagnostic/power.bin',sha256:hash(image),bootMode:'app-direct'});await runtime.start();
  async function expect(label,expected,event) {
   // observe() retains a capped serial tail; its length stops increasing once
   // full. Subscribe before input and match only new guest UART events instead.
   let fresh='',received=0;const unsubscribe=runtime.subscribe(e=>{if(e.type==='serial'&&e.source==='uart0'){received+=e.data.length;fresh=(fresh+e.data).slice(-65536);}});
   try {const input=event?await runtime.input({type:'power-environment',...POWER_DEFAULT,...event}):null;const state=await wait(runtime,label,()=>fresh.includes(expected));rows.push({label,expected,...(input?{input}:{}),guestTime:state.stats.time,freshSerialBytes:received});}
   finally {unsubscribe();}
  }
  await expect('default virtual cell','POWER v=0410 soc=5800 i=0000 charger=00');
  await expect('injected charging','POWER v=100e soc=1900 i=8000 charger=10',{batteryVoltageUv:3600000,batteryLevelPercent:25,batteryCurrentUa:128000,vbusVoltageUv:5000000,vbusPresent:true,vbusValid:true,charging:true});
  await expect('discharging signed current','POWER v=800c soc=0000 i=38ff charger=00',{batteryVoltageUv:3200000,batteryLevelPercent:0,batteryCurrentUa:-200000});
  await expect('battery disconnected','POWER v=ffff soc=ffff i=ffff charger=00',{batteryPresent:false,charging:true,vbusPresent:true,vbusValid:true,vbusVoltageUv:5000000});
  await expect('battery reconnected','POWER v=6810 soc=6400 i=0000 charger=18',{batteryVoltageUv:4200000,batteryLevelPercent:100,vbusVoltageUv:5000000,vbusPresent:true,vbusValid:true,charging:true});
  await runtime.pause();await runtime.reset();await runtime.start();await expect('reset restores scene stimulus','POWER v=0410 soc=5800 i=0000 charger=00');
  const receipt={schemaVersion:1,scope:'original-LX7-SRAM-power-probe-real-production-worker-WASM',factoryFirmwareValidation:false,physicalValidation:false,probeSha256:hash(image),probeBytes:image.length,wasmSha256:hash(wasm),romSha256:hash(rom),rows,limits:['This diagnostic does not execute or validate factory firmware.','Explicit external stimuli; no autonomous discharge, electrochemical integration, calibrated charger timing or audio/modem validation.']};
  t.diagnostic(JSON.stringify(receipt));if(process.env.M5_POWER_RECEIPT)await writeFile(process.env.M5_POWER_RECEIPT,JSON.stringify(receipt,null,2)+'\n');
 }finally {await runtime.dispose();}
});

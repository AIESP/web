// Public runtime -> production Worker/WASM -> exact official v1.9.4 guest.
// Requires caller-supplied, hash-pinned factory bytes; no UART result injection.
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

import {POWER_DEFAULT} from '../web/platform/power-environment.js';
const root=new URL('../',import.meta.url),origin='https://m5-input-probe.invalid';
const hash=b=>createHash('sha256').update(b).digest('hex'),delay=ms=>new Promise(r=>setTimeout(r,ms));
const catalog=Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async k=>[k,JSON.parse(await readFile(new URL(`web/platform/catalog/${k}.json`,root))).items])));
const wasm=await readFile(process.env.ESP32SIM_WASM||new URL('web/wasm/esp32sim.wasm',root));
const romPath=process.env.ESP32SIM_ROM_DIR?resolve(process.env.ESP32SIM_ROM_DIR,'esp32s3_rev0_rom.elf'):new URL('web/wasm/fw/esp32s3_rev0_rom.elf',root),rom=await readFile(romPath);
const workerFactory=url=>{const source=`import {parentPort} from 'node:worker_threads';globalThis.onmessage=null;globalThis.postMessage=(d,t)=>parentPort.postMessage(d,t);await import(${JSON.stringify(new URL('web'+url.pathname,root).href)});parentPort.on('message',data=>globalThis.onmessage({data}));`;const thread=new Worker(new URL('data:text/javascript,'+encodeURIComponent(source)));const adapter={postMessage:(...a)=>thread.postMessage(...a),terminate:()=>thread.terminate()};thread.on('message',data=>adapter.onmessage?.({data}));thread.on('error',e=>adapter.onerror?.(e));return adapter;};
const serial=s=>s.serialByPort?.uart0||'';
async function wait(runtime,label,predicate){const end=Date.now()+30000;let state;while(Date.now()<end){state=await runtime.observe();if(predicate(state))return state;if(state.status==='error')throw Error(label+': '+JSON.stringify(state.lastError));await delay(10);}throw Error(label+': '+JSON.stringify({status:state?.status,serial:serial(state||{}),stats:state?.stats}));}
test('external_xiaozhi_card_factory_v194_power_branches',{timeout:180000,skip:!process.env.XIAOZHI_CARD_FACTORY_BIN},async t=>{
 const image=await readFile(process.env.XIAOZHI_CARD_FACTORY_BIN),expectedHash='4a2a36924c1a9305704ebb52f51ccc30783a2f82ff9f65fe3fb8aa3cde3c4abd';assert.equal(hash(image),expectedHash,'exact official v1.9.4 image required');
 const source={url:'https://burner.m5stack.com/api/v1/firmwares/1897200000000002463/versions/1897300000000005416/download',sha256:expectedHash};
 const runtime=createPlatformRuntime({catalog,workerFactory,baseUrl:origin+'/platform/',assetBaseUrl:origin+'/',deviceStorage:createDeviceStorage({indexedDB:null,dbName:'factory-power-test'}),sdStorage:createSdCardStorage({indexedDB:null,BroadcastChannel:null,dbName:'factory-power-test'}),fetchImpl:async value=>{const url=new URL(value);if(url.href===source.url)return new Response(image);assert.equal(url.origin,origin);if(url.pathname.endsWith('/esp32sim.wasm'))return new Response(wasm);if(url.pathname.endsWith('/esp32s3_rev0_rom.elf'))return new Response(rom);return new Response(await readFile(new URL('web'+url.pathname,root)));}});
 const rows=[];
 async function boot(power){const scene=createDefaultScene(catalog,'m5stack-k146');scene.firmware=source;scene.environment={power:{...POWER_DEFAULT,...power}};await runtime.configure(scene);await runtime.loadFirmware();await runtime.start();}
 function note(label,s){const output=serial(s);rows.push({label,guestSeconds:s.stats.time,frames:s.frame,unexpectedNackCount:(output.match(/unexpected nack/gi)||[]).length,batteryAbsent:output.includes('电池未检测到'),assertion:output.includes('assert failed:'),voltageLines:output.split('\n').filter(l=>/电压:|电流:/.test(l)).map(l=>l.trim()),codecInitialized:output.includes('Es8311AudioCodec initialized'),applicationStarting:output.includes('STATE: starting')});}
 try{
  await boot({});let s=await wait(runtime,'factory normal boot',s=>serial(s).includes('Es8311AudioCodec initialized')&&s.stats.time>=5);assert(!serial(s).includes('unexpected nack'));assert(!serial(s).includes('电池未检测到'));assert(!serial(s).includes('assert failed:'));assert(serial(s).includes('电压: 4.1V'));assert(s.frame);note('normal virtual cell boots through power/touch/codec into application start',s);await runtime.pause();
  await boot({batteryVoltageUv:3300000,batteryLevelPercent:0,batteryCurrentUa:128000,vbusVoltageUv:5000000,vbusPresent:true,vbusValid:true,charging:true});s=await wait(runtime,'factory low battery charging loop',s=>serial(s).includes('电压: 3.3V')&&serial(s).includes('电流: 128mA')&&s.stats.time>=3);assert(!serial(s).includes('电池未检测到'));assert(!serial(s).includes('STATE: starting'));note('present low battery charges inside real startup wait loop',s);
  const before=serial(s).length;await runtime.input({type:'power-environment',...POWER_DEFAULT,batteryVoltageUv:3600000,batteryLevelPercent:25,batteryCurrentUa:-200000});s=await wait(runtime,'factory accepts injected recovery',s=>serial(s).slice(before).includes('电压: 3.6V')&&serial(s).slice(before).includes('电流: -200mA')&&serial(s).includes('Es8311AudioCodec initialized'));note('live voltage/current recovery exits startup loop',s);await runtime.pause();
  await boot({batteryPresent:false});s=await wait(runtime,'factory real missing gauge branch',s=>serial(s).includes('电池未检测到，准备深度睡眠 10 秒'));assert(!serial(s).includes('Es8311AudioCodec initialized'));note('disconnected cell selects original missing-battery branch',s);await runtime.pause();
  const receipt={schemaVersion:1,firmware:{url:source.url,sha256:expectedHash,bytes:image.length,version:'1.9.4',idf:'v6.0-dev',compileTime:'Mar 7 2026 21:55:25'},wasmSha256:hash(wasm),romSha256:hash(rom),rows,completeApplicationValidation:false,physicalValidation:false,limits:['Official merged image power/startup branches only. ML307/network/audio PCM/storage and full assistant interaction remain unvalidated.','Panel swap_xy/mirror unsupported and GPIO0 RMT warnings remain visible.','No private UART identifiers, generated UUID, activation codes, tokens, CAPTCHA images or firmware bytes retained in Git.']};t.diagnostic(JSON.stringify(receipt));if(process.env.M5_FACTORY_POWER_RECEIPT)await writeFile(process.env.M5_FACTORY_POWER_RECEIPT,JSON.stringify(receipt,null,2)+'\n');
 }finally{await runtime.dispose();}
});

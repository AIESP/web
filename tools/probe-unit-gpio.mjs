#!/usr/bin/env node
// Run the actual freestanding Xtensa guest through the production worker/WASM transport.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,join,basename} from 'node:path';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {createPlatformRuntime} from '../web/platform/runtime.js';
import {createDeviceStorage} from '../web/platform/device-storage.js';
import {createDefaultScene} from '../web/platform/catalog.js';
import {installAutomation} from '../web/platform/automation.js';
const index=process.argv.indexOf('--build');if(index<0||!process.argv[index+1])throw Error('Build tools/fixtures/unit-gpio-firmware and supply --build <build-directory>.');
const folder=resolve(process.argv[index+1]),root=new URL('../',import.meta.url),baseUrl='https://unit-gpio-fixture.invalid/platform/';
const artifacts=new Map(),inputHashes={};
const layout={bootloader:{file:'bootloader.bin'},'partition-table':{file:'ptable.bin'},app:{file:'probe.bin'}};
const manifest={board:'stopwatch',flash_mb:16,psram_mb:8,files:{rom:'/wasm/fw/esp32s3_rev0_rom.elf'},artifact_sha256:{}};
for(const [kind,key] of [['bootloader','bootloader'],['ptable','partition-table'],['app','app']]){
  const path=layout[key].file,bytes=await readFile(kind==='app'?join(folder,path):new URL(`web/wasm/fw/public/platform-stopwatch-${kind==='ptable'?'ptable':'bootloader'}.bin`,root)),url='/fixture/'+basename(path);artifacts.set(url,bytes);manifest.files[kind]=url;inputHashes[path]=createHash('sha256').update(bytes).digest('hex');manifest.artifact_sha256[url]=inputHashes[path];
}
const manifestBytes=Buffer.from(JSON.stringify(manifest));artifacts.set('/fixture/manifest.json',manifestBytes);
const source={manifestUrl:'https://unit-gpio-fixture.invalid/fixture/manifest.json',sha256:createHash('sha256').update(manifestBytes).digest('hex')};
const catalog={};for(const key of ['products','accessories','firmwares'])catalog[key]=JSON.parse(await readFile(new URL(`web/platform/catalog/${key}.json`,root))).items;
for(const [id,model]of [['m5stack-unit-dual-button-u025','gpio-dual-button-u025-v11'],['m5stack-unit-relay-u023','gpio-relay-u023']])catalog.accessories.find(item=>item.id===id).model.id=model;
const fetchImpl=async value=>{const url=new URL(value);assert.equal(url.origin,'https://unit-gpio-fixture.invalid');try{if(artifacts.has(url.pathname))return new Response(artifacts.get(url.pathname));return new Response(await readFile(new URL('web'+url.pathname,root)));}catch{return new Response('',{status:404});}};
const workerFactory=url=>{const real=new URL('web'+url.pathname,root);const thread=new Worker(new URL('data:text/javascript,'+encodeURIComponent(`import {parentPort} from 'node:worker_threads';globalThis.onmessage=null;globalThis.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);await import(${JSON.stringify(String(real))});parentPort.on('message',data=>globalThis.onmessage({data}));`)));const adapter={postMessage:(...args)=>thread.postMessage(...args),terminate:()=>thread.terminate()};thread.on('message',data=>adapter.onmessage?.({data}));thread.on('error',e=>adapter.onerror?.(e));return adapter;};
const runtime=createPlatformRuntime({catalog,fetchImpl,workerFactory,baseUrl,assetBaseUrl:'https://unit-gpio-fixture.invalid/',deviceStorage:createDeviceStorage({indexedDB:null,dbName:'unit-button-probe'})});
runtime.subscribe(event=>{if(event.type==='serial'&&process.env.GPIO_PROBE_VERBOSE==='1')process.stderr.write(event.data);});
const relayApp=await readFile(join(folder,'probe-relay.bin')),relayUrl='/fixture/probe-relay.bin';artifacts.set(relayUrl,relayApp);
inputHashes['probe-relay.bin']=createHash('sha256').update(relayApp).digest('hex');
const relayManifest=structuredClone(manifest);relayManifest.files.app=relayUrl;relayManifest.artifact_sha256[relayUrl]=inputHashes['probe-relay.bin'];
const relayManifestBytes=Buffer.from(JSON.stringify(relayManifest));artifacts.set('/fixture/relay-manifest.json',relayManifestBytes);
const relaySource={manifestUrl:'https://unit-gpio-fixture.invalid/fixture/relay-manifest.json',sha256:createHash('sha256').update(relayManifestBytes).digest('hex')};
const sourcePaths=['esp-soc/src/machine/web.rs','esp-soc/src/pins.rs','esp32s3/src/board/stopwatch.rs','esp32s3/src/board/stopwatch/hardware.rs','esp32s3/src/soc.rs','esp-periph/src/i2c/m5.rs','web/platform/accessory-routing.js','web/platform/accessory-path.js','web/platform/runtime.js','web/platform/recording.js','web/platform/hardware-diagnostics.js','tools/probe-unit-gpio.mjs','tools/fixtures/unit-gpio-firmware/probe.c','tools/fixtures/unit-gpio-firmware/start.S','tools/fixtures/unit-gpio-firmware/link.ld','tools/fixtures/unit-gpio-firmware/build.sh'];
const sourceSha256=Object.fromEntries(await Promise.all(sourcePaths.map(async path=>[path,createHash('sha256').update(await readFile(new URL(path,root))).digest('hex')])));
const receipt={checkedAt:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),backend:'actual-production-wasm-worker',boot:'actual mask ROM + retained ESP-IDF 5.5.1 bootloader + freestanding Xtensa application; no API echo or output stubs',catalog:'Exact runtime model IDs injected only into test catalog; no shared catalog promotion is assumed',sourceSha256,inputHashes,wasmSha256:createHash('sha256').update(await readFile(new URL('web/wasm/esp32sim.wasm',root))).digest('hex'),romSha256:createHash('sha256').update(await readFile(new URL('web/wasm/fw/esp32s3_rev0_rom.elf',root))).digest('hex'),checks:[],serialEvidence:[],relayEvidence:[]};
const api=installAutomation(runtime,{target:{}});
const serial=s=>s.serialByPort.uart0||'';
const wait=async predicate=>{const end=Date.now()+90000;while(Date.now()<end){const s=await runtime.observe();if(predicate(s))return s;if(s.status==='error')throw Error(JSON.stringify(s.lastError));if(s.serial.includes('abort()')||s.serial.includes('panic\'ed'))throw Error(s.serial.slice(-1500));await new Promise(r=>setTimeout(r,30));}throw Error(`Fixture timed out: ${serial(await runtime.observe()).slice(-1500)}`);};
const check=message=>{receipt.checks.push(message);console.error('ok '+message);};
const pins=(a,b)=>`GPIO_READ G10=${a} G11=${b}`;
const button=(accessoryId,id,pressed)=>({type:'accessory-button',accessoryId,id,pressed});
const connect=(accessoryId,connected)=>({type:'accessory-connection',accessoryId,connected});
const change=async(event,expected)=>{const at=serial(await runtime.observe()).length;await runtime.input(event);return wait(s=>serial(s).slice(at).includes(expected));};
const command=async c=>{const at=serial(await runtime.observe()).length;await runtime.input({type:'serial',port:'uart0',data:c});return wait(s=>serial(s).slice(at).includes(`CMD ${c}\n`)&&serial(s).slice(at).includes('GPIO_READ'));};
const instance=(id,catalogId,port)=>({id,catalogId,parameters:{},wiring:port?{mode:'physical',viaAccessoryId:'hub',portId:port}:{mode:'physical',interfaceId:'grove'}});
const configure=async(accessories,firmware=source)=>{const scene=createDefaultScene(catalog,'m5stack-stopwatch');scene.firmware=firmware;scene.accessories=accessories;await runtime.configure(scene);await runtime.loadFirmware(firmware);await runtime.start();await wait(s=>serial(s).includes('GPIO_FIXTURE_BOOT')&&serial(s).includes('POWER_ON'));return scene;};
const remember=async label=>{const s=await runtime.observe();receipt.serialEvidence.push({label,lines:serial(s).split(/\r?\n/).filter(line=>/^(GPIO_|POWER_|CMD |PMIC_|RELAY_)/.test(line))});};
const relay=async energized=>{const s=await wait(s=>s.accessoryOutputs.find(o=>o.accessoryId==='relay')?.relay?.energized===energized),value=s.accessoryOutputs.find(o=>o.accessoryId==='relay').relay;assert.equal(value.contacts.comNo,energized);assert.equal(value.contacts.comNc,!energized);receipt.relayEvidence.push(structuredClone(value));return s;};
try {
 await configure([instance('dual','m5stack-unit-dual-button-u025')]);await wait(s=>serial(s).includes(pins(1,1)));
 assert.ok(serial(await runtime.observe()).includes('POWER_OFF '+pins(0,0)));await assert.rejects(()=>runtime.input(button('dual','button',true)),{code:'INVALID_INPUT'});check('U025 v1.1 actual ROM guest reads supply-off 0/0, supply-on released 1/1');
 await change(button('dual','red',true),pins(0,1));await change(button('dual','blue',true),pins(0,0));await change(button('dual','red',false),pins(1,0));await change(button('dual','blue',false),pins(1,1));const simultaneousAt=serial(await runtime.observe()).length;await Promise.all([runtime.input(button('dual','red',true)),runtime.input(button('dual','blue',true))]);await wait(s=>serial(s).slice(simultaneousAt).includes(pins(0,0)));assert.deepEqual((await runtime.observe()).accessoryInputs[0].pressed,{red:true,blue:true});await Promise.all([runtime.input(button('dual','red',false)),runtime.input(button('dual','blue',false))]);await wait(s=>serial(s).endsWith(pins(1,1)+'\n'));check('red G10 and blue G11 are independent, including simultaneous and concurrently queued press');
 await command('o');await runtime.input(button('dual','red',true));await command('i');await wait(s=>serial(s).endsWith(pins(0,1)+'\n'));await change(button('dual','red',false),pins(1,1));check('U025 power changes preserve physical hold and gate both voltage sources');
 await change(connect('dual',false),pins(0,0));await command('u');assert.ok(serial(await runtime.observe()).endsWith(pins(1,1)+'\n'));await command('d');assert.ok(serial(await runtime.observe()).endsWith(pins(0,0)+'\n'));
 await assert.rejects(()=>runtime.input(button('dual','blue',true)),{code:'ACCESSORY_DISCONNECTED'});await change(connect('dual',true),pins(1,1));check('U025 detach releases both pads to genuine guest pulls; reconnect starts released');
 await change(button('dual','blue',true),pins(1,0));await runtime.pause();const resumeAt=serial(await runtime.observe()).length;await runtime.input(button('dual','blue',false));await runtime.start();await wait(s=>serial(s).slice(resumeAt).includes(pins(1,1)));check('paused U025 release is consumed after resume');
 await change(button('dual','red',true),pins(0,1));await change(button('dual','blue',true),pins(0,0));const restartAt=serial(await runtime.observe()).length;await runtime.input({type:'serial',port:'uart0',data:'r'});await wait(s=>serial(s).slice(restartAt).includes('POWER_ON\n'+pins(0,0)));await change(button('dual','red',false),pins(1,0));await change(button('dual','blue',false),pins(1,1));check('actual guest RTC software reset/ROM reboot retains both physical holds');
 await runtime.input(button('dual','red',true));await runtime.input(connect('dual',false));await runtime.reset();await wait(s=>serial(s).includes('POWER_ON\n'+pins(1,1)));assert.deepEqual((await runtime.observe()).accessoryInputs[0].pressed,{red:false,blue:false});assert.equal((await runtime.observe()).accessoryInputs[0].connected,true);check('platform reset restores default scene connection and releases both switches');
 await command('h');await command('s');assert.ok(serial(await runtime.observe()).endsWith(pins(1,1)+'\n'));await command('n');assert.ok(serial(await runtime.observe()).endsWith(pins(0,0)+'\n'));check('U025 follows real PMIC HOLD_CFG6 and shutdown, then drops on hold clear');await remember('U025 direct');
 await configure([instance('hub','m5stack-unit-hub-u006'),instance('dual','m5stack-unit-dual-button-u025','port-2')]);await wait(s=>serial(s).includes(pins(1,1)));await change(button('dual','red',true),pins(0,1));await change(button('dual','blue',true),pins(0,0));await runtime.input(connect('hub',false));await assert.rejects(()=>runtime.input(button('dual','red',true)),{code:'ACCESSORY_DISCONNECTED'});await change(connect('hub',true),pins(1,1));assert.deepEqual((await runtime.observe()).accessoryInputs.find(r=>r.accessoryId==='dual').pressed,{red:false,blue:false});check('one-layer passive U006 disconnect releases both U025 channels without inventing pins');
 await api.recordingStart();await wait(s=>serial(s).includes(pins(1,1)));await change(button('dual','red',true),pins(0,1));await change(button('dual','red',false),pins(1,1));await change(button('dual','blue',true),pins(1,0));await change(button('dual','blue',false),pins(1,1));await change(connect('hub',false),pins(0,0));await change(connect('hub',true),pins(1,1));const recorded=await api.recordingStop();const replay=await api.recordingPlay(recorded);assert.equal(replay.result,'completed');await wait(s=>new RegExp(`${pins(0,1)}[\\s\\S]*${pins(1,1)}[\\s\\S]*${pins(1,0)}[\\s\\S]*${pins(1,1)}[\\s\\S]*${pins(0,0)}[\\s\\S]*${pins(1,1)}`).test(serial(s)));receipt.dualReplay={eventCount:recorded.events.length,result:replay.result,bitExact:replay.bitExact};check('U025 recording/replay reproduces six distinct guest-observed channel/Hub changes');await remember('U025 replay');
 await configure([instance('hub','m5stack-unit-hub-u006'),instance('relay','m5stack-unit-relay-u023','port-1'),instance('button','m5stack-unit-button-u027','port-3')]);await wait(s=>serial(s).includes(pins(0,1)));await relay(false);await assert.rejects(()=>runtime.input(button('relay','button',true)),{code:'INVALID_INPUT'});
 await command('1');await relay(true);await change(button('button','button',true),pins(1,0));await relay(true);await change(button('button','button',false),pins(1,1));check('U023 G10 actual output coexists with U027 G11 input on passive U006');
 await command('0');await relay(false);await command('w');await relay(false);await command('1');await relay(true);await command('z');await relay(false);await command('1');await relay(true);check('U023 requires correct yellow pin and output enable; wrong GPIO and released latch stay off');
 for(const [wrong,restore,label]of [['a','p','open-drain high'],['m','g','wrong matrix signal'],['x','y','wrong IO_MUX']]) {await command(wrong);await relay(false);await command(restore);await relay(true);check('U023 rejects '+label+' and observes restored push-pull GPIO route');}
 await command('o');await relay(false);await command('i');await relay(true);await runtime.input(connect('relay',false));await relay(false);await runtime.input(connect('relay',true));await relay(true);check('U023 supply loss and hot unplug override retained high; cold reattach samples already-high pad');
 await runtime.input(connect('hub',false));await relay(false);await runtime.input(connect('hub',true));await relay(true);check('Hub upstream loss powers down U023 and restores it from real retained GPIO drive');
 await change(button('button','button',true),pins(1,0));const relayRestartAt=serial(await runtime.observe()).length;await runtime.input({type:'serial',port:'uart0',data:'r'});await wait(s=>serial(s).slice(relayRestartAt).includes('POWER_ON\n'+pins(0,0)));await relay(false);await change(button('button','button',false),pins(0,1));check('guest software reset clears relay drive while preserving independent physical U027 hold');await remember('U023 + U027');
 await runtime.input(connect('relay',false));await runtime.reset();await wait(s=>serial(s).includes('POWER_ON\n'+pins(0,1)));await relay(false);assert.ok((await runtime.observe()).accessoryInputs.every(r=>r.connected));check('platform reset reconnects scene and does not retain prior relay energization');
 // Hardware diagnostics publish at 250ms wall-clock intervals; a short guest
 // interval recorded on a slow host is not necessarily observable on a faster
 // replay host. This case deliberately holds each state for one guest second.
 // Keep the full five-state assertion; verify fresh actual output before every
 // dwell instead of inferring consumption from an input-queued acknowledgement.
 await configure([instance('hub','m5stack-unit-hub-u006'),instance('relay','m5stack-unit-relay-u023','port-1'),instance('button','m5stack-unit-button-u027','port-3')],relaySource);
 await relay(true);await api.recordingStart();
 const minimumGuestDwellSeconds=1,recordBoundaries=[];
 const observableDwell=async(expected,inputReceipt=null)=>{
   const observed=await relay(expected),start=Math.max(Number(observed.stats?.time)||0,inputReceipt?.guestTime||0),until=start+minimumGuestDwellSeconds;
   const final=await wait(s=>Number(s.stats?.time)>=until&&s.accessoryOutputs.find(o=>o.accessoryId==='relay')?.relay?.energized===expected);
   recordBoundaries.push({expected,inputQueuedGuestSeconds:inputReceipt?.guestTime??null,firstObservedStatsGuestSeconds:Number(observed.stats?.time)||0,dwellUntilGuestSeconds:until,completedStatsGuestSeconds:Number(final.stats.time),relay:structuredClone(final.accessoryOutputs.find(o=>o.accessoryId==='relay').relay)});
 };
 await observableDwell(true);
 for(const [accessoryId,connected]of [['relay',false],['relay',true],['hub',false],['hub',true]]) {
   const inputReceipt=await runtime.input(connect(accessoryId,connected));await observableDwell(connected,inputReceipt);
 }
 const relayRecording=await api.recordingStop(),transitions=[],publishedSnapshots=[];let latestStatsGuestSeconds=0;
 receipt.relayReplay={minimumGuestDwellSeconds,recordBoundaries,recordedEvents:relayRecording.events,recordedDuration:relayRecording.duration,transitions,publishedSnapshots};
 const unsubscribe=runtime.subscribe(e=>{
   if(e.type==='stats')latestStatsGuestSeconds=Number(e.stats.time)||0;
   if(e.type==='accessory-outputs') {
     const value=e.accessoryOutputs.find(o=>o.accessoryId==='relay')?.relay;
     if(value&&typeof value.energized==='boolean') {
       publishedSnapshots.push({wallMs:performance.now(),latestStatsGuestSeconds,relay:structuredClone(value)});
       if(transitions.at(-1)!==value.energized)transitions.push(value.energized);
     }
   }
 });
 try {
   const relayReplay=await api.recordingPlay(relayRecording);receipt.relayReplay.replayReceipt=relayReplay;
   assert.equal(relayReplay.result,'completed');
   await wait(()=>transitions.join(',').includes('true,false,true,false,true'));
   await relay(true);
   Object.assign(receipt.relayReplay,{eventCount:relayRecording.events.length,result:relayReplay.result,bitExact:relayReplay.bitExact});
 }finally{unsubscribe();}
 check('U023 connection/Hub replay preserves all five guest-driven coil/contact states across observable guest-clock boundaries');await remember('U023 replay');
 if(process.argv.includes('--nested-hubs')) {
   const on=(item,parent,port)=>({...item,wiring:{mode:'physical',viaAccessoryId:parent,portId:port}});
   const tree=()=>[instance('hub','m5stack-unit-hub-u006'),instance('inner','m5stack-unit-hub-u006','port-1'),instance('sibling','m5stack-unit-hub-u006','port-3'),on(instance('relay','m5stack-unit-relay-u023'),'inner','port-1'),on(instance('button','m5stack-unit-button-u027'),'sibling','port-1')];
   await configure(tree());await wait(s=>serial(s).includes(pins(0,1)));await command('1');await relay(true);
   await change(button('button','button',true),pins(1,0));
   await runtime.input(connect('inner',false));await relay(false);
   assert.equal((await runtime.observe()).accessoryInputs.find(i=>i.accessoryId==='button').pressed,true);
   await change(button('button','button',false),pins(1,1));
   check('nested U006 branches retain real G10 relay drive and independent G11 button input; detaching one branch preserves its sibling');
   await runtime.input(connect('hub',false));await relay(false);
   await runtime.input(connect('inner',true));await relay(false);
   assert.equal((await runtime.observe()).accessoryInputs.find(i=>i.accessoryId==='relay').effectiveConnected,false);
   await assert.rejects(()=>runtime.input(button('button','button',true)),{code:'ACCESSORY_DISCONNECTED'});
   await change(connect('hub',true),pins(1,1));await relay(true);
   check('a locally reattached inner U006 stays ineffective until its detached ancestor is reconnected');
   await runtime.input(connect('sibling',false));await wait(s=>serial(s).endsWith(pins(1,0)+'\n'));await relay(true);
   await runtime.input(connect('hub',false));await runtime.input(connect('hub',true));await relay(true);
   assert.equal((await runtime.observe()).accessoryInputs.find(i=>i.accessoryId==='button').effectiveConnected,false);
   await change(connect('sibling',true),pins(1,1));
   check('upstream reconnection preserves a locally detached descendant and never powers it through a sibling');
   await Promise.all([runtime.input(connect('hub',false)),runtime.input(connect('inner',true))]);await relay(false);
   assert.equal((await runtime.observe()).accessoryInputs.find(i=>i.accessoryId==='relay').effectiveConnected,false);
   await runtime.input(connect('hub',true));await relay(true);
   check('concurrent ancestor-detach and descendant-reattach requests retain submission order through the existing runtime queue');
   await change(button('button','button',true),pins(1,0));const restart=serial(await runtime.observe()).length;
   await runtime.input({type:'serial',port:'uart0',data:'r'});await wait(s=>serial(s).slice(restart).includes('POWER_ON\n'+pins(0,0)));await relay(false);
   await change(button('button','button',false),pins(0,1));
   await runtime.input(connect('inner',false));await runtime.reset();await wait(s=>serial(s).includes('POWER_ON\n'+pins(0,1)));await relay(false);
   assert.ok((await runtime.observe()).accessoryInputs.every(i=>i.connected&&i.effectiveConnected!==false));
   check('nested physical holds survive guest RTC reset, while platform reset reconnects the initial tree and releases holds');
   await remember('nested reset and branch isolation');
   await configure(tree(),relaySource);await relay(true);await api.recordingStart();
   const nested={boundaries:[],minimumGuestDwellSeconds:1,transitions:[]};receipt.nestedHubReplay=nested;
   const dwell=async expected=>{const observed=await relay(expected),until=Number(observed.stats.time)+1;await wait(s=>Number(s.stats?.time)>=until&&s.accessoryOutputs.find(o=>o.accessoryId==='relay')?.relay?.energized===expected);nested.boundaries.push({expected,fromGuestSeconds:Number(observed.stats.time),untilGuestSeconds:until});};
   await dwell(true);
   let rootConnected=true;
   for(const [id,connected]of [['hub',false],['inner',true],['hub',true],['sibling',false],['sibling',true]]){await runtime.input(connect(id,connected));if(id==='hub')rootConnected=connected;await dwell(rootConnected);}
   const recorded=await api.recordingStop();nested.recordedEvents=recorded.events;
   const unsubscribeNested=runtime.subscribe(e=>{const value=e.type==='accessory-outputs'?e.accessoryOutputs.find(o=>o.accessoryId==='relay')?.relay:null;if(value&&nested.transitions.at(-1)!==value.energized)nested.transitions.push(value.energized);});
   try{const replay=await api.recordingPlay(recorded);Object.assign(nested,{result:replay.result,bitExact:replay.bitExact});assert.equal(replay.result,'completed');await wait(()=>nested.transitions.join(',').includes('true,false,true'));await wait(s=>new RegExp(`${pins(1,0)}[\\s\\S]*${pins(1,1)}[\\s\\S]*${pins(1,0)}[\\s\\S]*${pins(1,1)}`).test(serial(s)));}finally{unsubscribeNested();}
   check('nested Hub recording/replay reproduces ancestor gating and independent sibling GPIO changes in the actual guest');await remember('nested replay');
 }
 await runtime.pause();receipt.status='pass';console.log(JSON.stringify(receipt,null,2));
} catch(error) {receipt.status='fail';receipt.failure={name:error.name,message:error.message};console.log(JSON.stringify(receipt,null,2));throw error;} finally {await api.dispose();}

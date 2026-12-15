import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {Worker} from 'node:worker_threads';
import {installAutomation} from '../web/platform/automation.js';
import {createDefaultScene} from '../web/platform/catalog.js';
import {createDeviceStorage, deviceStorageScope} from '../web/platform/device-storage.js';
import {createPlatformRuntime} from '../web/platform/runtime.js';
import {createSdCardStorage} from '../web/platform/sd-card-storage.js';
import {MAX_STEP_CYCLES} from '../web/wasm/guest-clock.mjs';
import {runFailure,runFailureMessage} from '../web/platform/run-failure.js';
import {summarizeRun} from '../web/platform/v3/project-tools.js';
import {createRunTimeline} from '../web/platform/v3/timeline.js';
import {DIAGNOSTIC_FIRMWARE_ID, withPlatformTestFixtures} from './fixtures/platform-catalog.mjs';

const web = new URL('../web/', import.meta.url);
const baseUrl = 'https://example.invalid/platform/';

function startWorker() {
  const url = new URL('wasm/worker.js', web);
  const script = `
    import {parentPort} from 'node:worker_threads';
    globalThis.onmessage = null;
    globalThis.postMessage = (message, transfer) => parentPort.postMessage(message, transfer);
    await import(${JSON.stringify(url.href)});
    parentPort.on('message', data => globalThis.onmessage({data}));
  `;
  const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(script)));
  const adapter = {
    postMessage(message, transfer) { worker.postMessage(message, transfer); },
    terminate() { return worker.terminate(); },
  };
  worker.on('message', data => adapter.onmessage?.({data}));
  worker.on('error', error => adapter.onerror?.(error));
  return adapter;
}

async function localFetch(value) {
  const url = new URL(value);
  const file = new URL(url.pathname.slice(1), web);
  try {
    return new Response(await readFile(file));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (process.env.ESP32SIM_ROM_DIR && file.pathname.endsWith('_rom.elf')) {
      return new Response(await readFile(`${process.env.ESP32SIM_ROM_DIR}/${file.pathname.split('/').at(-1)}`));
    }
    return new Response(null, {status:404});
  }
}

async function testCatalog() {
  return withPlatformTestFixtures(Object.fromEntries(await Promise.all(
    ['products','accessories','firmwares'].map(async name =>
      [name, JSON.parse(await readFile(new URL(`platform/catalog/${name}.json`, web), 'utf8')).items]),
  )), baseUrl);
}

test('paused boot advances only on verified guest steps and consumes a real device button', async () => {
  const catalog = await testCatalog();
  const runtime = createPlatformRuntime({
    catalog, fetchImpl:localFetch, baseUrl, assetBaseUrl:new URL('/', baseUrl),
    workerFactory:startWorker,
    deviceStorage:createDeviceStorage({indexedDB:null,BroadcastChannel:null}),
    sdStorage:createSdCardStorage({indexedDB:null,BroadcastChannel:null}),
  });
  const api = installAutomation(runtime, {target:{}});
  const timeline = createRunTimeline(api);
  const source = catalog.firmwares.find(item => item.id === DIAGNOSTIC_FIRMWARE_ID).source;
  const scene = createDefaultScene(catalog, 'm5stack-stopwatch');
  const rtcEpochMs = 1_700_000_000_000;
  let lastCycle = null;
  let guestSteps = 0;
  async function advanceUntil(expected, limit) {
    for (let index = 0; index < limit; index++) {
      const step = await api.step({cycles:MAX_STEP_CYCLES});
      guestSteps++;
      if (lastCycle !== null) assert.equal(step.startCycle, lastCycle);
      assert.ok(step.advancedCycles > 0);
      assert.equal(step.time, step.cycle / step.clockHz);
      assert.equal(step.rtcEpochMs, rtcEpochMs);
      lastCycle = step.cycle;
      if ((await api.observe()).serialByPort.uart0?.includes(expected)) return step;
    }
    assert.fail(`Firmware did not emit ${expected} after ${guestSteps} steps.`);
  }
  try {
    await api.configureProject(scene, 'step-project');
    await api.loadFirmware(source);
    const flashScope = (await api.observe()).storage.scope;
    assert.equal(flashScope.namespace, 'step-project');
    assert.notEqual(flashScope.key, deviceStorageScope({...flashScope, namespace:null}).key);
    await api.bootPaused({rtcEpochMs});
    assert.equal((await api.observe()).status, 'paused');
    await assert.rejects(api.step({cycles:MAX_STEP_CYCLES + 1}), {code:'INVALID_STEP'});
    const ready = await advanceUntil('PLATFORM_READY stopwatch', 140);
    assert.ok(ready.instructions > 0);
    const control = new AbortController();
    const waiting = api.waitFor({serialIncludes:'missing assertion', timeoutMs:120_000, signal:control.signal});
    control.abort();
    await assert.rejects(waiting, {code:'ABORTED'});
    const sample = await api.setRawImu({accelG:[0,0,1], gyroDps:[15,0,0]});
    assert.equal(sample.delivery, 'register-state');
    assert.equal(sample.guestTime, ready.time);
    const input = await api.input({type:'button', id:'button-a', pressed:true});
    assert.equal(input.guestTime, ready.time);
    const response = await advanceUntil('BUTTON_A running', 24);
    assert.ok(response.cycle > ready.cycle);
    await api.input({type:'button', id:'button-a', pressed:false});
    assert.equal((await api.observe()).status, 'paused');
    await api.resetPaused({rtcEpochMs});
    lastCycle = null;
    const again = await advanceUntil('PLATFORM_READY stopwatch', 140);
    assert.equal(again.cycle, ready.cycle);
    assert.equal(again.instructions, ready.instructions);
    assert.equal((await api.observe()).storage.scope.key, flashScope.key);
    const project={projectId:'step-project',revision:1,epoch:0};
    await timeline.start(project);
    lastCycle=null;
    await advanceUntil('PLATFORM_READY stopwatch',140);
    await api.input({type:'button',id:'button-a',pressed:true});
    const recorded=await advanceUntil('BUTTON_A running',24);
    await api.input({type:'button',id:'button-a',pressed:false});
    assert.ok(timeline.stop().events.some(event=>event.event==='input' && event.detail.id==='button-a'));
    const replay=await timeline.replay(project);
    assert.equal(replay.cycle,recorded.cycle);
    assert.deepEqual(replay.discrepancies,[]);
    assert.match((await api.observe()).serialByPort.uart0,/BUTTON_A running/);
  } finally {
    timeline.dispose();
    await api.dispose();
  }
});

test('a terminal runner fault beats pause or step acknowledgements, but a fresh guest can restart safely', async t => {
  const catalog = await testCatalog(), errors = [], workers = [];
  const motionFault = {bodyId:'sled', quantity:'speedMps', value:50.03, limit:50};
  const fault = {systemError:'Body sled outside the product plant limits', motionFault, stopCode:1};
  // A deterministic race on top of the real worker, firmware and storage
  // protocol. Inject the fault after the control is pending, before its reply.
  let intercept;
  const runtime = createPlatformRuntime({
    catalog, fetchImpl:localFetch, baseUrl, assetBaseUrl:new URL('/', baseUrl),
    deviceStorage:createDeviceStorage({indexedDB:null,BroadcastChannel:null}),
    sdStorage:createSdCardStorage({indexedDB:null,BroadcastChannel:null}),
    workerFactory() {
      const worker = startWorker(), send = worker.postMessage;
      worker.postMessage = (message, transfer) => {
        if (intercept?.op === message.op) {
          const {replies} = intercept;
          intercept = null;
          for (const data of replies) worker.onmessage({data});
        }
        send(message, transfer);
      };
      workers.push(worker);
      return worker;
    },
  });
  t.after(()=>runtime.dispose());
  runtime.subscribe(event => { if (event.type === 'error') errors.push(event.error); });
  const source = catalog.firmwares.find(item => item.id === DIAGNOSTIC_FIRMWARE_ID).source;
  await runtime.configure(createDefaultScene(catalog,'m5stack-stopwatch'));
  await runtime.loadFirmware(source);
  const {storage} = await runtime.start();
  intercept = {op:'stop', replies:[fault,{stopped:1}]};
  await assert.rejects(runtime.pause(),{code:'SYSTEM_RUN_FAILED'});
  const state = await runtime.observe();
  assert.equal(state.status,'error');
  assert.equal(errors.length,1);
  assert.deepEqual(state.lastError.details.motionFault,motionFault);
  assert.deepEqual(summarizeRun(state).lastError,{code:'SYSTEM_RUN_FAILED',stopCode:1,motionFault:{...motionFault,unit:'m/s'}});
  assert.equal((await runtime.flushDeviceStorage()).scope.key,storage.scope.key);
  const previous = workers.at(-1);
  await runtime.reset({paused:true});
  previous.onmessage({data:{stopped:1}});
  assert.equal((await runtime.observe()).lastError,null);
  assert.equal((await runtime.observe()).storage.scope.key,storage.scope.key);
  intercept = {op:'step', replies:[fault]};
  await assert.rejects(runtime.step({cycles:1000}),{code:'SYSTEM_RUN_FAILED'});
  assert.equal((await runtime.observe()).status,'error');
  assert.equal(errors.length,2);
  await runtime.reset();
  intercept = {op:'stop', replies:[{stopped:1}]};
  await assert.rejects(runtime.pause(),{code:'EMULATOR_STOPPED'});
  const unknown = summarizeRun(await runtime.observe()).lastError;
  assert.deepEqual(unknown,{code:'EMULATOR_STOPPED',stopCode:1});
  assert.match(runFailureMessage(unknown),/原因尚未确定/);
  assert.equal(errors.length,3);
  await runtime.reset();
  const current = workers.at(-1);
  current.onmessage({data:{flightError:'flight sample rejected'}});
  current.onmessage({data:{stopped:1}});
  assert.equal((await runtime.observe()).lastError.code,'FLIGHT_FAILED');
  assert.equal(errors.length,4);
  await assert.rejects(runtime.pause(),{code:'NOT_RUNNING'});
  assert.equal((await runtime.observe()).lastError.code,'FLIGHT_FAILED','A late control cannot erase the actual stop cause');
});

test('agent stop summaries omit worker text, arbitrary detail fields and obsolete failures',()=>{
  const lastError={code:'SYSTEM_RUN_FAILED',message:'private',details:{
    stopCode:1, url:'private', motionFault:{bodyId:'sled',quantity:'speedMps',limit:50,value:51,private:'private'}}};
  const summary=summarizeRun({status:'error',lastError});
  assert.ok(!JSON.stringify(summary).includes('private'));
  assert.equal(summarizeRun({status:'running',lastError}).lastError,undefined);
  assert.equal(runFailure({code:'FETCH_FAILED'}),null);
  assert.equal(runFailure({code:'BOOT_FAILED'}),null);
  lastError.details.motionFault.value=NaN;
  assert.equal(runFailure(lastError).motionFault,undefined);
  assert.match(runFailureMessage(runFailure({code:'WORKER_ERROR'})),/浏览器/);
});

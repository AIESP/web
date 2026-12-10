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

test('paused boot advances only on verified guest steps and consumes a real device button', async () => {
  const catalog = await withPlatformTestFixtures(Object.fromEntries(await Promise.all(
    ['products','accessories','firmwares'].map(async name =>
      [name, JSON.parse(await readFile(new URL(`platform/catalog/${name}.json`, web), 'utf8')).items]),
  )), baseUrl);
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

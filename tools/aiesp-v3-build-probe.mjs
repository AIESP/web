#!/usr/bin/env node
// Real integration probe. Supply the native binary and the built runner's web root.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import { parseArgs } from 'node:util';
import { createFirmwareClient } from '../web/platform/v3/firmware/client.js';
import { createDefaultScene } from '../web/platform/catalog.js';
import { createPlatformRuntime } from '../web/platform/runtime.js';
import { installAutomation } from '../web/platform/automation.js';
import { createFirmwareBuildService, firmwareBuildTarget } from '../web/platform/v3/firmware/build-service.js';
import { createProject, createProjectController } from '../web/platform/v3/project.js';
import { createProjectStore } from '../web/platform/v3/project-storage.js';

const args = parseArgs({options: {
  'host-bin': {type: 'string'}, assets: {type: 'string'}, receipt: {type: 'string'}, dual: {type:'boolean'},
}}).values;
if (!args['host-bin'] || !args.assets) {
  throw new Error('Usage: node tools/aiesp-v3-build-probe.mjs --host-bin <executable> --assets <web directory> [--dual] [--receipt <path>]');
}
const origin = 'http://127.0.0.1:8088';
const work = await mkdtemp(join(tmpdir(), 'aiesp-tool-host-probe-'));
const assets = pathToFileURL(resolve(args.assets) + sep);
const run = promisify(execFile);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const id = () => randomBytes(16).toString('hex');
const hash = value => createHash('sha256').update(value).digest('hex');
const sentinel = 'AIESP_PROBE_CREDENTIAL_SENTINEL';
const child = spawn(resolve(args['host-bin']), ['--port', '0', '--origin', origin, '--work-root', work,
  ...(args.dual ? ['--target','esp32s3','--target','esp32'] : []),
], {
  stdio: ['ignore', 'pipe', 'inherit'], env: {...process.env, AIESP_PROBE_CREDENTIAL: sentinel},
});
const closed = once(child, 'close');
const lines = createInterface({input: child.stdout});
let pairFile;
let runtime;
const receipt = {
  version: 1, fixture: 'm5stack-stopwatch', check: 'native-source-to-wasm', tests: [],
};
const passed = (name, details = true) => {
  receipt.tests.push({name, details});
  console.log('ok', name);
};
const marker = 'AIESP_BUILT_GUEST_READY';
const gpioMarker = 'AIESP_BUILT_GPIO2_LOW';
const code = {
  'main/main.c': `#include <stdio.h>
#include "driver/gpio.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "probe.h"

void app_main(void) {
    gpio_config_t pin = {
        .pin_bit_mask = 1ULL << GPIO_NUM_2,
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_ENABLE,
    };
    ESP_ERROR_CHECK(gpio_config(&pin));
    puts(probe_ready());
    fflush(stdout);
    int previous = 1;
    for (;;) {
        int current = gpio_get_level(GPIO_NUM_2);
        if (previous && !current) {
            puts("${gpioMarker}");
            fflush(stdout);
        }
        previous = current;
        vTaskDelay(pdMS_TO_TICKS(20));
    }
}
`,
  'main/probe.h': 'const char *probe_ready(void);\n',
  'main/probe.cpp': `extern "C" const char *probe_ready(void) { return "${marker}"; }\n`,
};

async function until(get, result, ms = 15000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await get();
    if (result(value)) return value;
    assert.ok(Date.now() < deadline, 'Condition did not arrive.');
    await wait(80);
  }
}

async function processChildren(pid) {
  try {
    const {stdout} = await run('/usr/bin/pgrep', ['-P', String(pid)]);
    return stdout.trim().split(/\s+/).filter(Boolean).map(Number);
  } catch (error) {
    if (error.code === 1) return [];
    throw error;
  }
}

function wasmWorker(url) {
  const script = `import {parentPort} from 'node:worker_threads';
    globalThis.onmessage = null;
    globalThis.postMessage = (message, transfer) => parentPort.postMessage(message, transfer);
    await import(${JSON.stringify(url.href)});
    parentPort.on('message', data => globalThis.onmessage({data}));`;
  const thread = new Worker(new URL('data:text/javascript,' + encodeURIComponent(script)));
  const bridge = {postMessage: (...params) => thread.postMessage(...params), terminate: () => thread.terminate()};
  thread.on('message', data => bridge.onmessage?.({data}));
  thread.on('error', error => bridge.onerror?.(error));
  return bridge;
}

const readCatalog = async () => Object.fromEntries(await Promise.all(['products', 'accessories', 'firmwares'].map(async type => {
  const data = await readFile(new URL('platform/catalog/' + type + '.json', assets), 'utf8');
  return [type, JSON.parse(data).items];
})));

function runtimeApi(catalog) {
  const fetchImpl = async url => {
    try {
      const bytes = await readFile(new URL(new URL(url).pathname.slice(1), assets));
      return new Response(bytes, {headers:{'content-length':String(bytes.length)}});
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return new Response('Build the platform WASM and fetch the release ROM.', {status:404});
    }
  };
  runtime = createPlatformRuntime({
    catalog, fetchImpl, assetBaseUrl:'https://platform.example/',
    baseUrl:'https://platform.example/platform/index.html',
    workerFactory: url => wasmWorker(new URL(url.pathname.slice(1), assets)),
  });
  return installAutomation(runtime,{target:{}});
}

async function verifyEsp32(pairedOptions,client,request,auth,health,catalog) {
  const productId = 'm5stack-k010-v11';
  const product = catalog.products.find(item=>item.id===productId);
  const expected = firmwareBuildTarget(product);
  const source = {'main/main.c':`#include <stdio.h>
#include "sdkconfig.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#if !CONFIG_IDF_TARGET_ESP32
#error Expected original ESP32 compiler target
#endif

void app_main(void) {
    puts("AIESP_ESP32_CORE2_V11_READY");
    fflush(stdout);
    for (;;) vTaskDelay(pdMS_TO_TICKS(1000));
}
`};
  if (!args.dual) {
    await assert.rejects(client.startBuild({files:source,...expected}),{code:'BUILD_TARGET_UNAVAILABLE'});
    passed('default S3 host requires explicit enablement for legacy ESP32');
    return;
  }
  assert.deepEqual(health.profiles.map(item=>item.target).sort(), ['esp32','esp32s3']);
  const requestMismatch = async fields => {
    const response = await request('/v1/builds',{method:'POST',headers:{...auth,'Content-Type':'application/json'},
      body:JSON.stringify({id:id(),files:source,...fields}),
    });
    assert.equal(response.status,422);
    assert.equal((await response.json()).code,'BUILD_TARGET_MISMATCH');
  };
  await requestMismatch({...expected,profile:'esp-idf-v5.5.3-esp32s3'});
  await requestMismatch({...expected,device:{...expected.device,board:'core2'}});
  await requestMismatch({...expected,device:{...expected.device,productId:'unknown-core2'}});
  await requestMismatch({profile:expected.profile});
  passed('native builder rejects wrong chip, wrong board, unknown product and unbound targets');

  const scene = createDefaultScene(catalog,productId);
  const controller = createProjectController(createProject({name:'Build target probe',scene,files:source}));
  const store = createProjectStore();
  const api = runtimeApi(catalog);
  const service = createFirmwareBuildService({controller,store,api,catalog});
  await service.connect(pairedOptions);
  assert.ok(service.supportsProduct(product));
  const context = controller.getContext();
  const assertCurrent = () => assert.deepEqual(controller.getContext(),context);
  await service.build({assertCurrent,commit:operation=>{assertCurrent();return operation();}});
  const build = controller.get().build;
  const manifest = build.lastBuild.receipt;
  assert.equal(manifest.freertosTickHz,1000);
  assert.deepEqual(manifest.device,expected.device);
  assert.equal(manifest.target,'esp32');
  assert.deepEqual(manifest.artifacts.map(file=>file.offset),[null,0x1000,0x8000,0x10000]);
  assert.ok(manifest.sourceSha256===hash(JSON.stringify(source)));
  const swapped = {...build,lastBuild:{...build.lastBuild,paths:[...build.lastBuild.paths].reverse()}};
  controller.apply([{type:'set',field:'build',value:swapped}]);
  await assert.rejects(service.load({source:'build'}),{code:'BUILD_LAYOUT_MISMATCH'});
  controller.apply([{type:'set',field:'build',value:build}]);
  const differentCore2 = catalog.products.find(item=>item.id==='m5stack-k010');
  const otherScene = createDefaultScene(catalog,differentCore2.id);
  controller.apply([{type:'set',field:'scene',value:otherScene}]);
  await assert.rejects(service.load({source:'build'}), {code:'BUILD_TARGET_MISMATCH'});
  await assert.rejects(client.download(manifest.buildId,firmwareBuildTarget(differentCore2)), {code:'BUILD_TARGET_MISMATCH'});
  controller.apply([{type:'set',field:'scene',value:scene}]);
  const loaded = await service.load({source:'build'});
  assert.equal(loaded.product.id,productId);
  assert.equal(loaded.firmware.appDirect,false);
  assert.deepEqual(loaded.firmware.localLayout.segments.map(part=>part.sha256),manifest.artifacts.slice(1).map(part=>part.sha256));
  await api.start();
  const bootMarker = 'AIESP_ESP32_CORE2_V11_READY';
  const boot = await api.waitFor({port:'uart0',serialIncludes:bootMarker,timeoutMs:60000});
  assert.equal(boot.status,'running');
  await api.pause();
  await api.dispose();
  runtime = null;
  const {buildId,...evidence} = manifest;
  const rom = await readFile(new URL('wasm/fw/esp32_rev300_rom.elf',assets));
  passed('Core2 v1.1 build, exact catalog binding and production Worker ESP32 ROM boot', {
    ...evidence,romSha256:hash(rom),bootMarker,wrongSameChipDeviceRejected:true,swappedStoredResourcesRejected:true,
  });
}

try {
  const [line] = await Promise.race([
    once(lines, 'line'),
    closed.then(() => { throw new Error('The native build host exited before pairing.'); }),
  ]);
  const listening = JSON.parse(line);
  assert.equal(listening.event, 'listening');
  pairFile = listening.pairingFile;
  const pairing = JSON.parse(await readFile(pairFile, 'utf8'));
  assert.ok(!line.includes(pairing.token), 'The token must stay in its private file.');
  assert.equal((await stat(pairFile)).mode & 0o777, 0o600);
  const auth = {Authorization: 'Bearer ' + pairing.token};
  const request = (path, options) => fetch(listening.baseUrl + path, options);
  const pairedOptions = {...pairing, fetchImpl: (url, options) => {
    return fetch(url, {...options, headers: {...options.headers, Origin: origin}});
  }};
  const client = createFirmwareClient(pairedOptions);
  receipt.host = await client.health();
  assert.equal(receipt.host.freertosTickHz,1000);
  assert.equal(receipt.host.isolation, 'macos-seatbelt');
  const accepted = await request('/v1/builds', {method:'OPTIONS', headers: {
    Origin: origin, 'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'authorization, content-type', 'Access-Control-Request-Private-Network': 'true',
  }});
  assert.equal(accepted.status, 204);
  assert.equal(accepted.headers.get('access-control-allow-origin'), origin);
  assert.equal(accepted.headers.get('access-control-allow-private-network'), 'true');
  const foreign = await request('/v1/health', {headers: {...auth, Origin: 'https://foreign.example'}});
  assert.equal(foreign.status, 403);
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  assert.equal((await request('/v1/health', {headers:{Origin:origin}})).status, 401);
  const wrongHost = await new Promise((resolve, reject) => {
    get(listening.baseUrl + '/v1/health', {headers:{Host:'foreign.example', ...auth}}, response => {
      response.resume();
      resolve(response.statusCode);
    }).on('error', reject);
  });
  assert.equal(wrongHost, 421);
  passed('exact origin preflight, unauthorized origin, token, Host and private pairing file');
  const catalog = await readCatalog();
  await verifyEsp32(pairedOptions,client,request,auth,receipt.host,catalog);

  const invalid = await request('/v1/builds', {method:'POST', headers: {...auth, 'Content-Type':'application/json'},
    body: JSON.stringify({id:id(), files: {'main/main.c':code['main/main.c'], 'main/CMakeLists.txt':'invalid user build script'}}),
  });
  assert.equal(invalid.status, 422);
  assert.equal((await invalid.json()).code, 'INVALID_SOURCE');
  const abandoned = id();
  await client.cancel(abandoned);
  await assert.rejects(client.startBuild({files:code}, {id:abandoned}), {code:'BUILD_CANCELLED'});
  passed('fixed template blocks user build scripts and pre-accept cancellation');

  const cancelling = new AbortController();
  let runningId;
  const cancellation = client.build({files:code}, {signal:cancelling.signal, onProgress: job => { runningId = job.id; }});
  const aborted = assert.rejects(cancellation, {name:'AbortError'});
  const pids = await until(() => processChildren(child.pid), pids => pids.length > 0);
  assert.ok(runningId);
  await assert.rejects(client.startBuild({files:code}), {code:'BUILD_BUSY'});
  cancelling.abort();
  await aborted;
  const cancelled = await until(() => client.status(runningId), job => job.phase === 'cancelled');
  assert.equal(cancelled.receipt, null);
  assert.equal((await request('/v1/builds/' + runningId + '/artifacts/0', {headers:auth})).status, 404);
  assert.deepEqual(await processChildren(child.pid), []);
  const {stdout: groups} = await run('/bin/ps', ['-axo', 'pgid=']);
  const remainingGroups = new Set(groups.trim().split(/\s+/).map(Number));
  assert.ok(pids.every(pid => !remainingGroups.has(pid)), 'The build process group must be gone after cancellation.');
  assert.deepEqual(await readdir(dirname(pairFile)), ['pairing.json']);
  passed('active cancellation reaps the process group and removes build files', {elapsedMs: cancelled.elapsedMs});

  const abortBeforeReply = new AbortController();
  let unrepliedId;
  const delayed = createFirmwareClient({...pairing, fetchImpl: async (url, options) => {
    const response = await fetch(url, options);
    if (options.method === 'POST') {
      assert.equal(response.status, 202);
      unrepliedId = JSON.parse(options.body).id;
      // The host owns a job, but the outer client has not received its status.
      abortBeforeReply.abort();
      options.signal.throwIfAborted();
    }
    return response;
  }});
  await assert.rejects(delayed.build({files:code}, {signal:abortBeforeReply.signal}), {name:'AbortError'});
  const abortedWithoutReply = await until(() => client.status(unrepliedId), job => job.phase === 'cancelled');
  assert.equal(abortedWithoutReply.receipt, null);
  assert.deepEqual(await processChildren(child.pid), []);
  passed('abort after acceptance and before the client receives the build ID');

  const outside = join(work, 'outside_probe.h');
  await writeFile(outside, '#define AIESP_OUTSIDE_SOURCE readable\n');
  const deniedLogs = [];
  await assert.rejects(client.build({files:{
    'main/main.c': '#include "' + outside + '"\nvoid app_main(void) {}\n',
  }}, {onLog: line => deniedLogs.push(line.text)}), {code:'BUILD_FAILED'});
  assert.ok(deniedLogs.some(line => /outside_probe\.h.*(?:Operation not permitted|Permission denied)/i.test(line)),
    'The compiler must be denied even when the read target exists.');
  passed('compilation cannot read files outside the allowed roots');

  const failureLogs = [];
  const broken = {...code, 'main/main.c': code['main/main.c'].replace('puts(probe_ready());', 'puts(aiesp_unknown_symbol);')};
  const brokenLine = broken['main/main.c'].split('\n').findIndex(line => line.includes('aiesp_unknown_symbol')) + 1;
  await assert.rejects(client.build({files:broken}, {onLog: line => failureLogs.push(line.text)}), error => {
    assert.equal(error.code, 'BUILD_FAILED');
    assert.ok(error.details.diagnostics.some(d => d.path === 'main/main.c' && d.line === brokenLine && d.column > 0 &&
      d.severity === 'error' && d.message.includes('aiesp_unknown_symbol')));
    receipt.compileFailure = {elapsedMs: error.details.elapsedMs, diagnostics: error.details.diagnostics};
    return true;
  });
  passed('real compilation reports source-relative error location');

  let logCount = 0;
  let elapsedMs;
  const logs = [];
  const s3Target = args.dual ? firmwareBuildTarget(catalog.products.find(item=>item.id===receipt.fixture)) : {};
  const build = await client.build({files:code,...s3Target}, {
    onProgress: status => { elapsedMs = status.elapsedMs; },
    onLog: line => { logCount++; logs.push(line.text); },
  });
  const proof = JSON.stringify({build:build.receipt, logs, failureLogs, deniedLogs});
  assert.ok(!proof.includes(pairing.token) && !proof.includes(sentinel));
  assert.equal(build.receipt.target, 'esp32s3');
  assert.equal(build.receipt.freertosTickHz,1000);
  if (args.dual) assert.deepEqual(build.receipt.device,s3Target.device);
  assert.deepEqual(build.receipt.artifacts.map(file => file.offset), [null, 0, 0x8000, 0x10000]);
  const {buildId, ...artifactProof} = build.receipt;
  receipt.compileSuccess = {...artifactProof, elapsedMs, logCount};
  passed('corrected C/C++ source produces SHA-256 verified ESP-IDF flash files');

  const corrupted = createFirmwareClient({...pairing, fetchImpl: async (url, options) => {
    const response = await fetch(url, options);
    if (!url.endsWith('/artifacts/3')) return response;
    const bytes = new Uint8Array(await response.arrayBuffer());
    bytes[0] ^= 1;
    return new Response(bytes);
  }});
  await assert.rejects(corrupted.download(buildId), {code:'ARTIFACT_HASH_MISMATCH'});
  passed('browser client rejects changed artifact bytes');

  const api = runtimeApi(catalog);
  await api.configure(createDefaultScene(catalog, receipt.fixture));
  const loaded = await api.loadFirmware(build.source);
  assert.equal(loaded.firmware.source, 'local');
  assert.equal(loaded.firmware.appDirect, false);
  assert.deepEqual(loaded.firmware.localLayout.segments.map(s => s.sha256),
    build.receipt.artifacts.slice(1).map(file => file.sha256));
  await api.start();
  await api.waitFor({port:'uart0', serialIncludes:marker, timeoutMs:60000});
  await assert.rejects(api.waitFor({port:'uart0', serialIncludes:gpioMarker, timeoutMs:120}), {code:'WAIT_TIMEOUT'});
  await api.input({type:'button', id:'button-a', pressed:true});
  const applied = await api.waitFor({port:'uart0', serialIncludes:gpioMarker, timeoutMs:6000});
  await api.input({type:'button', id:'button-a', pressed:false});
  assert.equal(applied.status, 'running');
  await api.pause();
  await api.dispose();
  runtime = null;
  const wasmBytes = await readFile(new URL('wasm/esp32sim.wasm', assets));
  const romBytes = await readFile(new URL('wasm/fw/esp32s3_rev0_rom.elf', assets));
  passed('genuine WASM ROM boot and UART output after routed Button A input', {
    wasmSha256:hash(wasmBytes), romSha256:hash(romBytes), bootMarker:marker, gpioMarker,
  });
} finally {
  await runtime?.dispose().catch(() => {});
  lines.close();
  child.kill('SIGTERM');
  await closed;
  try {
    if (pairFile) await assert.rejects(stat(pairFile), {code:'ENOENT'});
  } finally {
    await rm(work, {recursive:true, force:true});
  }
}
if (args.receipt) {
  await writeFile(resolve(args.receipt), JSON.stringify(receipt, null, 2) + '\n');
}

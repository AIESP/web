// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {basename, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Worker} from 'node:worker_threads';

const [runtimePath, headBuild, chassisBuild] = process.argv.slice(2);
assert.ok(runtimePath && headBuild && chassisBuild,
  'Usage: node tests/probe-boot.mjs <assembled-runtime-repo> <head build> <chassis build>');
const root = pathToFileURL(resolve(runtimePath) + '/');
const origin = 'https://stackoma-probe.invalid';
const read = relative => readFile(new URL(relative, root));
const module = relative => import(new URL(relative, root));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const [{createPlatformRuntime}, {createDeviceStorage}, {inspectLocalBuild}, {createDefaultScene}] = await Promise.all([
  module('web/platform/runtime.js'), module('web/platform/device-storage.js'),
  module('web/platform/local-firmware.js'), module('web/platform/catalog.js'),
]);
const catalog = {};
for (const key of ['products', 'firmwares', 'accessories']) {
  catalog[key] = JSON.parse(await read(`web/platform/catalog/${key}.json`)).items;
}
const fetchImpl = async value => {
  const url = new URL(value);
  assert.equal(url.origin, origin);
  try { return new Response(await read('web' + url.pathname)); }
  catch { return new Response('', {status:404}); }
};
function workerFactory(url) {
  const actual = new URL('web' + url.pathname, root);
  const source = `import {parentPort} from 'node:worker_threads';
    globalThis.onmessage = null;
    globalThis.postMessage = (message, transfer) => parentPort.postMessage(message, transfer);
    await import(${JSON.stringify(String(actual))});
    parentPort.on('message', data => globalThis.onmessage({data}));`;
  const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(source)));
  const adapter = {postMessage:(...args) => worker.postMessage(...args), terminate:() => worker.terminate()};
  worker.on('message', data => adapter.onmessage?.({data}));
  worker.on('error', error => adapter.onerror?.(error));
  return adapter;
}
const role = id => createPlatformRuntime({
  catalog, fetchImpl, workerFactory, baseUrl:origin+'/platform/', assetBaseUrl:origin+'/',
  deviceStorage:createDeviceStorage({indexedDB:null, dbName:`stackoma-probe-${id}`}),
});
const head = role('head'), chassis = role('chassis');

async function boot(runtime, build, product) {
  const scene = createDefaultScene(catalog, product);
  scene.firmware = null;
  const files = [new File([await readFile(join(build, 'flasher_args.json'))], 'flasher_args.json')];
  for (const path of (await inspectLocalBuild(files)).missingFiles) {
    const file = new File([await readFile(join(build,path))], basename(path));
    Object.defineProperty(file, 'webkitRelativePath', {value:path});
    files.push(file);
  }
  await runtime.configure(scene);
  await runtime.loadFirmware({format:'build', files});
  await runtime.start();
}

async function wait(runtime, predicate) {
  const until = Date.now() + 60000;
  while (Date.now() < until) {
    const state = await runtime.observe();
    if (predicate(state)) return state;
    if (state.status === 'error') throw Error(JSON.stringify(state.lastError));
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  const state = await runtime.observe();
  throw Error(`Timed out at guest ${state.stats.time}s. Serial tail:\n${state.serial.slice(-1800)}`);
}

const wire = /~AIESP_RADIO:[0-9a-f]{112}\r?\n/;
const evidence = state => state.serial.match(/^STACKOMA [^\r\n]+/gm)?.slice(-10);
try {
  await Promise.all([boot(head,headBuild,'m5stack-k151'), boot(chassis,chassisBuild,'m5stack-k010-v11')]);
  const [h,c] = await Promise.all([
    wait(head, state => state.serial.includes('STACKOMA HEAD BOOT') && state.frame?.width===320),
    wait(chassis, state => state.serial.includes('STACKOMA CHASSIS BOOT') && wire.test(state.serial)),
  ]);
  assert.match(h.serial, /^STACKOMA HEAD BOOT transport=simulated-peer link=ESP_OK lcd=1\r?$/m);
  assert.equal(h.serial.match(/STACKOMA HEAD BOOT/g)?.length, 1, 'Use just the UART0 console');
  assert.match(c.serial, /STACKOMA CHASSIS BOOT transport=simulated-peer link=ESP_OK pwm=0 imu=1 uart1=1 uart2=1/);
  const localFrame = c.serial.match(wire)[0];
  await head.input({type:'serial',port:'uart0',data:localFrame});
  await wait(head, state => state.serial.includes('STACKOMA HEAD STATUS state=0'));
  const framebuffer = await head.capture({format:'rgba'});
  assert.equal(framebuffer.width, 320);
  assert.equal(framebuffer.height, 240);
  await head.input({type:'serial',port:'uart0',data:'STACKOMA DEMO\n'});
  const result = await wait(head, state => state.serial.includes('STACKOMA HEAD DEMO requested'));
  assert.ok(!result.serial.includes('~AIESP_RADIO:'), 'Unwired chassis cannot authorize the head to arm');
  assert.ok(!c.serial.includes('STACKOMA CHASSIS ARM'));
  console.log(JSON.stringify({
    check:'real-wasm-boot-and-unwired-drive-guard',
    headBoot:'simulated-peer link=ESP_OK lcd=1', chassisBoot:'simulated-peer link=ESP_OK pwm=0 imu=1 uart1=1 uart2=1',
    head: evidence(result), chassis: evidence(c), chassisPacketAsciiBytes: localFrame.length,
    framebuffer: {width:framebuffer.width,height:framebuffer.height,sha256:hash(framebuffer.pixels)},
    headAppSha256:hash(await readFile(join(headBuild, 'stackoma_v6.bin'))),
    chassisAppSha256:hash(await readFile(join(chassisBuild, 'stackoma_v6.bin'))),
    wasmSha256:hash(await read('web/wasm/esp32sim.wasm')),
  }, null, 2));
} finally {
  await Promise.allSettled([head.dispose(), chassis.dispose()]);
}

// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {basename, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Worker} from 'node:worker_threads';

export const [runtimePath, headBuild, chassisBuild] = process.argv.slice(2);
assert.ok(runtimePath && headBuild && chassisBuild,
  'Supply <assembled-runtime-repo> <head build> <chassis build>.');
const root = pathToFileURL(resolve(runtimePath) + '/');
const origin = 'https://stackoma-probe.invalid';
export const read = relative => readFile(new URL(relative, root));
export const loadRuntime = relative => import(new URL(relative, root));
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const [{createPlatformRuntime}, {createDeviceStorage}, {inspectLocalBuild}, {createDefaultScene}] = await Promise.all([
  loadRuntime('web/platform/runtime.js'), loadRuntime('web/platform/device-storage.js'),
  loadRuntime('web/platform/local-firmware.js'), loadRuntime('web/platform/catalog.js'),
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
export const head = role('head'), chassis = role('chassis');

export async function boot(runtime, build, product, {system = null, paused = false} = {}) {
  const scene = createDefaultScene(catalog, product);
  scene.firmware = null;
  const files = [new File([await readFile(join(build, 'flasher_args.json'))], 'flasher_args.json')];
  for (const path of (await inspectLocalBuild(files)).missingFiles) {
    const file = new File([await readFile(join(build,path))], basename(path));
    Object.defineProperty(file, 'webkitRelativePath', {value:path});
    files.push(file);
  }
  if (system) await runtime.configureProject(scene, 'stackoma-probe', {system});
  else await runtime.configure(scene);
  await runtime.loadFirmware({format:'build', files});
  if (paused) await runtime.bootPaused({rtcEpochMs:1_700_000_000_000});
  else await runtime.start();
}

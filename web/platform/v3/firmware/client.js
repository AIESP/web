import { inspectLocalBuild } from '../../local-firmware.js';

export const DEFAULT_FIRMWARE_HOST = 'http://127.0.0.1:17839';
export const FIRMWARE_BUILD_PROFILE = 'esp-idf-v5.5.3-esp32s3';
export const DEFAULT_FIRMWARE_TEMPLATE = Object.freeze({
  'main/main.c': `#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

void app_main(void) {
    puts("AIESP_BUILD_OK");
    fflush(stdout);
    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
`,
});

const ID = /^[0-9a-f]{32}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const PATH = /^main\/(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(c|cpp|h|hpp)$/;
const ARTIFACT_PATH = /^(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(json|bin)$/;
const MAX_SOURCE = 512 * 1024;
const MAX_FLASH = 4 * 1024 * 1024;
export const FIRMWARE_BUILD_PROFILES = Object.freeze({
  esp32: Object.freeze({profile:'esp-idf-v5.5.3-esp32', target:'esp32', flashBytes:MAX_FLASH, bootOffset:0x1000, chipId:0}),
  esp32s3: Object.freeze({profile:FIRMWARE_BUILD_PROFILE, target:'esp32s3', flashBytes:MAX_FLASH, bootOffset:0, chipId:9}),
});
const MAX_JSON = 2 * 1024 * 1024;
const MAX_BODY = 768 * 1024;
const SESSION = /^[0-9a-f]{64}$/;
const ACTIVE = new Set(['queued', 'running', 'cancelling']);
const CLOSED = new Set(['succeeded', 'failed', 'cancelled']);
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function error(code, message, details) {
  return Object.assign(new Error(message), {code, details});
}

function ensure(condition, code, message) {
  if (!condition) throw error(code, message);
}

function asHex(bytes) {
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

async function sha256(bytes) {
  ensure(globalThis.crypto?.subtle, 'FIRMWARE_HASH_UNAVAILABLE', 'Artifact verification requires a secure browser context.');
  return asHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

export function isFirmwareSourcePath(path) {
  return typeof path === 'string' && path.length <= 200 && PATH.test(path) && path.split('/').length <= 8;
}

function normalizeFiles(files) {
  ensure(files && typeof files === 'object', 'INVALID_SOURCE', 'Provide project firmware source files.');
  const entries = Array.isArray(files)
    ? files.map(file => [file?.path, file?.text])
    : Object.entries(files).map(([path, file]) => [path, typeof file === 'string' ? file : file?.text]);
  let bytes = 0;
  const seen = new Set();
  ensure(entries.length > 0 && entries.length <= 96, 'INVALID_SOURCE', 'Provide 1 to 96 files in main/.');
  for (const [path, contents] of entries) {
    ensure(isFirmwareSourcePath(path) && typeof contents === 'string' &&
      !contents.includes('\0') && !seen.has(path.toLowerCase()), 'INVALID_SOURCE',
    'Use unique text C/C++ source or header paths inside main/.');
    seen.add(path.toLowerCase());
    bytes += path.length + encoder.encode(contents).length;
    ensure(bytes <= MAX_SOURCE, 'SOURCE_LIMIT', 'Firmware source must fit in 512 KiB.');
  }
  ensure(entries.some(([path]) => /\.(c|cpp)$/.test(path)), 'INVALID_SOURCE', 'Add at least one C/C++ source file.');
  return Object.fromEntries(entries.sort(([a], [b]) => a < b ? -1 : Number(a > b)));
}

function buildId() {
  return asHex(crypto.getRandomValues(new Uint8Array(16)));
}

function wait(delay, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, delay);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener('abort', abort, {once:true});
  });
}

async function boundedBytes(response, limit) {
  const advertised = response.headers.get('content-length');
  ensure(!advertised || Number(advertised) <= limit, 'INVALID_BUILD_REPLY', 'The build host response was too large.');
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw error('INVALID_BUILD_REPLY', 'The build host response was too large.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const data = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return data;
}

const profileByName = name => Object.values(FIRMWARE_BUILD_PROFILES).find(profile => profile.profile === name);
const sameDevice = (a,b) => a == null ? b == null : !!b && a.productId===b.productId && a.board===b.board && a.chip===b.chip;
const validDevice = (device,target) => device && Object.keys(device).length===3 && device.chip===target &&
  typeof device.productId==='string' && /^[a-z0-9][a-z0-9:-]{0,79}$/.test(device.productId) &&
  typeof device.board==='string' && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(device.board);

function buildTarget(profile,device) {
  if (profile===undefined && device===undefined) return {profile:FIRMWARE_BUILD_PROFILE,device:null};
  const selected = profileByName(profile);
  ensure(selected, 'BUILD_TARGET_UNAVAILABLE', 'Select a trusted ESP-IDF firmware profile.');
  ensure(validDevice(device,selected.target), 'BUILD_TARGET_MISMATCH', 'The profile must match the catalog product, board and chip.');
  return {profile,device:{productId:device.productId,board:device.board,chip:device.chip}};
}

function assertBuildTarget(value,expected) {
  ensure(!expected || value.profile===expected.profile && sameDevice(value.device,expected.device),
    'BUILD_TARGET_MISMATCH', 'The host result belongs to a different build target.');
}

function validBoundTarget(value,profile) {
  return value.device == null ? profile.target==='esp32s3' : validDevice(value.device,profile.target);
}

function statusShape(status, id, expected) {
  const profile = profileByName(status?.profile);
  ensure(status?.id === id && profile && validBoundTarget(status,profile) &&
    (status.target===profile.target || status.target===undefined && !status.device) &&
    (ACTIVE.has(status.phase) || CLOSED.has(status.phase)) &&
    Number.isSafeInteger(status.cursor) && status.cursor >= 0 &&
    Array.isArray(status.logs) && status.logs.length <= 64 &&
    Array.isArray(status.diagnostics), 'INVALID_BUILD_REPLY', 'The build host returned an invalid job status.');
  assertBuildTarget(status,expected);
  return status;
}

function artifactReceipt(receipt, id, expected) {
  const profile = profileByName(receipt?.profile);
  ensure(receipt?.buildId === id && profile && validBoundTarget(receipt,profile) &&
    receipt.target === profile.target && receipt.sdkVersion === 'v5.5.3' && receipt.compilerVersion === 'esp-14.2.0_20251107' &&
    (receipt.freertosTickHz===undefined||Number.isSafeInteger(receipt.freertosTickHz)&&receipt.freertosTickHz>=1&&receipt.freertosTickHz<=1000) &&
    receipt.flashBytes === profile.flashBytes && SHA256.test(receipt.sourceSha256) &&
    Array.isArray(receipt.artifacts) && receipt.artifacts.length === 4,
  'INVALID_BUILD_REPLY', 'The build host returned an invalid flash receipt.');
  assertBuildTarget(receipt,expected);
  let end = 0;
  const paths = new Set();
  for (const [index, artifact] of receipt.artifacts.entries()) {
    ensure(artifact && artifact.index === index && ARTIFACT_PATH.test(artifact.path) &&
      !paths.has(artifact.path) && Number.isSafeInteger(artifact.bytes) && artifact.bytes > 0 &&
      artifact.bytes <= MAX_FLASH && SHA256.test(artifact.sha256),
    'INVALID_BUILD_REPLY', 'The build host returned an invalid artifact record.');
    paths.add(artifact.path);
    if (index === 0) {
      ensure(artifact.path === 'flasher_args.json' && artifact.offset === null && artifact.bytes <= 32 * 1024,
        'INVALID_BUILD_REPLY', 'The flash layout file is missing.');
    } else {
      ensure(artifact.path.endsWith('.bin') && Number.isSafeInteger(artifact.offset) &&
        artifact.offset >= end && artifact.offset % 4096 === 0 && artifact.offset + artifact.bytes <= MAX_FLASH,
      'INVALID_BUILD_REPLY', 'The flash artifact does not fit at its declared offset.');
      end = artifact.offset + artifact.bytes;
    }
  }
  ensure(receipt.artifacts[1].offset===profile.bootOffset, 'BUILD_LAYOUT_MISMATCH', 'The bootloader offset does not match the target chip.');
  return receipt;
}

function advertisedProfiles(health) {
  if (health.profiles===undefined) return health.profile===FIRMWARE_BUILD_PROFILE;
  const profiles = health.profiles;
  return Array.isArray(profiles) && profiles.length>=1 && profiles.length<=2 &&
    new Set(profiles.map(item=>item?.profile)).size===profiles.length && profiles.some(item=>item?.profile===health.profile) &&
    profiles.every(item=>{
      const profile = profileByName(item?.profile);
      return profile && item.target===profile.target && item.flashBytes===profile.flashBytes;
    });
}

function pairedLoopback(baseUrl, token, fetchImpl) {
  let parsed;
  try { parsed = new URL(baseUrl); }
  catch { throw error('INVALID_BUILD_HOST', 'Enter the local host URL shown by aiesp-tool-host.'); }
  ensure(parsed.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsed.hostname) &&
    parsed.pathname === '/' && !parsed.username && !parsed.password && !parsed.search && !parsed.hash,
  'INVALID_BUILD_HOST', 'The compiler host must use a loopback HTTP origin.');
  ensure(SESSION.test(token), 'PAIRING_REQUIRED', 'Enter the pairing token from the local host.');
  ensure(typeof fetchImpl === 'function', 'INVALID_BUILD_HOST', 'The local host requires fetch support.');
  return parsed.origin;
}

/** These options go directly to createProvider(). The pairing token stays in fetchImpl. */
export function createLocalModelProviderOptions({
  baseUrl = DEFAULT_FIRMWARE_HOST, token, protocol = 'openai-compatible', model,
  stream = true, fetchImpl = globalThis.fetch,
} = {}) {
  const origin = pairedLoopback(baseUrl, token, fetchImpl);
  ensure(['openai', 'openai-compatible', 'anthropic'].includes(protocol) &&
    typeof model === 'string' && model.trim() && model.length <= 256,
  'INVALID_MODEL_RELAY', 'Select the paired host protocol and model.');
  const baseURL = origin + '/v1/llm';
  const expected = baseURL + (protocol === 'anthropic' ? '/messages' : '/chat/completions');
  return Object.freeze({
    protocol, model, stream, baseURL, allowBrowserDirect: true,
    fetchImpl(endpoint, options) {
      ensure(String(endpoint) === expected && options?.method === 'POST' && typeof options.body === 'string',
        'INVALID_MODEL_RELAY_REQUEST', 'The paired host accepts only this model completion route.');
      return fetchImpl(expected, {
        method:'POST', body:options.body, signal:options.signal, credentials:'omit', cache:'no-store', redirect:'error',
        headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'},
      });
    },
  });
}

/** Browser client for the user's paired, loopback-only compiler. No settings or token are persisted. */
export function createFirmwareClient({baseUrl = DEFAULT_FIRMWARE_HOST, token, fetchImpl = globalThis.fetch} = {}) {
  const origin = pairedLoopback(baseUrl, token, fetchImpl);

  async function request(path, {method = 'GET', body, signal, binaryLimit} = {}) {
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(10000);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const headers = {Authorization: 'Bearer ' + token};
    let data;
    if (body !== undefined) {
      data = JSON.stringify(body);
      ensure(encoder.encode(data).length <= MAX_BODY, 'SOURCE_LIMIT', 'The encoded build request is too large.');
      headers['Content-Type'] = 'application/json';
    }
    let response;
    try {
      response = await fetchImpl(origin + path, {
        method, headers, body: data, signal: requestSignal, credentials: 'omit', cache: 'no-store', redirect: 'error',
      });
    } catch {
      signal?.throwIfAborted();
      throw error('BUILD_HOST_UNREACHABLE', 'The paired local build host did not respond.');
    }
    if (response.status === 204) return null;
    const bytes = await boundedBytes(response, response.ok && binaryLimit ? binaryLimit : MAX_JSON);
    signal?.throwIfAborted();
    if (response.ok && binaryLimit) return bytes;
    let reply;
    try { reply = JSON.parse(decoder.decode(bytes)); }
    catch { throw error('INVALID_BUILD_REPLY', 'The build host response was not JSON.'); }
    if (!response.ok) {
      throw error(reply.code || 'BUILD_HOST_REJECTED', reply.message || 'The local build host rejected the request.', {
        status: response.status,
      });
    }
    return reply;
  }

  const endpoint = id => {
    ensure(ID.test(id), 'INVALID_BUILD_ID', 'Invalid local build ID.');
    return '/v1/builds/' + id;
  };
  const cancel = id => request(endpoint(id), {method: 'DELETE'});
  const readStatus = async (id, {after = 0, signal, expected} = {}) => {
    ensure(Number.isSafeInteger(after) && after >= 0, 'INVALID_BUILD_CURSOR', 'Invalid build log cursor.');
    return statusShape(await request(endpoint(id) + '?after=' + after, {signal}), id, expected);
  };

  const status = (id, {after, signal, profile, device} = {}) => readStatus(id, {after,signal,
    expected:profile===undefined&&device===undefined ? null : buildTarget(profile,device),
  });

  async function startBuild({files, profile, device}, {signal, id = buildId()} = {}) {
    const source = normalizeFiles(files);
    const target = buildTarget(profile,device);
    const body = {id,files:source,...(target.device ? target : {})};
    endpoint(id);
    try {
      return statusShape(await request('/v1/builds', {method:'POST',body,signal}), id, target);
    } catch (cause) {
      if (signal?.aborted || !cause.details?.status && ['BUILD_HOST_UNREACHABLE','INVALID_BUILD_REPLY','BUILD_TARGET_MISMATCH'].includes(cause.code)) {
        await cancel(id).catch(() => {});
      }
      throw cause;
    }
  }

  async function downloadReceipt(receipt, signal) {
    const profile = profileByName(receipt.profile);
    const files = [];
    for (const artifact of receipt.artifacts) {
      const bytes = await request(endpoint(receipt.buildId) + '/artifacts/' + artifact.index, {signal, binaryLimit: artifact.bytes});
      ensure(bytes?.length === artifact.bytes && await sha256(bytes) === artifact.sha256,
        'ARTIFACT_HASH_MISMATCH', 'The downloaded artifact failed verification.');
      if (artifact.index === 1 || artifact.index === 3) {
        ensure(bytes.length>=24 && bytes[0]===0xe9 && (bytes[12] | bytes[13]<<8)===profile.chipId,
          'BUILD_LAYOUT_MISMATCH', 'A firmware image header targets a different chip.');
      }
      const file = new File([bytes], artifact.path.split('/').at(-1));
      Object.defineProperty(file, 'webkitRelativePath', {value: artifact.path});
      files.push(file);
    }
    const layout = await inspectLocalBuild(files, {signal});
    const segments = receipt.artifacts.slice(1);
    ensure(layout.chip === receipt.target && layout.flashSizeBytes === receipt.flashBytes &&
      !layout.missingFiles.length && layout.segments.length === segments.length &&
      layout.segments.every((part, index) => part.path === segments[index].path && part.offset === segments[index].offset),
    'BUILD_LAYOUT_MISMATCH', 'The ESP-IDF layout does not match the artifact receipt.');
    return {receipt, source: {format: 'build', files}};
  }

  async function download(id, {signal,profile,device} = {}) {
    const job = await status(id,{signal,profile,device});
    ensure(job.phase === 'succeeded', 'BUILD_NOT_READY', 'Wait for successful compilation before loading firmware.');
    const receipt = artifactReceipt(job.receipt,id,{profile:job.profile,device:job.device});
    return downloadReceipt(receipt,signal);
  }

  async function build({files,profile,device}, {signal, onProgress, onLog} = {}) {
    const normalized = normalizeFiles(files);
    const target = buildTarget(profile,device);
    const expected = await sha256(encoder.encode(JSON.stringify(normalized)));
    const id = buildId();
    let job;
    const report = current => {
      for (const line of current.logs) onLog?.(line);
      onProgress?.(current);
    };
    try {
      job = await startBuild({files:normalized,...(target.device ? target : {})},{signal,id});
      report(job);
      while (ACTIVE.has(job.phase) || job.logs.length === 64) {
        if (job.logs.length < 64) await wait(250, signal);
        job = await readStatus(id, {after:job.cursor,signal,expected:target});
        report(job);
      }
      if (job.phase !== 'succeeded') {
        throw error(job.error?.code || 'BUILD_FAILED', job.error?.message || 'Firmware compilation failed.', {
          id, phase: job.phase, diagnostics: job.diagnostics, elapsedMs: job.elapsedMs,
        });
      }
      const receipt = artifactReceipt(job.receipt,id,target);
      ensure(receipt.sourceSha256 === expected, 'BUILD_SOURCE_MISMATCH', 'The build receipt was for different source files.');
      return await downloadReceipt(receipt,signal);
    } catch (cause) {
      if (job && ACTIVE.has(job.phase)) await cancel(id).catch(() => {});
      throw cause;
    }
  }

  return Object.freeze({
    async health({signal} = {}) {
      const health = await request('/v1/health', {signal});
      ensure(health?.version === 1 && health.available === true &&
        (health.buildAvailable === false ? health.llm?.available === true : advertisedProfiles(health)),
        'BUILD_HOST_INCOMPATIBLE', 'The local host does not support this ESP-IDF build profile.');
      return health;
    },
    startBuild, status, cancel, download, build,
  });
}

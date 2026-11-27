// Real public catalog bytes and bounded parsing, without runtime firmware/GPU.
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {loadCatalog, MAX_SCENE_BYTES, createDefaultScene, encodeScene,
  createLocalAccessory, importLocalAccessory, listLocalAccessories} from '../web/platform/catalog.js';
const url = new URL('../web/platform/catalog/accessories.json', import.meta.url);
const raw = await readFile(url, 'utf8'), byteLength = text => new TextEncoder().encode(text).length;
const limit = 8 * 1024 * 1024;
async function loadWithAccessory(body) {
  const original = globalThis.fetch;
  globalThis.fetch = async input => new Response(String(input).endsWith('/accessories.json') ? body : await readFile(input, 'utf8'));
  try {return await loadCatalog();} finally {globalThis.fetch = original;}
}
test('current real public accessory catalog loads with exact identities above the former512KiB limit', async () => {
  assert.ok(byteLength(raw) > 512 * 1024 && byteLength(raw) < limit);
  const actual = await loadWithAccessory(raw);
  assert.deepEqual(actual.accessories, JSON.parse(raw).items);
});
test('a valid public accessory document at exactly8MiB loads and one extra byte is rejected', async () => {
  const atLimit = raw + ' '.repeat(limit - byteLength(raw));
  assert.equal(byteLength(atLimit), limit);
  assert.deepEqual((await loadWithAccessory(atLimit)).accessories, JSON.parse(raw).items);
  await assert.rejects(loadWithAccessory(atLimit + ' '), {code: 'INPUT_TOO_LARGE'});
});
test('the public accessory bound counts UTF8 bytes rather than JS string length', async () => {
  const document = JSON.parse(raw);
  document.padding = 'é'.repeat(Math.ceil((limit - byteLength(raw)) / 2) + 1);
  const input = JSON.stringify(document);
  // JSON.stringify removes formatting; fill relative to its actual byte count.
  document.padding += 'é'.repeat(Math.max(0, Math.ceil((limit + 1 - byteLength(input)) / 2)));
  const oversized = JSON.stringify(document);
  assert.ok(oversized.length < limit && byteLength(oversized) > limit);
  await assert.rejects(loadWithAccessory(oversized), {code: 'INPUT_TOO_LARGE'});
});
test('scene64KiB, local import16KiB and saved-definition512KiB boundaries remain separate', async () => {
  const catalog = await loadWithAccessory(raw);
  assert.equal(MAX_SCENE_BYTES, 64 * 1024);
  assert.throws(() => encodeScene({...createDefaultScene(catalog), extra: 'x'.repeat(MAX_SCENE_BYTES)}, catalog), {code: 'INPUT_TOO_LARGE'});
  const local = JSON.stringify(createLocalAccessory({name: 'Boundary fixture'}));
  const atLimit = local + ' '.repeat(16 * 1024 - byteLength(local));
  assert.deepEqual(importLocalAccessory(atLimit), JSON.parse(local));
  assert.throws(() => importLocalAccessory(atLimit + ' '), {code: 'INPUT_TOO_LARGE'});
  assert.throws(() => listLocalAccessories({getItem: () => ' '.repeat(512 * 1024 + 1)}), {code: 'INPUT_TOO_LARGE'});
});

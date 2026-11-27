// Public inventories grow independently of portable scenes and private imports.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadCatalog,createDefaultScene,encodeScene,importLocalAccessory} from '../web/platform/catalog.js';

test('the real expanded catalog loads while portable/private input limits stay bounded',async()=>{
  const original=globalThis.fetch;
  try {
    globalThis.fetch=async url=>new Response(await readFile(url));
    const catalog=await loadCatalog();
    const accessories=JSON.parse(await readFile(new URL('../web/platform/catalog/accessories.json',import.meta.url)));
    assert.equal(catalog.accessories.length,accessories.items.length);
    assert(catalog.accessories.some(item=>item.id==='m5stack-unit-rollercan-lite-u188'));
    const scene=createDefaultScene(catalog);
    assert.throws(()=>encodeScene({...scene,view:{...scene.view,note:'x'.repeat(64*1024)}}),{code:'INPUT_TOO_LARGE'});
    assert.throws(()=>importLocalAccessory(JSON.stringify({id:'local:oversized',description:'x'.repeat(16*1024)})),{code:'INPUT_TOO_LARGE'});
  } finally {globalThis.fetch=original;}
});

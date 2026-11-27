import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DEFAULT_PRODUCT_ID,createDefaultScene,validateScene,encodeScene,decodeScene} from '../web/platform/catalog.js';
import {firstFirmware} from '../web/platform/catalog-selection.js';

const catalog=Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async name=>[
  name,JSON.parse(await readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url))).items,
])));

test('a fresh scene selects the complete StackChan with its own board and touch-pad key map',()=>{
  const selected=createDefaultScene(catalog),product=catalog.products.find(item=>item.id===selected.productId);
  assert.equal(DEFAULT_PRODUCT_ID,'m5stack-k151');
  assert.equal(selected.productId,DEFAULT_PRODUCT_ID);
  assert.equal(product.runtime.board,'stackchan');
  assert.notEqual(selected.productId,'m5stack-c156','the standalone Core is a different product');
  assert.deepEqual(selected.keyMapping,{Digit1:'touch-pad-front',Digit2:'touch-pad-middle',Digit3:'touch-pad-back'});
  assert.deepEqual(selected.accessories,[]);
  assert.deepEqual(selected.view,{mode:'studio',deviceView:'3d'});
  assert.equal(selected.firmware,null,'scene creation leaves firmware selection to the caller');
  assert.equal(validateScene(selected,catalog).valid,true);
});

test('the default product selects its declared official factory without changing its verification status',()=>{
  const before=structuredClone(catalog),selected=createDefaultScene(catalog),product=catalog.products.find(item=>item.id===selected.productId);
  const factory=firstFirmware(catalog.firmwares,product);
  assert.equal(product.defaultFirmwareId,'m5stack-k151-official-factory');
  assert.equal(factory.id,product.defaultFirmwareId);
  assert.equal(factory.role,'factory');
  assert.ok(factory.productIds.includes(DEFAULT_PRODUCT_ID));
  assert.ok(factory.source?.url&&factory.source?.sha256);
  assert.equal(factory.status,'trial');
  assert.equal(factory.simulationVerified,false);
  selected.firmware=structuredClone(factory.source);
  assert.equal(validateScene(selected,catalog).valid,true);
  assert.deepEqual(catalog,before,'fresh defaults must not rewrite product or firmware facts');
});

test('explicit products and shared scene sources keep their original identity and controls',()=>{
  for(const productId of ['m5stack-stopwatch','m5stack-c156']){
    const selected=createDefaultScene(catalog,productId);
    selected.firmware={url:'https://example.org/user-selected.bin',sha256:'a'.repeat(64)};
    const restored=decodeScene(encodeScene(selected));
    assert.equal(restored.productId,productId);
    assert.deepEqual(restored,selected);
    assert.equal(validateScene(restored,catalog).valid,true);
  }
  const watch=createDefaultScene(catalog,'m5stack-stopwatch');
  assert.deepEqual(watch.keyMapping,{KeyA:'button-a',KeyB:'button-b'});
  assert.equal(firstFirmware(catalog.firmwares,catalog.products.find(item=>item.id===watch.productId)).id,'m5stack-stopwatch-official');
});

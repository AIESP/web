import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {tab5ProbeImage} from './fixtures/tab5-guest.mjs';
import {chipForBoard,validateAppImage,validateBoardRevision} from '../web/platform/app-image.js';
import {createPlatformRuntime} from '../web/platform/runtime.js';
import {createDefaultScene,validateScene,encodeScene,decodeScene} from '../web/platform/catalog.js';
import {productsForManufacturer,searchProducts,firstFirmware} from '../web/platform/catalog-selection.js';
import {firmwaresForProduct} from '../web/platform/firmware-target.js';
import {firmwareRunPolicy} from '../web/platform/firmware-policy.js';
import {hasSdCard,firmwareBoardMatches} from '../web/platform/board-compatibility.js';
const catalog={};for(const k of ['products','accessories','firmwares'])catalog[k]=JSON.parse(await readFile(new URL(`../web/platform/catalog/${k}.json`,import.meta.url))).items;
test('M5 P4 image identity and exact virtual revision reject sibling SoCs and excluded die families',async()=>{
 const image=tab5ProbeImage();for(const board of ['m5stack-tab5','m5stack-tab5-st7121','m5stack-poe-p4']){assert.equal(chipForBoard(board),'esp32p4');await validateAppImage(image,board,16<<20);const rev=image.slice();new DataView(rev.buffer).setUint16(15,300,true);assert.throws(()=>validateBoardRevision(rev,board),{code:'CHIP_REVISION_UNSUPPORTED'});const max=image.slice();new DataView(max.buffer).setUint16(17,99,true);assert.throws(()=>validateBoardRevision(max,board),{code:'CHIP_REVISION_UNSUPPORTED'});const other=image.slice();new DataView(other.buffer).setUint16(12,13,true);await assert.rejects(validateAppImage(other,board,16<<20),{code:'CHIP_MISMATCH'});}
});
test('ST7121 is an executable explicit C145 batch in picker, search and shared scenes',async()=>{
 const original=catalog.products.find(p=>p.id==='m5stack-c145'),batch=catalog.products.find(p=>p.id==='m5stack-c145-st7121');
 assert.equal(original.runtime.board,'m5stack-tab5');assert.equal(batch.sku,original.sku);assert.equal(batch.visualVariantOf,undefined);
 assert.ok(productsForManufacturer(catalog.products,'M5Stack').includes(batch));assert.ok(searchProducts(catalog.products,'Tab5 ST7121').includes(batch));
 assert.deepEqual(batch.display.controllers,['ST7121']);assert.deepEqual([batch.runtime.flashMb,batch.runtime.psramMb],[16,32]);
 assert.equal(batch.model.url,original.model.url);assert.deepEqual(batch.interfaces,original.interfaces,'A panel choice does not grant new connector wiring or acceptance');
 const scene=createDefaultScene(catalog,batch.id);assert.equal(validateScene(scene,catalog).valid,true);assert.equal(decodeScene(encodeScene(scene)).productId,batch.id);
 assert.equal(createDefaultScene(catalog,original.id).productId,original.id);assert.equal(hasSdCard(batch.runtime.board),true);
 const runtime=createPlatformRuntime({catalog});try{
  await runtime.configure(scene);const cap=await runtime.capabilities();assert.equal(cap.executable,true);assert.equal(cap.input.touch,true);
  assert.equal(cap.network.available,false);assert.equal(cap.network.softAp,false);assert.equal(cap.ble.available,false);assert.equal(cap.audio.input.available,false);assert.equal(cap.audio.output.available,false);assert.equal(cap.camera.hostPicture,false);
  assert.equal(cap.sdCard.slot,true);assert.equal(cap.sdCard.defaultInserted,true);assert.equal(cap.sdCard.defaultBytes,64<<20);
 }finally{await runtime.dispose();}
});
test('ST7121 shared firmware stays a trial and never inherits the ILI factory or validation identity',()=>{
 const batch=catalog.products.find(p=>p.id==='m5stack-c145-st7121'),canonical=catalog.firmwares.find(f=>f.id===batch.defaultFirmwareId),before=structuredClone(canonical);
 assert.equal(batch.firmwareTargetId,'m5stack-c145');assert.equal(canonical.productIds.includes(batch.id),false);
 const choices=firmwaresForProduct(catalog.firmwares,batch);assert.ok(choices.length);assert.equal(firstFirmware(catalog.firmwares,batch).id,batch.defaultFirmwareId);
 for(const firmware of choices){assert.equal(firmware.sharedTargetId,'m5stack-c145');assert.equal(firmware.simulationVerified,false);assert.equal(firmware.hardwareValidated,false);assert.equal(firmware.role,undefined);assert.equal(firmware.validation,undefined);assert.equal(firmware.validationEvidence,undefined);const policy=firmwareRunPolicy(batch,firmware);assert.equal(policy.canRun,!!firmware.source);assert.equal(policy.trial,true);}
 assert.deepEqual(canonical,before);
});
test('Tab5 manifests cannot silently select the other physical panel batch',async()=>{
 assert.equal(firmwareBoardMatches('m5stack-tab5','m5stack-tab5-st7121'),false);assert.equal(firmwareBoardMatches('m5stack-tab5-st7121','m5stack-tab5'),false);
 for(const [productId,manifestBoard]of [['m5stack-c145-st7121','m5stack-tab5'],['m5stack-c145','m5stack-tab5-st7121']]){
  let workers=0;const fetched=[],manifest={board:manifestBoard,flash_mb:16,psram_mb:32,files:{}};
  const runtime=createPlatformRuntime({catalog,baseUrl:'https://test.invalid/platform/',fetchImpl:async url=>{fetched.push(String(url));return new Response(JSON.stringify(manifest));},workerFactory:()=>{workers++;throw new Error('Mismatched batch must fail before creating a Worker');}});
  try{await runtime.configure(createDefaultScene(catalog,productId));await assert.rejects(runtime.loadFirmware({manifestUrl:'https://test.invalid/firmware.json'}),{code:'BOARD_MISMATCH'});assert.equal(workers,0);assert.deepEqual(fetched,['https://test.invalid/firmware.json']);assert.equal((await runtime.observe()).scene.productId,productId);}finally{await runtime.dispose();}
 }
});
test('Tab5 and PoE-P4 expose distinct touch/network capabilities and retain unverified factory identity',async()=>{
 for(const [id,board,touch,wired]of [['m5stack-c145','m5stack-tab5',true,false],['m5stack-u213','m5stack-poe-p4',false,true]]){
  const p=catalog.products.find(p=>p.id===id);assert.equal(p.runtime.board,board);assert.equal(p.runtime.status,'partial');assert.equal(!!p.runtime.touch,touch);const factory=catalog.firmwares.find(f=>f.id===p.defaultFirmwareId);assert.equal(factory.role,'factory');assert.equal(factory.simulationVerified,false);
  const runtime=createPlatformRuntime({catalog});try{await runtime.configure(createDefaultScene(catalog,id));const cap=await runtime.capabilities();assert.equal(cap.input.touch,touch);assert.equal(cap.network.available,wired);assert.equal(cap.network.softAp,false);if(wired){assert.equal(cap.network.transport,'wired-ethernet-websocket');assert.equal(cap.network.primaryInterface,'native-rmii');assert.deepEqual(cap.network.automaticProvisioning,[]);}}finally{await runtime.dispose();}
 }
});

#!/usr/bin/env node
// Real guest reconfiguration: optional peripherals -> passive mechanics.
// Supply code and already-assembled WASM/ROM assets explicitly; no builds or network.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {isAbsolute,relative,resolve,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {Worker} from 'node:worker_threads';

const {values}=parseArgs({options:Object.fromEntries(['root','assets-root','report'].map(name=>[name,{type:'string'}]))});
for(const name of ['root','assets-root','report'])assert.ok(values[name],'Supply --'+name);
const root=resolve(values.root),assetsRoot=resolve(values['assets-root']);
const origin='https://passive-system-check.invalid';
const hash=data=>createHash('sha256').update(data).digest('hex');
const module=name=>import(pathToFileURL(resolve(root,name)));
const report={schemaVersion:1,result:'failed',backend:'Production runtime + module Worker + ESP32 ROM + original Stackoma firmware + Rapier WASM',
  inputs:{},sources:{},cases:[],workers:[],boundaries:[
    'A reconfiguration stops the former guest and creates a fresh Worker. This does not hot-detach an endpoint from a running MCU.',
    'Body, joint and supply specifications persist; guest RAM and live mechanical state restart through the existing configure lifecycle.',
    'The empty extension skips the Rust attach ABI. It does not call a zero-length configure request or retain a dummy peripheral.',
  ]};
const workers=[];
let runtime;
try{
  const [{createPlatformRuntime},{createDeviceStorage},{createSdCardStorage},{createDefaultScene,validateScene},
    {readProjectZip},{planPeripheralRemoval},{MAX_STEP_CYCLES}]=await Promise.all([
    module('web/platform/runtime.js'),module('web/platform/device-storage.js'),module('web/platform/sd-card-storage.js'),
    module('web/platform/catalog.js'),module('web/platform/v3/project-zip.js'),module('web/platform/v3/system/peripheral-removal.js'),
    module('web/wasm/guest-clock.mjs'),
  ]);
  assert.ok(Number.isInteger(MAX_STEP_CYCLES)&&MAX_STEP_CYCLES>0);
  const catalog=Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async name=>[
    name,JSON.parse(await readFile(resolve(root,'web/platform/catalog',name+'.json'))).items,
  ])));
  const zip=await readFile(resolve(root,'web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip'));
  report.inputs.exampleZip={sha256:hash(zip),bytes:zip.length};
  const imported=await readProjectZip(new Blob([zip]),{validateScene:scene=>validateScene(scene,catalog)});
  const assets=new Map(imported.assets.map(asset=>[asset.sha256,asset.data]));
  const files=imported.project.resources.filter(resource=>resource.type==='firmware-file'&&resource.firmwareScopeId==='chassis').map(resource=>{
    const file=new File([assets.get(resource.sha256)],basename(resource.path));
    Object.defineProperty(file,'webkitRelativePath',{value:resource.path});
    return file;
  });
  assert.equal(files.length,4);
  const target=imported.project.controllers.targets.find(value=>value.id==='chassis');
  const context={board:'core2-v11',productId:target.scene.productId,accessoryIds:target.scene.accessories.map(value=>value.id)};
  const loadLocal=async url=>{
    const parsed=new URL(url);assert.equal(parsed.origin,origin);
    const local=resolve(assetsRoot,'web','.'+decodeURIComponent(parsed.pathname));
    const path=relative(resolve(assetsRoot,'web'),local);
    assert.ok(path&&!isAbsolute(path)&&path!=='..'&&!path.startsWith('../'));
    const bytes=await readFile(local);
    if(parsed.pathname==='/wasm/esp32sim.wasm'||parsed.pathname.endsWith('_rom.elf'))report.inputs[parsed.pathname]={sha256:hash(bytes),bytes:bytes.length};
    return new Response(bytes);
  };
  const workerFactory=url=>{
    assert.equal(url.origin,origin);assert.equal(url.pathname,'/wasm/worker.js');
    const receipt={created:report.workers.length+1,terminated:false};report.workers.push(receipt);
    const source=`import {parentPort} from 'node:worker_threads';
      globalThis.onmessage=null;
      globalThis.postMessage=(message,transfer)=>parentPort.postMessage(message,transfer);
      await import(${JSON.stringify(pathToFileURL(resolve(root,'web/wasm/worker.js')).href)});
      parentPort.on('message',data=>globalThis.onmessage({data}));`;
    const worker=new Worker(new URL('data:text/javascript,'+encodeURIComponent(source)),{stdout:true,stderr:true});
    worker.stdout.resume();worker.stderr.resume();
    let stopped;
    const adapter={postMessage:(...args)=>worker.postMessage(...args),terminate(){
      stopped??=worker.terminate().finally(()=>{receipt.terminated=true;});return stopped;
    }};
    worker.on('message',data=>adapter.onmessage?.({data}));
    worker.on('error',error=>adapter.onerror?.({message:error.message.replaceAll(root,'<code-root>').replaceAll(assetsRoot,'<asset-root>')}));
    workers.push(adapter);return adapter;
  };
  runtime=createPlatformRuntime({catalog,fetchImpl:loadLocal,workerFactory,baseUrl:origin+'/platform/',assetBaseUrl:origin+'/',
    deviceStorage:createDeviceStorage({indexedDB:null,BroadcastChannel:null}),
    sdStorage:createSdCardStorage({indexedDB:null,BroadcastChannel:null}),
  });
  const scene={...createDefaultScene(catalog,target.scene.productId),firmware:null};
  const untilBoot=async()=>{
    for(let step=0;step<250;step++){
      await runtime.step({cycles:MAX_STEP_CYCLES});
      const state=await runtime.observe();
      assert.notEqual(state.status,'error',JSON.stringify(state.lastError));
      if(state.serial.includes('STACKOMA CHASSIS BOOT'))return state;
    }
    throw new Error('Original Stackoma firmware did not produce its boot line within the bounded guest steps.');
  };
  async function boot(system){
    await runtime.configureProject(scene,'passive-system-reconfiguration',{system});
    const loaded=await runtime.loadFirmware({format:'build',files});
    await runtime.bootPaused({rtcEpochMs:1_700_000_000_000});
    const state=await untilBoot();
    const sample=await runtime.readProductSystem();
    const firmware=loaded.firmware.artifacts.map(({kind,sha256,bytes})=>({kind,sha256,bytes}));
    return {state,sample,firmware};
  }
  let onlyPwm=target.system;
  for(const id of ['wheel-rf','wheel-lf','wheel-lr','wheel-rr'])onlyPwm=planPeripheralRemoval(onlyPwm,id,context).spec;
  let onlyRoller=planPeripheralRemoval(target.system,'servo2',context).spec;
  for(const id of ['wheel-lf','wheel-lr','wheel-rr'])onlyRoller=planPeripheralRemoval(onlyRoller,id,context).spec;
  for(const [name,system,id] of [['pca-to-empty',onlyPwm,'servo2'],['rs485-to-empty',onlyRoller,'wheel-rf']]){
    const before=await boot(system);
    if(name==='pca-to-empty'){
      assert.equal(before.sample.pwm.length,16);
      assert.equal(before.sample.devices[0].instanceId,'servo2');
      assert.match(before.state.serial,/STACKOMA CHASSIS BOOT[^\r\n]*pwm=1/);
    }else{
      assert.equal(before.sample.drive.length,1);
      assert.equal(before.sample.drive[0].instanceId,'wheel-rf');
      assert.equal(before.sample.drive[0].connected,true);
    }
    const count=report.workers.length;
    const plan=planPeripheralRemoval(system,id,context);
    assert.deepEqual(plan.spec.plant.bodies,system.plant.bodies);
    assert.deepEqual(plan.spec.plant.joints,system.plant.joints);
    const after=await boot(plan.spec);
    assert.equal(report.workers.length,count+1);
    assert.equal(report.workers[count-1].terminated,true);
    assert.deepEqual(after.firmware,before.firmware);
    assert.deepEqual(after.sample.devices,[]);
    assert.deepEqual(after.sample.pwm,[]);
    assert.equal(after.sample.drive,undefined);
    assert.equal(after.sample.plant.actuators.length,0);
    assert.equal(after.sample.plant.bodies.length,before.sample.plant.bodies.length);
    assert.equal(after.sample.plant.joints.length,before.sample.plant.joints.length);
    assert.ok(after.sample.coupling.steps>0);
    assert.match(after.state.serial,/STACKOMA CHASSIS BOOT[^\r\n]*pwm=0/);
    await assert.rejects(()=>runtime.setProductDeviceState({instanceId:id,patch:{connected:true}}),{code:'SYSTEM_COMMAND_REJECTED'});
    report.cases.push({name,result:'passed',before:{worker:count,pwm:before.sample.pwm.length,drive:before.sample.drive?.length??0,
      boot:before.state.serial.match(/STACKOMA CHASSIS BOOT[^\r\n]*/)?.[0]},
      after:{worker:count+1,pwm:after.sample.pwm.length,drive:after.sample.drive?.length??0,bodies:after.sample.plant.bodies.length,
        joints:after.sample.plant.joints.length,couplingSteps:after.sample.coupling.steps,
        boot:after.state.serial.match(/STACKOMA CHASSIS BOOT[^\r\n]*/)?.[0]},firmware:after.firmware});
  }
  for(const name of ['web/platform/v3/system/electronics.js','web/platform/v3/system/peripheral-removal.js',
    'web/platform/v3/system/system-runner.js','web/platform/runtime.js','web/wasm/worker.js',
    'wasm/src/system_i2c.rs','wasm/src/roller485.rs'])report.sources[name]=hash(await readFile(resolve(root,name)));
  report.result='passed';
}catch(error){
  report.error={name:error.name,code:error.code??null,message:error.message.replaceAll(root,'<code-root>').replaceAll(assetsRoot,'<asset-root>')};
  process.exitCode=1;
}finally{
  await runtime?.dispose();
  await Promise.allSettled(workers.map(worker=>worker.terminate()));
  await writeFile(resolve(values.report),JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({result:report.result,cases:report.cases.map(({name,result})=>({name,result})),workers:report.workers,error:report.error??null}));

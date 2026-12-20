import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createProject,createProjectController} from '../web/platform/v3/project.js';
import {applyProjectTargetChanges,resolveProjectTarget} from '../web/platform/v3/project-targets.js';
import {readTemplateAsset} from '../web/platform/v3/examples/template-asset.js';
import {createProjectStore,hashProjectBytes} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {createDefaultScene,validateScene} from '../web/platform/catalog.js';
import {createProjectFromStarter} from '../web/platform/v3/project-starters.js';
import {createBenchSystemSpec} from '../web/platform/v3/system/system-spec.js';
import {createProductPlant} from '../web/platform/v3/system/product-plant.js';
import {isOriginalWheelBench,createProductPlantExampleSpec} from '../web/platform/v3/system/product-plant-example.js';
import {inspectFirmwareBuild} from '../web/platform/v3/firmware/build-service.js';
import {normalizeSerialCommands,readSerialCommands,updateSerialCommands} from '../web/platform/v3/serial-commands.js';

const catalog=Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async name=>[
  name,JSON.parse(await readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url),'utf8')).items,
])));
const create=({name='Source',productId='m5stack-k151'}={})=>createProject({name,
  scene:createDefaultScene(catalog,productId),files:{'main/main.c':'int sample;'}});
const fixture=(initial=create())=>({
  controller:createProjectController(initial),fresh:create,catalog,store:createProjectStore({name:crypto.randomUUID()}),
  fetchImpl:async url=>new Response(await readFile(url)),validateScene:scene=>validateScene(scene,catalog),
});
const servo={starter:'servo-bench',name:'My bench'};

test('example downloads retry once on a stalled transfer, report real byte counts and never retry invalid content',async()=>{
  const data=new Uint8Array([0x50,0x4b,3,4]),pin={bytes:data.length,sha256:await hashProjectBytes(data)};
  const progress=[],requests=[];
  const success=await readTemplateAsset('template',pin,{idleMs:40,onProgress:e=>progress.push(e),fetchImpl:async(url,request)=>{
    requests.push(request);
    return requests.length===1?new Response(new ReadableStream({start(c){c.enqueue(data.slice(0,1));}})):new Response(data);
  }});
  assert.deepEqual(new Uint8Array(success),data);
  assert.equal(requests.length,2);assert(requests[0].signal.aborted);
  assert.equal(requests[1].cache,'reload');assert.equal(requests[1].redirect,'error');
  assert.deepEqual(progress.map(p=>[p.attempt,p.loaded,p.total]),[[1,0,4],[1,1,4],[2,0,4],[2,4,4]]);
  for (const [payload,status,expected,code] of [[data,503,2,'EXAMPLE_UNAVAILABLE'],[data,404,1,'EXAMPLE_UNAVAILABLE'],
    ['FAKE',200,1,'INVALID_EXAMPLE'],['extra',200,1,'INVALID_EXAMPLE'],['bad',200,1,'INVALID_EXAMPLE']]){
    let calls=0;
    await assert.rejects(readTemplateAsset('pinned',pin,{fetchImpl:()=>{calls++;return new Response(payload,{status});}}),{code});
    assert.equal(calls,expected);
  }
});

test('new standalone project uses the chosen board but never a different catalog image behind the editor',async()=>{
  const deps=fixture(),previous=deps.controller.get();
  const result=await createProjectFromStarter({starter:'blank',name:' Drive ',productId:'m5stack-k010-v11'},deps);
  assert.equal(result.project.scene.productId,'m5stack-k010-v11');
  assert.equal(result.project.name,'Drive');
  assert.equal(result.project.scene.firmware,null);
  assert.deepEqual(deps.controller.get(),previous);
  assert.equal(result.project.controllers,undefined);
  for(const bad of [{starter:'blank',name:'a',productId:'missing'},{starter:'copy',name:' '},{starter:'copy',name:'X',productId:'m5stack-k151'},{starter:'unknown',name:'x'}]){
    await assert.rejects(createProjectFromStarter(bad,deps));
  }
  assert.equal((await deps.store.list()).length,1);
});

test('a pristine Stackoma can be forked and edited without changing the example or the source project',async()=>{
  const deps=fixture();
  const fresh=await createProjectFromStarter({starter:'stackoma-v6',name:'Private copy'},deps);
  const source=fresh.project;
  assert.notEqual(source.projectId,'example-stackoma-v6-drive');
  assert.equal(source.controllers.targets.length,2);
  assert.ok(source.models.some(model=>model.id==='stackoma-v6'));
  assert.equal(resolveProjectTarget(source,'chassis').scene.productId,'m5stack-k010-v11');
  deps.controller.activate(source);
  const path='firmware/chassis/main/chassis.c';
  deps.controller.apply([{type:'writeFile',path,content:'// custom',expectedContent:source.files[path]}]);
  const fork=await createProjectFromStarter({starter:'copy',name:'Fork'},deps);
  assert.notEqual(fork.project.projectId,source.projectId);
  assert.equal(fork.project.files[path],'// custom');
  assert.deepEqual(fork.project.resources,source.resources);
  assert.deepEqual(fork.project.system,source.system);
  assert.equal((await deps.store.load(source.projectId)).files[path],source.files[path]);
  const original=await createProjectFromStarter({starter:'stackoma-v6',name:'Original'},deps);
  assert.equal(original.project.files[path],source.files[path]);
});

test('servo bench bundles a real controller build, all four images, editable matching source, I²C devices and serial commands',async()=>{
  const deps=fixture(),{project}=await createProjectFromStarter(servo,deps);
  assert.notEqual(project.projectId,'example-servo-bench');
  const expected=await readFile(new URL('../web/platform/v3/examples/servo-bench/main.c',import.meta.url),'utf8');
  assert.equal(project.files['main/main.c'],expected);
  const product=catalog.products.find(item=>item.id===project.scene.productId);
  assert.equal(product.id,'m5stack-stopwatch');
  const status=await inspectFirmwareBuild(project,product);
  assert.equal(status.buildState,'current');
  assert.equal(status.selected,'build');
  assert.equal(status.builtTickHz,1000);
  assert.equal(project.build.lastBuild.paths.length,4);
  assert.equal(project.system.electronics.devices.length,2);
  assert.equal(project.system.plant.joints.length,2);
  const zip=await createProjectZip(project,{getAsset:deps.store.getAsset});
  const {project:copy,assets}=await readProjectZip(zip);
  assert.equal(assets.length,4);
  const commands=readSerialCommands(copy.workspace,resolveProjectTarget(copy,'primary'));
  assert.deepEqual(commands.map(item=>item.data),['L','C','R','W','S','I']);
});

test('pinned wheel bench runs at both stops for over 30 guest seconds, stops and reverses under PWM',async t=>{
  const {project}=await createProjectFromStarter(servo,fixture());
  assert.deepEqual(project.system,createBenchSystemSpec());
  const spec=project.system.plant;
  assert.equal(isOriginalWheelBench(spec),false);
  const simulation=await createProductPlant(spec);
  t.after(()=>simulation.dispose());
  const pulse=(channel,pulseWidthUs)=>({instanceId:'pwm',channel,pulseWidthUs,frequencyHz:50.03,enabled:true});
  function run(pulseWidthUs,seconds) {
    let sample;
    for(let i=0;i<seconds/spec.stepSeconds;i++) {
      sample=simulation.step(i ? {} : {pwm:[pulse(0,1100),pulse(1,pulseWidthUs)]});
      const [x,y]=sample.bodies.find(body=>body.id==='sled').positionM;
      assert.ok(Math.abs(x)<2.91 && y>0 && y<0.1,'sled left the supported track');
    }
    return {x:sample.bodies.find(body=>body.id==='sled').positionM[0],
      speed:sample.joints.find(joint=>joint.id==='axle').speedRadS};
  }
  // Match quantized bench W/S commands, then the equivalent reverse pulse.
  const left=run(1678.72,32);
  assert.ok(left.x < -2.8 && left.speed > 3,'a blocked wheel must still spin at the pad');
  assert.ok(Math.abs(run(1498.16,1).speed) < 0.1);
  const right=run(1317.6,36);
  assert.ok(right.x > 2.8 && right.speed < -3);
  assert.ok(Math.abs(run(1498.16,1).speed) < 0.1);
});

test('an unsupported legacy sled still trips the speed guard; a custom mechanism is never a stock upgrade',async t=>{
  const legacy=createProductPlantExampleSpec({wheelTrack:false});
  assert.equal(isOriginalWheelBench(legacy),true);
  const custom=structuredClone(legacy);
  custom.bodies.find(body=>body.id==='sled').massKg=0.2;
  assert.equal(isOriginalWheelBench(custom),false);
  const plant=await createProductPlant(legacy);
  t.after(()=>plant.dispose());
  const pwm=[{instanceId:'pwm',channel:1,enabled:true,frequencyHz:50.03,pulseWidthUs:1678.72}];
  assert.throws(()=>{
    for(let i=0;i<5000;i++)plant.step(i ? {} : {pwm});
  },error=>error instanceof RangeError && error.motionFault?.bodyId==='sled' &&
    error.motionFault.quantity==='speedMps' && error.motionFault.limit===50 && error.motionFault.value>50);
});

test('invalid or stale starter data never creates a local entry',async()=>{
  const deps=fixture();
  await assert.rejects(createProjectFromStarter(servo,{...deps,fetchImpl:async()=>new Response('unexpected')}),{code:'INVALID_EXAMPLE'});
  let calls=0;
  await assert.rejects(createProjectFromStarter(servo,{...deps,checkCurrent(){
    if(++calls>1)throw Error('project changed');
  }}),/project changed/);
  assert.equal((await deps.store.list()).length,0);
});

test('serial buttons respect exact line endings and byte budget, are scoped to the configured product, and retire on removal',()=>{
  const command={port:'uart0',data:'LEFT\r\n',label:'Left'};
  const entries=normalizeSerialCommands([command]);
  assert.deepEqual(entries,[command]);
  assert.ok(entries[0]!==command);
  for(const bad of [[],[null],[{...command,port:'uart2'}],[{...command,data:'a\nb'}],[{...command,data:'界'.repeat(43)}],
    [{...command,data:'\u0000'}],[{...command,label:' '}],Array(9).fill(command)]){
    if(bad.length)assert.throws(()=>normalizeSerialCommands(bad),{code:'INVALID_SERIAL_COMMANDS'});
    else assert.deepEqual(normalizeSerialCommands(bad),[]);
  }
  const board=create().scene;
  const pair=applyProjectTargetChanges(create(),[{type:'add',target:{id:'second',name:'Second',scene:board},firmware:{files:{}}}]).project;
  const target=resolveProjectTarget(pair,'second');
  pair.workspace=updateSerialCommands(pair.workspace,target,entries);
  assert.deepEqual(readSerialCommands(pair.workspace,target),entries);
  assert.deepEqual(readSerialCommands(pair.workspace,resolveProjectTarget(pair,'primary')),[]);
  assert.deepEqual(readSerialCommands(pair.workspace,{...target,scene:{productId:'other'}}),[]);
  assert.deepEqual(readSerialCommands({serialCommands:[{controllerId:'second',productId:board.productId,items:[null]}]},target),[]);
  const removed=applyProjectTargetChanges(pair,[{type:'remove',targetId:'second'}]).project;
  assert.deepEqual(removed.workspace.serialCommands,[]);
});

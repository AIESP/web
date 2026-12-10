#!/usr/bin/env node
// Core2 v1.1 ROM, ESP-IDF, production platform Worker and physical peripheral paths.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {basename, isAbsolute, relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {Worker} from 'node:worker_threads';

const options = ['root','wasm','rom','build','report'];
const {values} = parseArgs({options:Object.fromEntries(options.map(name => [name,{type:'string'}]))});
for (const name of options) assert.ok(values[name], 'Supply --' + name);
const root = resolve(values.root);
const build = resolve(values.build);
const origin = 'https://core2-v11-system-fixture.invalid';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const artifact = bytes => ({sha256:digest(bytes),bytes:bytes.length});
const rtcEpochMs = 1_700_000_000_000;
const report = {
  result:'failed', board:'m5stack-k010-v11', rtcEpochMs, inputs:{}, sources:{}, checks:[],
  boundary:'Digital peripheral qualification. External IMU wiring, analog rails, dynamics and the separate project firmware require independent evidence.',
};
let stage = 'configuration';
let lastSerial = '';
const p = name => pathToFileURL(resolve(root,name)).href;

async function localBuild() {
  const config = await readFile(resolve(build,'flasher_args.json'));
  const manifest = JSON.parse(config);
  assert.equal(manifest.extra_esptool_args.chip,'esp32');
  const files = [new File([config],'flasher_args.json')];
  const segments = [];
  for (const [offset,name] of Object.entries(manifest.flash_files)) {
    assert.ok(!isAbsolute(name) && !relative(build,resolve(build,name)).startsWith('../'));
    const bytes = await readFile(resolve(build,name));
    const file = new File([bytes],basename(name));
    Object.defineProperty(file,'webkitRelativePath',{value:name});
    files.push(file);
    segments.push({offset:Number(offset),name,...artifact(bytes)});
  }
  report.inputs.idf = {manifest:artifact(config),segments};
  return {format:'build',files};
}

const fleet = [
  ['wheel-rf','port-a',1,2],['wheel-lf','mbus-uart',2,1],['wheel-lr','mbus-uart',3,1],['wheel-rr','port-a',4,2],
];
const system = {type:'aiesp-system',version:1,plant:null,electronics:{version:1,board:'core2-v11',port:'mbus',
  devices:[{instanceId:'servo2',kind:'pca9685',address:0x42,servoVoltageV:6}],
  rs485:fleet.map(([instanceId,port,address]) => ({instanceId,kind:'roller485-lite',port,address})),
}};
const knownLines = lines => lines.split(/\r?\n/).filter(line => line.startsWith('CORE2SYS'));
const receipt = (id, value) => report.checks.push({id,value});
const i2c = /CORE2SYS_I2C pca=(?<pca>-?\d+)\/(?<mode>[a-f0-9]+) ina=0\/5449 imu=0\/(?<imu>[a-f0-9]+)/;
const uartMatches = (text,id,port,op,valid) => new RegExp('CORE2SYS_RS485 port=' + port + ' id=' + id +
  ' op=' + op + ' bytes=' + (valid ? '(?:17|20)' : '0') + ' valid=' + Number(valid) + '[^\r\n]*').exec(text)?.[0];

let stateApi, bridge;
try {
  const rootModules = ['web/platform/runtime.js','web/platform/automation.js','web/platform/catalog.js',
    'web/platform/device-storage.js','web/platform/sd-card-storage.js','web/wasm/guest-clock.mjs'];
  const [{createPlatformRuntime},{installAutomation},{createDefaultScene},{createDeviceStorage},
    {createSdCardStorage},{MAX_STEP_CYCLES},wasm,rom,firmware] = await Promise.all([
    ...rootModules.map(name => import(p(name))),readFile(values.wasm),readFile(values.rom),localBuild(),
  ]);
  report.inputs.wasm = artifact(wasm);
  report.inputs.rom = artifact(rom);
  for (const source of [...rootModules,'web/wasm/worker.js','esp32/src/board/core2.rs','esp-soc/src/devices/roller485.rs',
    'wasm/src/roller485.rs','web/platform/v3/system/electronics.js','web/platform/v3/system/system-runner.js',
    'web/platform/v3/system/system-spec.js','tools/stackoma-v6-electronics-live-test.mjs',
    'tools/fixtures/core2-v11-system-firmware/main/main.c']) report.sources[source] = digest(await readFile(resolve(root,source)));
  const {validateSystemSpec} = await import(p('web/platform/v3/system/system-spec.js'));
  const occupied = structuredClone(system);
  occupied.electronics.devices[0].address = 0x40;
  assert.throws(() => validateSystemSpec(occupied,'core2-v11'),/occupied I²C address/);
  const duplicate = structuredClone(system);
  duplicate.electronics.rs485[3].address = 1;
  assert.throws(() => validateSystemSpec(duplicate,'core2-v11'),/Duplicate address on an RS485 port/);
  assert.throws(() => validateSystemSpec(system,'core2'),/routes do not match/);
  const catalog = Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async name => [
    name, JSON.parse(await readFile(resolve(root,'web/platform/catalog',name+'.json'))).items,
  ])));
  function workerFactory(url) {
    assert.equal(url.origin,origin);
    assert.equal(url.pathname,'/wasm/worker.js');
    const script = `
      import {parentPort} from 'node:worker_threads';
      globalThis.onmessage = null;
      globalThis.postMessage = (message,transfer) => parentPort.postMessage(message,transfer);
      await import(${JSON.stringify(p('web/wasm/worker.js'))});
      parentPort.on('message', message => globalThis.onmessage({data:message}));
    `;
    const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(script)), {stdout:true,stderr:true});
    worker.stdout.resume();
    worker.stderr.resume();
    let ended;
    const adapter = {
      postMessage(data,transfer) {worker.postMessage(data,transfer);},
      terminate() {ended ||= worker.terminate(); return ended;},
    };
    bridge = adapter;
    worker.on('message',data => adapter.onmessage?.({data}));
    worker.on('error',error => adapter.onerror?.({message:error.message.replaceAll(root,'<integration>')}));
    return adapter;
  }
  const api = installAutomation(createPlatformRuntime({catalog,workerFactory,baseUrl:origin + '/platform/',assetBaseUrl:origin + '/',
    deviceStorage:createDeviceStorage({indexedDB:null,BroadcastChannel:null}),
    sdStorage:createSdCardStorage({indexedDB:null,BroadcastChannel:null}),
    async fetchImpl(input) {
      const url = new URL(input);
      assert.equal(url.origin,origin);
      if (url.pathname === '/wasm/esp32sim.wasm') return new Response(wasm);
      if (url.pathname === '/wasm/fw/esp32_rev300_rom.elf') return new Response(rom);
      throw new Error('No network firmware or ROM resources are allowed in this test.');
    },
  }),{target:{}});
  stateApi = api;
  const serial = async () => (await api.observe()).serialByPort?.uart0 || '';
  async function until(marker, offset = 0) {
    for (let index = 0; index < 600; index++) {
      const step = await api.step({cycles:MAX_STEP_CYCLES});
      assert.equal(step.rtcEpochMs,rtcEpochMs);
      lastSerial = await serial();
      const output = lastSerial.slice(offset);
      if (output.includes(marker)) return output;
    }
    throw new Error('Missing real firmware marker ' + marker);
  }
  let epoch = 0;
  async function boot(spec) {
    const scene = {...createDefaultScene(catalog,report.board),firmware:null};
    await api.configureProject(scene,'core2-electronics-' + (++epoch),{system:spec});
    const loaded = await api.loadFirmware(firmware);
    report.inputs.flash = loaded.firmware.artifacts.map(({kind,bytes,sha256}) => ({kind,bytes,sha256}));
    await api.bootPaused({rtcEpochMs});
    return until('CORE2SYS_READY');
  }
  async function command(value) {
    const offset = (await serial()).length;
    const queued = await api.input({type:'serial',port:'uart0',data:value});
    assert.equal(queued.delivery,'queued');
    return until('CORE2SYS_COMMAND_DONE ' + value,offset);
  }

  stage = 'Core2 hardware I²C routes and 14 real PWM channels';
  const started = await boot(system);
  assert.match(started,/CORE2SYS_I2C_WRONG_PINS result=-?[1-9]\d*/);
  assert.match(started,i2c);
  assert.equal(i2c.exec(started).groups.pca,'0');
  assert.ok(started.includes('CORE2SYS_PWM_INIT result=0'));
  let observation = await api.readProductSystem();
  assert.equal(observation.pwm.length,16);
  for (const [channel, signal] of observation.pwm.entries()) {
    assert.equal(signal.channel,channel);
    if (channel < 14) {
      assert.ok(Math.abs(signal.frequencyHz - 50.0288165984) < 1e-6);
      assert.ok(Math.abs(signal.pulseWidthUs - (250 + 10 * channel) * 122 / 25) < 1e-6);
      assert.equal(signal.enabled,true);
    } else assert.equal(signal.signalEnabled,false);
  }
  receipt('core2_i2c_and_pwm',{serial:knownLines(started).slice(0,3),i2c:i2c.exec(started).groups,pwm:observation.pwm});

  stage = 'both real UART buses and four drives';
  for (const [, , id, port] of fleet) assert.match(uartMatches(started,id,port,'40',true),/rpm100=0 .*status=0 error=0/);
  const driven = await command('d');
  for (const [, , id, port] of fleet) {
    assert.match(uartMatches(driven,id,port,'01',true),/ack=1$/);
    assert.match(uartMatches(driven,id,port,'20',true),new RegExp('target100=' + (id <= 2 ? '1749' : '-1749') + ' limit100=20000$'));
    assert.match(uartMatches(driven,id,port,'00',true),/ack=1$/);
  }
  observation = await api.readProductSystem();
  assert.equal(observation.drive.length,4);
  observation.drive.forEach((motor,index) => {
    assert.equal(motor.instanceId,fleet[index][0]);
    assert.equal(motor.enabled,true);
    assert.equal(motor.powered,true);
    assert.equal(motor.supplyVoltageV,12);
    assert.equal(motor.currentLimitA,0.2);
    assert.ok(Math.abs(motor.targetSpeedRadS - (index < 2 ? 1 : -1) * 17.49 * Math.PI / 30) < 1e-8);
    assert.equal(motor.feedback,null);
  });
  const feedback = await command('r');
  for (const [, , id, port] of fleet) {
    assert.match(uartMatches(feedback,id,port,'40',true),/rpm100=0 .*status=1 error=0/);
    assert.match(uartMatches(feedback,id,port,'41',true),/voltage100=1200 temperature=25$/);
  }
  observation = await api.readProductSystem();
  receipt('uart_routed_ack_and_latched_target',{serial:[...knownLines(started).slice(3),...knownLines(driven),...knownLines(feedback)],
    state:observation.drive});

  stage = 'real wrong line, baud and address negatives';
  const wrongAddress = await command('x');
  assert.ok(uartMatches(wrongAddress,2,2,'40',false));
  assert.ok(uartMatches(wrongAddress,4,1,'40',false));
  const wrongBaud = await command('b');
  assert.ok(uartMatches(wrongBaud,1,2,'40',false));
  const wrongPin = await command('t');
  assert.ok(uartMatches(wrongPin,1,2,'20',false));
  assert.deepEqual((await api.readProductSystem()).drive,observation.drive);
  receipt('wrong_line_baud_and_address', [...knownLines(wrongAddress),...knownLines(wrongBaud),...knownLines(wrongPin)]);

  stage = 'independent wheel supply and line fault';
  await api.setProductDeviceState({instanceId:'wheel-rf',patch:{supplyVoltageV:0}});
  await api.setProductDeviceState({instanceId:'wheel-lf',patch:{connected:false}});
  const faulted = await command('r');
  assert.ok(uartMatches(faulted,1,2,'40',false) && uartMatches(faulted,2,1,'40',false));
  assert.match(uartMatches(faulted,3,1,'40',true),/status=1/);
  assert.match(uartMatches(faulted,4,2,'40',true),/status=1/);
  const fault = (await api.readProductSystem()).drive;
  assert.equal(fault[0].powered,false);
  assert.equal(fault[0].enabled,false);
  assert.equal(fault[0].targetSpeedRadS,0);
  assert.equal(fault[1].connected,false);
  assert.equal(fault[1].enabled,true);
  await api.setProductDeviceState({instanceId:'wheel-rf',patch:{supplyVoltageV:12}});
  await api.setProductDeviceState({instanceId:'wheel-lf',patch:{connected:true}});
  const restored = await command('r');
  assert.match(uartMatches(restored,1,2,'40',true),/status=0/);
  assert.match(uartMatches(restored,2,1,'40',true),/status=1/);
  receipt('independent_motor_supply_and_line',{before:fault,serial:[...knownLines(faulted),...knownLines(restored)]});

  stage = 'Servo2 independent logic and load supply';
  const lostLoad = await api.setProductDeviceState({instanceId:'servo2',patch:{servoVoltageV:0}});
  assert.equal(lostLoad.pwm[0].signalEnabled,true);
  assert.equal(lostLoad.pwm[0].enabled,false);
  await api.setProductDeviceState({instanceId:'servo2',patch:{logicVoltageV:0}});
  const logicLost = await command('i');
  assert.notEqual(i2c.exec(logicLost)?.groups.pca,'0');
  assert.match(logicLost,i2c);
  assert.equal((await api.readProductSystem()).pwm[0].signalEnabled,false);
  await api.setProductDeviceState({instanceId:'servo2',patch:{servoVoltageV:6,logicVoltageV:3.3}});
  assert.match(await command('p'),/CORE2SYS_PWM_INIT result=0/);
  assert.equal((await api.readProductSystem()).pwm[0].enabled,true);
  receipt('logic_and_load_supplies',knownLines(logicLost));

  stage = 'extension absent by default';
  const absent = await boot(null);
  assert.match(absent,i2c);
  assert.notEqual(i2c.exec(absent).groups.pca,'0');
  for (const [, , id, port] of fleet) assert.ok(uartMatches(absent,id,port,'40',false));
  assert.equal(Object.hasOwn(await api.observe(),'productSystem'),false);
  receipt('no_system_by_default',knownLines(absent));
  report.result = 'passed';
} catch (error) {
  report.failure = {stage,message:error.message.replaceAll(root,'<integration>'),serial:knownLines(lastSerial).slice(-28)};
  process.exitCode = 1;
} finally {
  try {await stateApi?.dispose();} finally {await bridge?.terminate();}
  await writeFile(resolve(values.report),JSON.stringify(report,null,2)+'\n');
  console.log(report.result, report.failure || report.checks.map(({id}) => id));
}

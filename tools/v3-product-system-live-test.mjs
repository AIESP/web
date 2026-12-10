#!/usr/bin/env node
// Full platform, Worker, ESP32-S3 ROM, IDF firmware and Rapier verification.
// Supply the integration checkout and already-built local artifacts explicitly.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {basename, dirname, isAbsolute, relative, resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {Worker} from 'node:worker_threads';

const {values} = parseArgs({options:{
  ...Object.fromEntries(['root', 'build', 'rom', 'report'].map(key => [key, {type:'string'}])),
  'actuator-presets': {type:'boolean', default:false},
}});
for (const key of ['root', 'build', 'rom', 'report']) assert.ok(values[key], `Supply --${key}`);
const root = resolve(values.root);
const build = resolve(values.build);
const rom = resolve(values.rom);
const report = resolve(values.report);
const harness = fileURLToPath(import.meta.url);
const web = resolve(root, 'web');
const origin = 'https://aiesp-product-test.invalid';
const rtcEpochMs = 1_700_000_000_000;
const namespace = 'v3-product-live-test';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const integrationFiles = [
  'web/wasm/worker.js', 'web/wasm/guest-clock.mjs', 'web/platform/runtime.js', 'web/platform/automation.js',
];
const receipt = {
  schemaVersion:1,
  backend:'Production platform + module Worker + ESP32-S3 ROM/Flash + Rapier WASM',
  command:'node tools/v3-product-system-live-test.mjs --root <integration> --build <IDF-build> --rom <S3-ROM> --report <JSON>' +
    (values['actuator-presets'] ? ' --actuator-presets' : ''),
  nodeVersion:process.version,
  rtcEpochMs,
  sources:{},
  artifacts:{},
  checks:[],
  workers:[],
  boundaries:[
    'The host supplies load and power conditions. The ESP32 firmware supplies I²C PWM and reads the encoder.',
    'Mechanical and supply parameters are illustrative. No electrical waveform, reference hardware or speed qualification.',
    'Worker dependency observations measure which physics code loads. Browser UI and AI tool selection are covered separately.',
  ],
};
const record = (id, value) => receipt.checks.push({id, value});

function contained(base, name) {
  const path = resolve(base, name);
  const local = relative(base, path);
  assert.ok(local && local !== '..' && !local.startsWith('../') && !local.startsWith('..\\') && !isAbsolute(local),
    'Artifact reference must be relative to its explicit root');
  return path;
}

const moduleUrl = name => pathToFileURL(contained(root, name)).href;
const workers = [];
let workerLabel;
function workerFactory(url) {
  assert.equal(url.origin, origin);
  assert.equal(url.pathname, '/wasm/worker.js');
  const row = {label:workerLabel, modules:[], moduleHashes:{}, creation:workers.length + 1, terminated:false};
  receipt.workers.push(row);
  const script = `
    import {parentPort} from 'node:worker_threads';
    import {registerHooks} from 'node:module';
    import {createHash} from 'node:crypto';
    registerHooks({load(url, context, nextLoad) {
      const result = nextLoad(url, context);
      if (url.startsWith('file:') && url.includes('/platform/v3/system/')) {
        const source = typeof result.source === 'string' ? result.source : new Uint8Array(result.source);
        parentPort.postMessage({harnessModule:url, sha256:createHash('sha256').update(source).digest('hex')});
      }
      return result;
    }});
    globalThis.onmessage = null;
    globalThis.postMessage = (data, transfer) => parentPort.postMessage(data, transfer);
    await import(${JSON.stringify(moduleUrl('web/wasm/worker.js'))});
    parentPort.on('message', data => globalThis.onmessage({data}));
  `;
  const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(script)), {stdout:true,stderr:true});
  // Route SDK diagnostics away from the JSON result.
  worker.stdout.resume();
  worker.stderr.resume();
  let termination;
  const adapter = {
    postMessage(data, transfer) { worker.postMessage(data, transfer); },
    terminate() {
      termination ||= worker.terminate().finally(() => { row.terminated = true; });
      return termination;
    },
  };
  workers.push(adapter);
  worker.on('message', data => {
    if (data.harnessModule) {
      const path = relative(root, fileURLToPath(data.harnessModule));
      row.modules.push(path);
      row.moduleHashes[path] = data.sha256;
      return;
    }
    adapter.onmessage?.({data});
  });
  worker.on('error', error => {
    const summary = error.message.replaceAll(root, '<integration>');
    adapter.onerror?.({message:summary});
  });
  return adapter;
}

async function loadFirmwareBundle() {
  const manifestFile = 'flasher_args.json';
  const manifestBytes = await readFile(contained(build, manifestFile));
  const manifest = JSON.parse(manifestBytes);
  assert.equal(manifest.extra_esptool_args?.chip, 'esp32s3');
  assert.ok(Object.keys(manifest.flash_files || {}).length > 0);
  const files = [new File([manifestBytes], manifestFile)];
  receipt.artifacts.idfFlashManifest = {bytes:manifestBytes.length, sha256:hash(manifestBytes)};
  receipt.artifacts.idfSegments = [];
  for (const [offset, name] of Object.entries(manifest.flash_files)) {
    assert.ok(!isAbsolute(name), 'Build artifact must be relative');
    const bytes = await readFile(contained(build, name));
    const file = new File([bytes], basename(name));
    Object.defineProperty(file, 'webkitRelativePath', {value:name});
    files.push(file);
    receipt.artifacts.idfSegments.push({offset:Number(offset), name, bytes:bytes.length, sha256:hash(bytes)});
  }
  return {format:'build', files};
}

const serial = state => state.serialByPort?.uart0 || '';
const pwm = (system, channel, id = 'pwm') => system.pwm.find(item => item.instanceId === id && item.channel === channel);
const actuator = (system, id = 'tilt-servo') => system.plant.actuators.find(item => item.id === id);
const sensor = system => system.plant.sensors.find(item => item.instanceId === 'angle');
const joint = (system, id = 'tilt') => system.plant.joints.find(item => item.id === id);
const body = (system, id) => system.plant.bodies.find(item => item.id === id);
const near = (actual, wanted, tolerance, label) => assert.ok(Math.abs(actual - wanted) <= tolerance,
  `${label}: expected ${wanted} ± ${tolerance}, got ${actual}`);
const turn = 2 * Math.PI;
const rawAngle = radians => Math.floor(((radians % turn + turn) % turn) * 4096 / turn) & 4095;
const rawDistance = (a, b) => Math.min(Math.abs(a - b), 4096 - Math.abs(a - b));
const anglePattern = /V3_ANGLE err=(-?\d+) md=(\d+) raw=(\d+)\r?\n/;

let api;
let lastStep;
let lastSystem;
let lastSerial = '';
let maxStep;
let stepRtcEpoch = rtcEpochMs;
let stage = 'startup';

async function step(cycles = maxStep) {
  const sample = await api.step({cycles});
  assert.equal(sample.requestedCycles, cycles);
  assert.ok(Number.isSafeInteger(sample.rtcEpochMs) && sample.rtcEpochMs >= 0);
  stepRtcEpoch ??= sample.rtcEpochMs;
  assert.equal(sample.rtcEpochMs, stepRtcEpoch);
  assert.equal(sample.stopCode, 0);
  assert.equal(sample.advancedCycles, sample.cycle - sample.startCycle);
  assert.ok(sample.advancedCycles > 0);
  assert.equal(sample.time, sample.cycle / sample.clockHz);
  if (lastStep) assert.equal(sample.startCycle, lastStep.cycle, 'Guest clock continuity');
  lastStep = sample;
  lastSerial = serial(await api.observe());
  return sample;
}

async function untilGuest(want, {from = 0, seconds = 3} = {}) {
  const end = (lastStep?.time ?? 0) + seconds;
  while (true) {
    const match = want.exec(lastSerial.slice(from));
    if (match) return match;
    if ((lastStep?.time ?? 0) >= end) break;
    await step();
  }
  throw new Error(`Missing fresh guest output matching ${want} after ${seconds} guest seconds`);
}

async function observeSystem() {
  lastSystem = await api.readProductSystem();
  if (lastStep) assert.equal(lastSystem.cycle, lastStep.cycle, 'Plant and MCU snapshots use the same actual cycle');
  return lastSystem;
}

async function advance(seconds) {
  const end = (lastStep?.time ?? 0) + seconds;
  while ((lastStep?.time ?? 0) < end) await step();
  return observeSystem();
}

async function probe(command = 'p') {
  const from = lastSerial.length;
  const queued = await api.input({type:'serial', port:'uart0', data:command});
  assert.ok(queued.accepted);
  const result = await untilGuest(/V3_PROBE primary=(-?\d+)\/([\da-f]+) secondary=(-?\d+)\/([\da-f]+) absent=(-?\d+)\r?\n/, {from, seconds:1});
  const measured = await untilGuest(anglePattern, {from: from + result.index + result[0].length, seconds:1});
  return {
    primary:Number(result[1]), secondary:Number(result[3]), absent:Number(result[5]),
    angle:{error:Number(measured[1]), detected:Number(measured[2]), raw:Number(measured[3])},
    serial:[result[0].trim(), measured[0].trim()],
    guestTime:lastStep.time,
  };
}

async function stableAngle(system, reading) {
  const after = await observeSystem();
  assert.equal(reading.angle.error, 0, 'AS5600 responds through I²C');
  assert.equal(reading.angle.detected, 1);
  const actual = sensor(after).angleRad;
  // The UART line leaves the guest after the I²C read. Use a settled sample
  // window and allow four quantizer counts plus the observed shaft motion.
  const uncertainty = 4 + Math.ceil(Math.abs(actual - sensor(system).angleRad) * 4096 / turn);
  assert.ok(uncertainty < 24, 'Encoder sample window did not settle');
  const delta = rawDistance(reading.angle.raw, rawAngle(actual));
  assert.ok(delta <= uncertainty, `Encoder residual ${delta} > ${uncertainty} counts`);
  const target = actuator(after).targetAngleRad;
  const targetResidual = target === null ? null : rawDistance(reading.angle.raw, rawAngle(target));
  return {actualRad:actual, targetRad:target, raw:reading.angle.raw, residualCounts:delta,
    toleranceCounts:uncertainty, targetResidualCounts:targetResidual, serial:reading.serial};
}

async function closeCurrent() {
  if (api) await api.dispose();
  api = null;
  lastStep = null;
  lastSystem = null;
  lastSerial = '';
}

function fail(error, during = stage) {
  receipt.status = 'failed';
  const sanitized = value => String(value).replaceAll(build, '<build>').replaceAll(root, '<integration>')
    .replaceAll(rom, '<rom>').replaceAll(harness, '<harness>');
  const details = {stage:during, message:sanitized(error.message), code:error.code ?? null};
  receipt.failure ??= {...details, guestTail:sanitized(lastSerial.slice(-1000)), lastCycle:lastStep?.cycle ?? null,
    system:lastSystem && {cycle:lastSystem.cycle, coupling:lastSystem.coupling, battery:lastSystem.plant?.battery,
      joints:lastSystem.plant?.joints, actuators:lastSystem.plant?.actuators, sensors:lastSystem.plant?.sensors}};
  process.exitCode = 1;
}

try {
  for (const name of integrationFiles) receipt.sources[name] = hash(await readFile(contained(root, name)));
  const [
    {createPlatformRuntime}, {createDefaultScene}, {createDeviceStorage}, {createSdCardStorage},
    {installAutomation}, {createBenchSystemSpec}, {MAX_STEP_CYCLES}, source,
    wasmBytes, romBytes,
  ] = await Promise.all([
    ...[
      'web/platform/runtime.js', 'web/platform/catalog.js', 'web/platform/device-storage.js',
      'web/platform/sd-card-storage.js', 'web/platform/automation.js',
      'web/platform/v3/system/system-spec.js', 'web/wasm/guest-clock.mjs',
    ].map(name => import(moduleUrl(name))),
    loadFirmwareBundle(),
    readFile(contained(web, 'wasm/esp32sim.wasm')),
    readFile(rom),
  ]);
  maxStep = MAX_STEP_CYCLES;
  receipt.artifacts.emulator = {bytes:wasmBytes.length, sha256:hash(wasmBytes)};
  receipt.artifacts.maskRom = {bytes:romBytes.length, sha256:hash(romBytes)};
  receipt.harnessSha256 = hash(await readFile(harness));
  const catalog = Object.fromEntries(await Promise.all(['products', 'accessories', 'firmwares'].map(async key => {
    const path = `web/platform/catalog/${key}.json`;
    const bytes = await readFile(contained(root, path));
    receipt.sources[path] = hash(bytes);
    return [key, JSON.parse(bytes).items];
  })));
  const makeApi = () => installAutomation(createPlatformRuntime({
    catalog, baseUrl:origin + '/platform/', assetBaseUrl:origin + '/', workerFactory,
    deviceStorage:createDeviceStorage({indexedDB:null, BroadcastChannel:null}),
    sdStorage:createSdCardStorage({indexedDB:null, BroadcastChannel:null}),
    async fetchImpl(input) {
      const url = new URL(input);
      assert.equal(url.origin, origin, 'Acceptance runs without a network firmware source');
      if (url.pathname === '/wasm/esp32sim.wasm') return new Response(wasmBytes);
      if (url.pathname === '/wasm/fw/esp32s3_rev0_rom.elf') return new Response(romBytes);
      throw new Error('Unexpected firmware fetch outside the supplied artifacts');
    },
  }), {target:{}});
  const configuration = mechanics => {
    const spec = createBenchSystemSpec({mechanics});
    spec.electronics.devices.push({instanceId:'pwm-secondary', kind:'pca9685', address:0x41});
    return spec;
  };
  const newScene = () => ({...createDefaultScene(catalog, 'm5stack-stopwatch'), firmware:null});
  async function boot(label, system) {
    workerLabel = label;
    stepRtcEpoch = rtcEpochMs;
    api = makeApi();
    const scene = newScene();
    if (system) await api.configureProject(scene, namespace, {system});
    else await api.configure(scene);
    const loaded = await api.loadFirmware(source);
    assert.equal(loaded.firmware.appDirect, false);
    assert.equal(loaded.firmware.source, 'local');
    assert.deepEqual(loaded.firmware.stubs, []);
    await api.bootPaused({rtcEpochMs});
    assert.equal((await api.observe()).status, 'paused');
  }

  stage = 'guest PWM drives joint and wheel';
  const sysConfig = configuration(true);
  receipt.systemSpecSha256 = hash(JSON.stringify(sysConfig));
  await boot('mechanics', sysConfig);
  const initial = await observeSystem();
  assert.equal(initial.plant.step, 0);
  assert.equal(initial.plant.engine.name, 'Rapier');
  const bootScope = (await api.observe()).storage.scope;
  assert.equal(bootScope.namespace, namespace);
  await untilGuest(/V3_PWM_INIT primary=0 secondary=0 wheel=0\r?\n/);
  const warm = await advance(0.60);
  near(pwm(warm, 0).frequencyHz, 50.0288166, 1e-6, 'CH0 frequency');
  near(pwm(warm, 0).pulseWidthUs, 1810.48, 1e-6, 'CH0 pulse');
  near(pwm(warm, 1).pulseWidthUs, 1830, 1e-6, 'CH1 pulse');
  near(pwm(warm, 0, 'pwm-secondary').pulseWidthUs, 1249.28, 1e-6, 'Second address pulse');
  assert.ok(joint(warm).angleRad > 0.3 && actuator(warm).powered);
  assert.ok(joint(warm, 'axle').angleRad > 2);
  const travel = Math.abs(body(warm, 'sled').positionM[0] - body(initial, 'sled').positionM[0]);
  assert.ok(travel > 0.05, 'The driven wheel moves the guided sled through contact');
  assert.equal(warm.coupling.periodCycles, Math.round(warm.clockHz * sysConfig.plant.stepSeconds));
  assert.equal(warm.plant.step, warm.coupling.steps);
  assert.ok(warm.coupling.peakLagCycles < warm.coupling.periodCycles);
  record('firmware-drives-joint-and-wheel', {
    pulse:[pwm(warm, 0), pwm(warm, 1)], angleRad:joint(warm).angleRad,
    axleRad:joint(warm, 'axle').angleRad, sledTravelM:travel, coupling:warm.coupling, engine:warm.plant.engine,
  });

  stage = 'load and guest encoder';
  const preLoad = await stableAngle(warm, await probe());
  assert.ok(preLoad.targetResidualCounts > 28, 'Guest reads load-dependent shaft angle rather than the commanded target');
  await api.setProductEnvironment({externalJointTorqueNm:{tilt:-0.05}});
  const loaded = await advance(0.52);
  const measuredLoad = await stableAngle(loaded, await probe());
  assert.ok(preLoad.actualRad - measuredLoad.actualRad > 0.12, 'Opposing torque measurably changes the joint angle');
  near(measuredLoad.targetRad, preLoad.targetRad, 1e-9, 'PWM target remains fixed under load');
  assert.ok(measuredLoad.targetResidualCounts > 90, 'Encoder detects real deviation from target');
  assert.ok(loaded.plant.battery.currentA > warm.plant.battery.currentA);
  assert.ok(loaded.plant.battery.voltageV < warm.plant.battery.voltageV);
  assert.ok(loaded.plant.battery.remainingAh < warm.plant.battery.remainingAh);
  record('loaded-shaft-and-independent-guest-feedback', {
    unloaded:preLoad, loaded:measuredLoad, torqueNm:loaded.plant.environment.externalJointTorqueNm.tilt,
    unloadedSupply:warm.plant.battery, loadedSupply:loaded.plant.battery,
  });

  stage = 'battery V+ cutoff and recovery';
  const nowOff = await api.setProductEnvironment({powerEnabled:false});
  assert.equal(nowOff.cycle, lastStep.cycle);
  assert.equal(nowOff.plant.battery.voltageV, 0);
  assert.equal(pwm(nowOff, 0).signalEnabled, true);
  assert.equal(pwm(nowOff, 0).enabled, false);
  await assert.rejects(api.setProductDeviceState({instanceId:'pwm', patch:{servoVoltageV:5}}), {code:'SYSTEM_COMMAND_REJECTED'});
  const off = await advance(0.16);
  assert.ok(off.plant.actuators.every(item => !item.powered && item.appliedTorqueNm === 0));
  const offProbe = await probe();
  assert.equal(offProbe.primary, 0, 'PCA9685 logic is still powered');
  assert.equal(offProbe.angle.detected, 1, 'Independent encoder rail is still powered');
  await api.setProductEnvironment({powerEnabled:true, externalJointTorqueNm:{}});
  const recovered = await advance(0.55);
  assert.ok(recovered.plant.battery.voltageV > 4);
  assert.ok(recovered.plant.actuators.every(item => item.powered));
  assert.ok(joint(recovered).angleRad - joint(off).angleRad > 0.15);
  record('drive-rail-cutout-and-recovery', {off:off.plant.battery, offProbe:offProbe.serial,
    offAngle:joint(off).angleRad, recoveredAngle:joint(recovered).angleRad, recovered:recovered.plant.battery});

  stage = 'device isolation and wrong routes';
  await api.setProductDeviceState({instanceId:'angle', patch:{logicVoltageV:0}});
  const encoderOff = await probe();
  assert.deepEqual(encoderOff.angle, {error:-1, detected:0, raw:0});
  assert.equal(encoderOff.primary, 0);
  assert.ok(pwm(await observeSystem(), 0).signalEnabled);
  await api.setProductDeviceState({instanceId:'angle', patch:{logicVoltageV:3.3}});
  const beforeProbe = await observeSystem();
  const encoderRestored = await stableAngle(beforeProbe, await probe());
  await api.setProductDeviceState({instanceId:'pwm', patch:{connected:false}});
  const disconnected = await probe();
  assert.equal(disconnected.primary, -1);
  assert.equal(disconnected.secondary, 0);
  assert.equal(disconnected.absent, -1);
  assert.equal(pwm(await observeSystem(), 0).signalEnabled, false);
  await api.setProductDeviceState({instanceId:'pwm', patch:{connected:true}});
  const wrong = await probe('w');
  assert.deepEqual([wrong.primary, wrong.secondary, wrong.absent, wrong.angle.error], [-1,-1,-1,-1]);
  const correct = await probe('c');
  assert.deepEqual([correct.primary, correct.secondary, correct.absent, correct.angle.error], [0,0,-1,0]);
  record('electrical-isolation-and-negative-guest-results', {
    sensorOff:encoderOff.serial, encoderRestored, disconnect:disconnected.serial,
    wrongPins:wrong.serial, correctPins:correct.serial,
  });

  stage = 'guest changes the live PWM target';
  const stepMark = lastSerial.length;
  assert.ok((await api.input({type:'serial', port:'uart0', data:'s'})).accepted);
  await untilGuest(/V3_PWM_STEP primary=0\r?\n/, {from:stepMark, seconds:1});
  const reversed = await advance(0.55);
  near(pwm(reversed, 0).pulseWidthUs, 951.60, 1e-6, 'CH0 guest command changes the PWM pulse');
  near(pwm(reversed, 1).pulseWidthUs, 1830, 1e-6, 'The wheel signal is independent');
  const reverseFeedback = await stableAngle(reversed, await probe());
  assert.ok(reverseFeedback.actualRad < -0.8 && reverseFeedback.targetRad < -1);
  record('guest-command-changes-live-actuator-and-sensor', {
    pulse:pwm(reversed, 0), axlePulse:pwm(reversed, 1), feedback:reverseFeedback,
  });

  stage = 'controlled pause and reconstruction';
  const beforeRun = lastStep.cycle;
  await api.start();
  await api.waitFor({status:'running', port:'uart0', serialIncludes:'V3_ANGLE', fromNow:true, timeoutMs:5000});
  const paused = await api.pause();
  assert.equal(paused.status, 'paused');
  lastStep = null;
  lastSerial = serial(paused);
  // Switching to real time releases the original controlled RTC anchor.
  // The next paused step establishes a new one for that guest clock.
  stepRtcEpoch = null;
  const frozen = await observeSystem();
  assert.ok(frozen.cycle > beforeRun, 'The real-time runner made guest progress before pausing');
  await delay(80);
  assert.deepEqual(await observeSystem(), frozen, 'Pause freezes physics and guest time');
  assert.equal(serial(await api.observe()), serial(paused), 'Pause produces no extra guest output');
  const stepWallTime = Date.now();
  const resumed = await step(frozen.coupling.periodCycles);
  const rtcDeviationMs = resumed.rtcEpochMs + resumed.startCycle / resumed.clockHz * 1000 - stepWallTime;
  assert.ok(Math.abs(rtcDeviationMs) < 2000, 'Re-entering single step after real time re-anchors the RTC');
  const advanced = await observeSystem();
  assert.equal(advanced.plant.step, frozen.plant.step + 1);
  assert.equal(resumed.startCycle, frozen.cycle);
  const priorWorkers = receipt.workers.length;
  workerLabel = 'mechanics-reset';
  await api.resetPaused({rtcEpochMs});
  assert.equal((await api.observe()).storage.scope.key, bootScope.key);
  assert.equal((await api.observe()).status, 'paused');
  assert.equal(receipt.workers.length, priorWorkers + 1);
  lastStep = null;
  stepRtcEpoch = rtcEpochMs;
  lastSerial = serial(await api.observe());
  assert.ok(!lastSerial.includes('V3_ANGLE'));
  const reset = await observeSystem();
  assert.equal(reset.plant.step, 0);
  assert.deepEqual(reset.plant.bodies, initial.plant.bodies);
  assert.equal(reset.plant.battery.remainingAh, initial.plant.battery.remainingAh);
  await untilGuest(/V3_ELECTRONICS_READY\r?\n/);
  record('pause-step-and-reset', {beforeRun, frozenCycle:frozen.cycle, advancedCycle:resumed.cycle, rtcDeviationMs,
    resetCycle:reset.cycle, couplingAfterStep:advanced.coupling, resetReadyCycle:lastStep.cycle});
  await closeCurrent();

  if (values['actuator-presets']) {
    stage = 'real guest drives the two DC H-bridge input directions';
    const presetModule = 'web/platform/v3/system/actuator-presets.js';
    receipt.sources[presetModule] = hash(await readFile(contained(root, presetModule)));
    const {instantiateActuatorPreset} = await import(moduleUrl(presetModule));
    const motorSystem = configuration(true);
    motorSystem.plant.gravityMps2 = [0, 0, 0];
    delete motorSystem.plant.joints.find(joint => joint.id === 'tilt').limitsRad;
    motorSystem.plant.actuators = [
      instantiateActuatorPreset('compact-geared-dc', {
        id:'compact', jointId:'tilt', pwmInstanceId:'pwm', channel:0, reverseChannel:2,
      }),
      instantiateActuatorPreset('standard-geared-dc', {
        id:'standard', jointId:'axle', pwmInstanceId:'pwm', channel:3, reverseChannel:1,
      }),
    ];
    await boot('actuator-presets', motorSystem);
    await untilGuest(/V3_PWM_INIT primary=0 secondary=0 wheel=0\r?\n/);
    const driven = await advance(0.50);
    const compact = actuator(driven, 'compact');
    const standard = actuator(driven, 'standard');
    assert.equal(compact.driverState, 'forward');
    assert.equal(standard.driverState, 'reverse');
    near(compact.signedDuty, 371 / 4096, 1e-10, 'CH0 forward duty');
    near(standard.signedDuty, -375 / 4096, 1e-10, 'CH1 reverse duty');
    assert.ok(compact.angleRad > 0.1 && compact.speedRadS > 0.15 && compact.currentA > 0);
    assert.ok(standard.angleRad < -0.1 && standard.speedRadS < -0.15 && standard.currentA > 0);
    await api.setProductDeviceState({instanceId:'pwm', patch:{outputEnabled:false}});
    const coast = await advance(0.10);
    assert.ok(coast.plant.actuators.every(device =>
      device.driverState === 'coast' && !device.powered && device.appliedTorqueNm === 0 && device.currentA === 0));
    record('guest-pwm-drives-both-dc-h-bridge-directions', {
      configSha256:hash(JSON.stringify(motorSystem)), serial:'V3_PWM_INIT primary=0 secondary=0 wheel=0',
      compact, standard, outputsDisabled:coast.plant.actuators,
    });
    await closeCurrent();
  }

  stage = 'electronic-only and legacy modes';
  await boot('electronics-only', configuration(false));
  await untilGuest(/V3_PWM_INIT primary=0 secondary=0 wheel=0\r?\n/);
  const digital = await observeSystem();
  assert.equal(digital.plant, null);
  assert.equal(digital.coupling.steps, 0);
  assert.ok(pwm(digital, 0).signalEnabled);
  const digitalGuest = await probe();
  assert.deepEqual(digitalGuest.angle, {error:0, detected:0, raw:0});
  const digitalWorker = receipt.workers.at(-1);
  assert.ok(digitalWorker.modules.some(path => path.endsWith('/system-runner.js')));
  assert.ok(!digitalWorker.modules.some(path => path.endsWith('/rapier.mjs')));
  await closeCurrent();

  await boot('legacy', null);
  await untilGuest(/V3_ELECTRONICS_READY\r?\n/);
  const legacyGuest = await probe();
  assert.deepEqual([legacyGuest.primary, legacyGuest.secondary, legacyGuest.absent, legacyGuest.angle.error], [-1,-1,-1,-1]);
  assert.equal(Object.hasOwn(await api.observe(), 'productSystem'), false);
  assert.deepEqual(receipt.workers.at(-1).modules, []);
  assert.ok(receipt.workers[0].modules.some(path => path.endsWith('/rapier.mjs')));
  record('feature-opt-in-dependency-comparison', {electronicsOnly:digitalGuest.serial, legacy:legacyGuest.serial,
    modeLoads:receipt.workers.map(({label, modules}) => ({label, systemModules:modules.length,
      rapier:modules.some(path => path.endsWith('/rapier.mjs'))}))});
  receipt.status = 'passed';
} catch (error) {
  fail(error);
} finally {
  try {
    await closeCurrent();
  } catch (error) {
    fail(error, 'runtime disposal');
  }
  for (const result of await Promise.allSettled(workers.map(worker => worker.terminate()))) {
    if (result.status === 'rejected') fail(result.reason, 'worker disposal');
  }
  try {
    for (const row of receipt.workers) {
      for (const [path, value] of Object.entries(row.moduleHashes)) {
        if (receipt.sources[path]) assert.equal(value, receipt.sources[path], `${path} changed between loaded Workers`);
        receipt.sources[path] = value;
      }
    }
    for (const path of integrationFiles) {
      if (receipt.sources[path]) assert.equal(hash(await readFile(contained(root, path))), receipt.sources[path],
        `${path} changed during acceptance`);
    }
  } catch (error) {
    fail(error, 'source provenance');
  }
  await mkdir(dirname(report), {recursive:true});
  await writeFile(report, JSON.stringify(receipt, null, 2) + '\n');
  console.log(JSON.stringify({status:receipt.status, checks:receipt.checks.map(item => item.id),
    failure:receipt.failure ? {stage:receipt.failure.stage, message:receipt.failure.message} : undefined}));
}

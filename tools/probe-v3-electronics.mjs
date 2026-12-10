#!/usr/bin/env node
// Boot a real ESP-IDF build against the production WASM ABI without the UI.
// node tools/probe-v3-electronics.mjs <build-dir> <wasm> <esp32s3-rev0-rom.elf>
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { createJitHost } from '../web/wasm/jit.mjs';
import { createElectronics, validateElectronics } from '../web/platform/v3/system/electronics.js';

const [buildDir, wasmPath, romPath] = process.argv.slice(2);
assert.ok(buildDir && wasmPath && romPath, 'Expected build directory, WASM and ESP32-S3 ROM paths');
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const readBuildFile = name => {
  const path = resolve(buildDir, name);
  const local = relative(buildDir, path);
  assert.ok(local && !local.startsWith('..') && !isAbsolute(local), 'Invalid build artifact path');
  return readFileSync(path);
};
const argsBytes = readBuildFile('flasher_args.json');
const manifest = JSON.parse(argsBytes);
assert.equal(manifest.extra_esptool_args.chip, 'esp32s3');
const wasmBytes = readFileSync(wasmPath);
const romBytes = readFileSync(romPath);
const receipt = {
  schemaVersion: 1,
  backend: 'production WASM C ABI, full mask ROM and ESP-IDF application',
  firmware: 'tools/fixtures/v3-electronics-firmware, ESP-IDF v5.5.3',
  sha256: { wasm: sha(wasmBytes), rom: sha(romBytes), flasherArgs: sha(argsBytes) },
  flashFiles: [],
  checks: [],
};
const check = (id, detail) => receipt.checks.push({ id, detail });

let wasm;
const logs = [];
const memory = () => new Uint8Array(wasm.memory.buffer);
const jit = createJitHost(() => wasm);
const instance = await WebAssembly.instantiate(wasmBytes, { env: {
  ...jit.imports,
  host_profile_now: () => performance.now(),
  host_log: (pointer, size) => logs.push(decoder.decode(memory().subarray(pointer, pointer + size))),
} });
wasm = instance.instance.exports;

function withBytes(bytes, run) {
  const pointer = wasm.esp32sim_alloc(bytes.length);
  try {
    memory().set(bytes, pointer);
    return run(pointer, bytes.length);
  } finally {
    wasm.esp32sim_free(pointer, bytes.length);
  }
}

const baseConfig = {
  version: 1, board: 'stopwatch', port: 'grove',
  devices: [
    { instanceId: 'pwm', kind: 'pca9685', address: 0x40 },
    { instanceId: 'pwm-secondary', kind: 'pca9685', address: 0x41 },
    { instanceId: 'angle', kind: 'as5600' },
  ],
};
assert.throws(() => validateElectronics({ ...baseConfig, port: 'internal-i2c' }), /StopWatch Grove/);
assert.throws(() => validateElectronics({ ...baseConfig, devices: [baseConfig.devices[0], { ...baseConfig.devices[1], address: 0x40 }] }), /Duplicate I²C address/);
assert.throws(() => validateElectronics({ ...baseConfig, devices: [{ ...baseConfig.devices[0], address: 0x44 }] }), /occupied/);
const bare = withBytes(encoder.encode('none'), (pointer, size) => wasm.esp32sim_new(pointer, size, 4, 0));
assert.ok(bare);
try {
  assert.throws(() => createElectronics({ wasm, emu: bare, config: baseConfig }), /board refused/);
} finally {
  wasm.esp32sim_delete(bare);
}
check('topology', 'Duplicate address, reserved slot, wrong port and wrong board rejected before boot.');

let emu;
let electronics;
let serial = '';
const near = (actual, expected, tolerance) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected}`);

function create(attach) {
  serial = '';
  emu = withBytes(encoder.encode('stopwatch'), (pointer, size) => wasm.esp32sim_new(pointer, size, 16, 8));
  assert.ok(emu);
  wasm.esp32sim_set_jit(emu, 1);
  assert.equal(withBytes(romBytes, (pointer, size) => wasm.esp32sim_load(emu, 0, pointer, size)), 0);
  for (const [addr, name] of Object.entries(manifest.flash_files)) {
    const offset = Number(addr);
    assert.ok(Number.isInteger(offset) && offset >= 0);
    const bytes = readBuildFile(name);
    assert.equal(withBytes(bytes, (pointer, size) => wasm.esp32sim_load_at(emu, offset, pointer, size)), 0);
    if (attach) receipt.flashFiles.push({ offset, name, sha256: sha(bytes), bytes: bytes.length });
  }
  if (attach) electronics = createElectronics({ wasm, emu, config: baseConfig });
  assert.equal(wasm.esp32sim_boot(emu, 0), 0, logs.join('\n'));
}

function dispose() {
  electronics?.dispose();
  electronics = null;
  if (emu) wasm.esp32sim_delete(emu);
  emu = 0;
}

function drain() {
  const count = wasm.esp32sim_out_take(emu);
  for (let index = 0; index < count; index++) {
    if (wasm.esp32sim_out_kind(emu, index) !== 1) continue;
    const pointer = wasm.esp32sim_out_ptr(emu, index), size = wasm.esp32sim_out_len(emu, index);
    const event = JSON.parse(decoder.decode(memory().subarray(pointer, pointer + size)));
    if (event.t === 'serial' && event.src === 'uart0') serial += event.data;
  }
}

function until(want, from = 0) {
  const hz = wasm.esp32sim_cpu_hz(emu);
  const end = wasm.esp32sim_cycles(emu) + 3 * hz;
  const settle = () => serial.slice(from).match(want)?.[0];
  while (wasm.esp32sim_cycles(emu) < end) {
    const match = settle();
    if (match) return match;
    const rc = wasm.esp32sim_run(emu, 2_000_000, 0);
    assert.equal(rc, 0, logs.slice(-4).join('\n'));
    drain();
  }
  assert.fail(`No guest evidence for ${want}: ${serial.slice(-900)}\n${logs.slice(-4).join('\n')}`);
}

function command(input, want) {
  const from = serial.length;
  const bytes = encoder.encode(JSON.stringify({ t: 'key', src: 'uart0', data: input }));
  withBytes(bytes, (pointer, size) => wasm.esp32sim_in_text(emu, pointer, size));
  return until(want, from);
}

function readPwm(id, channel = 0) {
  return electronics.readPwm().find(out => out.instanceId === id && out.channel === channel);
}

try {
  create(true);
  assert.throws(() => createElectronics({ wasm, emu, config: baseConfig }), /board refused/);
  const initial = until(/V3_PROBE primary=0\/11 secondary=0\/11 absent=-1/);
  const configured = until(/V3_PWM_INIT primary=0 secondary=0 wheel=0/);
  until(/V3_ELECTRONICS_READY/);
  const primary = readPwm('pwm'), wheel = readPwm('pwm', 1), secondary = readPwm('pwm-secondary');
  near(primary.frequencyHz, 50.0288166, 1e-6);
  near(primary.pulseWidthUs, 1810.48, 1e-6);
  near(wheel.pulseWidthUs, 1830.00, 1e-6);
  near(secondary.pulseWidthUs, 1249.28, 1e-6);
  assert.ok(primary.enabled && wheel.enabled && secondary.enabled);
  check('boot-and-outputs', { initial, configured, primary, wheel, secondary });

  const changed = command('s', /V3_PWM_STEP primary=0/);
  near(readPwm('pwm').pulseWidthUs, 951.6, 1e-6);
  assert.deepEqual(readPwm('pwm-secondary'), secondary);
  check('isolated-addresses', { changed, primary: readPwm('pwm'), secondary });

  electronics.writeAngle('angle', Math.PI / 4);
  const angle = command('p', /V3_ANGLE err=0 md=1 raw=512/);
  electronics.writeAngle('angle', -Math.PI / 2);
  const wrap = command('p', /V3_ANGLE err=0 md=1 raw=3072/);
  electronics.writeAngle('angle', 0, false);
  const missingMagnet = command('p', /V3_ANGLE err=0 md=0 raw=3072/);
  electronics.writeAngle('angle', Math.PI / 4);
  check('independent-encoder', { angle, wrap, missingMagnet });

  const wrongPins = command('w', /V3_PROBE primary=-1\/00 secondary=-1\/00 absent=-1/);
  const correctPins = command('c', /V3_PROBE primary=0\/21 secondary=0\/21 absent=-1/);
  const controller0 = command('a', /V3_PROBE primary=0\/21 secondary=0\/21 absent=-1/);
  check('real-pin-routing', { wrongPins, correctPins, controller0 });

  electronics.setDeviceState('pwm', { servoVoltageV: 0 });
  const noLoadRail = readPwm('pwm');
  assert.equal(noLoadRail.enabled, false);
  assert.equal(noLoadRail.signalEnabled, true);
  near(noLoadRail.pulseWidthUs, 951.6, 1e-6);
  const logicStillOn = command('p', /V3_PROBE primary=0\/21 secondary=0\/21 absent=-1/);
  electronics.setDeviceState('pwm', { servoVoltageV: 5, outputEnabled: false });
  assert.equal(readPwm('pwm').frequencyHz, 0);
  assert.deepEqual(readPwm('pwm-secondary'), secondary);
  electronics.setDeviceState('pwm', { outputEnabled: true });
  near(readPwm('pwm').pulseWidthUs, 951.6, 1e-6);
  check('separate-load-rail-and-oe', { noLoadRail, logicStillOn, otherInstanceUnaffected: true });

  electronics.setDeviceState('pwm', { connected: false });
  assert.equal(readPwm('pwm').signalEnabled, false);
  const disconnected = command('p', /V3_PROBE primary=-1\/00 secondary=0\/21 absent=-1/);
  electronics.setDeviceState('pwm', { connected: true });
  near(readPwm('pwm').pulseWidthUs, 951.6, 1e-6);
  electronics.setDeviceState('pwm', { logicVoltageV: 0 });
  assert.equal(readPwm('pwm').signalEnabled, false);
  const logicOff = command('p', /V3_PROBE primary=-1\/00 secondary=0\/21 absent=-1/);
  electronics.setDeviceState('pwm', { logicVoltageV: 3.3 });
  const powerOnReset = command('p', /V3_PROBE primary=0\/11 secondary=0\/21 absent=-1/);
  assert.equal(readPwm('pwm').signalEnabled, false);
  command('i', /V3_PWM_INIT primary=0 secondary=0 wheel=0/);
  assert.equal(readPwm('pwm').signalEnabled, true);
  check('disconnect-and-power-loss', { disconnected, logicOff, powerOnReset });

  electronics.setDeviceState('angle', { logicVoltageV: 0 });
  const encoderOff = command('p', /V3_ANGLE err=-1 md=0 raw=0/);
  assert.equal(readPwm('pwm').signalEnabled, true);
  electronics.setDeviceState('angle', { logicVoltageV: 3.3 });
  const encoderRestored = command('p', /V3_ANGLE err=0 md=1 raw=512/);
  const beforeReboot = serial.length;
  const retained = command('r', /V3_PROBE primary=0\/21 secondary=0\/21 absent=-1/);
  const rebootFeedback = until(/V3_ANGLE err=0 md=1 raw=512/, beforeReboot);
  until(/V3_ELECTRONICS_READY/, beforeReboot);
  check('encoder-rail-and-mcu-reset', { encoderOff, encoderRestored, retained, rebootFeedback });

  const softwareReset = command('g', /V3_SWRST err=0/);
  assert.equal(readPwm('pwm').signalEnabled, false);
  assert.equal(readPwm('pwm-secondary').signalEnabled, false);
  const resetProbe = command('p', /V3_PROBE primary=0\/11 secondary=0\/11 absent=-1/);
  check('general-call-reset', { softwareReset, resetProbe });
  dispose();

  create(false);
  const absent = until(/V3_PROBE primary=-1\/00 secondary=-1\/00 absent=-1/);
  const noAngle = until(/V3_ANGLE err=-1 md=0 raw=0/);
  check('opt-in-and-session-isolation', { absent, noAngle });
  assert.equal(logs.some(line => line.includes('[emu] panic')), false);
  receipt.status = 'passed';
} catch (error) {
  receipt.status = 'failed';
  receipt.error = error.message;
  process.exitCode = 1;
} finally {
  dispose();
  console.log(JSON.stringify(receipt, null, 2));
}

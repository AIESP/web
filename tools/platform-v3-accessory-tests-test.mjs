// Unit tests for selection, assertions and cancellation. Real guest coverage is separate.
import assert from 'node:assert/strict';
import {accessoryTestStimuli, accessoryTestTargets, runAccessoryTest} from '../web/platform/v3/accessory-tests.js';

const artifact = {kind:'flash', sha256:'a'.repeat(64), bytes:1024};
const waveform = {instanceId:'pwm', channel:0, frequencyHz:50, pulseWidthUs:1810,
  duty:0.0905, signalEnabled:true, enabled:false, servoVoltageV:0};
const initial = {
  status:'running', stats:{time:1}, firmware:{artifacts:[artifact]}, serialByPort:{uart0:'OLD PRESS'},
  scene:{productId:'m5stack-stopwatch', accessories:[
    {id:'button', catalogId:'m5stack-unit-button-u027', wiring:{mode:'physical'}},
    {id:'gps', catalogId:'m5stack-gps-u032', wiring:{mode:'logical', port:'uart1'}},
    {id:'visual', catalogId:'metadata-only', wiring:{mode:'logical', port:'uart1'}},
    {id:'rgb', catalogId:'m5stack-unit-rgb-u003', wiring:{mode:'physical'}},
  ]},
  accessoryInputs:[
    {accessoryId:'button', port:'grove', model:'gpio-button-u027', control:'button', connected:true, pressed:false},
    {accessoryId:'rgb', port:'grove', model:'sk6812-u003', output:'grove-u003', connected:true},
  ],
  accessoryOutputs:[{accessoryId:'rgb', leds:[[0,0,0],[0,0,0],[0,0,0]]}],
  productSystem:{cycle:5, time:1, devices:[
    {kind:'pca9685', instanceId:'pwm', address:0x40, connected:true},
    {kind:'as5600', instanceId:'angle', address:0x36, connected:true},
  ], pwm:[waveform], plant:{step:1, actuators:[{id:'wheel', kind:'dual-pwm-dc', angleRad:0, speedRadS:2, signedDuty:-0.3}]}},
};
const caps = {gps:{available:true}, input:{serialPorts:['usb','uart0','uart1']}};
const targets = accessoryTestTargets(initial, caps);
assert.deepEqual(targets.map(({id, kind}) => [id, kind]), [
  ['device','device'], ['accessory:button','physical'], ['accessory:gps','gps'],
  ['accessory:visual','visual'], ['accessory:rgb','physical'], ['system:pwm','pca9685'],
  ['system:angle','as5600'], ['actuator:wheel','actuator'],
]);
assert.deepEqual(accessoryTestStimuli(targets[1]), ['press','connection']);
assert.deepEqual(accessoryTestStimuli({...targets[1], route:{...targets[1].route, effectiveConnected:false}}), ['connection']);
assert.deepEqual(accessoryTestStimuli(targets[6]), ['system-connection']);

function rig({immediateReadback = false} = {}) {
  const state = structuredClone(initial);
  const events = [];
  const listeners = new Set();
  const projectListeners = new Set();
  const context = {projectId:'proof', revision:1, epoch:1};
  let pending;
  let waitStarted;
  const waiting = new Promise(resolve => { waitStarted = resolve; });
  const project = {
    getContext:() => ({...context}),
    subscribe(listener) { projectListeners.add(listener); return () => projectListeners.delete(listener); },
  };
  const emit = event => { for (const listener of listeners) listener(event); };
  const api = {
    observe:async () => structuredClone(state),
    capabilities:async () => caps,
    readProductSystem:async () => state.productSystem,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    async input(event) {
      events.push(event);
      if (immediateReadback && event.pressed) {
        assert.equal(pending, undefined, 'serial output before acceptance must be ignored');
      }
      emit({type:'input', event});
      if (immediateReadback && event.pressed) pending?.resolve();
      return {delivery:'queued', guestTime:state.stats.time};
    },
    async setProductDeviceState({instanceId, patch}) {
      assert.equal(pending, undefined);
      Object.assign(state.productSystem.devices.find(item => item.instanceId === instanceId), patch);
      emit({type:'product-system', system:state.productSystem});
      if (immediateReadback) pending?.resolve();
      return state.productSystem;
    },
    async waitFor(options) {
      assert.equal(options.fromNow, true);
      events.push({wait:options.serialIncludes});
      const result = new Promise((resolve, reject) => {
        const stop = () => reject(Object.assign(new Error('cancelled'), {code:'ABORTED'}));
        options.signal.addEventListener('abort', stop, {once:true});
        pending = {resolve:() => resolve(state), reject};
      });
      waitStarted();
      return result;
    },
  };
  const call = (targetId, request, options={}) => runAccessoryTest({api, project, targetId, request, ...options});
  return {
    state, events, waiting, call, emit,
    timeout:() => pending.reject(Object.assign(new Error('timeout'), {code:'WAIT_TIMEOUT'})),
    replace() { context.epoch++; for (const listener of projectListeners) listener(); },
    assertClean() { assert.equal(listeners.size, 0); assert.equal(projectListeners.size, 0); },
  };
}

const range = (metric, min, max, extra={}) => ({mode:'range', metric, min, max, ...extra});
const press = {mode:'serial', port:'uart0', serialIncludes:'NEW PRESS', stimulus:{kind:'press', id:'button'}};

{
  const test = rig();
  const prior = await test.call('device', {mode:'buffer', port:'uart0', serialIncludes:'OLD PRESS'});
  assert.equal(prior.observed.source, 'serial-buffer');
  assert.equal(prior.outcome, 'passed');
  assert.deepEqual(prior.artifacts, [artifact]);
  const pending = test.call('device', {mode:'serial', port:'uart0', serialIncludes:'OLD PRESS'});
  await test.waiting;
  test.timeout();
  assert.equal((await pending).outcome, 'failed');
  test.assertClean();
}
{
  const test = rig({immediateReadback:true});
  const receipt = await test.call('accessory:button', press);
  assert.equal(receipt.outcome, 'passed');
  assert.equal(receipt.input.delivery, 'queued');
  assert.equal(receipt.observed.source, 'guest-serial');
  assert.deepEqual(test.events.map(event => event.wait ?? event.pressed), [true, 'NEW PRESS', false]);
  test.assertClean();
}
{
  const test = rig({immediateReadback:true});
  const receipt = await test.call('system:angle', {mode:'serial', port:'uart0', serialIncludes:'READ NACK',
    stimulus:{kind:'system-connection', connected:false}});
  assert.equal(receipt.outcome, 'passed');
  assert.equal(receipt.input.delivery, 'worker');
  test.assertClean();
}
{
  const test = rig();
  const control = new AbortController();
  const run = test.call('accessory:button', press, {signal:control.signal});
  await test.waiting;
  control.abort();
  await assert.rejects(run, {code:'ABORTED'});
  assert.equal(test.events.at(-1).pressed, false);
  test.assertClean();
}
{
  const test = rig();
  const run = test.call('accessory:button', press);
  await test.waiting;
  test.replace();
  await assert.rejects(run, {code:'TEST_SESSION_CHANGED'});
  assert.equal(test.events.length, 2, 'a release must not target a replacement session');
  test.assertClean();
}
{
  const test = rig();
  const measured = await test.call('system:pwm', range('pulseWidthUs', 1800, 1820, {channel:0}));
  assert.equal(measured.outcome, 'passed');
  assert.equal(measured.observed.value, 1810);
  assert.equal(measured.observed.servoVoltageV, 0);
  assert.equal((await test.call('system:pwm', range('enabled', 1, 1, {channel:0}))).outcome, 'failed');
  test.state.productSystem.pwm[0].signalEnabled = false;
  assert.equal((await test.call('system:pwm', range('pulseWidthUs', 0, 0, {channel:0}))).outcome, 'unverified');
  assert.equal((await test.call('system:pwm', range('signalEnabled', 0, 0, {channel:0}))).outcome, 'passed');
  await assert.rejects(test.call('system:angle', range('angleRad', 0, 0)), {code:'INVALID_EXPECTATION'});
  const actuator = await test.call('actuator:wheel', range('signedDuty', -0.4, -0.2));
  assert.equal(actuator.observed.source, 'product-physics');
  assert.equal(actuator.outcome, 'passed');
  assert.equal((await test.call('accessory:rgb', range('red', 0, 0, {channel:0}))).outcome, 'unverified');
  assert.equal((await test.call('accessory:rgb', range('red', 0, 0, {channel:0}), {seenRgb:new Set(['rgb'])})).outcome, 'passed');
  await assert.rejects(test.call('accessory:visual', press), {code:'TEST_UNSUPPORTED'});
  test.assertClean();
}
console.log('3.0 accessory test selection, freshness, faults, cancellation and evidence checks passed.');

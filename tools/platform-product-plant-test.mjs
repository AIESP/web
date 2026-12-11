import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createProductPlant, validateProductPlantSpec} from '../web/platform/v3/system/product-plant.js';
import {createProductPlantExampleSpec} from '../web/platform/v3/system/product-plant-example.js';
import {createProductSceneBinding} from '../web/platform/v3/system/product-plant-view.js';

const example = createProductPlantExampleSpec;
const pulse = (channel, pulseWidthUs, extra = {}) => ({instanceId: 'pwm', channel, frequencyHz: 50, pulseWidthUs,
  enabled: true, ...extra});
const drive = [pulse(0, 1810), pulse(1, 1830)];
const byId = (values, id) => values.find(value => value.id === id);
const tilt = snapshot => byId(snapshot.joints, 'tilt');
const wheel = snapshot => byId(snapshot.joints, 'axle');
const sled = snapshot => byId(snapshot.bodies, 'sled');
const servo = snapshot => byId(snapshot.actuators, 'tilt-servo');
const advance = (plant, count, inputs) => {
  let snapshot;
  for (let i = 0; i < count; i++) snapshot = plant.step(inputs);
  return snapshot;
};
const closeTo = (actual, expected, tolerance) => assert.ok(Math.abs(actual - expected) <= tolerance,
  `${actual} outside ${expected} ± ${tolerance}`);

test('PCA-style PWM drives a loaded hinge and wheel. Readback follows actual angle and contact moves the sled', async t => {
  const plant = await createProductPlant(example());
  const smooth = example();
  byId(smooth.bodies, 'ground').collision.friction = 0;
  byId(smooth.bodies, 'wheel').collision.friction = 0;
  const noTraction = await createProductPlant(smooth);
  t.after(() => { plant.dispose(); noTraction.dispose(); });
  const start = plant.snapshot();
  const first = plant.step({pwm: drive});
  assert.equal(first.engine.version, '0.21.0');
  assert.equal(first.simTimeS, 0.005);
  assert.ok(first.battery.voltageV < start.battery.voltageV - 0.2);
  assert.ok(first.battery.currentA > 0.9);
  assert.ok(tilt(first).angleRad > 0 && tilt(first).angleRad < 0.025);

  const settled = advance(plant, 99, {});
  assert.equal(settled.simTimeS, 0.5);
  closeTo(servo(settled).targetAngleRad, 0.6763636, 1e-7);
  assert.ok(tilt(settled).angleRad > 0.48 && tilt(settled).angleRad < 0.56);
  assert.ok(servo(settled).targetAngleRad - tilt(settled).angleRad > 0.1);
  assert.equal(settled.sensors[0].instanceId, 'angle');
  assert.equal(settled.sensors[0].angleRad, tilt(settled).angleRad);
  assert.ok(wheel(settled).angleRad > 5);
  assert.ok(sled(settled).positionM[0] < sled(start).positionM[0] - 0.17);
  const slipping = advance(noTraction, 100, {pwm: drive});
  assert.ok(wheel(slipping).angleRad > 5);
  closeTo(sled(slipping).positionM[0], sled(start).positionM[0], 0.002);
  assert.ok(settled.battery.soc < start.battery.soc);
  closeTo(settled.battery.openCircuitVoltageV - settled.battery.voltageV,
    example().battery.internalResistanceOhm * settled.battery.currentA, 1e-6);
});

test('external joint loads increase model current and lower the actual hinge angle and wheel speed', async t => {
  const control = await createProductPlant(example());
  const loaded = await createProductPlant(example());
  t.after(() => { control.dispose(); loaded.dispose(); });
  const unloaded = advance(control, 140, {pwm: drive});
  const withLoad = advance(loaded, 140, {pwm: drive, externalJointTorqueNm: {tilt: -0.05, axle: -0.012}});
  assert.ok(tilt(withLoad).angleRad < tilt(unloaded).angleRad - 0.19);
  assert.ok(wheel(withLoad).speedRadS < wheel(unloaded).speedRadS - 1.8);
  assert.ok(withLoad.battery.currentA > unloaded.battery.currentA + 0.27);
  assert.ok(withLoad.battery.voltageV < unloaded.battery.voltageV - 0.08);
  assert.equal(servo(withLoad).targetAngleRad, servo(unloaded).targetAngleRad);
});

test('single joint load changes preserve the other loads and reject malformed patches', async t => {
  const plant = await createProductPlant(example());
  t.after(() => plant.dispose());
  plant.setEnvironment({externalJointTorqueNm: {tilt: -0.05, axle: -0.012}});
  const changed = plant.setEnvironment({jointLoad: {jointId: 'tilt', torqueNm: 0.1}});
  assert.deepEqual(changed.environment.externalJointTorqueNm, {tilt: 0.1, axle: -0.012});
  assert.throws(() => plant.setEnvironment({jointLoad: {jointId: 'unknown', torqueNm: 0}}), /jointLoad.jointId/);
  assert.throws(() => plant.setEnvironment({jointLoad: {jointId: 'tilt', torqueNm: 2.5}}), /jointLoad.torqueNm/);
  assert.deepEqual(plant.setEnvironment({jointLoad: {jointId: 'tilt', torqueNm: 0}}).environment.externalJointTorqueNm,
    {tilt: 0, axle: -0.012});
  assert.deepEqual(plant.setEnvironment({externalJointTorqueNm: {}}).environment.externalJointTorqueNm, {});
});

test('supply switch preserves time and pose, then removes torque and reaches the gravity-loaded stop', async t => {
  const plant = await createProductPlant(example());
  t.after(() => plant.dispose());
  const before = advance(plant, 120, {pwm: drive});
  const switched = plant.setEnvironment({powerEnabled: false});
  assert.equal(switched.step, before.step);
  assert.deepEqual(switched.bodies, before.bodies);
  assert.equal(switched.battery.enabled, false);
  assert.equal(switched.battery.voltageV, 0);
  assert.equal(switched.battery.currentA, 0);
  const unpowered = advance(plant, 100, {});
  assert.equal(unpowered.actuators.every(a => !a.powered && a.appliedTorqueNm === 0 && a.currentA === 0), true);
  assert.equal(unpowered.battery.soc, before.battery.soc);
  closeTo(tilt(unpowered).angleRad, -1.4, 0.015);
  assert.equal(unpowered.sensors[0].valid, true);
  assert.equal(unpowered.sensors[0].angleRad, tilt(unpowered).angleRad);
  assert.ok(wheel(unpowered).speedRadS < wheel(before).speedRadS - 4);
  const on = plant.setEnvironment({powerEnabled: true});
  assert.equal(on.battery.enabled, true);
  assert.equal(on.step, unpowered.step);
  const resumed = advance(plant, 120, {});
  assert.ok(tilt(resumed).angleRad > 0.4);
});

test('loaded undervoltage latches, a fresh initial state recovers, and tiny remaining charge depletes', async t => {
  const weakSpec = example();
  weakSpec.battery.internalResistanceOhm = 2.4;
  weakSpec.battery.cutoffVoltageV = 4.7;
  const weak = await createProductPlant(weakSpec);
  const restarted = await createProductPlant(weakSpec);
  const emptySpec = example();
  emptySpec.battery.initialSoc = 0.000005;
  emptySpec.battery.capacityAh = 0.0001;
  emptySpec.battery.cutoffVoltageV = 3.2;
  const empty = await createProductPlant(emptySpec);
  t.after(() => { weak.dispose(); restarted.dispose(); empty.dispose(); });
  assert.equal(weak.snapshot().battery.enabled, true);
  const tripped = weak.step({pwm: drive});
  assert.equal(tripped.battery.cutoff, 'undervoltage');
  assert.equal(tripped.battery.voltageV, 0);
  assert.equal(servo(tripped).appliedTorqueNm, 0);
  weak.setEnvironment({powerEnabled: false});
  assert.equal(weak.setEnvironment({powerEnabled: true}).battery.cutoff, 'undervoltage');
  assert.equal(restarted.snapshot().battery.cutoff, null);

  assert.equal(empty.snapshot().battery.enabled, true);
  const depleted = empty.step({pwm: drive});
  assert.equal(depleted.battery.cutoff, 'depleted');
  assert.equal(depleted.battery.remainingAh, 0);
  assert.equal(depleted.battery.currentA, 0);
  assert.ok(Math.abs(servo(depleted).appliedTorqueNm) < 0.001);
});

test('missing or ineligible PWM removes drive, and rejected input preserves the current snapshot', async t => {
  const plant = await createProductPlant(example());
  t.after(() => plant.dispose());
  const before = plant.step({pwm: drive});
  assert.throws(() => plant.step({powerEnabled: false, pwm: [pulse(0, 1700), pulse(0, 1500)]}), /duplicate binding/);
  assert.throws(() => plant.setEnvironment({externalJointTorqueNm: {tilt: 2.5}}), /externalJointTorqueNm.tilt/);
  assert.throws(() => plant.setEnvironment({externalJointTorqueNm: {other: 0.01}}), /unknown field/);
  assert.deepEqual(plant.snapshot(), before);
  const wrong = plant.step({pwm: [pulse(0, 1810, {frequencyHz: 500}), pulse(1, 1830, {enabled: false})]});
  assert.ok(wrong.actuators.every(a => a.targetAngleRad === null && a.targetSpeedRadS === null && !a.powered));
  assert.ok(wrong.actuators.every(a => a.appliedTorqueNm === 0));
  const clear = plant.step({pwm: []});
  assert.ok(clear.actuators.every(a => a.pwm === null && !a.powered));
});

test('rotated hinge rest frames keep mechanical limits, and a fixed payload moves with its parent', async t => {
  const spec = example();
  const lever = byId(spec.bodies, 'lever');
  lever.rotation = [0, 0, Math.sin(0.2), Math.cos(0.2)];
  // Isolate the limit from contact between the added sphere and the stand.
  lever.positionM[1] += 0.13;
  byId(spec.joints, 'tilt').parentAnchorM[1] += 0.13;
  const payload = {id: 'payload', kind: 'dynamic', massKg: 0.01,
    positionM: [0.22 + 0.12 * Math.cos(0.4), lever.positionM[1] + 0.12 * Math.sin(0.4), -0.18],
    collision: {shape: 'sphere', radiusM: 0.015}, centerOfMassM: [0, 0, 0],
    inertiaKgM2: [2e-6, 2e-6, 2e-6]};
  spec.bodies.push(payload);
  spec.joints.push({id: 'mount', kind: 'fixed', parentId: 'lever', childId: 'payload', parentAnchorM: [0.12, 0, 0]});
  const plant = await createProductPlant(spec);
  t.after(() => plant.dispose());
  closeTo(tilt(plant.snapshot()).angleRad, 0, 1e-7);
  const bottom = advance(plant, 200, {powerEnabled: false});
  closeTo(tilt(bottom).angleRad, -1.4, 0.02);
  const arm = byId(bottom.bodies, 'lever');
  const end = byId(bottom.bodies, 'payload');
  const angle = tilt(bottom).angleRad + 0.4;
  closeTo(end.positionM[0] - arm.positionM[0], 0.12 * Math.cos(angle), 0.002);
  closeTo(end.positionM[1] - arm.positionM[1], 0.12 * Math.sin(angle), 0.002);
});

test('plant poses replay in independent worlds and the Three binding only renders supplied snapshots', async t => {
  const first = await createProductPlant(example());
  const second = await createProductPlant(example());
  const view = createProductSceneBinding(THREE, example());
  t.after(() => { first.dispose(); second.dispose(); view.dispose(); });
  const pose = view.group.getObjectByName('lever');
  assert.notEqual(pose.children[0].position.x, 0);
  const a = advance(first, 60, {pwm: drive});
  assert.equal(second.snapshot().step, 0);
  const b = advance(second, 60, {pwm: drive});
  assert.deepEqual(a, b);
  view.update(b);
  assert.deepEqual(pose.quaternion.toArray(), byId(b.bodies, 'lever').rotation);
  assert.deepEqual(b, second.snapshot());
  b.bodies[0].positionM[0] = Infinity;
  assert.notEqual(second.snapshot().bodies[0].positionM[0], Infinity);
  first.dispose();
  assert.throws(() => first.step(), /disposed/);
  assert.equal(second.step().step, 61);
});

test('validation rejects wrong references, disconnected mounts, duplicate drive ownership and excess supply voltage', () => {
  const invalid = (change, pattern) => {
    const spec = example();
    change(spec);
    assert.throws(() => validateProductPlantSpec(spec), error => error.code === 'INVALID_PRODUCT_PLANT' && pattern.test(error.message));
  };
  invalid(spec => { spec.actuators[0].jointId = 'unknown'; }, /requires a revolute joint/);
  invalid(spec => { spec.joints[0].childAnchorM = [0.05, 0, 0]; }, /initial anchors differ/);
  invalid(spec => { spec.actuators[1].pwm.channel = 0; }, /duplicate binding pwm:0/);
  invalid(spec => { spec.battery.openCircuitVoltageCurve.at(-1)[1] = 12; }, /supply exceeds the declared voltage/);
  invalid(spec => { spec.bodies[0].appearance.url = 'https://example.test/mesh'; }, /unknown field/);
  assert.deepEqual(validateProductPlantSpec(validateProductPlantSpec(example())), validateProductPlantSpec(example()));
});

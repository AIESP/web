import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createStackomaV6ModelMounts, createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';
import {createProductPlant, validateProductPlantSpec} from '../web/platform/v3/system/product-plant.js';
import {add, rotate, sub} from '../web/platform/v3/system/product-plant-math.js';

const corners = ['rf','lf','lr','rr'];
const byId = (values, id) => values.find(value => value.id === id);
const chassis = snapshot => byId(snapshot.bodies, 'chassis');
const rail = (snapshot, id) => byId(snapshot.power.rails, id);
const wheelSpeeds = snapshot => snapshot.driveFeedback.map(wheel => wheel.speedRadS);
const close = (value, expected, tolerance) => assert.ok(Math.abs(value - expected) <= tolerance,
  `${value} is outside ${expected} ± ${tolerance}`);

// Fixture samples mirror the firmware's deliberate low-current profile.
// Actual ESP32 output and protocol feedback are exercised by the live harness.
const signals = (pulses = {}) => Array.from({length:14}, (_, channel) => ({
  instanceId:'servo2', channel, frequencyHz:50, pulseWidthUs:pulses[channel] ?? 1500,
  enabled:false, signalEnabled:true, servoVoltageV:0,
}));
const wheels = (enabled, targetSpeedRadS = 1.831, currentLimitA = .2) => corners.map(id => ({
  instanceId:`wheel-${id}`, enabled,targetSpeedRadS,currentLimitA,supplyVoltageV:12,
}));
function advance(plant, count, input = {}) {
  let state = plant.step(input);
  for (let i = 1; i < count; i++) state = plant.step();
  return state;
}

test('Stackoma physical topology uses exact CAD mount IDs and all 14 independent PWM channels', () => {
  const spec = validateProductPlantSpec(createStackomaV6PlantSpec());
  const placements = createStackomaV6ModelMounts();
  assert.equal(placements.length, 27);
  assert.deepEqual(placements.map(item => item.mount.bodyId), spec.bodies.filter(body => body.id !== 'ground').map(body => body.id));
  assert.equal(spec.joints.filter(joint => joint.closure).length, 4);
  assert.equal(spec.actuators.length, 18);
  assert.deepEqual(spec.actuators.filter(actuator => actuator.pwm).map(actuator => actuator.pwm.channel).sort((a,b) => a-b),
    Array.from({length:14}, (_, i) => i));
  assert.deepEqual(spec.actuators.filter(actuator => actuator.drive).map(actuator => actuator.drive.instanceId),
    corners.map(id => `wheel-${id}`));
  for (const id of corners) {
    const body = byId(spec.bodies, `wheel-${id}`);
    assert.equal(body.collision.radiusM, 0.05461);
    close(body.positionM[1] - body.collision.radiusM, 0, 1e-10);
  }
  close(spec.bodies.reduce((mass, item) => mass + (item.massKg ?? 0), 0), 5.87, 1e-9);
  assert.doesNotThrow(() => validateProductPlantSpec(JSON.parse(JSON.stringify(spec))));

  const bad = createStackomaV6PlantSpec();
  bad.joints.find(joint => joint.closure).closure = false;
  assert.throws(() => validateProductPlantSpec(bad), /duplicate binding/);
  const badRail = createStackomaV6PlantSpec();
  badRail.actuators.find(actuator => actuator.drive).railId = 'unknown';
  assert.throws(() => validateProductPlantSpec(badRail), /configured supply rail/);
});

test('Four low-current wheel commands roll the loaded chassis forward, then stop drawing motor current', async t => {
  const plant = await createProductPlant(createStackomaV6PlantSpec());
  t.after(() => plant.dispose());
  const rest = advance(plant, 250, {pwm:signals()});
  advance(plant, 100, {pwm:signals({8:1680,9:1320,12:1580,13:1420}), drive:wheels(true)});
  const prior = plant.snapshot();
  const driven = advance(plant, 20);
  assert.equal(driven.step, 370);
  assert.ok(chassis(driven).positionM[2] < chassis(rest).positionM[2] - .001);
  assert.ok(wheelSpeeds(driven).every(speed => speed > .04 && speed < 1.83));
  for (const wheel of driven.driveFeedback) {
    const angleChange = wheel.angleRad - prior.driveFeedback.find(item => item.instanceId === wheel.instanceId).angleRad;
    close(wheel.speedRadS, angleChange / .10, 1e-10);
  }
  assert.ok(driven.driveFeedback.every(wheel => wheel.powered && wheel.voltageV === 12 && wheel.currentA <= .20000001));
  assert.ok(Math.abs(byId(driven.joints, 'shoulder-l').angleRad - byId(rest.joints, 'shoulder-l').angleRad) > .06);
  assert.equal(byId(driven.actuators, 'shoulder-l').appliedTorqueNm, null);
  assert.ok(byId(driven.actuators, 'shoulder-l').torqueLimitNm > 0);

  advance(plant, 2, {pwm:signals(), drive:wheels(true, 0)});
  const stopped = advance(plant, 300, {drive:wheels(false, 0)});
  const later = advance(plant, 50);
  assert.ok(stopped.driveFeedback.every(wheel => !wheel.powered && wheel.currentA === 0 && wheel.voltageV === 12));
  assert.ok(wheelSpeeds(stopped).every(speed => Math.abs(speed) < .30));
  assert.ok(Math.abs(chassis(later).positionM[2] - chassis(stopped).positionM[2]) < .0035);
});

test('Hip lift, steering and hand positions move in the same constrained assembly, with independent rails', async t => {
  const plant = await createProductPlant(createStackomaV6PlantSpec());
  t.after(() => plant.dispose());
  const rest = advance(plant, 240, {pwm:signals()});
  const moved = advance(plant, 160, {pwm:signals({0:1406,4:1850,8:1680,10:1560,12:1580})});
  const change = id => byId(moved.joints, id).angleRad - byId(rest.joints, id).angleRad;
  assert.ok(Math.abs(change('hip-rf')) > .08);
  assert.ok(Math.abs(change('steer-rf')) > .06);
  assert.ok(Math.abs(change('shoulder-l')) > .12);
  assert.ok(Math.abs(change('elbow-l')) > .06);
  assert.ok(Math.abs(change('gripper-l')) > .04);
  // The real lower-link closure keeps both rail hinges coincident.
  const closure = byId(createStackomaV6PlantSpec().joints, 'hip-loop-rf');
  const anchor = (id, offset) => {
    const pose = byId(moved.bodies, id);
    return add(pose.positionM, rotate(pose.rotation, offset));
  };
  assert.ok(Math.hypot(...sub(anchor(closure.parentId, closure.parentAnchorM),
    anchor(closure.childId, closure.childAnchorM))) < .003);

  const guarded = advance(plant, 1, {railEnabled:{'servo-left-6v':false,'roller-rf-12v':false},drive:wheels(true)});
  assert.equal(rail(guarded, 'servo-left-6v').voltageV, 0);
  assert.equal(rail(guarded, 'servo-right-6v').voltageV, 6);
  assert.equal(byId(guarded.actuators, 'shoulder-l').pwm.signalEnabled, true);
  assert.equal(byId(guarded.actuators, 'shoulder-l').powered, false);
  assert.equal(byId(guarded.actuators, 'shoulder-r').powered, true);
  assert.equal(guarded.driveFeedback[0].voltageV, 0);
  assert.ok(guarded.driveFeedback.slice(1).every(wheel => wheel.voltageV === 12));
  const cut = plant.setEnvironment({powerEnabled:false});
  assert.equal(cut.step, guarded.step);
  assert.equal(cut.battery.voltageV, 0);
  assert.equal(cut.battery.currentA, 0);
  assert.ok(cut.power.rails.every(rail => !rail.enabled && rail.currentA === 0 && rail.voltageV === 0));
  assert.ok(cut.driveFeedback.every(wheel => !wheel.powered && wheel.currentA === 0 && wheel.voltageV === 0));
  assert.deepEqual(cut.bodies, guarded.bodies);
});

test('Two isolated packs split the load and the lower-voltage pack never sinks current', async t => {
  const both = await createProductPlant(createStackomaV6PlantSpec());
  const unequalSpec = createStackomaV6PlantSpec();
  unequalSpec.powerNetwork.packs[1].battery.initialSoc = .2;
  const unequal = await createProductPlant(unequalSpec);
  t.after(() => { both.dispose(); unequal.dispose(); });
  const united = advance(both, 20, {pwm:signals(), drive:wheels(true)});
  close(united.power.packs[0].currentA, united.power.packs[1].currentA, 1e-9);
  assert.ok(united.power.packs.every(pack => pack.currentA > 0 && pack.remainingAh < 2));
  const single = both.setEnvironment({packEnabled:{'pack-a':false}});
  assert.equal(rail(single, 'wheel-12v').voltageV, 12);
  assert.equal(single.power.packs[0].currentA, 0);
  assert.ok(single.power.packs[1].currentA > united.power.packs[1].currentA);
  assert.ok(single.battery.voltageV < united.battery.voltageV);
  const isolated = unequal.snapshot();
  assert.ok(isolated.power.packs[0].currentA > 0);
  assert.equal(isolated.power.packs[1].currentA, 0);
  const swap = unequal.setEnvironment({packEnabled:{'pack-a':false}});
  assert.ok(swap.power.packs[1].currentA > 0);
  assert.equal(rail(swap, 'servo-left-6v').voltageV, 6);
});

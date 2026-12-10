import assert from 'node:assert/strict';
import {test} from 'node:test';
import {instantiateActuatorPreset, listActuatorPresets} from '../web/platform/v3/system/actuator-presets.js';
import {createProductPlant, validateProductPlantSpec} from '../web/platform/v3/system/product-plant.js';
import {createBenchSystemSpec, validateSystemSpec} from '../web/platform/v3/system/system-spec.js';

const motorBinding = {id: 'motor', jointId: 'axle', pwmInstanceId: 'pwm', channel: 1, reverseChannel: 2};
const compactMotor = () => instantiateActuatorPreset('compact-geared-dc', motorBinding);
const pwm = (channel, duty, frequencyHz = 50) => ({
  instanceId: 'pwm', channel, duty, frequencyHz, pulseWidthUs: duty / frequencyHz * 1e6,
  enabled: duty > 0, servoVoltageV: 5,
});
const advance = (plant, count, inputs) => {
  let snapshot;
  for (let i = 0; i < count; i++) snapshot = plant.step(inputs);
  return snapshot;
};

test('catalog presets state estimates, produce independent settings and run on their required joint types', async t => {
  const presets = listActuatorPresets();
  assert.equal(presets.length, 5);
  assert.deepEqual(new Set(presets.map(value => value.kind)), new Set(['pwm-position', 'pwm-continuous', 'dual-pwm-dc']));
  assert.ok(presets.every(value => value.estimated && value.physical.sizeM.length === 3 && value.driver.startsWith('pca9685-')));
  assert.match(listActuatorPresets({locale: 'en-US'})[0].name, /Micro/);
  presets[0].physical.sizeM[0] = 0;
  assert.ok(listActuatorPresets()[0].physical.sizeM[0] > 0);
  const torqueById = new Map();
  for (const preset of presets) {
    const position = preset.kind === 'pwm-position';
    const spec = createBenchSystemSpec();
    spec.plant.actuators = [instantiateActuatorPreset(preset.id,
      {id: 'test-drive', jointId: position ? 'tilt' : 'axle', pwmInstanceId: 'pwm', channel: 4,
        ...(preset.kind === 'dual-pwm-dc' ? {reverseChannel: 5}
          : position ? {limitsRad: [-1.4, 1.4]} : {})})];
    const normalized = validateSystemSpec(spec, 'stopwatch');
    assert.deepEqual(validateSystemSpec(normalized, 'stopwatch'), normalized);
    const plant = await createProductPlant(normalized.plant);
    t.after(() => plant.dispose());
    const command = pwm(4, preset.kind === 'dual-pwm-dc' ? 0.4 : 0.096);
    const first = plant.step({pwm: [command]});
    assert.equal(first.engine.name, 'Rapier');
    const {appliedTorqueNm, currentA, powered} = first.actuators[0];
    assert.ok(powered && appliedTorqueNm > 0 && currentA > 0);
    torqueById.set(preset.id, appliedTorqueNm);
    const settled = advance(plant, 60, {});
    assert.ok(settled.actuators[0].angleRad > 0.05);
    assert.ok(settled.battery.soc < first.battery.soc);
  }
  assert.ok(torqueById.get('standard-position-servo') > torqueById.get('micro-position-servo'));
  assert.ok(torqueById.get('standard-geared-dc') > torqueById.get('compact-geared-dc'));
});

test('dual-PWM drives both directions and coasts on conflict, an invalid frequency, or a disabled supply', async t => {
  const config = createBenchSystemSpec().plant;
  config.actuators = [compactMotor()];
  const plant = await createProductPlant(config);
  t.after(() => plant.dispose());

  const high = {instanceId: 'pwm', channel: 1, frequencyHz: 0, pulseWidthUs: 0, duty: 1, enabled: false, servoVoltageV: 5};
  const full = plant.step({pwm: [high]}).actuators[0];
  assert.equal(full.driverState, 'forward');
  assert.equal(full.signedDuty, 1);
  assert.ok(full.appliedTorqueNm > 0);

  const forward = advance(plant, 80, {pwm: [pwm(1, 0.55), pwm(2, 0)]}).actuators[0];
  assert.equal(forward.driverState, 'forward');
  assert.ok(forward.speedRadS > 4);
  assert.equal(forward.signedDuty, 0.55);

  const conflict = plant.step({pwm: [pwm(1, 0.4), pwm(2, 0.5)]}).actuators[0];
  assert.equal(conflict.driverState, 'conflicting-direction');
  assert.equal(conflict.appliedTorqueNm, 0);
  assert.equal(conflict.currentA, 0);
  assert.equal(conflict.powered, false);
  assert.equal(conflict.reversePwm.duty, 0.5);

  const invalid = plant.step({pwm: [pwm(1, 0.3, 10)]}).actuators[0];
  assert.equal(invalid.driverState, 'invalid-frequency');
  assert.equal(invalid.appliedTorqueNm, 0);

  const reverse = advance(plant, 120, {pwm: [pwm(2, 0.55)]}).actuators[0];
  assert.equal(reverse.driverState, 'reverse');
  assert.equal(reverse.signedDuty, -0.55);
  assert.ok(reverse.speedRadS < -4);
  assert.ok(reverse.angleRad < forward.angleRad - 1);

  const off = plant.step({powerEnabled: false, pwm: [pwm(1, 0.7)]});
  assert.equal(off.battery.voltageV, 0);
  assert.equal(off.actuators[0].appliedTorqueNm, 0);
  assert.equal(off.actuators[0].currentA, 0);
});

test('binding refuses channel reuse, a missing H-bridge input, unsupported rails and position presets on a wheel', () => {
  assert.throws(() => instantiateActuatorPreset('compact-geared-dc', {...motorBinding, reverseChannel: 1}), /distinct/);
  assert.throws(() => instantiateActuatorPreset('continuous-servo', motorBinding), /single PWM/);
  const onOneSide = instantiateActuatorPreset('micro-position-servo', {
    ...motorBinding, jointId: 'tilt', reverseChannel: undefined, limitsRad: [0, 0.8],
  });
  assert.deepEqual(onOneSide.angleRangeRad, [0, 0.4, 0.8]);
  const spec = createBenchSystemSpec();
  spec.plant.actuators[1] = compactMotor();
  spec.plant.actuators[1].reversePwm.channel = 0;
  assert.throws(() => validateProductPlantSpec(spec.plant), /duplicate binding pwm:0/);
  spec.plant.actuators[1] = compactMotor();
  spec.plant.actuators[1].reversePwm.instanceId = 'another';
  assert.throws(() => validateProductPlantSpec(spec.plant), /same PCA9685/);
  spec.plant.actuators[1] = onOneSide;
  spec.plant.actuators[1].jointId = 'axle';
  assert.throws(() => validateProductPlantSpec(spec.plant), /needs joint limits/);
  spec.plant.actuators = [{...compactMotor(), maxSupplyVoltageV: 15}];
  spec.plant.battery.openCircuitVoltageCurve.at(-1)[1] = 13;
  assert.throws(() => validateSystemSpec(spec, 'stopwatch'), /limited to 12 V/);
});

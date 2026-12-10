import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createProductPlant} from '../web/platform/v3/system/product-plant.js';
import {createProductSceneBinding} from '../web/platform/v3/system/product-plant-view.js';
import {createBenchSystemSpec, validateSystemSpec} from '../web/platform/v3/system/system-spec.js';

const productId = 'm5stack-stopwatch';
const context = {productId, accessoryIds: ['case-accelerometer']};
const byId = (items, id) => items.find(item => item.id === id);
const drive = [1810, 1830].map((pulseWidthUs, channel) => ({
  instanceId: 'pwm', channel, pulseWidthUs, frequencyHz: 50, enabled: true,
}));

function build(massKg = 0) {
  const spec = createBenchSystemSpec();
  const caseShape = {shape: 'box', sizeM: [0.036, 0.012, 0.026]};
  spec.plant.mounts = [
    {id: 'controller-carrier', bodyId: 'lever', target: {kind: 'controller', id: productId},
      positionM: [0.091, 0.020, 0], rotation: [1, 0, 0, 0], appearance: {...caseShape, color: '#294b53'},
      ...(massKg ? {collision: caseShape, massKg} : {})},
    {id: 'encoder-carrier', bodyId: 'sled', target: {kind: 'accessory', id: 'angle'},
      positionM: [-0.022, 0.033, 0], appearance: {shape: 'cylinder', radiusM: 0.012, heightM: 0.006}},
    {id: 'case-sensor-carrier', bodyId: 'stand', target: {kind: 'accessory', id: 'case-accelerometer'},
      appearance: {shape: 'sphere', radiusM: 0.005}},
  ];
  return spec;
}

function poweredSnapshot(plant) {
  let snapshot = plant.step({pwm: drive});
  for (let i = 1; i < 140; i++) snapshot = plant.step();
  return snapshot;
}

test('AIESP mount bindings survive serialization and require existing controller, accessory and body IDs', () => {
  const canonical = validateSystemSpec(build(0.05), 'stopwatch', context);
  assert.deepEqual(validateSystemSpec(JSON.parse(JSON.stringify(canonical)), 'stopwatch', context), canonical);
  assert.deepEqual(canonical.plant.mounts.map(({target}) => target), [
    {kind: 'controller', id: productId},
    {kind: 'accessory', id: 'angle'},
    {kind: 'accessory', id: 'case-accelerometer'},
  ]);
  assert.deepEqual(validateSystemSpec(createBenchSystemSpec(), 'stopwatch').plant.mounts, []);

  const reject = (mutate, pattern) => {
    const spec = build();
    mutate(spec.plant);
    assert.throws(() => validateSystemSpec(spec, 'stopwatch', context), pattern);
  };
  assert.throws(() => validateSystemSpec(build(), 'stopwatch'), /Select that controller/);
  assert.throws(() => validateSystemSpec(build(), 'stopwatch', {productId}), /configured accessory instance/);
  reject(plant => { plant.mounts[0].target.id = 'another-controller'; }, /Select that controller/);
  reject(plant => { plant.mounts[0].bodyId = 'missing'; }, /existing body/);
  reject(plant => { plant.mounts[0].massKg = 0.03; }, /mass needs a collision shape/);
  reject(plant => { plant.mounts[0].positionM = [1, 1, 6]; }, /plant\.mounts\[0\]\.positionM\[2\]/);
  reject(plant => { plant.mounts[0].appearance.sizeM[0] = 0; }, /appearance\.sizeM/);
  reject(plant => { plant.mounts[2].target.id = 'angle'; }, /duplicate/);
  reject(plant => { plant.mounts[2].id = plant.mounts[0].id; }, /duplicate/);
});

test('Mounted controller and accessories inherit measured Rapier poses and rendered mesh transforms', async t => {
  const {plant: spec} = validateSystemSpec(build(0.05), 'stopwatch', context);
  const plant = await createProductPlant(spec);
  const binding = createProductSceneBinding(THREE, spec);
  t.after(() => { binding.dispose(); plant.dispose(); });
  const before = plant.snapshot();
  const after = poweredSnapshot(plant);
  assert.equal(after.step, 140);
  binding.update(after);
  const vector = value => new THREE.Vector3(...value);
  const rotation = value => new THREE.Quaternion(...value);
  for (const mount of spec.mounts) {
    const body = byId(after.bodies, mount.bodyId);
    const state = byId(after.mounts, mount.id);
    const meshAnchor = binding.group.getObjectByName(`mount:${mount.id}`);
    const worldPosition = vector(mount.positionM).applyQuaternion(rotation(body.rotation)).add(vector(body.positionM));
    const worldRotation = rotation(body.rotation).multiply(rotation(mount.rotation)).normalize();
    assert.equal(meshAnchor.parent.name, body.id);
    assert.deepEqual(meshAnchor.userData.target, mount.target);
    assert.equal(meshAnchor.userData.geometry, 'parametric-proxy');
    assert.ok(worldPosition.distanceTo(vector(state.positionM)) < 1e-7);
    assert.ok(meshAnchor.getWorldPosition(new THREE.Vector3()).distanceTo(vector(state.positionM)) < 1e-7);
    assert.ok(worldRotation.angleTo(rotation(state.rotation).normalize()) < 1e-6);
    assert.ok(meshAnchor.getWorldQuaternion(new THREE.Quaternion()).normalize().angleTo(worldRotation) < 1e-6);
  }
  assert.ok(vector(byId(after.mounts, 'controller-carrier').positionM)
    .distanceTo(vector(byId(before.mounts, 'controller-carrier').positionM)) > 0.02);
  assert.ok(vector(byId(after.mounts, 'encoder-carrier').positionM)
    .distanceTo(vector(byId(before.mounts, 'encoder-carrier').positionM)) > 0.28);
  assert.deepEqual(byId(after.mounts, 'case-sensor-carrier').positionM,
    byId(before.mounts, 'case-sensor-carrier').positionM);
});

test('Explicit mount payload contributes mass to the same plant and raises measured motor current', async t => {
  const visual = await createProductPlant(validateSystemSpec(build(), 'stopwatch', context).plant);
  const payload = await createProductPlant(validateSystemSpec(build(0.05), 'stopwatch', context).plant);
  t.after(() => { visual.dispose(); payload.dispose(); });
  const unladen = poweredSnapshot(visual);
  const laden = poweredSnapshot(payload);
  assert.equal(byId(unladen.mounts, 'controller-carrier').collisionMode, 'visual');
  assert.equal(byId(laden.mounts, 'controller-carrier').collisionMode, 'collider');
  assert.equal(byId(laden.mounts, 'controller-carrier').massKg, 0.05);
  assert.ok(byId(unladen.joints, 'tilt').angleRad - byId(laden.joints, 'tilt').angleRad > 0.2);
  assert.ok(laden.battery.currentA - unladen.battery.currentA > 0.17);
  assert.equal(laden.sensors[0].angleRad, byId(laden.joints, 'tilt').angleRad);
});

test('A rotated, offset mount collider physically supports its parent on contact', async t => {
  const {plant: spec} = build();
  const body = byId(spec.bodies, 'sled');
  body.positionM = [0, 0.25, 0];
  body.collision = {shape: 'box', sizeM: [0.06, 0.06, 0.06]};
  spec.bodies = [byId(spec.bodies, 'ground'), body];
  spec.joints = [];
  spec.actuators = [];
  spec.sensors = [];
  const shape = {shape: 'box', sizeM: [0.09, 0.02, 0.02], positionM: [0.02, 0, 0]};
  spec.mounts = [{id: 'bottom-bracket', bodyId: 'sled', target: {kind: 'controller', id: productId},
    positionM: [0, -0.065, 0], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], appearance: shape}];
  const visual = await createProductPlant(spec);
  spec.mounts[0].collision = shape;
  const collider = await createProductPlant(spec);
  t.after(() => { visual.dispose(); collider.dispose(); });
  for (let i = 0; i < 200; i++) {
    visual.step();
    collider.step();
  }
  assert.ok(Math.abs(byId(visual.snapshot().bodies, 'sled').positionM[1] - 0.03) < 0.004);
  assert.ok(Math.abs(byId(collider.snapshot().bodies, 'sled').positionM[1] - 0.09) < 0.004);
});

import {add, IDENTITY, normalize, rotate, sub, ZERO} from './product-plant-math.js';

export const PRODUCT_PLANT_TYPE = 'aiesp-product-plant';
export const PRODUCT_PLANT_VERSION = 1;
export const DEFAULT_PLANT_STEP_S = 0.005;
export const MAX_EXTERNAL_JOINT_TORQUE_NM = 2;

function invalid(path, message) {
  const error = new TypeError(`${path}: ${message}`);
  error.code = 'INVALID_PRODUCT_PLANT';
  error.path = path;
  throw error;
}

function object(value, keys, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(value))) {
    invalid(path, 'expected an object');
  }
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) invalid(`${path}.${key}`, 'unknown field');
  }
  return value;
}

function array(value, min, max, path) {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    invalid(path, `expected ${min === max ? min : `${min}–${max}`} items`);
  }
  return value;
}

function number(value, min, max, path) {
  if (!Number.isFinite(value) || value < min || value > max) {
    invalid(path, `expected a finite number in [${min}, ${max}]`);
  }
  return value;
}

function tuple(value, length, min, max, path) {
  return Array.from(array(value, length, length, path), (item, i) => number(item, min, max, `${path}[${i}]`));
}

function ascending(value, length, min, max, path) {
  const result = tuple(value, length, min, max, path);
  if (result.some((point, i) => i > 0 && point <= result[i - 1])) invalid(path, 'expected strictly increasing values');
  return result;
}

function identifier(value, path) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(value)) {
    invalid(path, 'expected an identifier of 1–64 letters, digits, dots, underscores or hyphens');
  }
  return value;
}

function text(value, limit, path) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) invalid(path, `expected 1–${limit} characters`);
  return value;
}

function choice(value, choices, path) {
  if (!choices.includes(value)) invalid(path, `expected ${choices.join(' or ')}`);
  return value;
}

function unitVector(value, length, path) {
  const unit = tuple(value, length, -1, 1, path);
  if (Math.hypot(...unit) < 1e-6) invalid(path, 'zero direction or rotation');
  return normalize(unit);
}

function booleans(value, path) {
  return Array.from(array(value, 3, 3, path), (item, i) => choice(item, [true, false], `${path}[${i}]`));
}

function source(value, path) {
  const entry = object(value ?? {kind: 'estimate'}, ['kind', 'reference', 'note'], path);
  const result = {kind: choice(entry.kind, ['estimate', 'datasheet', 'measurement', 'unknown'], `${path}.kind`)};
  if (entry.reference !== undefined) result.reference = text(entry.reference, 512, `${path}.reference`);
  if (entry.note !== undefined) result.note = text(entry.note, 512, `${path}.note`);
  if (['datasheet', 'measurement'].includes(result.kind) && !result.reference) {
    invalid(`${path}.reference`, 'source reference is required');
  }
  return result;
}

function geometry(value, path, visual) {
  const shapeFields = ['shape', 'sizeM', 'radiusM', 'heightM', 'positionM', 'rotation'];
  const entry = object(value, [...shapeFields, ...(visual ? ['color'] : ['friction', 'restitution'])], path);
  const shape = choice(entry.shape, ['box', 'sphere', 'cylinder'], `${path}.shape`);
  const dims = {box: ['sizeM'], sphere: ['radiusM'], cylinder: ['radiusM', 'heightM']}[shape];
  for (const name of ['sizeM', 'radiusM', 'heightM']) {
    if (entry[name] !== undefined && !dims.includes(name)) invalid(`${path}.${name}`, `does not apply to ${shape}`);
  }
  const result = {shape};
  for (const dim of dims) {
    result[dim] = dim === 'sizeM'
      ? tuple(entry[dim], 3, 0.002, 20, `${path}.${dim}`)
      : number(entry[dim], 0.001, 10, `${path}.${dim}`);
  }
  result.positionM = tuple(entry.positionM ?? ZERO, 3, -10, 10, `${path}.positionM`);
  result.rotation = unitVector(entry.rotation ?? IDENTITY, 4, `${path}.rotation`);
  if (visual) {
    const color = entry.color ?? '#73938b';
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) invalid(`${path}.color`, 'expected #rrggbb');
    result.color = color;
  } else {
    result.friction = number(entry.friction ?? 0.7, 0, 2, `${path}.friction`);
    result.restitution = number(entry.restitution ?? 0, 0, 1, `${path}.restitution`);
  }
  return result;
}

function bodySpec(value, path) {
  const entry = object(value, ['id', 'kind', 'positionM', 'rotation', 'collision', 'appearance', 'massKg',
    'centerOfMassM', 'inertiaKgM2', 'translationAxes', 'rotationAxes', 'source'], path);
  const kind = choice(entry.kind, ['fixed', 'dynamic'], `${path}.kind`);
  const collision = geometry(entry.collision, `${path}.collision`, false);
  const {friction, restitution, ...shape} = collision;
  const result = {
    id: identifier(entry.id, `${path}.id`), kind,
    positionM: tuple(entry.positionM ?? ZERO, 3, -20, 20, `${path}.positionM`),
    rotation: unitVector(entry.rotation ?? IDENTITY, 4, `${path}.rotation`),
    collision,
    appearance: geometry(entry.appearance ?? shape, `${path}.appearance`, true),
    source: source(entry.source, `${path}.source`),
  };
  const movingFields = ['massKg', 'centerOfMassM', 'inertiaKgM2', 'translationAxes', 'rotationAxes'];
  if (kind === 'fixed') {
    const field = movingFields.find(key => entry[key] !== undefined);
    if (field) invalid(`${path}.${field}`, 'requires a dynamic body');
    return result;
  }
  result.massKg = number(entry.massKg, 0.002, 25, `${path}.massKg`);
  if (entry.inertiaKgM2 !== undefined) {
    result.centerOfMassM = tuple(entry.centerOfMassM ?? ZERO, 3, -5, 5, `${path}.centerOfMassM`);
    result.inertiaKgM2 = tuple(entry.inertiaKgM2, 3, 1e-8, 100, `${path}.inertiaKgM2`);
    const sorted = result.inertiaKgM2.slice().sort((a, b) => a - b);
    if (sorted[2] > sorted[0] + sorted[1]) invalid(`${path}.inertiaKgM2`, 'principal moments violate the triangle inequality');
  } else if (entry.centerOfMassM !== undefined) {
    invalid(`${path}.centerOfMassM`, 'specify principal inertia with a custom center of mass');
  }
  result.translationAxes = booleans(entry.translationAxes ?? [true, true, true], `${path}.translationAxes`);
  result.rotationAxes = booleans(entry.rotationAxes ?? [true, true, true], `${path}.rotationAxes`);
  return result;
}

function mountSpec(value, path, bodies) {
  const entry = object(value, ['id', 'bodyId', 'target', 'positionM', 'rotation', 'appearance', 'collision', 'massKg', 'source'], path);
  const bodyId = identifier(entry.bodyId, `${path}.bodyId`);
  const body = bodies.get(bodyId);
  if (!body) invalid(`${path}.bodyId`, 'mount needs an existing body');
  const target = object(entry.target, ['kind', 'id'], `${path}.target`);
  const kind = choice(target.kind, ['controller', 'accessory'], `${path}.target.kind`);
  if (typeof target.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/.test(target.id)) {
    invalid(`${path}.target.id`, 'expected a controller or accessory instance identifier');
  }
  const collision = entry.collision == null ? null : geometry(entry.collision, `${path}.collision`, false);
  const massKg = number(entry.massKg ?? 0, 0, 5, `${path}.massKg`);
  if (massKg > 0 && (!collision || body.kind !== 'dynamic')) {
    invalid(`${path}.massKg`, 'payload mass needs a collision shape on a dynamic body');
  }
  return {
    id: identifier(entry.id, `${path}.id`), bodyId, target: {kind, id: target.id},
    positionM: tuple(entry.positionM ?? ZERO, 3, -5, 5, `${path}.positionM`),
    rotation: unitVector(entry.rotation ?? IDENTITY, 4, `${path}.rotation`),
    appearance: geometry(entry.appearance, `${path}.appearance`, true), collision, massKg,
    source: source(entry.source, `${path}.source`),
  };
}

function jointSpec(value, path, bodies) {
  const entry = object(value, ['id', 'kind', 'parentId', 'childId', 'parentAnchorM', 'childAnchorM',
    'axis', 'limitsRad', 'frictionNm', 'dampingNmsPerRad'], path);
  const id = identifier(entry.id, `${path}.id`);
  const kind = choice(entry.kind, ['fixed', 'revolute'], `${path}.kind`);
  const parentId = identifier(entry.parentId, `${path}.parentId`);
  const childId = identifier(entry.childId, `${path}.childId`);
  const parent = bodies.get(parentId);
  const child = bodies.get(childId);
  if (!parent || child?.kind !== 'dynamic' || parentId === childId) {
    invalid(path, 'joint needs existing, different bodies and a dynamic child');
  }
  const parentAnchorM = tuple(entry.parentAnchorM ?? ZERO, 3, -10, 10, `${path}.parentAnchorM`);
  const childAnchorM = tuple(entry.childAnchorM ?? ZERO, 3, -10, 10, `${path}.childAnchorM`);
  const start = add(parent.positionM, rotate(parent.rotation, parentAnchorM));
  const end = add(child.positionM, rotate(child.rotation, childAnchorM));
  if (Math.hypot(...sub(end, start)) > 0.0001) invalid(path, 'initial anchors differ by more than 0.1 mm');
  const result = {id, kind, parentId, childId, parentAnchorM, childAnchorM};
  if (kind === 'fixed') {
    const field = ['axis', 'limitsRad', 'frictionNm', 'dampingNmsPerRad'].find(key => entry[key] !== undefined);
    if (field) invalid(`${path}.${field}`, 'requires a revolute joint');
    return result;
  }
  result.axis = unitVector(entry.axis, 3, `${path}.axis`);
  if (entry.limitsRad !== undefined) {
    result.limitsRad = ascending(entry.limitsRad, 2, -Math.PI + 0.01, Math.PI - 0.01, `${path}.limitsRad`);
    if (result.limitsRad[0] > 0 || result.limitsRad[1] < 0) invalid(`${path}.limitsRad`, 'must include the initial zero angle');
  }
  result.frictionNm = number(entry.frictionNm ?? 0, 0, 1, `${path}.frictionNm`);
  result.dampingNmsPerRad = number(entry.dampingNmsPerRad ?? 0.001, 0, 1, `${path}.dampingNmsPerRad`);
  return result;
}

function pwmChannel(value, path) {
  const channel = number(value.channel, 0, 15, `${path}.channel`);
  if (!Number.isInteger(channel)) invalid(`${path}.channel`, 'expected an integer PWM channel');
  return {instanceId: identifier(value.instanceId, `${path}.instanceId`), channel};
}

function pwmSpec(value, path, dc) {
  const entry = object(value, ['instanceId', 'channel', 'frequencyRangeHz', ...(dc ? [] : ['pulseWidthsUs'])], path);
  const frequencyRangeHz = ascending(entry.frequencyRangeHz, 2, 1, dc ? 1600 : 500, `${path}.frequencyRangeHz`);
  const result = {...pwmChannel(entry, path), frequencyRangeHz};
  if (!dc) result.pulseWidthsUs = ascending(entry.pulseWidthsUs, 3, 250, 3000, `${path}.pulseWidthsUs`);
  return result;
}

function actuatorSpec(value, path, joints) {
  const entry = object(value, ['id', 'kind', 'jointId', 'pwm', 'reversePwm', 'direction', 'referenceVoltageV', 'maxSupplyVoltageV', 'stallTorqueNm',
    'noLoadSpeedRadS', 'idleCurrentA', 'stallCurrentA', 'angleRangeRad', 'stiffnessNmPerRad',
    'dampingNmsPerRad', 'speedGainNmsPerRad', 'deadbandUs', 'source'], path);
  const jointId = identifier(entry.jointId, `${path}.jointId`);
  const joint = joints.get(jointId);
  const kind = choice(entry.kind, ['pwm-position', 'pwm-continuous', 'dual-pwm-dc'], `${path}.kind`);
  const dc = kind === 'dual-pwm-dc';
  if (joint?.kind !== 'revolute') invalid(`${path}.jointId`, 'requires a revolute joint');
  const idleCurrentA = number(entry.idleCurrentA, 0, 20, `${path}.idleCurrentA`);
  const referenceVoltageV = number(entry.referenceVoltageV, 1, 24, `${path}.referenceVoltageV`);
  const actuator = {
    id: identifier(entry.id, `${path}.id`), kind, jointId,
    pwm: pwmSpec(entry.pwm, `${path}.pwm`, dc),
    direction: choice(entry.direction ?? 1, [1, -1], `${path}.direction`),
    referenceVoltageV,
    maxSupplyVoltageV: number(entry.maxSupplyVoltageV ?? Math.min(24, referenceVoltageV * 1.25),
      referenceVoltageV, 24, `${path}.maxSupplyVoltageV`),
    stallTorqueNm: number(entry.stallTorqueNm, 0.001, 2, `${path}.stallTorqueNm`),
    noLoadSpeedRadS: number(entry.noLoadSpeedRadS, 0.1, 80, `${path}.noLoadSpeedRadS`),
    idleCurrentA,
    stallCurrentA: number(entry.stallCurrentA, idleCurrentA, 20, `${path}.stallCurrentA`),
    source: source(entry.source, `${path}.source`),
  };
  if (dc) {
    if (joint.limitsRad) invalid(`${path}.jointId`, 'a DC motor needs a joint without angular limits');
    const reverse = object(entry.reversePwm, ['instanceId', 'channel'], `${path}.reversePwm`);
    actuator.reversePwm = pwmChannel(reverse, `${path}.reversePwm`);
    if (actuator.reversePwm.instanceId !== actuator.pwm.instanceId || actuator.reversePwm.channel === actuator.pwm.channel) {
      invalid(`${path}.reversePwm`, 'use a different channel on the same PCA9685 instance');
    }
    const servoField = ['angleRangeRad', 'stiffnessNmPerRad', 'dampingNmsPerRad', 'speedGainNmsPerRad', 'deadbandUs']
      .find(key => entry[key] !== undefined);
    if (servoField) invalid(`${path}.${servoField}`, 'this parameter requires an RC servo');
    return actuator;
  }
  if (entry.reversePwm !== undefined) invalid(`${path}.reversePwm`, 'a reverse PWM channel requires a DC motor');
  if (kind === 'pwm-position') {
    if (!joint.limitsRad) invalid(`${path}.jointId`, 'a position actuator needs joint limits');
    if (entry.speedGainNmsPerRad !== undefined || entry.deadbandUs !== undefined) {
      invalid(path, 'continuous actuator parameters do not apply to a position actuator');
    }
    actuator.angleRangeRad = ascending(entry.angleRangeRad, 3, ...joint.limitsRad, `${path}.angleRangeRad`);
    actuator.stiffnessNmPerRad = number(entry.stiffnessNmPerRad, 0.0001, 3, `${path}.stiffnessNmPerRad`);
    actuator.dampingNmsPerRad = number(entry.dampingNmsPerRad, 0, 0.3, `${path}.dampingNmsPerRad`);
  } else {
    if (joint.limitsRad) invalid(`${path}.jointId`, 'a continuous actuator needs a joint without angular limits');
    if (entry.angleRangeRad !== undefined || entry.stiffnessNmPerRad !== undefined || entry.dampingNmsPerRad !== undefined) {
      invalid(path, 'position actuator parameters do not apply to a continuous actuator');
    }
    const [min, neutral, max] = actuator.pwm.pulseWidthsUs;
    actuator.deadbandUs = number(entry.deadbandUs ?? 0, 0, Math.min(neutral - min, max - neutral) * 0.5, `${path}.deadbandUs`);
    actuator.speedGainNmsPerRad = number(entry.speedGainNmsPerRad, 0.0001, 0.3, `${path}.speedGainNmsPerRad`);
  }
  return actuator;
}

function sensorSpec(value, path, joints) {
  const entry = object(value, ['instanceId', 'kind', 'jointId', 'offsetRad', 'direction', 'source'], path);
  const jointId = identifier(entry.jointId, `${path}.jointId`);
  if (joints.get(jointId)?.kind !== 'revolute') invalid(`${path}.jointId`, 'angle feedback needs a revolute joint');
  return {
    instanceId: identifier(entry.instanceId, `${path}.instanceId`),
    kind: choice(entry.kind, ['angle'], `${path}.kind`), jointId,
    offsetRad: number(entry.offsetRad ?? 0, -Math.PI, Math.PI, `${path}.offsetRad`),
    direction: choice(entry.direction ?? 1, [1, -1], `${path}.direction`),
    source: source(entry.source, `${path}.source`),
  };
}

function batterySpec(value, path) {
  const entry = object(value, ['capacityAh', 'initialSoc', 'openCircuitVoltageCurve', 'internalResistanceOhm',
    'nominalVoltageV', 'cutoffVoltageV', 'idleLoadA', 'source'], path);
  const curve = Array.from(array(entry.openCircuitVoltageCurve, 2, 32, `${path}.openCircuitVoltageCurve`), (point, i) => {
    const pointPath = `${path}.openCircuitVoltageCurve[${i}]`;
    const [soc, volts] = array(point, 2, 2, pointPath);
    return [number(soc, 0, 1, `${pointPath}[0]`), number(volts, 0.1, 24, `${pointPath}[1]`)];
  });
  if (curve[0][0] !== 0 || curve.at(-1)[0] !== 1 ||
      curve.some(([soc, volts], i) => i > 0 && (soc <= curve[i - 1][0] || volts < curve[i - 1][1]))) {
    invalid(`${path}.openCircuitVoltageCurve`, 'requires increasing SOC from 0 to 1, and nondecreasing voltage');
  }
  const cutoffVoltageV = number(entry.cutoffVoltageV, 0.1, curve.at(-1)[1], `${path}.cutoffVoltageV`);
  return {
    capacityAh: number(entry.capacityAh, 0.0001, 50, `${path}.capacityAh`),
    initialSoc: number(entry.initialSoc ?? 1, 0, 1, `${path}.initialSoc`),
    openCircuitVoltageCurve: curve,
    internalResistanceOhm: number(entry.internalResistanceOhm, 0, 10, `${path}.internalResistanceOhm`),
    nominalVoltageV: number(entry.nominalVoltageV, 1, 24, `${path}.nominalVoltageV`),
    cutoffVoltageV,
    idleLoadA: number(entry.idleLoadA ?? 0, 0, 20, `${path}.idleLoadA`),
    source: source(entry.source, `${path}.source`),
  };
}

function uniqueMap(values, key, path) {
  const result = new Map();
  for (const value of values) {
    const id = key(value);
    if (result.has(id)) invalid(path, `duplicate binding ${id}`);
    result.set(id, value);
  }
  return result;
}

export function validateProductPlantSpec(value) {
  const entry = object(value, ['type', 'version', 'name', 'stepSeconds', 'gravityMps2', 'bodies', 'joints',
    'actuators', 'sensors', 'battery', 'mounts'], 'plant');
  choice(entry.type, [PRODUCT_PLANT_TYPE], 'plant.type');
  choice(entry.version, [PRODUCT_PLANT_VERSION], 'plant.version');
  const bodies = Array.from(array(entry.bodies, 1, 24, 'plant.bodies'), (body, i) => bodySpec(body, `plant.bodies[${i}]`));
  const bodyById = uniqueMap(bodies, body => body.id, 'plant.bodies');
  const mounts = Array.from(array(entry.mounts ?? [], 0, 24, 'plant.mounts'), (mount, i) => mountSpec(mount, `plant.mounts[${i}]`, bodyById));
  uniqueMap(mounts, mount => mount.id, 'plant.mounts');
  uniqueMap(mounts, mount => mount.target.kind === 'controller' ? 'controller' : `accessory:${mount.target.id}`, 'plant.mounts');
  const carriedMass = new Map(bodies.map(body => [body.id, body.massKg ?? 0]));
  for (const mount of mounts) {
    const total = carriedMass.get(mount.bodyId) + mount.massKg;
    if (total > 25) invalid('plant.mounts', `total mass on body ${mount.bodyId} exceeds 25 kg`);
    carriedMass.set(mount.bodyId, total);
  }
  const joints = Array.from(array(entry.joints ?? [], 0, 23, 'plant.joints'), (joint, i) => jointSpec(joint, `plant.joints[${i}]`, bodyById));
  const jointById = uniqueMap(joints, joint => joint.id, 'plant.joints');
  const jointByChild = uniqueMap(joints, joint => joint.childId, 'plant.joints');
  for (const joint of joints) {
    const visited = new Set([joint.childId]);
    let next = joint.parentId;
    while (jointByChild.has(next)) {
      if (visited.has(next)) invalid('plant.joints', `cyclic joint chain through ${next}`);
      visited.add(next);
      next = jointByChild.get(next).parentId;
    }
  }
  const actuators = Array.from(array(entry.actuators ?? [], 0, 16, 'plant.actuators'), (actuator, i) => actuatorSpec(actuator, `plant.actuators[${i}]`, jointById));
  uniqueMap(actuators, actuator => actuator.id, 'plant.actuators');
  uniqueMap(actuators, actuator => actuator.jointId, 'plant.actuators');
  uniqueMap(actuators.flatMap(actuator => actuator.reversePwm ? [actuator.pwm, actuator.reversePwm] : [actuator.pwm]),
    pwmKey, 'plant.actuators');
  const sensors = Array.from(array(entry.sensors ?? [], 0, 16, 'plant.sensors'), (sensor, i) => sensorSpec(sensor, `plant.sensors[${i}]`, jointById));
  uniqueMap(sensors, sensor => sensor.instanceId, 'plant.sensors');
  const battery = batterySpec(entry.battery, 'plant.battery');
  for (const actuator of actuators) {
    if (battery.openCircuitVoltageCurve.at(-1)[1] > actuator.maxSupplyVoltageV) {
      invalid('plant.battery.openCircuitVoltageCurve', `supply exceeds the declared voltage range of ${actuator.id}`);
    }
  }
  return {
    type: PRODUCT_PLANT_TYPE,
    version: PRODUCT_PLANT_VERSION,
    name: text(entry.name, 100, 'plant.name'),
    stepSeconds: number(entry.stepSeconds ?? DEFAULT_PLANT_STEP_S, 0.001, 0.01, 'plant.stepSeconds'),
    gravityMps2: tuple(entry.gravityMps2 ?? [0, -9.81, 0], 3, -30, 30, 'plant.gravityMps2'),
    bodies, joints, actuators, sensors, mounts,
    battery,
  };
}

export const pwmKey = ({instanceId, channel}) => `${instanceId}:${channel}`;

export function normalizePlantPwm(samples) {
  const list = Array.from(array(samples, 0, 128, 'step.pwm'), (sample, i) => {
    const path = `step.pwm[${i}]`;
    if (!sample || typeof sample !== 'object' || Array.isArray(sample)) invalid(path, 'expected a PWM observation');
    const channel = number(sample.channel, 0, 15, `${path}.channel`);
    if (!Number.isInteger(channel)) invalid(`${path}.channel`, 'expected an integer PWM channel');
    return {
      instanceId: identifier(sample.instanceId, `${path}.instanceId`), channel,
      frequencyHz: number(sample.frequencyHz, 0, 10_000_000, `${path}.frequencyHz`),
      pulseWidthUs: number(sample.pulseWidthUs, 0, 1_000_000, `${path}.pulseWidthUs`),
      enabled: choice(sample.enabled, [true, false], `${path}.enabled`),
      ...(sample.duty === undefined ? {} : {duty: number(sample.duty, 0, 1, `${path}.duty`)}),
      ...(sample.servoVoltageV === undefined ? {} : {servoVoltageV: number(sample.servoVoltageV, 0, 12, `${path}.servoVoltageV`)}),
    };
  });
  return uniqueMap(list, pwmKey, 'step.pwm');
}

export function applyPlantEnvironment(value, current, joints, allowPwm = false) {
  const params = object(value, ['powerEnabled', 'externalJointTorqueNm', ...(allowPwm ? ['pwm'] : [])], 'environment');
  const powerEnabled = params.powerEnabled === undefined
    ? current.powerEnabled : choice(params.powerEnabled, [true, false], 'environment.powerEnabled');
  let externalJointTorqueNm = current.externalJointTorqueNm;
  if (params.externalJointTorqueNm !== undefined) {
    const allowed = [...joints.values()].filter(joint => joint.kind === 'revolute').map(joint => joint.id);
    const next = object(params.externalJointTorqueNm, allowed, 'environment.externalJointTorqueNm');
    externalJointTorqueNm = Object.fromEntries(Object.entries(next).map(([id, torque]) => [id, number(
      torque, -MAX_EXTERNAL_JOINT_TORQUE_NM, MAX_EXTERNAL_JOINT_TORQUE_NM, `environment.externalJointTorqueNm.${id}`,
    )]));
  }
  return {powerEnabled, externalJointTorqueNm};
}

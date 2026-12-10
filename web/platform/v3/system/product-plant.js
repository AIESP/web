import {
  add, clamp, dot, IDENTITY, inverseRotation, jointFrame, localTwist, multiplyRotation, rotate, rotation,
  rotationArray, scale, sub, vector, vectorArray, wrapAngle,
} from './product-plant-math.js';
import {applyPlantEnvironment, normalizePlantPwm, pwmKey, validateProductPlantSpec} from './product-plant-spec.js';

export {PRODUCT_PLANT_TYPE, PRODUCT_PLANT_VERSION, validateProductPlantSpec} from './product-plant-spec.js';

let rapierModule;
function loadRapier() {
  if (!rapierModule) {
    rapierModule = import('./vendor/rapier-3d-compat-0.21.0/rapier.mjs').then(async ({default: rapier}) => {
      await rapier.init();
      return rapier;
    }).catch(error => {
      rapierModule = null;
      throw error;
    });
  }
  return rapierModule;
}

function createCollider(rapier, shape) {
  let collider;
  switch (shape.shape) {
    case 'box': collider = rapier.ColliderDesc.cuboid(...scale(shape.sizeM, 0.5)); break;
    case 'sphere': collider = rapier.ColliderDesc.ball(shape.radiusM); break;
    case 'cylinder': collider = rapier.ColliderDesc.cylinder(shape.heightM / 2, shape.radiusM); break;
  }
  return collider.setTranslation(...shape.positionM).setRotation(rotation(shape.rotation))
    .setFriction(shape.friction).setRestitution(shape.restitution);
}

function createBody(rapier, world, spec) {
  const desc = (spec.kind === 'fixed' ? rapier.RigidBodyDesc.fixed() : rapier.RigidBodyDesc.dynamic())
    .setTranslation(...spec.positionM).setRotation(rotation(spec.rotation));
  if (spec.kind === 'dynamic') {
    desc.setCanSleep(false).setCcdEnabled(true)
      .enabledTranslations(...spec.translationAxes).enabledRotations(...spec.rotationAxes);
    if (spec.inertiaKgM2) {
      desc.setAdditionalMassProperties(spec.massKg, vector(spec.centerOfMassM), vector(spec.inertiaKgM2), rotation(IDENTITY));
    }
  }
  const collider = createCollider(rapier, spec.collision);
  if (spec.kind === 'fixed' || spec.inertiaKgM2) collider.setDensity(0);
  else collider.setMass(spec.massKg);
  const body = world.createRigidBody(desc);
  world.createCollider(collider, body);
  return body;
}

function attachPayload(rapier, world, bodies, mount) {
  if (!mount.collision) return;
  const collider = createCollider(rapier, {
    ...mount.collision,
    positionM: add(mount.positionM, rotate(mount.rotation, mount.collision.positionM)),
    rotation: multiplyRotation(mount.rotation, mount.collision.rotation),
  });
  if (mount.massKg > 0) collider.setMass(mount.massKg);
  else collider.setDensity(0);
  world.createCollider(collider, bodies.get(mount.bodyId));
}

function readMounts(mounts, states) {
  if (!mounts.length) return [];
  const bodies = new Map(states.map(body => [body.id, body]));
  return mounts.map(mount => {
    const {id, bodyId, target, collision, massKg} = mount;
    const body = bodies.get(bodyId);
    return {id, bodyId, target, collisionMode: collision ? 'collider' : 'visual', massKg,
      positionM: add(body.positionM, rotate(body.rotation, mount.positionM)),
      rotation: multiplyRotation(body.rotation, mount.rotation)};
  });
}

function createJoint(rapier, world, bodies, spec) {
  const parent = bodies.get(spec.parentId);
  const child = bodies.get(spec.childId);
  const parentAnchor = vector(spec.parentAnchorM);
  const childAnchor = vector(spec.childAnchorM);
  const parentRotation = rotationArray(parent.rotation());
  const childRotation = rotationArray(child.rotation());
  const restRotation = multiplyRotation(inverseRotation(parentRotation), childRotation);
  const parentToChild = inverseRotation(restRotation);
  if (spec.kind === 'fixed') {
    const desc = rapier.JointData.fixed(parentAnchor, rotation(IDENTITY), childAnchor, rotation(parentToChild));
    world.createImpulseJoint(desc, parent, child, true).setContactsEnabled(false);
  } else {
    const desc = rapier.JointData.revoluteWithAxes(parentAnchor, childAnchor,
      vector(spec.axis), vector(rotate(parentToChild, spec.axis)));
    const joint = world.createImpulseJoint(desc, parent, child, true);
    const frame = jointFrame(spec.axis);
    joint.setLocalFrame1(parentAnchor, rotation(frame));
    joint.setLocalFrame2(childAnchor, rotation(multiplyRotation(parentToChild, frame)));
    if (spec.limitsRad) joint.setLimits(...spec.limitsRad);
    joint.setContactsEnabled(false);
  }
  return {parent, child, restRotation};
}

function readBodies(bodies) {
  return Array.from(bodies, ([id, body]) => {
    const positionM = vectorArray(body.translation());
    const orientation = rotationArray(body.rotation());
    const linearVelocityMps = vectorArray(body.linvel());
    const angularVelocityRadS = vectorArray(body.angvel());
    if (![...positionM, ...orientation, ...linearVelocityMps, ...angularVelocityRadS].every(Number.isFinite) ||
        Math.hypot(...positionM) > 100 || Math.hypot(...linearVelocityMps) > 50 ||
        Math.hypot(...angularVelocityRadS) > 150) {
      throw new RangeError(`Body ${id} outside the product plant's position or velocity limits`);
    }
    return {id, positionM, rotation: orientation, linearVelocityMps, angularVelocityRadS};
  });
}

function readJoints(specs, joints, previous) {
  return specs.map((spec, i) => {
    const {id, kind, parentId, childId} = spec;
    if (kind === 'fixed') return {id, kind, parentId, childId, angleRad: null, speedRadS: null, wrappedAngleRad: null};
    const {parent, child, restRotation} = joints.get(id);
    const parentRotation = rotationArray(parent.rotation());
    const axis = rotate(parentRotation, spec.axis);
    const wrappedAngleRad = localTwist(parentRotation, rotationArray(child.rotation()), restRotation, spec.axis);
    const last = previous?.[i];
    const angleRad = last ? last.angleRad + wrapAngle(wrappedAngleRad - last.wrappedAngleRad) : wrappedAngleRad;
    const speedRadS = dot(sub(vectorArray(child.angvel()), vectorArray(parent.angvel())), axis);
    if (![angleRad, speedRadS].every(Number.isFinite)) throw new RangeError(`Invalid joint state for ${id}`);
    return {id, kind, parentId, childId, angleRad, speedRadS, wrappedAngleRad};
  });
}

function readDuty(sample, minHz, maxHz) {
  if (!sample) return 0;
  // A PCA9685 static high has duty 1 but no measurable period or pulse width.
  if (!sample.frequencyHz) return sample.duty === 1 && sample.servoVoltageV > 0 ? 1 : 0;
  if (!sample.enabled) return 0;
  if (sample.frequencyHz < minHz || sample.frequencyHz > maxHz) return null;
  return clamp(sample.duty ?? sample.frequencyHz * sample.pulseWidthUs / 1e6, 0, 1);
}

function readDcRequest(spec, speedRadS, forward, reverse) {
  const [minHz, maxHz] = spec.pwm.frequencyRangeHz;
  const forwardDuty = readDuty(forward, minHz, maxHz);
  const reverseDuty = readDuty(reverse, minHz, maxHz);
  let driverState = 'coast';
  let signedDuty = 0;
  if (forwardDuty === null || reverseDuty === null) {
    driverState = 'invalid-frequency';
  } else if (forwardDuty > 0 && reverseDuty > 0) {
    // The virtual driver coasts rather than modeling a short or regenerative braking.
    driverState = 'conflicting-direction';
  } else if (forwardDuty || reverseDuty) {
    driverState = forwardDuty ? 'forward' : 'reverse';
    signedDuty = spec.direction * (forwardDuty - reverseDuty);
  }
  return {spec, pwm: forward, reversePwm: reverse, speedRadS, signedDuty, driverState,
    valid: signedDuty !== 0, targetAngleRad: null, targetSpeedRadS: signedDuty * spec.noLoadSpeedRadS};
}

function readRequests(actuators, jointStates, pwm) {
  return actuators.map(spec => {
    const sample = pwm.get(pwmKey(spec.pwm)) ?? null;
    const {angleRad, speedRadS} = jointStates.get(spec.jointId);
    if (spec.kind === 'dual-pwm-dc') {
      return readDcRequest(spec, speedRadS, sample, pwm.get(pwmKey(spec.reversePwm)) ?? null);
    }
    const [minHz, maxHz] = spec.pwm.frequencyRangeHz;
    const [minUs, neutralUs, maxUs] = spec.pwm.pulseWidthsUs;
    const pulse = sample?.pulseWidthUs;
    const valid = sample?.enabled === true && sample.frequencyHz >= minHz && sample.frequencyHz <= maxHz &&
      pulse >= minUs && pulse <= maxUs;
    const entry = {spec, pwm: sample, valid, speedRadS, targetAngleRad: null, targetSpeedRadS: null, torque: 0};
    if (!valid) return entry;
    const pulseOffset = pulse - neutralUs;
    const scale = pulseOffset < 0 ? neutralUs - minUs : maxUs - neutralUs;
    const demand = spec.direction * pulseOffset / scale;
    if (spec.kind === 'pwm-position') {
      const [minAngle, neutralAngle, maxAngle] = spec.angleRangeRad;
      entry.targetAngleRad = neutralAngle + demand * (demand < 0 ? neutralAngle - minAngle : maxAngle - neutralAngle);
      entry.torque = spec.stiffnessNmPerRad * (entry.targetAngleRad - angleRad) - spec.dampingNmsPerRad * speedRadS;
    } else {
      entry.targetSpeedRadS = Math.abs(pulseOffset) <= spec.deadbandUs ? 0 : demand * spec.noLoadSpeedRadS;
      entry.torque = spec.speedGainNmsPerRad * (entry.targetSpeedRadS - speedRadS);
    }
    return entry;
  });
}

function driveAt(request, voltageV) {
  if (!request.valid || voltageV <= 0) return {appliedTorqueNm: 0, currentA: 0, powered: false};
  const {spec, torque, speedRadS, signedDuty} = request;
  const ratio = voltageV / spec.referenceVoltageV;
  const direction = Math.sign(signedDuty ?? torque);
  const duty = signedDuty === undefined ? 1 : Math.abs(signedDuty);
  const forwardSpeed = Math.max(0, direction * speedRadS);
  const maxTorqueNm = spec.stallTorqueNm * Math.max(0, duty * ratio - forwardSpeed / spec.noLoadSpeedRadS);
  const appliedTorqueNm = signedDuty === undefined ? clamp(torque, -maxTorqueNm, maxTorqueNm) : direction * maxTorqueNm;
  const currentA = spec.idleCurrentA * ratio + duty * (spec.stallCurrentA - spec.idleCurrentA) * Math.abs(appliedTorqueNm) / spec.stallTorqueNm;
  return {appliedTorqueNm, currentA, powered: true};
}

function openCircuitVoltage(curve, soc) {
  const index = curve.findIndex(([fraction]) => fraction >= soc);
  if (index <= 0) return curve[0][1];
  const [lo, vlo] = curve[index - 1];
  const [hi, vhi] = curve[index];
  return vlo + (vhi - vlo) * (soc - lo) / (hi - lo);
}

function powerAt(battery, soc, cutoff, environment, requests) {
  const openCircuitVoltageV = openCircuitVoltage(battery.openCircuitVoltageCurve, soc);
  const disconnected = reason => ({enabled: false, voltageV: 0, currentA: 0, openCircuitVoltageV, cutoff: reason});
  if (soc <= 0) return disconnected('depleted');
  if (cutoff || !environment.powerEnabled) return disconnected(cutoff);
  const load = voltageV => requests.reduce((a, request) => a + driveAt(request, voltageV).currentA,
    battery.idleLoadA * voltageV / battery.nominalVoltageV);
  let voltageV = openCircuitVoltageV;
  if (battery.internalResistanceOhm > 0) {
    // I(V) is continuous and monotone for frozen actuator requests. Solve the
    // drop with the same load model used to apply torque, not last-step current.
    let low = 0;
    let high = openCircuitVoltageV;
    for (let i = 0; i < 28; i++) {
      const mid = (low + high) / 2;
      if (mid + battery.internalResistanceOhm * load(mid) > openCircuitVoltageV) high = mid;
      else low = mid;
    }
    voltageV = (low + high) / 2;
  }
  if (voltageV + 1e-7 < battery.cutoffVoltageV) return disconnected('undervoltage');
  return {enabled: true, voltageV, openCircuitVoltageV, currentA: load(voltageV), cutoff: null};
}

function applyTorques(bodies, specs, joints, states, drives, external) {
  for (const body of bodies.values()) if (body.isDynamic()) body.resetTorques(false);
  for (const spec of specs) {
    if (spec.kind !== 'revolute') continue;
    const {parent, child} = joints.get(spec.id);
    const speed = states.get(spec.id).speedRadS;
    const friction = spec.frictionNm * clamp(speed / 0.2, -1, 1) + spec.dampingNmsPerRad * speed;
    const torqueNm = (drives.get(spec.id) ?? 0) + (Object.hasOwn(external, spec.id) ? external[spec.id] : 0) - friction;
    const axis = rotate(rotationArray(parent.rotation()), spec.axis);
    child.addTorque(vector(scale(axis, torqueNm)), true);
    if (parent.isDynamic()) parent.addTorque(vector(scale(axis, -torqueNm)), true);
  }
}

export async function createProductPlant(value) {
  const spec = validateProductPlantSpec(value);
  const rapier = await loadRapier();
  const world = new rapier.World(vector(spec.gravityMps2));
  const bodies = new Map();
  const joints = new Map();
  const jointSpecs = new Map(spec.joints.map(joint => [joint.id, joint]));
  try {
    world.timestep = spec.stepSeconds;
    world.numSolverIterations = 8;
    for (const body of spec.bodies) bodies.set(body.id, createBody(rapier, world, body));
    for (const mount of spec.mounts) attachPayload(rapier, world, bodies, mount);
    for (const joint of spec.joints) joints.set(joint.id, createJoint(rapier, world, bodies, joint));
  } catch (error) {
    world.free();
    throw error;
  }

  let disposed = false;
  let fault;
  let step = 0;
  let pwm = new Map();
  let environment = {powerEnabled: true, externalJointTorqueNm: {}};
  let remainingAh = spec.battery.capacityAh * spec.battery.initialSoc;
  let bodyStates;
  let jointStates;
  try {
    bodyStates = readBodies(bodies);
    jointStates = readJoints(spec.joints, joints);
  } catch (error) {
    world.free();
    throw error;
  }
  const jointsById = () => new Map(jointStates.map(joint => [joint.id, joint]));
  const requests = () => readRequests(spec.actuators, jointsById(), pwm);
  const supply = cutoff => powerAt(spec.battery, remainingAh / spec.battery.capacityAh, cutoff, environment, requests());
  let battery = supply(null);
  let drives = requests().map(request => driveReceipt(request, 0, 0));
  const engine = {name: 'Rapier', version: rapier.version()};

  function driveReceipt(request, voltageV, sampleStep, supplyFraction = 1) {
    const {spec, pwm, targetAngleRad, targetSpeedRadS} = request;
    const drive = driveAt(request, voltageV);
    return {id: spec.id, kind: spec.kind, jointId: spec.jointId, pwm, targetAngleRad, targetSpeedRadS,
      appliedTorqueNm: drive.appliedTorqueNm * supplyFraction, currentA: drive.currentA * supplyFraction,
      powered: drive.powered, sampleStep,
      ...(spec.kind === 'dual-pwm-dc' ? {reversePwm: request.reversePwm, signedDuty: request.signedDuty,
        driverState: request.driverState} : {}),
    };
  }

  function assertActive() {
    if (disposed) throw new Error('Product plant disposed');
    if (fault) throw fault;
  }

  function snapshot() {
    if (disposed) throw new Error('Product plant disposed');
    const byId = jointsById();
    return structuredClone({
      type: spec.type, version: spec.version, engine,
      step, stepSeconds: spec.stepSeconds, simTimeS: step * spec.stepSeconds,
      environment, bodies: bodyStates, joints: jointStates, mounts: readMounts(spec.mounts, bodyStates),
      actuators: drives.map(drive => {
        const {angleRad, speedRadS} = byId.get(drive.jointId);
        return {...drive, angleRad, speedRadS};
      }),
      sensors: spec.sensors.map(sensor => ({instanceId: sensor.instanceId, kind: sensor.kind, jointId: sensor.jointId,
        angleRad: sensor.direction * byId.get(sensor.jointId).angleRad + sensor.offsetRad, valid: !fault})),
      battery: {...battery, remainingAh, soc: remainingAh / spec.battery.capacityAh, capacityAh: spec.battery.capacityAh},
      fault: fault?.message ?? null,
    });
  }

  return {
    stepSeconds: spec.stepSeconds,
    snapshot,
    setEnvironment(input = {}) {
      assertActive();
      environment = applyPlantEnvironment(input, environment, jointSpecs);
      battery = supply(battery.cutoff);
      return snapshot();
    },
    step(input = {}) {
      assertActive();
      const nextEnvironment = applyPlantEnvironment(input, environment, jointSpecs, true);
      const nextPwm = input.pwm === undefined ? pwm : normalizePlantPwm(input.pwm);
      environment = nextEnvironment;
      pwm = nextPwm;
      const source = supply(battery.cutoff);
      const intervalAh = source.currentA * spec.stepSeconds / 3600;
      // If capacity runs out within an interval, apply only its remaining share of drive.
      const supplyFraction = intervalAh > remainingAh ? remainingAh / intervalAh : 1;
      const nextDrives = requests().map(request => driveReceipt(request, source.voltageV, step + 1, supplyFraction));
      try {
        applyTorques(bodies, spec.joints, joints, jointsById(),
          new Map(nextDrives.map(drive => [drive.jointId, drive.appliedTorqueNm])), environment.externalJointTorqueNm);
        world.step();
        const nextBodies = readBodies(bodies);
        const nextJoints = readJoints(spec.joints, joints, jointStates);
        bodyStates = nextBodies;
        jointStates = nextJoints;
      } catch (error) {
        fault = error instanceof Error ? error : new Error(String(error));
        throw fault;
      }
      remainingAh = Math.max(0, remainingAh - intervalAh);
      battery = remainingAh > 0 ? source : supply('depleted');
      step++;
      drives = nextDrives;
      return snapshot();
    },
    dispose() {
      if (!disposed) {
        disposed = true;
        world.free();
      }
    },
  };
}

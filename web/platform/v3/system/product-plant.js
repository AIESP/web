import {
  add, clamp, dot, IDENTITY, inverseRotation, jointFrame, localTwist, multiplyRotation, rotate, rotation,
  rotationArray, scale, sub, vector, vectorArray, wrapAngle,
} from './product-plant-math.js';
import {applyPlantEnvironment, normalizePlantDrive, normalizePlantPwm, pwmKey, validateProductPlantSpec} from './product-plant-spec.js';
import {createProductPowerNetwork, openCircuitVoltage} from './product-plant-power.js';
import {createPlaygroundPhysics} from '../playground/physics.js';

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
    if (spec.linearDamping) desc.setLinearDamping(spec.linearDamping);
    if (spec.angularDamping) desc.setAngularDamping(spec.angularDamping);
    if (spec.inertiaKgM2) {
      desc.setAdditionalMassProperties(spec.massKg, vector(spec.centerOfMassM), vector(spec.inertiaKgM2), rotation(IDENTITY));
    }
  }
  const collider = createCollider(rapier, spec.collision);
  if (spec.contactEnabled === false) collider.setCollisionGroups(0);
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
  let joint;
  if (spec.kind === 'fixed') {
    const desc = rapier.JointData.fixed(parentAnchor, rotation(IDENTITY), childAnchor, rotation(parentToChild));
    joint = world.createImpulseJoint(desc, parent, child, true);
  } else {
    const desc = rapier.JointData.revoluteWithAxes(parentAnchor, childAnchor,
      vector(spec.axis), vector(rotate(parentToChild, spec.axis)));
    joint = world.createImpulseJoint(desc, parent, child, true);
    const frame = jointFrame(spec.axis);
    joint.setLocalFrame1(parentAnchor, rotation(frame));
    joint.setLocalFrame2(childAnchor, rotation(multiplyRotation(parentToChild, frame)));
    if (spec.limitsRad) joint.setLimits(...spec.limitsRad);
  }
  joint.setContactsEnabled(false);
  return {parent, child, joint, restRotation};
}

const MAX_DISTANCE_M = 2000, MAX_SPEED_MPS = 50, MAX_SPIN_RAD_S = 150;
function readBodies(bodies) {
  return Array.from(bodies, ([id, body]) => {
    const positionM = vectorArray(body.translation());
    const orientation = rotationArray(body.rotation());
    const linearVelocityMps = vectorArray(body.linvel());
    const angularVelocityRadS = vectorArray(body.angvel());
    const distance = Math.hypot(...positionM), speed = Math.hypot(...linearVelocityMps);
    const spin = Math.hypot(...angularVelocityRadS);
    const finite = Number.isFinite(distance) && Number.isFinite(speed) && Number.isFinite(spin) && orientation.every(Number.isFinite);
    if (!finite || distance > MAX_DISTANCE_M || speed > MAX_SPEED_MPS || spin > MAX_SPIN_RAD_S) {
      const [quantity, value, limit] = !finite ? ['nonFinite', null, null] :
        distance > MAX_DISTANCE_M ? ['distanceM', distance, MAX_DISTANCE_M] :
        speed > MAX_SPEED_MPS ? ['speedMps', speed, MAX_SPEED_MPS] : ['spinRadS', spin, MAX_SPIN_RAD_S];
      const error = new RangeError(`Body ${id} outside the product plant's position or velocity limits`);
      error.motionFault = {bodyId:id, quantity, value, limit};
      throw error;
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

function readDuty(sample, minHz, maxHz, externalSupply) {
  if (!sample) return 0;
  // A PCA9685 static high has duty 1 but no measurable period or pulse width.
  if (!sample.frequencyHz) return sample.duty === 1 && (externalSupply || sample.servoVoltageV > 0) ? 1 : 0;
  if (!(externalSupply ? sample.signalEnabled ?? sample.enabled : sample.enabled)) return 0;
  if (sample.frequencyHz < minHz || sample.frequencyHz > maxHz) return null;
  return clamp(sample.duty ?? sample.frequencyHz * sample.pulseWidthUs / 1e6, 0, 1);
}

function readDcRequest(spec, speedRadS, forward, reverse) {
  const [minHz, maxHz] = spec.pwm.frequencyRangeHz;
  const forwardDuty = readDuty(forward, minHz, maxHz, !!spec.railId);
  const reverseDuty = readDuty(reverse, minHz, maxHz, !!spec.railId);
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

function readRequests(actuators, jointStates, pwm, busDrive) {
  return actuators.map(spec => {
    const {angleRad, speedRadS} = jointStates.get(spec.jointId);
    if (spec.kind === 'bus-velocity') {
      const drive = busDrive.get(spec.drive.instanceId) ?? null;
      const bound = spec.maxCommandSpeedRadS;
      const targetSpeedRadS = spec.direction * clamp(drive?.targetSpeedRadS ?? 0, -bound, bound);
      return {spec, pwm:null, drive, speedRadS, targetAngleRad:null, targetSpeedRadS,
        valid:drive?.enabled === true, torque:spec.speedGainNmsPerRad * (targetSpeedRadS - speedRadS)};
    }
    const sample = pwm.get(pwmKey(spec.pwm)) ?? null;
    if (spec.kind === 'dual-pwm-dc') {
      return readDcRequest(spec, speedRadS, sample, pwm.get(pwmKey(spec.reversePwm)) ?? null);
    }
    const [minHz, maxHz] = spec.pwm.frequencyRangeHz;
    const [minUs, neutralUs, maxUs] = spec.pwm.pulseWidthsUs;
    const pulse = sample?.pulseWidthUs;
    const signalEnabled = spec.railId ? sample?.signalEnabled ?? sample?.enabled : sample?.enabled;
    const valid = signalEnabled === true && sample.frequencyHz >= minHz && sample.frequencyHz <= maxHz &&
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
  const {spec, torque, speedRadS, signedDuty} = request;
  const appliedVoltageV = Math.min(voltageV, request.drive?.supplyVoltageV ?? voltageV);
  if (!request.valid || appliedVoltageV <= 0 || appliedVoltageV < (spec.minSupplyVoltageV ?? 0)) {
    return {appliedTorqueNm:0, currentA:0, torqueLimitNm:0, powered:false, voltageV:appliedVoltageV};
  }
  const ratio = appliedVoltageV / spec.referenceVoltageV;
  const direction = Math.sign(signedDuty ?? torque);
  const duty = signedDuty === undefined ? 1 : Math.abs(signedDuty);
  const forwardSpeed = Math.max(0, direction * speedRadS);
  const idleA = spec.idleCurrentA * ratio;
  const driveCurrentPerNm = duty * (spec.stallCurrentA - spec.idleCurrentA) / spec.stallTorqueNm;
  const currentLimitA = request.drive?.currentLimitA ?? Infinity;
  const torqueFromCurrent = driveCurrentPerNm > 0 ? Math.max(0, currentLimitA - idleA) / driveCurrentPerNm : Infinity;
  const maxTorqueNm = Math.min(torqueFromCurrent,
    spec.stallTorqueNm * Math.max(0, duty * ratio - forwardSpeed / spec.noLoadSpeedRadS));
  const appliedTorqueNm = signedDuty === undefined ? clamp(torque, -maxTorqueNm, maxTorqueNm) : direction * maxTorqueNm;
  const currentA = Math.min(currentLimitA,
    idleA + duty * (spec.stallCurrentA - spec.idleCurrentA) * Math.abs(appliedTorqueNm) / spec.stallTorqueNm);
  return {appliedTorqueNm, currentA, torqueLimitNm:maxTorqueNm, powered:true, voltageV:appliedVoltageV};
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

function applyTorques(bodies, specs, joints, states, drives, actuatorSpecs, external) {
  for (const body of bodies.values()) if (body.isDynamic()) body.resetTorques(false);
  for (const spec of specs) {
    if (spec.kind !== 'revolute') continue;
    const {parent, child, joint} = joints.get(spec.id);
    const speed = states.get(spec.id).speedRadS;
    const dryFrictionNm = spec.frictionModel === 'constraint' ? 0 : spec.frictionNm * clamp(speed / 0.2, -1, 1);
    const friction = dryFrictionNm + spec.dampingNmsPerRad * speed;
    const drive = drives.get(spec.id);
    if (drive?.controlModel === 'constraint') {
      const {stiffnessNmPerRad, dampingNmsPerRad} = actuatorSpecs.get(drive.id);
      joint.configureMotorPosition(drive.targetAngleRad ?? 0, stiffnessNmPerRad, dampingNmsPerRad);
      joint.setMotorMaxForce(drive.torqueLimitNm);
    }
    const torqueNm = (drive?.appliedTorqueNm ?? 0) + (Object.hasOwn(external, spec.id) ? external[spec.id] : 0) - friction;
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
    for (const jointSpec of spec.joints) {
      const entry = createJoint(rapier, world, bodies, jointSpec);
      if (jointSpec.frictionModel === 'constraint') {
        entry.joint.configureMotorModel(rapier.MotorModel.ForceBased);
        entry.joint.configureMotorVelocity(0, 2);
        entry.joint.setMotorMaxForce(jointSpec.frictionNm);
      }
      joints.set(jointSpec.id, entry);
    }
    for (const actuator of spec.actuators) {
      if (actuator.controlModel === 'constraint') {
        joints.get(actuator.jointId).joint.configureMotorModel(rapier.MotorModel.ForceBased);
      }
    }
  } catch (error) {
    world.free();
    throw error;
  }

  let disposed = false;
  let playground = null;
  let fault;
  let step = 0;
  let pwm = new Map();
  let busDrive = new Map();
  const network = spec.powerNetwork ? createProductPowerNetwork(spec.powerNetwork, driveAt) : null;
  const actuatorSpecs = new Map(spec.actuators.map(actuator => [actuator.id, actuator]));
  let environment = {powerEnabled:true, externalJointTorqueNm:{}, ...(network ? {packEnabled:{}, railEnabled:{}} : {})};
  let remainingAh = spec.battery ? spec.battery.capacityAh * spec.battery.initialSoc : 0;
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
  const initialJoints = jointsById();
  const measurementWindows = new Map(spec.actuators.filter(actuator => actuator.drive?.feedbackWindowS)
    .map(actuator => [actuator.jointId,{
      samples:[{step:0,angleRad:initialJoints.get(actuator.jointId).angleRad}],
      limit:Math.ceil(actuator.drive.feedbackWindowS / spec.stepSeconds) + 1,
    }]));
  const requests = () => readRequests(spec.actuators, jointsById(), pwm, busDrive);
  const supply = (cutoff, commands = requests()) => network ? network.sample(environment, commands) : {
    battery:powerAt(spec.battery, remainingAh / spec.battery.capacityAh, cutoff, environment, commands),
  };
  const voltageFor = (provision, request) => request.railId
    ? provision.power.rails.find(rail => rail.id === request.railId).voltageV : provision.battery.voltageV;
  let provision = supply(null);
  let drives = requests().map(request => driveReceipt(request, 0, 0));
  const engine = {name: 'Rapier', version: rapier.version()};

  function driveReceipt(request, voltageV, sampleStep, supplyFraction = 1) {
    const {spec, pwm, targetAngleRad, targetSpeedRadS} = request;
    const drive = driveAt(request, voltageV);
    const constraint = spec.controlModel === 'constraint';
    return {id: spec.id, kind: spec.kind, jointId: spec.jointId, pwm, targetAngleRad, targetSpeedRadS,
      appliedTorqueNm: constraint ? null : drive.appliedTorqueNm * supplyFraction,
      currentA: drive.currentA * supplyFraction,
      powered: drive.powered, sampleStep,
      ...(constraint ? {controlModel:spec.controlModel, estimatedTorqueNm:drive.appliedTorqueNm * supplyFraction,
        torqueLimitNm:drive.torqueLimitNm * supplyFraction} : {}),
      ...(spec.railId ? {railId:spec.railId, voltageV:drive.voltageV} : {}),
      ...(spec.drive ? {drive:spec.drive, command:request.drive} : {}),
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
    const actuators = drives.map(drive => {
      const {angleRad, speedRadS} = byId.get(drive.jointId);
      return {...drive, angleRad, speedRadS};
    });
    const driveFeedback = actuators.filter(actuator => actuator.drive).map(actuator => {
      const model = actuatorSpecs.get(actuator.id);
      const voltageV = voltageFor(provision, model);
      const powered = voltageV > 0 && actuator.powered;
      const first = measurementWindows.get(actuator.jointId)?.samples[0];
      const speedRadS = first && step > first.step
        ? (actuator.angleRad - first.angleRad) / ((step - first.step) * spec.stepSeconds) : actuator.speedRadS;
      return {instanceId:model.drive.instanceId, angleRad:actuator.angleRad * model.direction,
        speedRadS:speedRadS * model.direction, currentA:powered ? actuator.currentA : 0, voltageV, powered};
    });
    return structuredClone({
      type: spec.type, version: spec.version, engine,
      step, stepSeconds: spec.stepSeconds, simTimeS: step * spec.stepSeconds,
      environment, bodies: bodyStates, joints: jointStates, mounts: readMounts(spec.mounts, bodyStates),
      actuators,
      sensors: spec.sensors.map(sensor => ({instanceId: sensor.instanceId, kind: sensor.kind, jointId: sensor.jointId,
        angleRad: sensor.direction * byId.get(sensor.jointId).angleRad + sensor.offsetRad, valid: !fault})),
      battery:network ? provision.battery : {...provision.battery, remainingAh,
        soc:remainingAh / spec.battery.capacityAh, capacityAh:spec.battery.capacityAh},
      ...(driveFeedback.length ? {driveFeedback} : {}),
      ...(network ? {power:provision.power} : {}),
      ...(playground ? {playground:playground.snapshot()} : {}),
      fault: fault?.message ?? null,
    });
  }

  return {
    stepSeconds: spec.stepSeconds,
    snapshot,
    setPlayground(config,options) {
      assertActive();
      if (!playground && !config) return snapshot();
      playground ??= createPlaygroundPhysics(rapier,world,bodies,spec);
      const placement=playground.configure(config,step*spec.stepSeconds,options);
      if (!config) playground=null;
      bodyStates=readBodies(bodies);
      jointStates=readJoints(spec.joints,joints,jointStates);
      if (placement?.repositioned) {
        // A teleport clears velocities. Never include the previous run in
        // a wheel's encoder window, even at the same simulation tick.
        for (const joint of jointStates) {
          const window=measurementWindows.get(joint.id);
          if (window) window.samples=[{step,angleRad:joint.angleRad}];
        }
      }
      return snapshot();
    },
    setEnvironment(input = {}) {
      assertActive();
      environment = applyPlantEnvironment(input, environment, jointSpecs, false, spec.powerNetwork);
      provision = supply(provision.battery.cutoff);
      return snapshot();
    },
    step(input = {}) {
      assertActive();
      const nextEnvironment = applyPlantEnvironment(input, environment, jointSpecs, true, spec.powerNetwork);
      const nextPwm = input.pwm === undefined ? pwm : normalizePlantPwm(input.pwm);
      const nextBus = input.drive === undefined ? busDrive : normalizePlantDrive(input.drive);
      environment = nextEnvironment;
      pwm = nextPwm;
      busDrive = nextBus;
      const commands = requests();
      const source = supply(provision.battery.cutoff, commands);
      const intervalAh = source.battery.currentA * spec.stepSeconds / 3600;
      // If capacity runs out within an interval, apply only its remaining share of drive.
      const supplyFraction = network ? network.supplyFraction(source, spec.stepSeconds)
        : intervalAh > remainingAh ? remainingAh / intervalAh : 1;
      const nextDrives = commands.map(request => driveReceipt(request, voltageFor(source, request.spec), step + 1, supplyFraction));
      try {
        applyTorques(bodies, spec.joints, joints, jointsById(),
          new Map(nextDrives.map(drive => [drive.jointId, drive])), actuatorSpecs, environment.externalJointTorqueNm);
        playground?.step((step+1)*spec.stepSeconds);
        world.step();
        const nextBodies = readBodies(bodies);
        const nextJoints = readJoints(spec.joints, joints, jointStates);
        bodyStates = nextBodies;
        jointStates = nextJoints;
      } catch (error) {
        fault = error instanceof Error ? error : new Error(String(error));
        throw fault;
      }
      if (network) {
        provision = network.discharge(source, spec.stepSeconds, supplyFraction);
        if (supplyFraction < 1) provision = supply(provision.battery.cutoff);
      } else {
        remainingAh = Math.max(0, remainingAh - intervalAh);
        provision = remainingAh > 0 ? source : supply('depleted');
      }
      step++;
      drives = nextDrives;
      for (const joint of jointStates) {
        const window = measurementWindows.get(joint.id);
        if (!window) continue;
        window.samples.push({step,angleRad:joint.angleRad});
        if (window.samples.length > window.limit) window.samples.shift();
      }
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

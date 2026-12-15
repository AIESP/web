import {PRODUCT_PLANT_TYPE, PRODUCT_PLANT_VERSION, validateProductPlantSpec} from './product-plant-spec.js';

function originalBench() {
  const ground = {shape: 'box', sizeM: [6, 0.08, 2], friction: 1};
  // Place the arm and wheel just outside their supports. The physics engine
  // ignores parent-child contacts at a hinge, so clearance must be explicit.
  const stand = {shape: 'box', sizeM: [0.12, 0.15, 0.12]};
  const lever = {shape: 'box', sizeM: [0.13, 0.025, 0.035], positionM: [0.05, 0, 0]};
  const sled = {shape: 'box', sizeM: [0.115, 0.032, 0.047]};
  const tire = {shape: 'cylinder', heightM: 0.032, radiusM: 0.035,
    rotation: [Math.SQRT1_2, 0, 0, Math.SQRT1_2]};
  const pwm = channel => ({instanceId: 'pwm', channel, frequencyRangeHz: [45, 60], pulseWidthsUs: [950, 1500, 2050]});
  return {
    type: PRODUCT_PLANT_TYPE, version: PRODUCT_PLANT_VERSION,
    name: 'Joint and wheel test bench',
    stepSeconds: 0.005,
    bodies: [
      {id: 'ground', kind: 'fixed', positionM: [0, -0.04, 0], collision: ground,
        appearance: {shape: 'box', sizeM: ground.sizeM, color: '#d7e2df'}},
      {id: 'stand', kind: 'fixed', positionM: [0.22, 0.075, -0.26], collision: stand,
        appearance: {...stand, color: '#314940'}},
      {id: 'lever', kind: 'dynamic', positionM: [0.22, 0.13, -0.18], massKg: 0.065, collision: lever,
        appearance: {...lever, color: '#16855b'}},
      // A guided sled isolates wheel traction from steering and toppling.
      {id: 'sled', kind: 'dynamic', positionM: [-0.2, 0.046, -0.041], massKg: 0.17, collision: sled,
        translationAxes: [true, true, false], rotationAxes: [false, false, false],
        appearance: {...sled, color: '#40a183'}},
      {id: 'wheel', kind: 'dynamic', positionM: [-0.2, 0.035, 0], massKg: 0.06,
        collision: {...tire, friction: 1}, appearance: {...tire, color: '#263631'}},
    ],
    joints: [
      {id: 'tilt', kind: 'revolute', parentId: 'stand', childId: 'lever', parentAnchorM: [0, 0.055, 0.08],
        axis: [0, 0, 1], limitsRad: [-1.4, 1.4], dampingNmsPerRad: 0.002, frictionNm: 0.001},
      {id: 'axle', kind: 'revolute', parentId: 'sled', childId: 'wheel', parentAnchorM: [0, -0.011, 0.041],
        axis: [0, 0, 1], dampingNmsPerRad: 0.0004, frictionNm: 0.0006},
    ],
    actuators: [
      {id: 'tilt-servo', kind: 'pwm-position', jointId: 'tilt', pwm: pwm(0),
        referenceVoltageV: 5, stallTorqueNm: 0.13, noLoadSpeedRadS: 9,
        idleCurrentA: 0.035, stallCurrentA: 0.65,
        angleRangeRad: [-1.2, 0, 1.2], stiffnessNmPerRad: 0.18, dampingNmsPerRad: 0.012},
      {id: 'wheel-drive', kind: 'pwm-continuous', jointId: 'axle', pwm: pwm(1),
        referenceVoltageV: 5, stallTorqueNm: 0.04, noLoadSpeedRadS: 25,
        idleCurrentA: 0.03, stallCurrentA: 0.46, speedGainNmsPerRad: 0.005, deadbandUs: 20},
    ],
    sensors: [{instanceId: 'angle', kind: 'angle', jointId: 'tilt'}],
    battery: {
      capacityAh: 0.65, nominalVoltageV: 5, internalResistanceOhm: 0.33, cutoffVoltageV: 3.6,
      openCircuitVoltageCurve: [[0, 3.6], [0.4, 4.6], [1, 5.2]], idleLoadA: 0.07,
      source: {kind: 'estimate', note: 'Illustrative single supply. No cell or pack calibration.'},
    },
  };
}

// An opt-in upgrade is safe only for the original, unmodified mechanism.
// Compare validated documents to tolerate field order and explicit defaults.
export function isOriginalWheelBench(plant) {
  if (plant?.bodies?.length !== 5) return false;
  try {
    return JSON.stringify(validateProductPlantSpec(plant)) === JSON.stringify(validateProductPlantSpec(originalBench()));
  } catch { return false; }
}

export function createProductPlantExampleSpec({wheelTrack = true} = {}) {
  const plant = originalBench();
  if (!wheelTrack) return plant;
  const track = plant.bodies.find(body => body.id === 'ground');
  const tire = plant.bodies.find(body => body.id === 'wheel');
  // Rapier averages contact friction. Preserve the original traction (1)
  // on the main track, but let the wheel spin freely against each end stop.
  track.collision.friction = 1.85;
  tire.collision.friction = 0.15;
  track.collision.sizeM = track.appearance.sizeM = [5.4, 0.08, 2];
  function box(id, positionM, sizeM, friction, color) {
    plant.bodies.push({id, kind:'fixed', positionM, collision:{shape:'box', sizeM, friction},
      appearance:{shape:'box', sizeM, color}});
  }
  for (const [side, sign] of [['left', -1], ['right', 1]]) {
    box('pad-' + side, [sign * 2.85, -0.04, 0], [0.3, 0.08, 2], 0.1, '#92b7b6');
    // Contact the guided sled, clear of the tire and axle.
    box('stop-' + side, [sign * 2.95, 0.04, -0.041], [0.04, 0.08, 0.046], 0, '#f3a823');
  }
  return plant;
}

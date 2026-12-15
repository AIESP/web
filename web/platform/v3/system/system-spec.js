import {listActuatorPresets, instantiateActuatorPreset} from './actuator-presets.js';
import {benchBus, validateElectronics} from './electronics.js';
import {validateProductPlantSpec} from './product-plant-spec.js';
import {createProductPlantExampleSpec} from './product-plant-example.js';

export function validateSystemSpec(spec, board, {productId, accessoryIds = []} = {}) {
  if (!spec || spec.type !== 'aiesp-system' || spec.version !== 1 ||
      Object.keys(spec).some(key => !['type','version','electronics','plant'].includes(key))) {
    throw new TypeError('Use a version 1 AIESP system description.');
  }
  const electronics = validateElectronics(spec.electronics);
  if (electronics.board !== board) throw new TypeError('The electronic routes do not match the selected controller.');
  const plant = spec.plant == null ? null : validateProductPlantSpec(spec.plant);
  if (plant) {
    const instances = new Map(electronics.devices.map(device => [device.instanceId, device.kind]));
    if (!plant.powerNetwork && plant.actuators.some(actuator => actuator.pwm) &&
        plant.battery.openCircuitVoltageCurve.at(-1)[1] > 12) {
      throw new TypeError('The PCA9685 actuator supply route is limited to 12 V.');
    }
    const rollers = new Set(electronics.rs485?.map(({instanceId}) => instanceId));
    for (const actuator of plant.actuators) {
      if (actuator.kind === 'bus-velocity') {
        if (!rollers.has(actuator.drive.instanceId)) {
          throw new TypeError(`Actuator ${actuator.id} requires a configured Roller485-Lite instance.`);
        }
      } else if (instances.get(actuator.pwm.instanceId) !== 'pca9685') {
        throw new TypeError(`Actuator ${actuator.id} requires a configured PCA9685 instance.`);
      }
    }
    for (const sensor of plant.sensors) {
      if (instances.get(sensor.instanceId) !== 'as5600') {
        throw new TypeError(`Sensor ${sensor.instanceId} requires a distinct AS5600 instance.`);
      }
    }
    const configuredAccessories = new Set(accessoryIds);
    for (const mount of plant.mounts) {
      const {kind, id} = mount.target;
      if (kind === 'controller' && id !== productId) {
        throw new TypeError(`Mount ${mount.id} refers to controller ${id}. Select that controller or update the mount target.`);
      }
      if (kind === 'accessory' && !instances.has(id) && !rollers.has(id) && !configuredAccessories.has(id)) {
        throw new TypeError(`Mount ${mount.id} needs configured accessory instance ${id}.`);
      }
    }
  }
  return {type:'aiesp-system', version:1, electronics, plant};
}

function singleDriveBench(plant, preset) {
  const position = preset.kind === 'pwm-position';
  const joint = plant.joints.find(item => item.id === (position ? 'tilt' : 'axle'));
  const voltage = preset.physical.referenceVoltageV;
  plant.name = position ? 'Servo arm' : 'Driven wheel';
  plant.joints = [joint];
  plant.bodies = plant.bodies.filter(({id,kind}) => [joint.parentId,joint.childId].includes(id) ||
    (position ? id === 'ground' : kind === 'fixed' && id !== 'stand'));
  plant.sensors[0].jointId = joint.id;
  plant.actuators = [instantiateActuatorPreset(preset.id, {
    id:'drive-' + joint.id, jointId:joint.id, pwmInstanceId:'pwm', channel:0,
    reverseChannel:preset.kind === 'dual-pwm-dc' ? 1 : undefined, limitsRad:joint.limitsRad,
  })];
  // Example supply only. Keep the curve within the selected motor and PCA limits.
  const cutoff = voltage * 0.72;
  Object.assign(plant.battery, {
    nominalVoltageV:voltage, cutoffVoltageV:cutoff,
    openCircuitVoltageCurve:[[0,cutoff],[0.4,voltage*0.92],[1,voltage]],
  });
}

export function createBenchSystemSpec({mechanics = true, board = 'stopwatch', actuatorPreset} = {}) {
  const route = benchBus(board);
  if (!route) throw new TypeError('Select a StopWatch or Core2 v1.1 controller for the bench.');
  if (actuatorPreset !== undefined && !mechanics) throw new TypeError('An actuator requires mechanics.');
  const preset = actuatorPreset === undefined ? null : listActuatorPresets().find(item => item.id === actuatorPreset);
  if (preset === undefined) throw new TypeError('Unknown actuator preset.');
  const plant = mechanics ? createProductPlantExampleSpec({wheelTrack:preset?.kind !== 'pwm-position'}) : null;
  if (preset) singleDriveBench(plant, preset);
  return {
    type:'aiesp-system',
    version:1,
    electronics:{
      version:1,
      board,
      port:route.port,
      devices:[
        {instanceId:'pwm',kind:'pca9685',address:route.pwmAddress,connected:true,logicVoltageV:3.3,servoVoltageV:plant?.battery.nominalVoltageV ?? 5,outputEnabled:true},
        {instanceId:'angle',kind:'as5600',address:0x36,connected:true,logicVoltageV:3.3},
      ],
    },
    plant,
  };
}

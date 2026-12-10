import {validateElectronics} from './electronics.js';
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

export function createBenchSystemSpec({mechanics = true} = {}) {
  return {
    type:'aiesp-system',
    version:1,
    electronics:{
      version:1,
      board:'stopwatch',
      port:'grove',
      devices:[
        {instanceId:'pwm',kind:'pca9685',address:0x40,connected:true,logicVoltageV:3.3,servoVoltageV:5,outputEnabled:true},
        {instanceId:'angle',kind:'as5600',address:0x36,connected:true,logicVoltageV:3.3},
      ],
    },
    plant:mechanics ? createProductPlantExampleSpec() : null,
  };
}

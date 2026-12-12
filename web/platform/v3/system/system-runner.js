import {createElectronics} from './electronics.js';
import {createProductPlant} from './product-plant.js';
import {validateSystemSpec} from './system-spec.js';
import {guestClock} from '../../../wasm/guest-clock.mjs';

export async function createSystemRunner({wasm, emu, clockHz, board, spec, mountContext, isCurrent, publish}) {
  const config = validateSystemSpec(spec, board, mountContext);
  const plant = config.plant ? await createProductPlant(config.plant) : null;
  let electronics;
  try {
    if (!isCurrent()) throw new Error('The emulator was replaced during system setup.');
    electronics = createElectronics({wasm, emu, config:config.electronics});
  } catch (error) {
    plant?.dispose();
    throw error;
  }
  const actuators = config.plant?.actuators || [];
  const batteryDrivers = new Set(config.plant?.powerNetwork ? [] :
    actuators.flatMap(({pwm}) => pwm ? [pwm.instanceId] : []));
  const rollerRailDrivers = new Set(config.plant?.powerNetwork ?
    actuators.flatMap(({drive}) => drive ? [drive.instanceId] : []) : []);
  const hasDrive = !!config.electronics.rs485?.length;
  const cycle = () => wasm.esp32sim_cycles(emu);
  const stepCycles = plant ? Math.max(1, Math.round(plant.stepSeconds * clockHz)) : null;
  const publishCycles = Math.max(1, Math.round(clockHz / 20));
  let nextBoundary = plant ? cycle() + stepCycles : Infinity;
  let nextPublication = cycle();
  let peakLagCycles = 0;
  let couplingSteps = 0;
  let plantState = plant?.snapshot() ?? null;
  let pwm = electronics.readPwm();
  let drive = electronics.readDrive();

  function writeFeedback() {
    if (!plantState) return;
    for (const device of batteryDrivers) {
      electronics.setDeviceState(device, {servoVoltageV:plantState.battery.voltageV});
    }
    for (const sensor of plantState.sensors) {
      electronics.writeAngle(sensor.instanceId, sensor.angleRad, sensor.valid);
    }
    for (const feedback of plantState.driveFeedback || []) {
      if (rollerRailDrivers.has(feedback.instanceId)) {
        electronics.setDeviceState(feedback.instanceId, {supplyVoltageV:feedback.voltageV});
      }
      electronics.writeDriveFeedback(feedback);
    }
  }

  function observe() {
    return {
      ...guestClock(cycle(), clockHz),
      devices:electronics.observeDevices(),
      pwm:electronics.readPwm(),
      ...(hasDrive ? {drive:electronics.readDrive()} : {}),
      plant:plantState,
      coupling:{steps:couplingSteps, periodCycles:stepCycles, peakLagCycles},
    };
  }

  function publishLatest() {
    nextPublication = cycle() + publishCycles;
    publish(observe());
  }

  function run(_emu, cycles, unixMs) {
    if (!plant) {
      const result = wasm.esp32sim_run(emu, cycles, unixMs);
      if (cycle() >= nextPublication) publishLatest();
      return result;
    }
    const initialCycle = cycle();
    const target = initialCycle + cycles;
    let current = initialCycle;
    while (current < target) {
      const slice = Math.min(nextBoundary, target) - current;
      const stopCode = wasm.esp32sim_run(emu, slice, unixMs + (current - initialCycle) / clockHz * 1000);
      const position = cycle();
      if (stopCode) return stopCode;
      if (position <= current) throw new Error('The guest clock made no progress at a system boundary.');
      current = position;
      if (current >= nextBoundary) {
        const lag = current - nextBoundary;
        if (lag >= stepCycles) throw new Error('The guest execution crossed more than one physics boundary.');
        peakLagCycles = Math.max(peakLagCycles, lag);
        plantState = plant.step(hasDrive ? {pwm,drive} : {pwm});
        couplingSteps++;
        writeFeedback();
        pwm = electronics.readPwm();
        drive = electronics.readDrive();
        nextBoundary += stepCycles;
      }
    }
    if (cycle() >= nextPublication) publishLatest();
    return 0;
  }

  try {
    writeFeedback();
    pwm = electronics.readPwm();
    drive = electronics.readDrive();
  } catch (error) {
    plant?.dispose();
    electronics.dispose();
    throw error;
  }
  return {
    run,
    observe,
    publish:publishLatest,
    setPlayground(config,options) {
      if (!plant) throw new Error('There is no product physics plant in this controller.');
      plantState=plant.setPlayground(config,options);
      if(options?.reposition)writeFeedback();
      publishLatest();
      return observe();
    },
    setEnvironment(patch) {
      if (!plant) throw new Error('Enable product physics before applying load or battery changes.');
      plantState = plant.setEnvironment(patch);
      writeFeedback();
      pwm = electronics.readPwm();
      drive = electronics.readDrive();
      publishLatest();
      return observe();
    },
    setDeviceState(instanceId, patch) {
      if (batteryDrivers.has(instanceId) && Object.hasOwn(patch, 'servoVoltageV')) {
        throw new Error('The battery supplies this V+ rail. Change the battery environment to control it.');
      }
      if (rollerRailDrivers.has(instanceId) && Object.hasOwn(patch, 'supplyVoltageV')) {
        throw new Error('This motor uses a dedicated power rail. Change that rail through the power environment.');
      }
      electronics.setDeviceState(instanceId, patch);
      pwm = electronics.readPwm();
      drive = electronics.readDrive();
      publishLatest();
      return observe();
    },
    dispose() {
      plant?.dispose();
      electronics.dispose();
    },
  };
}

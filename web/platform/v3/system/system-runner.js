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
  const batteryDrivers = new Set(config.plant?.actuators.map(device => device.pwm.instanceId));
  const cycle = () => wasm.esp32sim_cycles(emu);
  const stepCycles = plant ? Math.max(1, Math.round(plant.stepSeconds * clockHz)) : null;
  const publishCycles = Math.max(1, Math.round(clockHz / 20));
  let nextBoundary = plant ? cycle() + stepCycles : Infinity;
  let nextPublication = cycle();
  let peakLagCycles = 0;
  let couplingSteps = 0;
  let plantState = plant?.snapshot() ?? null;
  let pwm = electronics.readPwm();

  function writeFeedback() {
    if (!plantState) return;
    for (const device of batteryDrivers) {
      electronics.setDeviceState(device, {servoVoltageV:plantState.battery.voltageV});
    }
    for (const sensor of plantState.sensors) {
      electronics.writeAngle(sensor.instanceId, sensor.angleRad, sensor.valid);
    }
  }

  function observe() {
    return {
      ...guestClock(cycle(), clockHz),
      devices:electronics.observeDevices(),
      pwm:electronics.readPwm(),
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
        plantState = plant.step({pwm});
        couplingSteps++;
        writeFeedback();
        pwm = electronics.readPwm();
        nextBoundary += stepCycles;
      }
    }
    if (cycle() >= nextPublication) publishLatest();
    return 0;
  }

  try {
    writeFeedback();
    pwm = electronics.readPwm();
  } catch (error) {
    plant?.dispose();
    electronics.dispose();
    throw error;
  }
  return {
    run,
    observe,
    publish:publishLatest,
    setEnvironment(patch) {
      if (!plant) throw new Error('Enable product physics before applying load or battery changes.');
      plantState = plant.setEnvironment(patch);
      writeFeedback();
      pwm = electronics.readPwm();
      publishLatest();
      return observe();
    },
    setDeviceState(instanceId, patch) {
      if (batteryDrivers.has(instanceId) && Object.hasOwn(patch, 'servoVoltageV')) {
        throw new Error('The battery supplies this V+ rail. Change the battery environment to control it.');
      }
      electronics.setDeviceState(instanceId, patch);
      pwm = electronics.readPwm();
      publishLatest();
      return observe();
    },
    dispose() {
      plant?.dispose();
      electronics.dispose();
    },
  };
}

// Optional digital board extension. Device registers and route checks are in WASM.
export const ELECTRONICS_VERSION = 1;
export const ELECTRONICS_MAX_DEVICES = 8;
export const ELECTRONICS_PINS = Object.freeze({ sda: 10, scl: 11 });
const AS5600_ADDRESS = 0x36;
const RESERVED_ADDRESSES = new Set([0x44, 0x70, 0x76]);
const PWM_CHANNELS = 16;
const PWM_BYTES = PWM_CHANNELS * 3 * 8;
const RECORD_BYTES = 8;
const DEVICE_ID = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;

function record(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)
      || Object.keys(value).some(key => !keys.includes(key))) {
    throw new TypeError(`Invalid ${label} fields`);
  }
  return value;
}

function volts(value, max, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) {
    throw new RangeError(`${label} must be between 0 and ${max} V`);
  }
  return Math.round(value * 1000) / 1000;
}

function boolean(value, label) {
  if (typeof value !== 'boolean') throw new TypeError(`${label} must be boolean`);
  return value;
}

function normalizeDevice(device) {
  record(device, ['instanceId', 'kind', 'address', 'connected', 'logicVoltageV', 'servoVoltageV', 'outputEnabled'], 'electronics device');
  const { instanceId, kind } = device;
  if (typeof instanceId !== 'string' || !DEVICE_ID.test(instanceId)) throw new TypeError('Invalid electronics instance ID');
  if (kind !== 'pca9685' && kind !== 'as5600') throw new TypeError('Unsupported electronics device');
  const isPwm = kind === 'pca9685';
  const {
    address = isPwm ? 0x40 : AS5600_ADDRESS,
    connected = true, logicVoltageV = 3.3, servoVoltageV = 5, outputEnabled = true,
  } = device;
  if (!Number.isInteger(address) || (isPwm
    ? address < 0x40 || address > 0x77 || RESERVED_ADDRESSES.has(address)
    : address !== AS5600_ADDRESS)) {
    throw new RangeError('Invalid or occupied I²C address on this route');
  }
  const value = {
    instanceId, kind, address,
    connected: boolean(connected, 'connected'),
    logicVoltageV: volts(logicVoltageV, 5.5, 'Logic supply'),
  };
  if (isPwm) {
    value.servoVoltageV = volts(servoVoltageV, 12, 'Servo supply');
    value.outputEnabled = boolean(outputEnabled, 'outputEnabled');
  } else if ('servoVoltageV' in device || 'outputEnabled' in device) {
    throw new TypeError('Only a PWM driver has a servo supply and output enable');
  }
  return value;
}

/** Validate topology and return a separate normalized versioned object. */
export function validateElectronics(config) {
  record(config, ['version', 'board', 'port', 'devices'], 'electronics configuration');
  if (config.version !== ELECTRONICS_VERSION || config.board !== 'stopwatch' || config.port !== 'grove') {
    throw new TypeError('Electronics v1 requires StopWatch Grove (SDA 10, SCL 11)');
  }
  if (!Array.isArray(config.devices) || !config.devices.length || config.devices.length > ELECTRONICS_MAX_DEVICES) {
    throw new RangeError('Electronics configuration must have 1–8 devices');
  }
  const devices = Array.from(config.devices, normalizeDevice);
  if (new Set(devices.map(item => item.instanceId)).size !== devices.length) throw new TypeError('Duplicate electronics instance ID');
  if (new Set(devices.map(item => item.address)).size !== devices.length) throw new TypeError('Duplicate I²C address');
  return { version: ELECTRONICS_VERSION, board: 'stopwatch', port: 'grove', devices };
}

function powerArgs(device) {
  return [
    (device.connected ? 1 : 0) | (device.outputEnabled ? 2 : 0),
    Math.round(device.logicVoltageV * 1000),
    Math.round((device.servoVoltageV ?? 0) * 1000),
  ];
}

function encode(devices) {
  const bytes = new Uint8Array(devices.length * RECORD_BYTES);
  const view = new DataView(bytes.buffer);
  for (const [slot, device] of devices.entries()) {
    const at = slot * RECORD_BYTES;
    const [flags, logicMv, servoMv] = powerArgs(device);
    view.setUint8(at, device.kind === 'pca9685' ? 1 : 2);
    view.setUint8(at + 1, device.address);
    view.setUint8(at + 2, flags);
    view.setUint16(at + 4, logicMv, true);
    view.setUint16(at + 6, servoMv, true);
  }
  return bytes;
}

/** Configure before boot. Dispose the scratch buffer before deleting the MCU. */
export function createElectronics({ wasm, emu, config }) {
  const { devices } = validateElectronics(config);
  const slots = new Map(devices.map(({ instanceId }, slot) => [instanceId, slot]));
  const functions = ['esp32sim_alloc', 'esp32sim_free', 'esp32sim_v3_i2c_configure', 'esp32sim_v3_i2c_state',
    'esp32sim_v3_pwm_read', 'esp32sim_v3_angle_write'];
  if (!emu || functions.some(name => typeof wasm?.[name] !== 'function')) {
    throw new Error('The running WASM does not support system electronics');
  }
  let buffer = 0;
  let disposed = false;
  const bytes = encode(devices);
  const configPtr = wasm.esp32sim_alloc(bytes.byteLength);
  try {
    new Uint8Array(wasm.memory.buffer).set(bytes, configPtr);
    if (wasm.esp32sim_v3_i2c_configure(emu, configPtr, bytes.byteLength) !== 0) {
      throw new Error('The board refused the I²C assembly');
    }
  } finally {
    wasm.esp32sim_free(configPtr, bytes.byteLength);
  }
  if (devices.some(device => device.kind === 'pca9685')) buffer = wasm.esp32sim_alloc(PWM_BYTES);

  function live() {
    if (disposed) throw new Error('This electronics session was disposed');
  }

  function slotFor(instanceId) {
    live();
    const slot = slots.get(instanceId);
    if (slot === undefined) throw new Error('Unknown electronics instance');
    return slot;
  }

  return {
    observeDevices() {
      live();
      return devices.map(device => ({ ...device }));
    },
    setDeviceState(instanceId, patch) {
      const slot = slotFor(instanceId);
      const previous = devices[slot];
      const canDrive = previous.kind === 'pca9685';
      const keys = canDrive ? ['connected', 'logicVoltageV', 'servoVoltageV', 'outputEnabled'] : ['connected', 'logicVoltageV'];
      record(patch, keys, 'electronics state');
      for (const [name, value] of Object.entries(patch)) {
        if (value === null || value === undefined) throw new TypeError(`Missing ${name} value`);
      }
      const next = normalizeDevice({ ...previous, ...patch });
      if (keys.some(key => next[key] !== previous[key])) {
        if (wasm.esp32sim_v3_i2c_state(emu, slot, ...powerArgs(next)) !== 0) {
          throw new Error('The board refused the electronics state update');
        }
        devices[slot] = next;
      }
      return { ...devices[slot] };
    },
    writeAngle(instanceId, angleRad, valid = true) {
      const slot = slotFor(instanceId);
      if (devices[slot].kind !== 'as5600' || !Number.isFinite(angleRad)) throw new TypeError('Expected an AS5600 angle in radians');
      if (wasm.esp32sim_v3_angle_write(emu, slot, angleRad, Number(boolean(valid, 'valid'))) !== 0) {
        throw new Error('The board refused the encoder sample');
      }
    },
    readPwm() {
      live();
      const outputs = [];
      for (const [slot, device] of devices.entries()) {
        if (device.kind !== 'pca9685') continue;
        if (wasm.esp32sim_v3_pwm_read(emu, slot, buffer) !== 0) throw new Error('PWM observation failed');
        const view = new DataView(wasm.memory.buffer, buffer, PWM_BYTES);
        for (let channel = 0; channel < PWM_CHANNELS; channel++) {
          const at = channel * 24;
          const frequencyHz = view.getFloat64(at, true);
          const pulseWidthUs = view.getFloat64(at + 8, true);
          const duty = view.getFloat64(at + 16, true);
          const signalEnabled = frequencyHz > 0 && pulseWidthUs > 0;
          outputs.push({
            instanceId: device.instanceId, channel, frequencyHz, pulseWidthUs, duty, signalEnabled,
            enabled: signalEnabled && device.servoVoltageV > 0, servoVoltageV: device.servoVoltageV,
          });
        }
      }
      return outputs;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (buffer) wasm.esp32sim_free(buffer, PWM_BYTES);
      buffer = 0;
    },
  };
}

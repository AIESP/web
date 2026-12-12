// Optional digital board extension. Device registers and route checks are in WASM.
export const ELECTRONICS_VERSION = 1;
export const ELECTRONICS_MAX_DEVICES = 8;
export const ELECTRONICS_PINS = Object.freeze({ sda: 10, scl: 11 });
const AS5600_ADDRESS = 0x36;
const I2C_ROUTES = {
  stopwatch:{port:'grove', pwmAddress:0x40, reserved:new Set([0x44, 0x70, 0x76])},
  'core2-v11':{port:'mbus', pwmAddress:0x42, reserved:new Set([0x40, 0x51, 0x68, 0x70])},
};
export function benchBus(board) {
  const route=Object.hasOwn(I2C_ROUTES,board) && I2C_ROUTES[board];
  return route ? {board,port:route.port,pwmAddress:route.pwmAddress} : null;
}
const RS485_PORTS = {
  'port-a':[32,33],
  'mbus-uart':[14,13],
};
const ROLLER_BYTES = 13 * 8;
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

function normalizeDevice(device, route) {
  record(device, ['instanceId', 'kind', 'address', 'connected', 'logicVoltageV', 'servoVoltageV', 'outputEnabled'], 'electronics device');
  const { instanceId, kind } = device;
  if (typeof instanceId !== 'string' || !DEVICE_ID.test(instanceId)) throw new TypeError('Invalid electronics instance ID');
  if (kind !== 'pca9685' && kind !== 'as5600') throw new TypeError('Unsupported electronics device');
  const isPwm = kind === 'pca9685';
  const {
    address = isPwm ? route.pwmAddress : AS5600_ADDRESS,
    connected = true, logicVoltageV = 3.3, servoVoltageV = 5, outputEnabled = true,
  } = device;
  if (!Number.isInteger(address) || (isPwm
    ? address < 0x40 || address > 0x77 || route.reserved.has(address)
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

function normalizeRoller(device) {
  record(device, ['instanceId','kind','port','address','connected','supplyVoltageV'], 'RS485 device');
  const {instanceId, kind, port, address, connected = true, supplyVoltageV = 12} = device;
  if (typeof instanceId !== 'string' || !DEVICE_ID.test(instanceId) || kind !== 'roller485-lite') {
    throw new TypeError('Choose a Roller485-Lite instance with a valid ID');
  }
  if (typeof port !== 'string' || !Object.hasOwn(RS485_PORTS, port) || !Number.isInteger(address) || address < 0 || address > 255) {
    throw new TypeError('Choose an RS485 port and a device address from 0 to 255');
  }
  return {instanceId, kind, port, address, connected:boolean(connected, 'connected'),
    supplyVoltageV:volts(supplyVoltageV, 16, 'Roller485 supply')};
}

/** Validate topology and return a separate normalized versioned object. */
export function validateElectronics(config) {
  record(config, ['version', 'board', 'port', 'devices', 'rs485'], 'electronics configuration');
  const route = Object.hasOwn(I2C_ROUTES, config.board) ? I2C_ROUTES[config.board] : null;
  if (config.version !== ELECTRONICS_VERSION || !route || config.port !== route.port) {
    throw new TypeError('Electronics v1 requires an implemented controller route');
  }
  if (!Array.isArray(config.devices) || config.devices.length > ELECTRONICS_MAX_DEVICES ||
      (config.rs485 !== undefined && (!Array.isArray(config.rs485) || config.rs485.length > ELECTRONICS_MAX_DEVICES))) {
    throw new RangeError('Provide up to eight devices for each electronics protocol');
  }
  const devices = Array.from(config.devices, device => normalizeDevice(device, route));
  const rs485 = Array.from(config.rs485 || [], normalizeRoller);
  if (rs485.length && config.board !== 'core2-v11') throw new TypeError('This board has no implemented RS485 route');
  // A passive mechanical assembly has no optional electronic endpoints. Its
  // fresh guest keeps the board's native devices; attach() skips empty buses.
  const all = [...devices, ...rs485];
  if (new Set(all.map(item => item.instanceId)).size !== all.length) throw new TypeError('Duplicate electronics instance ID');
  if (new Set(devices.map(item => item.address)).size !== devices.length) throw new TypeError('Duplicate I²C address');
  if (new Set(rs485.map(item => item.port + ':' + item.address)).size !== rs485.length) {
    throw new TypeError('Duplicate address on an RS485 port');
  }
  return {version:ELECTRONICS_VERSION, board:config.board, port:route.port, devices, ...(rs485.length ? {rs485} : {})};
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

function encodeRollers(devices) {
  const bytes = new Uint8Array(devices.length * RECORD_BYTES);
  const view = new DataView(bytes.buffer);
  for (const [slot, device] of devices.entries()) {
    const offset = slot * RECORD_BYTES;
    const [tx, rx] = RS485_PORTS[device.port];
    bytes.set([tx, rx, device.address, Number(device.connected)], offset);
    view.setUint16(offset + 4, Math.round(device.supplyVoltageV * 1000), true);
  }
  return bytes;
}

/** Configure before boot. Dispose the scratch buffers before deleting the MCU. */
export function createElectronics({ wasm, emu, config }) {
  const {board, devices, rs485 = []} = validateElectronics(config);
  const route = I2C_ROUTES[board];
  const slots = new Map(devices.map(({instanceId}, slot) => [instanceId, slot]));
  const rollerSlots = new Map(rs485.map(({instanceId}, slot) => [instanceId, slot]));
  const functions = ['esp32sim_alloc', 'esp32sim_free',
    ...(devices.length ? ['esp32sim_v3_i2c_configure', 'esp32sim_v3_i2c_state', 'esp32sim_v3_pwm_read', 'esp32sim_v3_angle_write'] : []),
    ...(rs485.length ? ['esp32sim_roller485_configure', 'esp32sim_roller485_state',
      'esp32sim_roller485_observe', 'esp32sim_roller485_feedback'] : []),
  ];
  if (!emu || functions.some(name => typeof wasm?.[name] !== 'function')) {
    throw new Error('The running WASM does not support the selected system electronics');
  }
  function attach(bytes, configure, name) {
    if (!bytes.length) return;
    const pointer = wasm.esp32sim_alloc(bytes.byteLength);
    try {
      new Uint8Array(wasm.memory.buffer).set(bytes, pointer);
      if (configure(emu, pointer, bytes.byteLength) !== 0) throw new Error('The board refused the ' + name + ' assembly');
    } finally {
      wasm.esp32sim_free(pointer, bytes.byteLength);
    }
  }
  attach(encode(devices), wasm.esp32sim_v3_i2c_configure, 'I²C');
  attach(encodeRollers(rs485), wasm.esp32sim_roller485_configure, 'RS485');
  const buffer = devices.some(device => device.kind === 'pca9685') ? wasm.esp32sim_alloc(PWM_BYTES) : 0;
  const rollerBuffer = rs485.length ? wasm.esp32sim_alloc(ROLLER_BYTES) : 0;
  let disposed = false;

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
      live();
      const rollerSlot = rollerSlots.get(instanceId);
      if (rollerSlot !== undefined) {
        record(patch, ['connected', 'supplyVoltageV'], 'RS485 state');
        for (const [name,value] of Object.entries(patch)) {
          if (value === null || value === undefined) throw new TypeError(`Missing ${name} value`);
        }
        const previous = rs485[rollerSlot];
        const next = normalizeRoller({...previous, ...patch});
        if (next.connected !== previous.connected || next.supplyVoltageV !== previous.supplyVoltageV) {
          const result = wasm.esp32sim_roller485_state(emu, rollerSlot, Number(next.connected), Math.round(next.supplyVoltageV * 1000));
          if (result !== 0) throw new Error('The board refused the RS485 state update');
          rs485[rollerSlot] = next;
        }
        return {...next};
      }
      const slot = slotFor(instanceId);
      const previous = devices[slot];
      const canDrive = previous.kind === 'pca9685';
      const keys = canDrive ? ['connected', 'logicVoltageV', 'servoVoltageV', 'outputEnabled'] : ['connected', 'logicVoltageV'];
      record(patch, keys, 'electronics state');
      for (const [name, value] of Object.entries(patch)) {
        if (value === null || value === undefined) throw new TypeError(`Missing ${name} value`);
      }
      const next = normalizeDevice({ ...previous, ...patch }, route);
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
    readDrive() {
      live();
      return rs485.map((device, slot) => {
        if (wasm.esp32sim_roller485_observe(emu, slot, rollerBuffer) !== 0) throw new Error('Roller485 observation failed');
        const view = new DataView(wasm.memory.buffer, rollerBuffer, ROLLER_BYTES);
        const read = index => view.getFloat64(index * 8, true);
        const feedback = read(7) === 1 ? {angleRad:read(8), speedRadS:read(9), currentA:read(10),
          voltageV:read(11), powered:read(12) === 1} : null;
        return {...device, connected:read(0) === 1, powered:read(1) === 1, enabled:read(2) === 1, targetSpeedRadS:read(3),
          currentLimitA:read(4), supplyVoltageV:read(5), acceptedCommands:read(6), feedback};
      });
    },
    writeDriveFeedback({instanceId, angleRad, speedRadS, currentA, voltageV, powered}) {
      live();
      const slot = rollerSlots.get(instanceId);
      if (slot === undefined || ![angleRad, speedRadS, currentA].every(Number.isFinite)) {
        throw new TypeError('Expected a configured Roller485 instance and valid motion feedback');
      }
      const result = wasm.esp32sim_roller485_feedback(emu, slot, angleRad, speedRadS, currentA,
        volts(voltageV, 16, 'Terminal voltage'), Number(boolean(powered, 'powered')));
      if (result !== 0) throw new Error('The board refused the Roller485 feedback');
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (buffer) wasm.esp32sim_free(buffer, PWM_BYTES);
      if (rollerBuffer) wasm.esp32sim_free(rollerBuffer, ROLLER_BYTES);
    },
  };
}

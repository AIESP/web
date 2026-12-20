import {ACCESSORIES, serialMatchExcerpt} from './accessory-evidence.js';
import {accessoryPoweredPath, buttonControls} from '../accessory-routing.js';
import {ENVIRONMENT_FIELDS, validEnvironment} from '../environment-input.js';

const running = state => state.status === 'running';
const booted = state => running(state) || state.status === 'paused';
export const sameTestSession = (left, right) => ['projectId','generation','targetId','epoch'].every(key=>left?.[key]===right?.[key]);

export function accessoryTestProject(controller,id) {
  if(!controller?.getTargetContext)return controller;
  return {
    getContext(){
      try{return controller.getTargetContext(id);}
      catch{return null;}
    },
    subscribe:listener=>controller.subscribe(listener),
  };
}
const fail = (code, message) => Object.assign(new Error(message), {code});
const limits = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const number = (id, unit) => ({id, unit});

const RELAY = [number('energized', ''), number('powered', '')];
const RGB = ['red', 'green', 'blue'].map(color => number(color, '0–255'));
const PWM = [number('frequencyHz', 'Hz'), number('pulseWidthUs', 'µs'), number('duty', '0–1'),
  number('signalEnabled', ''), number('enabled', '')];
const SERVO = [number('positionDegrees', '°'), number('targetDegrees', '°'), number('enabled', ''), number('moving', '')];
const MOTOR = [number('duty', '0–1'), number('frequencyHz', 'Hz')];
const ACTUATOR = [number('angleRad', 'rad'), number('speedRadS', 'rad/s'),
  number('appliedTorqueNm', 'N·m'), number('currentA', 'A'), number('powered', ''), number('signedDuty', '−1–1')];
const DRIVE = [number('supplyVoltageV','V'),number('connected',''),number('powered',''),number('enabled',''),
  number('acceptedCommands',''),number('targetSpeedRadS','rad/s'),number('speedRadS','rad/s'),number('currentA','A')];
const GPS_CATALOG_IDS = new Set(['m5stack-gps-u032','m5stack-gps-u032-v11']);

export function accessoryTestTargets(state, capabilities) {
  const targets = [{id:'device', kind:'device'}];
  const routes = new Map((state.accessoryInputs || []).map(route => [route.accessoryId, route]));
  const local = new Map((state.scene?.localAccessories || []).map(item => [item.id, item]));
  for (const instance of state.scene?.accessories || []) {
    const route = routes.get(instance.id);
    // Local/private definitions use the same validated scene instance IDs as the catalog.
    const label = local.get(instance.catalogId)?.name || instance.catalogId;
    const common = {id:'accessory:' + instance.id, instanceId:instance.id, label};
    if (route) {
      const metrics = route.output === 'relay-u023' ? RELAY : route.output === 'grove-u003' ? RGB : [];
      targets.push({...common, kind:'physical', metrics, route});
    } else if (capabilities?.gps?.available && instance.wiring?.mode === 'logical' && instance.wiring?.port === 'uart1' &&
        (GPS_CATALOG_IDS.has(instance.catalogId) || local.get(instance.catalogId)?.model?.id === 'uart-nmea')) {
      targets.push({...common, kind:'gps'});
    } else {
      targets.push({...common, kind:'visual'});
    }
  }
  for (const device of state.productSystem?.devices || []) {
    const {kind, instanceId, address} = device;
    targets.push({id:'system:' + instanceId, instanceId, kind, address, metrics:kind === 'pca9685' ? PWM : []});
  }
  for (const drive of state.productSystem?.drive || []) {
    const {kind,instanceId,port,address}=drive;
    if(kind==='roller485-lite')targets.push({id:'system:'+instanceId,instanceId,kind,port,address,metrics:DRIVE});
  }
  for (const axis of capabilities?.servos?.axes || []) {
    targets.push({id:'servo:' + axis, instanceId:axis, kind:'servo', metrics:capabilities.servos.source==='guest-servo-pwm' ?
      [number('pulseWidthUs','µs'),number('targetDegrees','°'),...MOTOR] : SERVO});
  }
  for (const axis of capabilities?.motors?.axes || []) {
    targets.push({id:'motor:' + axis, instanceId:axis, kind:'motor', metrics:capabilities.motors.source==='guest-dual-pwm' ?
      [number('signedDuty','−1–1'),...MOTOR] : MOTOR});
  }
  for (const actuator of state.productSystem?.plant?.actuators || []) {
    const instanceId = actuator.id;
    if (instanceId) targets.push({id:'actuator:' + instanceId, instanceId, kind:'actuator',
      actuatorKind:actuator.kind, metrics:ACTUATOR.filter(({id}) => id === 'powered' || Number.isFinite(actuator[id]))});
  }
  return targets;
}

export function accessoryTestStimuli(target) {
  if (target.kind === 'gps') return ['gps'];
  if (target.kind === 'pca9685' || target.kind === 'as5600') return ['system-connection'];
  if (target.kind !== 'physical') return [];
  const {route} = target;
  const functions = {'button':'press', 'knob':'angle', 'motion':'motion',
    'environment':'environment', 'illuminance':'illuminance'};
  const stimulus = functions[route.control];
  return [...(stimulus && accessoryPoweredPath(route) ? [stimulus] : []), 'connection'];
}

function accessoryInput(target, stimulus) {
  if (!stimulus || stimulus.kind === 'none') return null;
  if (!accessoryTestStimuli(target).includes(stimulus.kind)) {
    throw fail('INVALID_STIMULUS', 'The selected route cannot receive this test input.');
  }
  const accessoryId = target.instanceId;
  switch (stimulus.kind) {
    case 'system-connection':
      if (typeof stimulus.connected !== 'boolean') break;
      return {type:'system-connection', instanceId:accessoryId, connected:stimulus.connected};
    case 'press': {
      const {id} = stimulus;
      if (!buttonControls(target.route).includes(id)) break;
      const pressed = target.route.pressed;
      if (pressed === true || pressed?.[id]) throw fail('BUTTON_BUSY', 'Release the held button before testing it.');
      return {type:'accessory-button', accessoryId, id, pressed:true};
    }
    case 'connection':
      if (typeof stimulus.connected !== 'boolean') break;
      return {type:'accessory-connection', accessoryId, connected:stimulus.connected};
    case 'environment':
      if (!validEnvironment(stimulus)) break;
      return {type:'accessory-environment', accessoryId,
        ...Object.fromEntries(ENVIRONMENT_FIELDS.map(([key]) => [key, stimulus[key]]))};
    case 'angle':
      if (!limits(stimulus.value, 0, 1)) break;
      return {type:'accessory-angle', accessoryId, id:'knob', value:stimulus.value};
    case 'illuminance':
      if (!limits(stimulus.lux, 0, 100_000)) break;
      return {type:'accessory-illuminance', accessoryId, lux:stimulus.lux};
    case 'motion':
      if (typeof stimulus.motion !== 'boolean') break;
      return {type:'accessory-motion', accessoryId, motion:stimulus.motion};
    case 'gps':
      return {type:'gps', accessoryId};
  }
  throw fail('INVALID_STIMULUS', 'The test input is out of range or incomplete.');
}

function outputRange(target, request) {
  const {metric, min, max, channel} = request;
  const output = target.metrics?.find(item => item.id === metric);
  if (!output || !Number.isFinite(min) || !Number.isFinite(max) || min > max) {
    throw fail('INVALID_EXPECTATION', 'Choose an output and enter a valid inclusive range.');
  }
  if ((target.kind === 'pca9685' || target.route?.output === 'grove-u003') &&
      (!Number.isInteger(channel) || !limits(channel, 0, target.kind === 'pca9685' ? 15 : 2))) {
    throw fail('INVALID_EXPECTATION', 'Choose an output channel on the selected accessory.');
  }
  return {metric, min, max, unit:output.unit, ...(channel === undefined ? {} : {channel})};
}

function outputSample(state, target, {metric, channel}, seenRgb) {
  const {kind, instanceId} = target;
  if (kind === 'pca9685') {
    const system = state.productSystem;
    const item = system?.pwm.find(item => item.instanceId === instanceId && item.channel === channel);
    const valid = system?.cycle > 0 && (item?.signalEnabled || ['signalEnabled','enabled','duty'].includes(metric));
    return {source:'guest-i2c-pwm', value:valid ? item?.[metric] : undefined,
      cycle:system?.cycle, guestTime:system?.time, signalEnabled:item?.signalEnabled,
      servoVoltageV:item?.servoVoltageV};
  }
  if (kind === 'roller485-lite') {
    const system=state.productSystem,drive=system?.drive?.find(item=>item.instanceId===instanceId);
    const feedback=['speedRadS','currentA'].includes(metric);
    const value=feedback?drive?.feedback?.[metric]:drive?.[metric];
    return {source:feedback?'drive-feedback':'drive-state',cycle:system?.cycle,guestTime:system?.time,
      value:system?.cycle>0&&(!feedback||drive?.connected&&drive?.powered&&!system.plant?.fault)?value:undefined};
  }
  if (kind === 'actuator') {
    const system = state.productSystem;
    const item = system?.plant?.actuators.find(item => item.id === instanceId);
    return {source:'product-physics', value:system?.plant?.step > 0 && !system.plant.fault ? item?.[metric] : undefined,
      cycle:system?.cycle, guestTime:system?.time};
  }
  if (kind === 'motor') {
    const motor = state.motors?.find(item => item.id === instanceId);
    return {source:'guest-motor-pwm', value:state.motorOutput?.cycle > 0 ? motor?.[metric] : undefined,
      cycle:state.motorOutput?.cycle, guestTime:state.motorOutput?.guestTime};
  }
  if (kind === 'servo') {
    const axis = state.servos?.find(item => item.id === instanceId);
    if (axis?.source==='guest-servo-pwm') return {source:axis.source,value:axis[metric],
      cycle:state.motorOutput?.cycle,guestTime:state.motorOutput?.guestTime};
    return {source:'servo-model-feedback', value:axis?.[metric], guestTime:state.stats?.time, supply:state.servoSupply};
  }
  const item = state.accessoryOutputs?.find(item => item.accessoryId === instanceId);
  if (target.route?.output === 'relay-u023') {
    return {source:'guest-gpio', value:item?.relay?.[metric], guestTime:state.stats?.time};
  }
  const leds = item?.leds;
  // The legacy API initializes the RGB array to black before any guest RMT output.
  const received = seenRgb.has(instanceId) || leds?.some(rgb => rgb.some(Boolean));
  return {source:'guest-rmt', value:received ? leds?.[channel]?.[RGB.findIndex(item => item.id === metric)] : undefined,
    guestTime:state.stats?.time};
}

function firmwareIdentity(state) {
  return (state.firmware?.artifacts || []).map(({kind, sha256, bytes, at}) =>
    ({kind, sha256, bytes, ...(at === undefined ? {} : {at})}));
}

export async function runAccessoryTest({api, project, targetId, request, signal, assertContext, onSerialMatch, seenRgb = new Set()}) {
  const context = project?.getContext();
  if (project && !context) throw fail('TEST_SESSION_CHANGED', 'The selected controller is no longer available.');
  const controller = new AbortController();
  let replaced = false, interruption, waitingPort, receivedOutput = false, freshSerial = '', excerpt;
  const cancel = () => controller.abort();
  const replace = () => { replaced = true; cancel(); };
  const assertCurrent = () => {
    if (replaced || !sameTestSession(context, project?.getContext())) {
      throw fail('TEST_SESSION_CHANGED', 'The loaded firmware or project changed during the test.');
    }
    if (interruption) throw interruption;
    if (controller.signal.aborted) throw fail('ABORTED', 'The accessory test was cancelled.');
    assertContext?.();
  };
  const unsubscribe = api.subscribe(event => {
    if (event.type === 'state' && ['error','disposed'].includes(event.state.status)) {
      interruption = fail('WAIT_INTERRUPTED', 'The simulator stopped during the test.');
      cancel();
    } else if (event.type === 'state' && !booted(event.state)) replace();
    else if (event.type === 'state' && request.mode === 'serial' && !running(event.state)) {
      interruption = fail('TEST_PAUSED', 'The firmware was paused during the serial check.');
      cancel();
    } else if (waitingPort && event.type === 'serial' && event.source === waitingPort && event.data) {
      receivedOutput = true;
      // Mirror waitFor's fresh window only for the local panel. Never use the
      // snapshot or timeout tail, which may contain output before the input.
      if (onSerialMatch) freshSerial = (freshSerial + event.data).slice(-65536);
    }
  });
  const unsubscribeProject = project?.subscribe(() => {
    if (!sameTestSession(context, project.getContext())) replace();
  });
  signal?.addEventListener('abort', cancel, {once:true});
  if (signal?.aborted) cancel();
  let release, stopWaitingForAcceptance;
  try {
    const state = await api.observe();
    assertCurrent();
    const capabilities = await api.capabilities();
    assertCurrent();
    const target = accessoryTestTargets(state, capabilities).find(item => item.id === targetId);
    if (!target || target.kind === 'visual') throw fail('TEST_UNSUPPORTED', 'Choose a routed or executable test target.');
    const artifacts = firmwareIdentity(state);
    if (!booted(state) || !artifacts.length) throw fail('TEST_NOT_RUNNING', 'Load and start the firmware before testing.');
    const base = {version:1, ...context,...(context?.targetId?{controllerId:context.targetId}:{}), target:target.id, productId:state.scene?.productId, artifacts};
    if (target.route && Object.hasOwn(ACCESSORIES, target.route.model)) {
      base.model = target.route.model;
      if (Number.isInteger(target.route.pin)) base.pin = target.route.pin;
    }
    // Keep the exact segment offsets and hashes available for the same
    // source-to-image check as run_assert_serial, without reference paths.
    if(request.mode!=='range'&&state.firmware?.localLayout?.segments)
      base.segments=state.firmware.localLayout.segments.map(({offset,sha256})=>({offset,sha256}));
    if (request.mode === 'range') {
      const expectation = outputRange(target, request);
      const current = ['pca9685','actuator','roller485-lite'].includes(target.kind)
        ? {...state, productSystem:await api.readProductSystem()} : state;
      assertCurrent();
      const observed = outputSample(current, target, expectation, seenRgb);
      if (typeof observed.value === 'boolean') observed.value = Number(observed.value);
      const available = Number.isFinite(observed.value);
      return {...base, mode:'range', expectation, observed:{...observed, value:available ? observed.value : null},
        outcome:available ? (limits(observed.value, expectation.min, expectation.max) ? 'passed' : 'failed') : 'unverified'};
    }
    if (!['serial','buffer'].includes(request.mode)) throw fail('INVALID_EXPECTATION', 'Choose a supported test method.');
    const {port, serialIncludes, timeoutMs = 10_000} = request;
    if (!['uart0','uart1','usb'].includes(port) || !capabilities?.input?.serialPorts?.includes(port) || typeof serialIncludes !== 'string' ||
        !serialIncludes.trim() || serialIncludes.length > 256 || (request.mode === 'serial' && !limits(timeoutMs, 100, 120_000))) {
      throw fail('INVALID_EXPECTATION', 'Choose a serial port, a timing limit, and a short expected string.');
    }

    if (request.mode === 'buffer') {
      const text = state.serialByPort?.[port] || '';
      const matched = text.includes(serialIncludes);
      if (matched && onSerialMatch) excerpt = serialMatchExcerpt(text, serialIncludes, false);
      return {...base, mode:'buffer', expectation:{port, serialIncludes, fromNow:false},
        outcome:matched ? 'passed' : 'failed', observed:{source:'serial-buffer', port, matched,
          ...(!matched ? {reason:'NO_BUFFER_MATCH', receivedOutput:!!text} : {})}};
    }
    if (!running(state)) throw fail('TEST_NOT_RUNNING', 'Resume the firmware before waiting for new output.');
    const input = accessoryInput(target, request.stimulus);
    const expectation = {port, serialIncludes, fromNow:true, timeoutMs};
    let sourceInput = null;
    const wait = async () => {
      waitingPort = port;
      try { return {result:await api.waitFor({...expectation, signal:controller.signal})}; }
      catch (error) { return {error}; }
      finally { waitingPort = undefined; }
    };
    let pending;
    const waitAfter = matches => {
      stopWaitingForAcceptance = api.subscribe(event => {
        if (!matches(event)) return;
        stopWaitingForAcceptance();
        if (!controller.signal.aborted) pending = wait();
      });
    };
    if (input?.type === 'gps') {
      // Start at the first acknowledged chunk of this logical UART1 injection.
      waitAfter(event => event.type === 'input' && event.event.type === 'serial' &&
        event.event.port === 'uart1' && event.event.data.startsWith('$GPRMC,'));
      const delivery = await api.injectGps({accessoryId:input.accessoryId});
      sourceInput = {type:input.type, accessoryId:input.accessoryId, delivery:delivery.delivery};
    } else if (input?.type === 'system-connection') {
      // The Worker publishes the applied state before it can run the guest again.
      const device = state.productSystem.devices.find(item => item.instanceId === input.instanceId);
      if (device.connected !== input.connected) {
        waitAfter(event => event.type === 'product-system' && event.system?.devices.some(item =>
          item.instanceId === input.instanceId && item.connected === input.connected));
      }
      const sample = await api.setProductDeviceState({instanceId:input.instanceId, patch:{connected:input.connected}});
      sourceInput = {...input, delivery:'worker', guestTime:sample.time};
    } else if (input) {
      // The input event is emitted after the Worker acknowledges this queued command.
      waitAfter(event => event.type === 'input' &&
        Object.entries(input).every(([key, value]) => event.event[key] === value));
      const delivery = await api.input(input);
      if (input.type === 'accessory-button') release = {...input, pressed:false};
      sourceInput = {...input, delivery:delivery.delivery, guestTime:delivery.guestTime};
    }
    assertCurrent();
    stopWaitingForAcceptance?.();
    const {result, error} = await (pending || wait());
    assertCurrent();
    if (error && error.code !== 'WAIT_TIMEOUT') throw error;
    if (!error && onSerialMatch) excerpt = serialMatchExcerpt(freshSerial, serialIncludes, true);
    return {...base, mode:'serial', expectation, input:sourceInput, outcome:error ? 'failed' : 'passed',
      observed:{source:'guest-serial', port, matched:!error, guestTime:result?.stats?.time ?? error?.details?.stats?.time,
        ...(error ? {reason:'WAIT_TIMEOUT', receivedOutput} : {})}};
  } finally {
    try {
      if (release && !replaced && interruption?.code !== 'WAIT_INTERRUPTED' && sameTestSession(context, project?.getContext())) {
        await api.input(release);
        assertCurrent();
      }
      // A button release can yield while the controller is replaced.
      if (excerpt) onSerialMatch(excerpt);
    } finally {
      cancel();
      unsubscribe();
      unsubscribeProject?.();
      stopWaitingForAcceptance?.();
      signal?.removeEventListener('abort', cancel);
    }
  }
}

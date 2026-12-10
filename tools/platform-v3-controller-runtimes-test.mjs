import assert from 'node:assert/strict';
import test from 'node:test';
import {createControllerRuntimes} from '../web/platform/v3/controller-runtimes.js';

const project = (id='demo', signature='v1') => ({id,
  targets:[{id:'chassis',signature,namespace:`${id}-chassis`,scene:{productId:'core2',firmware:{url:'core2.bin'}}}],
  links:[{id:'control',kind:'esp-now-logical',a:'primary',b:'chassis'}],
});
const tick = () => new Promise(resolve => setImmediate(resolve));

function guest(productId, {loadFails=false, startFails=false, status='ready'}={}) {
  let state = {status, scene:{productId}, stats:{time:0}};
  const received = [], listeners = new Set();
  const emit = event => { for (const listen of listeners) listen(event); };
  const change = status => {
    state = {...state,status};
    emit({type:'state',state});
    return state;
  };
  return {
    received,
    async configureProject(scene, namespace) { state = {...state,scene,namespace}; return change('configured'); },
    async loadFirmware() { if (loadFails) throw new Error('Test load failure'); return change('ready'); },
    async observe() { return state; },
    async input(event) { received.push(event); return {accepted:true}; },
    async start() { if (startFails) throw new Error('Test boot failure'); return change('running'); },
    async pause() { return change('paused'); },
    async reset() { return change('running'); },
    async resetPaused() { return change('paused'); },
    async bootPaused() { return change('paused'); },
    async step({cycles}) { return {advancedCycles:cycles,clockHz:240_000_000}; },
    emitSerial(data, source='uart0') { emit({type:'serial',source,data}); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    async dispose() { change('disposed'); listeners.clear(); },
  };
}

test('linked controllers forward only complete bounded UART0 frames in both directions', async () => {
  const primary = guest('stackchan'), secondary = guest('core2');
  const fleet = createControllerRuntimes({primary, createRuntime:() => secondary});
  try {
    await fleet.configure(project());
    assert.deepEqual((await fleet.start()).targets.map(({status})=>status), ['running','running']);
    primary.emitSerial('ROM log\r\n~AIESP_RAD');
    primary.emitSerial('IO:00aB\r\n~AIESP_RADIO:00\n', 'uart0');
    primary.emitSerial('~AIESP_RADIO:00\n', 'usb');
    primary.emitSerial('warn: ~AIESP_RADIO:ff\n~AIESP_RADIO:DEBAD\n~AIESP_RADIO:\n');
    primary.emitSerial(`~AIESP_RADIO:${'00'.repeat(57)}\n`);
    secondary.emitSerial('~AIESP_RADIO:12f0\n');
    await tick();
    assert.deepEqual(secondary.received.map(value=>value.data), ['~AIESP_RADIO:00aB\n','~AIESP_RADIO:00\n']);
    assert.deepEqual(primary.received.map(value=>value.data), ['~AIESP_RADIO:12f0\n']);
    assert.deepEqual((await fleet.observe()).logicalLinks[0].directions.map(({sent})=>sent), [2,1]);
    await fleet.setLinkEnabled({id:'control',enabled:false});
    primary.emitSerial('~AIESP_RADIO:11\n');
    await tick();
    assert.equal(secondary.received.length, 2);
    await fleet.setLinkEnabled({id:'control',enabled:true});
    await fleet.pause();
    primary.emitSerial('~AIESP_RADIO:22\n');
    await tick();
    assert.equal(secondary.received.length, 2);
  } finally { await fleet.dispose(); }
  assert.equal((await primary.observe()).status, 'paused');
  assert.equal((await secondary.observe()).status, 'disposed');
});

test('controller replacement preserves the running project when a new load fails', async () => {
  const primary = guest('stackchan'), secondary = guest('core2'), rejected = guest('core2',{loadFails:true});
  let count = 0;
  const fleet = createControllerRuntimes({primary, createRuntime:() => count++ ? rejected : secondary});
  try {
    await fleet.configure(project());
    await fleet.start();
    await fleet.configure(project());
    assert.equal(count, 1);
    await assert.rejects(fleet.configure(project('demo','v2')), /Test load failure/);
    assert.equal(fleet.get('chassis'), secondary);
    assert.equal((await secondary.observe()).status, 'running');
    assert.equal((await rejected.observe()).status, 'disposed');
    assert.equal((await fleet.observe()).logicalLinks[0].open, true);
  } finally { await fleet.dispose(); }
});

test('group start failure pauses the guest that started and disables the relay', async () => {
  const primary = guest('stackchan'), secondary = guest('core2',{startFails:true});
  const fleet = createControllerRuntimes({primary, createRuntime:() => secondary});
  try {
    await fleet.configure(project());
    await assert.rejects(fleet.start(), /Test boot failure/);
    assert.equal((await primary.observe()).status, 'paused');
    assert.equal((await fleet.observe()).logicalLinks[0].open, false);
    await fleet.configure({id:'single'});
    assert.equal(fleet.multiple, false);
    assert.equal((await secondary.observe()).status, 'disposed');
    assert.equal((await fleet.start()).status, 'running');
  } finally { await fleet.dispose(); }
});

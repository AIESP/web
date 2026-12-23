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

test('atomic removal disposes only its guest and preserves unrelated radio identity, counters and disabled state',async t=>{
  const primary=guest('head'),chassis=guest('chassis'),left=guest('left'),right=guest('right'),peers={chassis,left,right};
  const fleet=createControllerRuntimes({primary,createRuntime:id=>peers[id]});t.after(()=>fleet.dispose());
  await fleet.configure({id:'four',targets:Object.keys(peers).map(id=>({id,signature:id,scene:{productId:id,firmware:{url:id+'.bin'}}})),links:[
    {id:'control',kind:'esp-now-logical',a:'primary',b:'chassis'},
    {id:'other-link',kind:'esp-now-logical',a:'left',b:'right'},
  ]});
  await fleet.start();left.emitSerial('~AIESP_RADIO:aa\n');await tick();await fleet.setLinkEnabled({id:'other-link',enabled:false});
  const before=await fleet.observe(),primaryBefore=await primary.observe(),leftBefore=await left.observe(),rightBefore=await right.observe();
  const steps=[],state=await chassis.observe();state.storage={scope:'kept-flash',status:'saved'};state.sdCard={scope:'kept-tf',present:true,status:'clean'};
  chassis.flushDeviceStorage=async()=>{steps.push('flash');};chassis.flushSdCard=async()=>{steps.push('tf');};
  const prepared=await fleet.removeTarget('chassis',{prepare:async()=>{assert.equal((await chassis.observe()).status,'paused');steps.push('prepare');return {frozen:true};},commit:value=>{assert.equal(fleet.get('chassis'),chassis);steps.push('commit');assert.equal(value.frozen,true);}});
  assert.equal(prepared.frozen,true);assert.deepEqual(steps,['flash','tf','prepare','commit']);
  assert.throws(()=>fleet.get('chassis'),{code:'UNKNOWN_CONTROLLER'});assert.equal((await chassis.observe()).status,'disposed');
  assert.equal(fleet.get('left'),left);assert.equal(fleet.get('right'),right);
  assert.deepEqual(await primary.observe(),primaryBefore);assert.deepEqual(await left.observe(),leftBefore);assert.deepEqual(await right.observe(),rightBefore);
  assert.deepEqual((await fleet.observe()).logicalLinks,[before.logicalLinks.find(link=>link.id==='other-link')]);
});

for(const failure of ['flush','prepare','commit','cancel'])test(`atomic removal ${failure} failure resumes the same guest and restores its existing logical link`,async t=>{
  const primary=guest('head'),secondary=guest('core2'),fleet=createControllerRuntimes({primary,createRuntime:()=>secondary});t.after(()=>fleet.dispose());
  await fleet.configure(project());await fleet.start();
  const before=await fleet.observe(),primaryBefore=await primary.observe(),controller=new AbortController();let committed=false;
  if(failure==='flush'){
    (await secondary.observe()).storage={scope:'kept-flash',status:'saved'};
    secondary.flushDeviceStorage=async()=>{throw new Error('flush failure');};
  }
  const operation=fleet.removeTarget('chassis',{signal:controller.signal,
    prepare:async()=>{if(failure==='prepare')throw new Error('prepare failure');if(failure==='cancel')controller.abort();return {};},
    commit:()=>{if(failure==='commit')throw new Error('commit failure');committed=true;},
  });
  await assert.rejects(operation,failure==='cancel'?{name:'AbortError'}:new RegExp(failure+' failure'));
  assert.equal(committed,false);assert.equal(fleet.get('chassis'),secondary);assert.equal((await secondary.observe()).status,'running');
  assert.deepEqual(await primary.observe(),primaryBefore);assert.deepEqual((await fleet.observe()).logicalLinks,before.logicalLinks);
});

test('guided control waits for both pause acknowledgements and a queued resume before sampling', async () => {
  const primary = guest('stackchan'), secondary = guest('core2');
  const fleet = createControllerRuntimes({primary, createRuntime:() => secondary});
  const hold = (runtime, action) => {
    let release;
    const blocked = new Promise(resolve => { release = resolve; });
    const execute = runtime[action];
    runtime[action] = async () => { await blocked; return execute(); };
    return release;
  };
  let finishPause, finishResume;
  try {
    await fleet.configure(project());
    await fleet.start();
    finishPause = hold(secondary, 'pause');
    finishResume = hold(primary, 'start');
    const pause = fleet.pause();
    let sample = null;
    const control = fleet.waitForTransitions().then(async () => {
      sample = (await fleet.observe()).targets.map(({status}) => status);
    });
    await tick();
    assert.deepEqual((await fleet.observe()).targets.map(({status}) => status), ['paused','running']);
    assert.equal(sample, null);
    const resume = fleet.start();
    finishPause();
    await pause;
    await tick();
    assert.equal(sample, null, 'queued resume is still in flight');
    finishResume();
    await Promise.all([resume, control]);
    assert.deepEqual(sample, ['running','running']);
    await assert.rejects(fleet.startTarget('missing'), {code:'UNKNOWN_CONTROLLER'});
    await fleet.waitForTransitions();
    await Promise.all([fleet.pause(), fleet.waitForTransitions()]);
    assert.deepEqual((await fleet.observe()).targets.map(({status}) => status), ['paused','paused']);
  } finally {
    finishPause?.();
    finishResume?.();
    await fleet.dispose();
  }
});

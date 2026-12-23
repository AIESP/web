// SPDX-License-Identifier: MIT
// Step both actual ESP images over the workbench's logical link. Digital I/O
// is measured on Core2. The road surface and tyre dynamics are separate tests.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {boot, chassis, chassisBuild, hash, head, headBuild, loadRuntime, read} from './wasm-fixture.mjs';

const [{createLogicalRadio}, {createStackomaV6System}, {MAX_STEP_CYCLES}] = await Promise.all([
  loadRuntime('web/platform/v3/system/logical-radio.js'),
  loadRuntime('web/platform/v3/examples/stackoma-v6/electronics.js'),
  loadRuntime('web/wasm/guest-clock.mjs'),
]);
const guests = new Map([['primary',head],['chassis',chassis]]);
const radio = createLogicalRadio({id:'control-radio',a:'primary',b:'chassis'}, guests);
const traces = {primary:'', chassis:''};
for (const [id, guest] of guests) guest.subscribe(event => {
  if (event.type === 'serial' && event.source === 'uart0') traces[id] += event.data;
});
const send = value => head.input({type:'serial',port:'uart0',data:'STACKOMA '+value+'\n'});
async function until(marker, command, target = 'primary') {
  const offset = traces[target].length;
  if (command) await send(command);
  for (let step = 0; step < 320; ++step) {
    for (const guest of guests.values()) {
      await guest.step({cycles:MAX_STEP_CYCLES});
      await radio.idle();
    }
    if (traces[target].slice(offset).includes(marker)) return;
  }
  throw new Error('Missing '+marker+'\n'+Object.values(traces).map(t => t.slice(-1500)).join('\n'));
}

const samples = [];
const neutral = [1500,1500,1500,1500];
const parked = [1889,1111,1889,1111];
async function measure(label, pulses, currentA, moving = currentA > 0) {
  const {pwm, drive} = await chassis.readProductSystem();
  const steering = pwm.slice(4,8).map(channel => channel.pulseWidthUs);
  assert.equal(steering.length, 4);
  assert.equal(drive.length, 4);
  assert.ok(pwm.slice(0,14).every(channel => channel.enabled));
  assert.ok(pwm.slice(8,14).every(channel => Math.abs(channel.pulseWidthUs-1500) < 2.5));
  if (pulses) assert.ok(steering.every((us,i) => Math.abs(us-pulses[i]) < 2.5), label+' '+steering);
  for (const wheel of drive) {
    assert.equal(wheel.enabled, currentA > 0, label);
    if (currentA) assert.equal(wheel.currentLimitA, currentA, label);
    if (moving) assert.ok(wheel.targetSpeedRadS > 0, label);
    else assert.equal(wheel.targetSpeedRadS, 0, label);
  }
  samples.push({label, steering, enabled:drive.map(w => w.enabled), currentLimitA:drive.map(w => w.currentLimitA),
    targetSpeedRadS:drive.map(w => w.targetSpeedRadS)});
  return steering;
}

try {
  await Promise.all([
    boot(head,headBuild,'m5stack-k151',{paused:true}),
    boot(chassis,chassisBuild,'m5stack-k010-v11',{paused:true,system:createStackomaV6System()}),
  ]);
  radio.setOpen(true);
  await until('STACKOMA HEAD STATUS');
  assert.match(traces.primary, /STACKOMA HEAD PARK v1/);
  assert.match(traces.chassis, / guided=1 park=1/);
  await until('STACKOMA HEAD PARK v1', 'HELP');
  await until('STACKOMA HEAD PARK confirmed by wheel feedback', 'PARK');
  assert.match(traces.chassis, /STOP reason=1 sequence=\d+ disable_ack=0xf/);
  assert.match(traces.chassis, /state=0 reason=1 sequence=\d+ valid=0x0 faults=0x0 sensors=0x3 posture=2/);
  await measure('park', parked, 0);
  await until('STACKOMA HEAD invalid arc', 'CLIMB 601');
  await measure('invalid climb leaves parked', parked, 0);
  await until('STACKOMA CHASSIS STATUS state=1 ', 'CLIMB 0', 'chassis');
  assert.match(traces.chassis, /state=1 reason=0 .* posture=2 /);
  await measure('armed at zero', parked, .2, false);
  await until('STACKOMA HEAD STATUS state=2 ');
  await measure('climb', neutral, .73);
  await until('STACKOMA CHASSIS STATUS state=2 ', 'STEER 255', 'chassis');
  const turn = await measure('climb turn', null, .73);
  assert.ok(turn[0] > 1500 && turn[1] > 1500 && turn[2] < 1500 && turn[3] < 1500);
  await until('STACKOMA HEAD PARK confirmed by wheel feedback', 'PARK');
  await measure('moving to park', parked, 0);
  await until('STACKOMA HEAD STATUS state=2 ', 'ARC 0');
  await measure('flat after park', neutral, .62);
  await until('STACKOMA HEAD STOP confirmed by wheel feedback');
  await measure('steering lease expired', neutral, 0);
  await until('STACKOMA HEAD STATUS state=2 ', 'CLIMB -255');
  await until('STACKOMA CHASSIS STOP reason=2 ', 'CUT', 'chassis');
  await measure('drive lease expired', neutral, 0);
  await until('STACKOMA HEAD PARK confirmed by wheel feedback', 'PARK');
  await until('STACKOMA HEAD STOP confirmed by wheel feedback', 'STOP');
  await measure('stop releases park', neutral, 0);
  await until('STACKOMA HEAD STATUS state=2 ', 'CLIMB 0');
  await radio.setEnabled(false);
  await until('STACKOMA HEAD link expired; rearm required');
  await measure('radio disconnected', neutral, 0);
  await radio.setEnabled(true);
  await until('STACKOMA HEAD STATUS state=3 reason=2 ');
  await measure('link restored without rearm', neutral, 0);
  // The controller must not confirm parking if just one drive misses disable.
  await chassis.setProductDeviceState({instanceId:'wheel-rf',patch:{connected:false}});
  const faultStart = traces.primary.length;
  await until('STACKOMA HEAD STATUS state=3 reason=4 ', 'PARK');
  assert.match(traces.chassis, /STOP reason=4 sequence=\d+ disable_ack=0xe/);
  assert.doesNotMatch(traces.primary.slice(faultStart), /PARK confirmed/);
  await measure('failed park', neutral, 0);
  const link = radio.observe();
  assert.ok(link.directions.every(d => d.sent > 0 && !d.dropped));
  console.log(JSON.stringify({
    check:'stackoma-road-digital-control', samples, link,
    headAppSha256:hash(await readFile(join(headBuild, 'stackoma_v6.bin'))),
    chassisAppSha256:hash(await readFile(join(chassisBuild, 'stackoma_v6.bin'))),
    wasmSha256:hash(await read('web/wasm/esp32sim.wasm')),
  }, null, 2));
} finally {
  radio.dispose();
  await Promise.allSettled([head.dispose(), chassis.dispose()]);
}

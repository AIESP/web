import test from 'node:test';
import assert from 'node:assert/strict';
import {manualStartGrade,manualGradeMotion} from '../web/platform/v3/examples/stackoma-v6/manual-grade.js';
import {GROUND_SCENARIOS} from '../web/platform/v3/playground/ground-scenarios.js';

const grade=scenarioId=>manualStartGrade({id:'ground',scenarioId});
test('manual drives use the configured lane slope and direction, not deck height or camera preview',()=>{
  assert.equal(grade('bridge-deck'),0);
  assert.equal(grade('straight-lane'),0);
  assert.equal(grade('hairpin-turn'),0);
  assert.equal(grade('unknown'),0);
  assert.equal(manualStartGrade({id:'water',scenarioId:'hairpin'}),0);
  assert.equal(manualStartGrade(null),0);
  assert(grade('on-ramp')>2&&grade('grade-control')>3&&grade('hairpin')>3);
  assert(grade('mountain-downhill') < -3);
  assert(GROUND_SCENARIOS.every(s=>Number.isFinite(grade(s.id))));
});

function bench(){
  const controller=new AbortController();
  const s={phase:'running',timeS:0,positionM:[0,0,0],speedMps:0};
  const events=[],commands=[];
  let wall=0,active=true;
  const run=extra=>manualGradeMotion({
    durationS:2.4,signal:controller.signal,valid:()=>active,sample:()=>s,
    delay:async ms=>{wall+=ms;if(s.phase==='running')s.timeS+=.05;},now:()=>wall,
    onStage:phase=>events.push(phase),command:async cmd=>commands.push([cmd,s.timeS]),
    renew:async()=>commands.push(['STEER 0',s.timeS]),...extra,
  });
  return {events,run,s,controller,commands,sequence:()=>commands.map(([cmd])=>cmd),change:()=>{active=false;}};
}

for(const durationS of [2.4,10])test('manual grade lease and feedback over '+durationS+' guest seconds',async()=>{
  const b=bench();
  await b.run({durationS});
  const actions=b.sequence();
  assert.deepEqual(actions.slice(0,2),['PARK','CLIMB 0']);
  assert(actions.length>=6&&actions.slice(2,-1).every(cmd=>cmd==='STEER 0'));
  assert.deepEqual(b.events,['securing','moving','parking']);
  assert.equal(actions.at(-1),'PARK');
  const start=b.commands[1][1],end=b.commands.at(-1)[1];
  assert(start>=.5&&end-start>=durationS&&end-start<durationS+.1);
  assert(b.s.timeS-end>=.5);
});

test('wheel acknowledgment alone never starts a rolling chassis or verifies a rolling stop',async()=>{
  for(const durationS of [0,10]){
    const b=bench();
    await assert.rejects(b.run({durationS,delay:async()=>{
      b.s.timeS+=.1;
      b.s.positionM=[0,0,b.s.timeS*.3];
    }}),{code:'GRADE_ROLL'});
    assert.deepEqual(b.sequence(),['PARK']);
  }
  const b=bench();
  b.s.speedMps=NaN;
  await assert.rejects(b.run({durationS:0}),{code:'GRADE_ROLL'});
  assert.deepEqual(b.sequence(),['PARK']);
});

test('a paused manual stop waits for resume, without restarting either controller',async()=>{
  const b=bench();
  b.s.phase='paused';
  let polls=0;
  await b.run({durationS:0,delay:async()=>{
    if(++polls<8){assert.deepEqual(b.commands,[]);return;}
    b.s.phase='running';b.s.timeS+=.1;
  }});
  assert.deepEqual(b.sequence(),['PARK']);
});

test('stop during preflight prevents drive, and stop while moving cancels renewals',async()=>{
  for(const active of [false,true]){
    const b=bench();
    await assert.rejects(b.run({delay:async()=>{
      b.s.timeS+=.1;
      if(!active||b.commands.length>=2)b.controller.abort();
    }}),{name:'AbortError'});
    assert.deepEqual(b.sequence(),active?['PARK','CLIMB 0']:['PARK']);
  }
});

test('a changed project, a stale clock or an invalid pose gets no further drive input',async()=>{
  for(const change of [b=>b.change(),b=>{b.s.timeS=0;},b=>{b.s.positionM=[NaN,0,0];},b=>{b.s.phase='ready';}]){
    const b=bench();
    await assert.rejects(b.run({delay:async()=>{
      b.s.timeS+=.1;
      if(b.commands.length===2)change(b);
    }}),{code:'GRADE_CONTEXT'});
    assert.deepEqual(b.sequence(),['PARK','CLIMB 0']);
  }
});

test('stalled time during securing does not arm, and an expired lease parks without renewal',async()=>{
  const b=bench();
  let wall=0;
  await assert.rejects(b.run({delay:async()=>{wall+=10000;},now:()=>wall}),{code:'GRADE_CLOCK'});
  assert.deepEqual(b.sequence(),['PARK']);
  const c=bench();
  await assert.rejects(c.run({delay:async()=>{
    c.s.timeS+=c.commands.length===2?2:.05;
  }}),{code:'GRADE_LEASE'});
  assert.deepEqual(c.sequence(),['PARK','CLIMB 0','PARK']);
});

test('a failed preflight cannot start a drive, and a failed renewal requests a fresh park',async()=>{
  const a=bench(),b=bench();
  const fail=async()=>{throw Error('no command feedback');};
  await assert.rejects(a.run({command:fail}),/no command feedback/);
  assert.deepEqual(a.events,['securing']);
  await assert.rejects(b.run({renew:fail}),/no command feedback/);
  assert.deepEqual(b.sequence(),['PARK','CLIMB 0','PARK']);
});

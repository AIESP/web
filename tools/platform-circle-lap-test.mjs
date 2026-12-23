import test from 'node:test';
import assert from 'node:assert/strict';
import {circleCourse,coursePoint,createLapMonitor,circleSteering,padMarkings} from '../web/platform/v3/playground/circle-course.js';
import {createGroundNetwork} from '../web/platform/v3/playground/ground-network.js';
import {resolveGroundScenario} from '../web/platform/v3/playground/ground-scenarios.js';
import {createCourseTrials,trialSample} from '../web/platform/v3/playground/trial.js';
import {createToolDiscovery} from '../web/platform/v3/agent/tool-discovery.js';
import {createStackomaLap,isStackomaDrive,legacyStackomaLap} from '../web/platform/v3/examples/stackoma-v6/lap-run.js';
import {confirmedLap,lapEvidence,lapModelNote,lapReadings} from '../web/platform/v3/playground/lap-result.js';
import {lapControlsLocked,runLapFromUi} from '../web/platform/stackoma-lap-entry.js';
import {confirmManualForward} from '../web/platform/v3/examples/stackoma-v6/drive-ui.js';
import {lapCsv} from '../web/platform/v3/examples/stackoma-v6/lap-ui.js';
import {STACKOMA_V6_ASSEMBLY_SHA} from '../web/platform/v3/examples/stackoma-v6/products.js';

test('a long run can evict the Stackoma boot banner without losing manual control',async()=>{
  const calls=[],signal=new AbortController().signal;
  const probe={signal,wait:(match,s,options)=>calls.push([match,s,options]),send:(data,s)=>calls.push([data,s])};
  assert(await confirmManualForward('STACKOMA HEAD MANUAL FORWARD available',probe));
  assert(await confirmManualForward('STACKOMA HEAD commands: STACKOMA FORWARD | REVERSE',probe));
  assert.deepEqual(calls,[]);
  const rolling='STACKOMA HEAD STATUS state=0';
  assert(await confirmManualForward(rolling,probe));
  assert.deepEqual(calls,[['STACKOMA HEAD commands: STACKOMA FORWARD',signal,{fromNow:true,timeoutMs:4000}],['HELP',signal]]);
  const timeout=Object.assign(new Error(),{code:'WAIT_TIMEOUT'});
  assert.equal(await confirmManualForward('STACKOMA HEAD commands: STACKOMA STOP | STACKOMA HELP',
    {...probe,wait:async()=>{throw timeout;}}),false);
  await assert.rejects(confirmManualForward(rolling,{...probe,send:async()=>{throw new Error('cancelled');}}),/cancelled/);
});

test('lap startup and braking are exclusive, but a driver can pause, resume, inspect and stop',()=>{
  for(const stage of ['checking','loading','starting','positioning','preparing','arming','driving','paused','braking']){
    for(const command of ['run_pause','run_start'])assert.equal(lapControlsLocked(stage,command),!['driving','paused'].includes(stage));
    for(const command of ['run_restart','playground_configure','playground_reset_start','firmware_load','playground_trial_start']){
      assert(lapControlsLocked(stage,command));
      assert(!lapControlsLocked(null,command));
    }
    for(const command of ['playground_lap_stop','playground_capture','playground_view','playground_lap_status'])assert(!lapControlsLocked(stage,command));
  }
});

test('a stale run shows its interruption result without restarting or reusing a different project',async()=>{
  let calls=0,id='lap';
  const controller={getContext:()=>({projectId:id})},failure={code:'STALE_CONTEXT'};
  const result={stage:'failed',active:false,reason:'course-changed',passed:false},lap={status:()=>result};
  const execute=async()=>{calls++;throw failure;};
  assert.deepEqual(await runLapFromUi({controller,lap,execute}),result);
  assert.equal(calls,1);
  await assert.rejects(runLapFromUi({controller,execute,lap:{status:()=>({stage:'passed',passed:true})}}),failure);
  await assert.rejects(runLapFromUi({controller,lap,execute:async()=>{throw {code:'NO_FIRMWARE'};}}),{code:'NO_FIRMWARE'});
  assert.equal(await runLapFromUi({controller,execute:async()=>{id='new';throw failure;},lap:{status(){throw Error('wrong session');}}}),undefined);
});

test('lap tool cards distinguish the run, previous readiness, unconfirmed braking and the measured stop',()=>{
  const zh=z=>z,en=(_,e)=>e;
  const stopped={stage:'passed',passed:true,stopped:true,vehicleScale:10,wheelStopConfirmed:true,lapTimeS:41.27,lapDistanceM:35.19,fromStartM:.314};
  assert(confirmedLap(stopped));
  const measured={...stopped,totalSimTimeS:42.23,nativeLapDistanceM:3.519,maxErrorM:.197,nativeTotalDistanceM:3.542};
  assert.deepEqual(lapReadings(measured,zh),[
    ['过线用时','41.27 s'],['含制动用时','42.23 s'],['场地单圈 · 10×','35.19 m'],
    ['原尺寸单圈','3.519 m'],['最大径向偏差','0.20 m'],['停车距起点','0.31 m']
  ]);
  assert.deepEqual(lapReadings({...measured,stopped:false},en),[]);
  assert.deepEqual(lapReadings({...measured,wheelStopConfirmed:false},zh),[]);
  assert.equal(lapReadings(stopped,en).length,3);
  assert.match(lapEvidence({stage:'idle',block:'timeline-recording'},zh)[0],/事件时间轴/);
  assert.match(lapModelNote(measured,false),/Including braking 42.23 s/);
  assert(!confirmedLap({...stopped,stopped:false}));
  assert(!confirmedLap({...stopped,stage:'interrupted'}));
  assert.equal(lapModelNote({...stopped,fromStartM:null},true),'');
  const note=lapModelNote({...stopped,nativeLapDistanceM:3.519,speedMps:.023},true);
  assert.match(note,/设备原尺寸里程 3.519 m/);
  assert.match(note,/单圈场地均速 0.853 m\/s/);
  assert(!note.includes('0.023'));
  assert.deepEqual(lapEvidence(stopped,zh),['过线 41.27 s · 场地 35.19 m (10×)','四轮停稳 · 距起点 0.31 m']);
  assert.deepEqual(lapEvidence({...stopped,wheelStopConfirmed:false},en),['Lap 41.27 s · Course 35.19 m (10×)']);
  const old={stage:'idle',block:'old-firmware'};
  assert.match(lapEvidence(old,zh)[0],/另存/);
  assert.match(lapEvidence(old,zh)[1],/用新版示例新建项目/);
  assert.match(lapEvidence({...old,currentCourse:{playgroundId:'ground'}},en)[1],/New example project/);
  assert.match(lapEvidence({...old,currentCourse:{playgroundId:'water'}},zh)[1],/新建项目 → Stackoma V6/);
  assert.match(lapEvidence({stage:'idle',canStart:true},zh)[0],/仿真 → 场景 → 定圆 → 跑单项/);
  assert.match(lapEvidence({stage:'failed',reason:'link-down',driveIssued:true},en)[0],/Reconnect.*Check that the chassis stopped/);
  assert.equal(lapEvidence({stage:'interrupted',reason:'cancelled',stopped:true},zh)[0],'已取消本次绕圈。 已停稳。');
  assert.deepEqual(lapEvidence({stage:'driving',active:true},zh),[]);
});

const tau=2*Math.PI;
const pose=(timeS,angle,radius,heading=angle)=>({timeS,positionM:coursePoint(angle,radius,.2),
  rotation:[0,Math.sin(heading/2),0,Math.cos(heading/2)]});

test('the guided pad uses the same Y-up start, markings and actual non-colliding gates as the road catalogue',()=>{
  const ground=createGroundNetwork(),zone=ground.zones.find(item=>item.id===circleCourse.zoneId);
  assert.deepEqual(zone.spawn.positionM,coursePoint(0));
  assert.equal(zone.spawn.headingDeg,0);
  assert.equal(ground.zones[0].id,'town');
  const {guidedRun}=resolveGroundScenario(circleCourse.id,ground);
  assert.equal(guidedRun.tool,'playground_lap_run');
  assert.deepEqual(guidedRun.args,{scenarioId:circleCourse.id});
  assert.equal(guidedRun.radiusM,circleCourse.radiusM);
  const cones=ground.objects.filter(o=>o.testFixtureId===circleCourse.id&&o.cone);
  assert.ok(cones.length>=12);
  for(const cone of cones){
    const [x,,z]=cone.positionM;
    const distance=Math.hypot(x-circleCourse.x,z-circleCourse.z);
    assert.ok(cone.solid&&distance-cone.radiusM>circleCourse.radiusM+circleCourse.halfWidthM);
  }
  const pad=ground.objects.find(o=>o.id==='mechanical-apron'),marks=padMarkings();
  assert.ok(pad.solid);
  assert.equal(new Set(marks.map(p=>p.id)).size,marks.length);
  assert.ok(marks.length>450);
  for(const mark of marks){
    assert.equal(mark.solid,false);
    assert.equal(mark.role,'paint');
    for(const i of [0,2])assert.ok(Math.abs(mark.positionM[i]-pad.positionM[i])<pad.sizeM[i]/2);
  }
});

test('time, odometry and three gates use the physical trajectory, including the ±π wrap and the finish crossing',()=>{
  const lap=createLapMonitor();
  const sign=[];
  for(let i=0;i<=361;i++){
    const result=lap.sample(pose(50+i/10,i*tau/360));
    assert.equal(result.failure,null);
    if(i<360)assert.equal(result.crossed,false);
    if(i%45===0)sign.push(result.checkpoints);
  }
  const end=lap.read();
  assert.deepEqual(sign,[0,0,1,1,2,2,3,3,4]);
  assert.equal(end.crossed,true);
  assert.equal(end.progress,1);
  assert.ok(Math.abs(end.distanceM-circleCourse.radiusM*tau*361/360)<.002);
  assert.ok(end.maxErrorM<1e-10);
  assert.ok(end.fromStartM<.1);
  const points=lap.trace();
  assert.ok(points.length>=180&&points.length<=640);
  assert.match(lapCsv(points),/^time_s,course_x_m,course_z_m,course_speed_m_s,radial_error_m\r\n0\.00000,-51\.50000,50\.00000,/);
  points[0].x=0;
  assert.notEqual(lap.trace()[0].x,0);
});

test('starting slightly ahead of the timing line cannot shorten the required lap',()=>{
  const lap=createLapMonitor();
  for(let i=0;i<=360;i++)lap.sample(pose(i/10,.05+i*(tau-.04)/360));
  assert.equal(lap.read().crossed,false);
  assert.equal(lap.sample(pose(36.4,tau+.06)).crossed,true);
});

test('stationary wheels, a teleport, reverse motion, resets and invalid sensors cannot pass',()=>{
  for(const [failure,samples] of [
    ['wrong-start',[pose(0,.3)]],['wrong-start',[pose(0,0,5.5,1)]],
    ['wrong-way',[pose(0,0),pose(.5,-.2)]],['wrong-way',[pose(0,0),pose(.6,.25),pose(1,.08)]],
    ['off-course',[pose(0,0),pose(.8,.08,6.9)]],
    ['discontinuous',[pose(1,0),pose(1.1,tau/4)]],
    ['discontinuous',[pose(1,0),pose(0,0)]],['discontinuous',[pose(0,0),pose(2,.14)]],
    ['no-pose',[{...pose(1,0),rotation:[0,0,0,0]}]],['no-pose',[{...pose(1,0),positionM:[0,0,NaN]}]],
  ]){
    const lap=createLapMonitor();
    for(const s of samples)lap.sample(s);
    assert.equal(lap.read().failure,failure);
    assert.equal(lap.sample(pose(2,0)).crossed,false);
  }
  const still=createLapMonitor();
  for(let i=0;i<=71;i++)still.sample({...pose(i,0),speedMps:1});
  assert.equal(still.read().failure,'timeout');
  assert.equal(still.read().distanceM,0);
});

test('steering targets the measured tangent and radius within signed firmware bounds',()=>{
  const yaw=(headingError,offsetM)=>circleSteering({headingError,offsetM});
  assert.equal(yaw(0,0),255);
  assert.ok(yaw(.08,0)>255);
  assert.ok(yaw(0,.25)>255);
  assert.ok(yaw(-.1,-.25)<255);
  assert.equal(yaw(1.5,.9),600);
  assert.equal(yaw(-2,-1),-600);
});

test('guided recordings use native distances, isolate sessions and attach their own assessment to the trial export',()=>{
  const trials=createCourseTrials();
  const push=(timeS,z)=>trials.ingest(trialSample({timeS,body:{positionM:[0,0,z],linearVelocityMps:[0,0,-.1],rotation:[0,0,0,1]}}));
  push(0,0);
  const manual=trials.start({metric:'horizontalDistanceM'},{});
  assert.throws(()=>trials.finishLap(manual.id,{}),{code:'TRIAL_CHANGED'});
  push(.1,-.01);trials.finish();
  const current=trials.start({metric:'horizontalDistanceM'},{measurement:'guided-lap',vehicleScale:10});
  assert.equal(trials.guided,true);assert.equal(trials.recordingId,current.id);
  assert.throws(()=>trials.finishLap(manual.id,{}),{code:'TRIAL_CHANGED'});
  push(.2,-.02);push(.3,-.03);
  const result=trials.finishLap(current.id,{passed:false,stage:'interrupted',reason:'cancelled'});
  assert.equal(result.outcome,'interrupted');
  assert.equal(trials.export(current.id).assessment.reason,'cancelled');
  assert.ok(Math.abs(result.metrics.horizontalDistanceM-.02)<1e-6);
  assert.equal(trials.status().history[1].outcome,'recorded');
  assert.equal(trials.recording,false);assert.equal(trials.recordingId,null);
});

test('a lap command is discoverable even when several other domains come first',()=>{
  const tools=['project_context','run_start','playground_presets','playground_configure','playground_status',
    'playground_course','playground_view','playground_capture','playground_lap_run','playground_lap_stop','playground_lap_status'];
  for(const prompt of ['把小车放到仿真场地，启动双主控固件跑一圈并截图','Drive the car on the playground for one lap','定圆绕圈后停车']){
    const set=createToolDiscovery(tools.map(name=>({name,description:name})),{prompt});
    const names=set.providerRequest({}).tools.map(item=>item.name);
    for(const name of tools.slice(-3))assert.ok(names.includes(name),prompt);
  }
});

function example(){
  return {scene:{productId:'m5stack-k151'},models:[{id:'stackoma-v6',kind:'imported-mesh',assetId:'mesh'}],
    resources:[{id:'mesh',sha256:STACKOMA_V6_ASSEMBLY_SHA}],workspace:{},controllers:{
      targets:[{id:'primary'},{id:'chassis',scene:{productId:'m5stack-k010-v11'}}],
      links:[{id:'control-radio',kind:'esp-now-logical'}]}};
}

test('preflight refuses unrelated devices, old projects, active measurement or other venues before sending drive input',async()=>{
  for(const reason of ['unsupported','old-firmware','link-down','recording','manual-drive','other-venue']){
    const doc=example();
    assert.ok(isStackomaDrive(doc));
    if(reason==='unsupported')doc.controllers.targets.push({id:'extra'});
    if(reason==='old-firmware'){
      doc.build={selection:{type:'import'}};
      doc.files={'firmware/primary/main/head.c':'STACKOMA HEAD MANUAL FORWARD'};
      doc.controllers.targets[1].system={plant:{bodies:[{id:'wheel-rf',collision:{heightM:.05334}}]}};
      assert.equal(legacyStackomaLap(doc),true);
    }
    if(reason==='other-venue')doc.workspace.playground={id:'water'};
    const initial=structuredClone(doc);
    const driver=createStackomaLap({project:{get:()=>doc,getContext:()=>({projectId:'test'})},
      runtimes:{observe:async()=>({targets:doc.controllers.targets,logicalLinks:[{id:'control-radio',enabled:reason!=='link-down'}]})},
      manualBusy:()=>reason==='manual-drive',playground:()=>({vehicleSample:()=>({recording:reason==='recording'})})});
    if(reason==='old-firmware'||reason==='unsupported'){
      const preflight=driver.status();
      assert.equal(preflight.canStart,false);
      assert.equal(preflight.block,reason);
      assert.match(preflight.nextStep,reason==='old-firmware'?/用新版示例新建项目/:/StackChan \+ Core2/);
    }
    const result=await driver.run({signal:new AbortController().signal,check(){}});
    assert.equal(result.passed,false);assert.equal(result.driveIssued,false);assert.equal(result.reason,reason);
    assert.deepEqual(doc,initial);
    driver.dispose();
  }
});

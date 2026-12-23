import test from 'node:test';
import assert from 'node:assert/strict';
import {hairpinCourse as course,hairpinPoint,hairpinPath,hairpinMarkings,hairpinProjection,
  createHairpinMonitor,hairpinSteering} from '../web/platform/v3/playground/hairpin-course.js';
import {fitCourseView} from '../web/platform/v3/playground/vehicle-scale.js';
import {createGroundNetwork} from '../web/platform/v3/playground/ground-network.js';
import {resolveGroundScenario} from '../web/platform/v3/playground/ground-scenarios.js';
import {createStackomaLap} from '../web/platform/v3/examples/stackoma-v6/lap-run.js';
import {STACKOMA_V6_ASSEMBLY_SHA} from '../web/platform/v3/examples/stackoma-v6/products.js';
import {lapCsv} from '../web/platform/v3/examples/stackoma-v6/lap-ui.js';
import {confirmedLap,lapEvidence,lapProblem,lapReadings,lapModelNote} from '../web/platform/v3/playground/lap-result.js';
import {runLapFromUi} from '../web/platform/stackoma-lap-entry.js';
import {taskFocus,createToolDiscovery} from '../web/platform/v3/agent/tool-discovery.js';
import {taskInstructions} from '../web/platform/v3/agent/task-instructions.js';

const zh=(a,b)=>a,en=(a,b)=>b;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' / '+b);
const pose=(station,timeS=station,offset=0,yawError=0)=>{
  const positionM=hairpinPoint(station,offset,.24);
  const angle=Math.PI/2-Math.min(Math.PI,Math.max(0,(station-16)/5.25))-yawError;
  return {timeS,positionM,rotation:[0,Math.sin(angle/2),0,Math.cos(angle/2)],speedMps:1};
};
function drive(){
  const monitor=createHairpinMonitor();
  for(let i=0;i<=486;i++)monitor.sample(pose(i/10,i/10+2,.1*Math.sin(i/20)));
  return monitor;
}
test('the flat hairpin is a separate solid pad with unobstructed launch, smooth paint and matching world coordinates',()=>{
  const ground=createGroundNetwork(),item=resolveGroundScenario(course.id,ground);
  assert.equal(item.zoneId,'hairpin-pad');
  assert.equal(item.guidedRun.args.scenarioId,course.id);
  assert.deepEqual(item.spawn.positionM,hairpinPoint(0));
  assert.equal(item.spawn.headingDeg,90);
  for(const id of ['hairpin','mountain-hairpin-meeting']){
    const mountain=resolveGroundScenario(id,ground);
    assert.equal(mountain.zoneId,'hairpin');
    if(id==='hairpin')assert.deepEqual(mountain.guidedRun.args,{scenarioId:'hairpin'});
    else assert(!mountain.guidedRun,'The meeting task needs oncoming traffic and remains separate.');
    assert.notDeepEqual(mountain.spawn.positionM,item.spawn.positionM);
  }
  const pad=ground.objects.find(o=>o.id==='hairpin-apron'),marks=hairpinMarkings();
  assert(pad.solid);
  assert.equal(new Set(marks.map(m=>m.id)).size,marks.length);
  for(const mark of marks){
    assert.equal(mark.solid,false);
    for(const axis of [0,2])assert(Math.abs(mark.positionM[axis]-pad.positionM[axis])<pad.sizeM[axis]/2);
  }
  const cones=ground.objects.filter(o=>o.cone&&o.testFixtureId===course.id);
  assert(cones.length>=16);
  for(const cone of cones){
    assert(cone.solid);
    assert(Math.abs(hairpinProjection(cone.positionM).offsetM)>course.laneWidthM/2+cone.radiusM);
  }
  const path=hairpinPath();
  assert.deepEqual(path,ground.testFixtures[course.zoneId].pathM);
  for(let i=2;i<path.length-1;i++)assert(Math.hypot(path[i][0]-path[i-1][0],path[i][2]-path[i-1][2])<.27);
  const view=item.view,portrait=fitCourseView(view,.65);
  assert.deepEqual(portrait.targetM,view.targetM);
  assert(portrait.eyeM[1]>view.eyeM[1]*2);
  assert.equal(fitCourseView(view,2.2),view);
  assert.equal(fitCourseView(portrait,.5),portrait); // an explicit user pose is preserved.
});

test('station, right-hand offset and tangent are continuous on both straights and the complete turn',()=>{
  close(course.lengthM,32+5.25*Math.PI);
  for(const d of [-.3,0,8,15.999,16,16.001,...course.gatesM,41,course.lengthM,course.lengthM+.35]){
    for(const offset of [-.75,0,.75]){
      const p=hairpinProjection(hairpinPoint(d,offset));
      close(p.stationM,d);close(p.offsetM,offset);
      close(p.tangent,Math.PI/2-Math.min(Math.PI,Math.max(0,(d-16)/5.25)));
    }
  }
  const steer=(stationM,offsetM=0,headingError=0)=>hairpinSteering({stationM,offsetM,headingError});
  assert.equal(steer(0),0);assert.equal(steer(15.8),-267);
  assert.equal(steer(24),-267);assert.equal(steer(course.lengthM),0);
  assert(steer(1,.2)>0&&steer(1,-.2)<0);
  assert.equal(steer(24,0,-1),-600);
});

test('timing lines capture observed samples and CSV reports measured lateral error, not circle radius',()=>{
  const monitor=drive(),m=monitor.read(),trace=monitor.trace();
  assert.equal(m.failure,null);assert(m.crossed);assert.equal(m.checkpoints,3);
  assert.deepEqual(m.gates.map(g=>g.id),['entry','apex','exit']);
  assert(m.distanceM>48&&m.distanceM<49);
  assert(m.fromStartM>10&&m.fromFinishM<.2);
  for(const [i,g] of m.gates.entries()){
    close(g.elapsedS,trace.find(p=>p.stationM>=course.gatesM[i]).timeS-2);
    assert.equal(g.speedMps,1);
  }
  m.gates[0].elapsedS=0;trace[0].stationM=-1;
  assert.equal(monitor.read().gates[0].elapsedS,16);assert.equal(monitor.trace()[0].stationM,0);
  const csv=lapCsv(monitor.trace(),course.id).trim().split('\r\n');
  assert.equal(csv[0],'time_s,course_x_m,course_z_m,course_speed_m_s,lateral_error_m,station_m,heading_error_deg');
  assert.equal(csv.length,trace.length+1);
  assert.equal(csv[1].split(',')[0],'0.00000');
  assert(csv.some(row=>Number(row.split(',')[4])<0));
  assert.match(lapCsv([trace[0]]),/radial_error_m/);
});

test('a shortcut, reversal, stale sample, invalid height or upside-down body cannot pass',()=>{
  for(const [failure,series] of [
    ['wrong-start',[pose(.6)]],['wrong-start',[pose(0,0,0,.5)]],
    ['no-pose',[pose(0),{...pose(.1),rotation:[0,0,0,0]}]],
    ['no-pose',[{...pose(0),timeS:NaN}]],
    ['wrong-way',[pose(0),pose(1),pose(.4,1.5)]],
    ['discontinuous',[pose(0),pose(.1,0)]],['discontinuous',[pose(0),pose(.1,2)]],
    ['discontinuous',[pose(0),pose(0,0,0,.1)]],
    ['discontinuous',[pose(0),pose(course.lengthM,1)]],
    ['off-road',[{...pose(0),positionM:hairpinPoint(0,0,1.79)}]],
    ['off-road',[{...pose(0),positionM:hairpinPoint(0,0,-.1)}]],
    ['off-road',[pose(0),{...pose(0),rotation:[1,0,0,0]}]],
    ['off-course',[pose(0),pose(.5,.5,.76)]],
    ['timeout',Array.from({length:112},(_,i)=>pose(i*.1,i))],
  ]){
    const monitor=createHairpinMonitor();
    for(const point of series)monitor.sample(point);
    assert.equal(monitor.read().failure,failure);
    assert.equal(monitor.sample(pose(course.lengthM)).crossed,false);
  }
  const monitor=createHairpinMonitor();
  monitor.sample(pose(0));
  assert.equal(monitor.sample({...pose(0),rotation:pose(0).rotation.map(n=>-n)}).samples,1);
  assert.equal(monitor.sample(pose(1,1,.75)).failure,null);
  const past=drive();
  assert.equal(past.sample(pose(48.7,50.7,0,13*Math.PI/180)).failure,'exit-heading');
});

test('a hairpin result requires its own timed gates, heading, pause, wheel feedback and measured finish',()=>{
  const m=drive().read();
  const result={stage:'passed',passed:true,scenarioId:course.id,stopped:true,wheelStopConfirmed:true,simulationPaused:true,
    crossed:true,checkpoints:3,gates:m.gates,vehicleScale:10,lapTimeS:m.elapsedS,lapDistanceM:m.distanceM,
    maxErrorM:m.maxErrorM,headingErrorDeg:5,fromFinishM:.26,fromStartM:10.5};
  assert(confirmedLap(result));
  assert.match(lapModelNote(result,true),/平地右转发卡弯/);
  assert(!lapModelNote(result,true).includes('单圈'));
  assert.match(lapReadings(result,zh).flat().join(' '),/停车距终点 0.26 m.*进弯.*弯心.*出弯/);
  assert.match(lapEvidence(result,en).join(' '),/Hairpin finish.*From finish 0.26 m/);
  for(const changed of [{crossed:false},{passed:false},{stopped:false},{simulationPaused:false},{wheelStopConfirmed:false},
    {vehicleScale:1},{reason:'stop-unconfirmed'},{gates:[{...m.gates[0],speedMps:null},...m.gates.slice(1)]},
    {gates:[]},{gates:[m.gates[1],m.gates[0],m.gates[2]]},{maxErrorM:.751},{headingErrorDeg:-13},
    {checkpoints:2},{fromFinishM:null},{fromFinishM:1.01},{lapTimeS:111},{lapDistanceM:0}]){
    const invalid={...result,...changed};
    assert(!confirmedLap(invalid));
    assert.equal(lapModelNote(invalid,true),'');
    assert.deepEqual(lapEvidence(invalid,en),[]);
  }
  assert.match(lapProblem({...result,reason:'drive-fault',driveFaultReason:2},zh),/指令超时/);
  assert.match(lapProblem({...result,reason:'finish-missed'},zh),/距终点/);
  assert.match(lapProblem({...result,reason:'off-course'},en),/0.75/);
});

test('a failed pre-arm load cannot be reported as a project change or circle result',async()=>{
  const value={scene:{productId:'m5stack-k151'},models:[{id:'stackoma-v6',kind:'imported-mesh',assetId:'mesh'}],
    resources:[{id:'mesh',sha256:STACKOMA_V6_ASSEMBLY_SHA}],workspace:{},controllers:{
      targets:[{id:'primary'},{id:'chassis',scene:{productId:'m5stack-k010-v11'}}],
      links:[{id:'control-radio',kind:'esp-now-logical'}]}};
  const project={get:()=>value,getContext:()=>({projectId:'test',epoch:5})};
  const missing={waitFor:async()=>{throw Object.assign(new Error('No firmware'),{code:'WAIT_TIMEOUT'});}};
  const driver=createStackomaLap({project,runtimes:{get:()=>missing,observe:async()=>({
    targets:value.controllers.targets.map(t=>({...t,status:'ready'})),logicalLinks:[{id:'control-radio',enabled:true}],
  })},playground:()=>({vehicleSample:()=>({})})});
  try{
    assert.equal(driver.status(course.id).plannedOnStart.scenarioId,course.id);
    assert.equal(driver.status().plannedOnStart.scenarioId,'circle-lap');
    assert.throws(()=>driver.status('mountain-hairpin-meeting'),/Unknown guided route/);
    assert.throws(()=>driver.run({scenarioId:'mountain-hairpin-meeting'}),/Unknown guided route/);
    const invoke=async(name,args)=>{
      assert.equal(name,'playground_lap_run');assert.equal(args.scenarioId,course.id);
      return driver.run({...args,signal:new AbortController().signal,check(){},async start(){},async pause(){}});
    };
    const failure=await runLapFromUi({execute:invoke,controller:project,lap:driver,scenarioId:course.id});
    assert.equal(failure.reason,'no-firmware');assert.equal(failure.driveIssued,false);
    assert.equal(driver.status().scenarioId,course.id);
    assert.equal(driver.status('circle-lap').stage,'idle');
  }finally{driver.dispose();}
});

test('mountain hairpins are the default while flat practice, preview and readiness stay distinct',()=>{
  const tools=['playground_lap_run','playground_lap_stop','playground_lap_status','playground_course','playground_view']
    .map(name=>({name,inputSchema:{type:'object'}}));
  for(const prompt of ['帮 Stackoma 跑个发卡弯','让小车试跑发夹弯并截图','来个发卡弯','试试发卡弯','Drive the robot around a hairpin',
    'Run a hairpin test and show me the results','跑发卡弯，读回分段成绩','再跑一次发卡弯并和上次对比']){
    const discovery=createToolDiscovery(tools,{prompt}),focus=taskFocus(prompt);
    assert(focus.lap&&focus.driveRequested&&!focus.ready&&!focus.previewOnly,prompt);
    assert.equal(focus.routeId,'hairpin');
    assert(discovery.snapshot().enabledNames.includes('playground_lap_run'));
    assert.match(taskInstructions(prompt,discovery,false),/"scenarioId":"hairpin"/);
  }
  for(const prompt of ['只预览发卡弯','仅看发夹弯','show the hairpin on the map','只看一下山路发夹弯',
    'Preview the hairpin test','Show me the hairpin test','查看发卡弯测试']){
    assert(taskFocus(prompt).previewOnly,prompt);
    assert(!createToolDiscovery(tools,{prompt}).snapshot().enabledNames.includes('playground_lap_run'));
  }
  for(const prompt of ['上次跑发卡弯用时多少？','展示发卡弯的试跑结果','上次跑一圈的成绩',
    'What was the time of the last hairpin test?','Show me the hairpin test results']){
    const focus=taskFocus(prompt);
    assert(focus.readOnly&&focus.reviewRun&&!focus.driveRequested&&!focus.previewOnly,prompt);
    const discovery=createToolDiscovery([...tools,{name:'playground_trial_read',inputSchema:{type:'object'}}],{prompt});
    assert.deepEqual(discovery.snapshot().enabledNames,['playground_lap_status','playground_trial_read']);
    assert.match(taskInstructions(prompt,discovery,false),/matching assessment.scenarioId/);
  }
  for(const prompt of ['能跑发卡弯吗？','发卡弯能不能跑，先别开车','Can Stackoma run the hairpin?']){
    assert(taskFocus(prompt).ready,prompt);
    assert.deepEqual(createToolDiscovery(tools,{prompt}).snapshot().enabledNames,['playground_lap_status']);
  }
  assert(!taskFocus('山路发夹弯对向会车').lap);
  assert.equal(taskFocus('盘山公路发卡弯').routeId,'hairpin');
  assert.equal(taskFocus('跑一圈').routeId,'road-series');
  assert.equal(taskFocus('定圆绕圈').routeId,'circle-lap');
  assert.equal(taskFocus('跑平地发卡弯').routeId,course.id);
});

test('choosing a guided start permits configuration without authorizing a drive',()=>{
  const tools=['playground_lap_run','playground_lap_stop','playground_lap_status','playground_course','playground_view',
    'playground_presets','playground_configure','playground_status','run_start'].map(name=>({name,inputSchema:{type:'object'}}));
  for(const [prompt,id] of [
    ['把地面试验场起点设在发卡弯测试，切换到雨夜湿路，先不要启动。','hairpin'],
    ['设置发卡弯的起点，不要启动固件','hairpin'],
    ['把定圆换成发卡弯','hairpin'],
    ['把定圆换成平地发卡弯','hairpin-turn'],
    ['把起点从发卡弯换到定圆试验区','circle-lap'],
    ['Set the start at the hairpin test. Do not drive.','hairpin'],
    ['Switch from the hairpin to the circle pad','circle-lap'],
  ]){
    const d=createToolDiscovery(tools,{prompt}),f=taskFocus(prompt);
    assert(f.setupOnly&&!f.readOnly&&!f.ready&&!f.driveRequested,prompt);
    assert.equal(f.routeId,id,prompt);
    assert.deepEqual(d.snapshot().enabledNames.sort(),['playground_configure','playground_course','playground_presets','playground_status','playground_view']);
    const note=taskInstructions(prompt,d,false);
    assert(note.includes('scenarioId="'+id+'"')&&note.includes('Do not launch firmware or drive.'));
  }
  for(const prompt of ['只预览发卡弯，不设置起点','只读，设置发卡弯测试起点','如何把起点设为发卡弯？',
    '查看发卡弯的起点设置','帮我检查发卡弯起点设置','Show the start setup for the hairpin','能否把发卡弯设为起点']){
    const f=taskFocus(prompt);assert(!f.setupOnly&&!f.driveRequested,prompt);
  }
  assert(taskFocus('设置起点为发卡弯，然后跑一次').driveRequested);
});

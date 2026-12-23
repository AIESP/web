import assert from 'node:assert/strict';
import test from 'node:test';
import {TRIAL_HISTORY_LIMIT,createCourseTrials,trialSample,trialCsv,validateTrialRule,trialControllerEvidence} from '../web/platform/v3/playground/trial.js';
import {isProjectError} from '../web/platform/v3/project.js';
import {courseSuggestion} from '../web/platform/v3/playground/course-picker.js';
import {vehicleObserverView,vehicleStartView,translatedObserverView,vehicleYaw} from '../web/platform/v3/playground/vehicle-scale.js';
import {playgroundPreset} from '../web/platform/v3/playground/presets.js';
import {listCourseScenarios} from '../web/platform/v3/playground/scenario-catalog.js';
import {createProductPlant} from '../web/platform/v3/system/product-plant.js';
import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';
import {createFlightPlant} from '../web/wasm/stampfly-flight.js';

const sample=(timeS,positionM=[0,0,0],voltageV=12,extra={})=>trialSample({timeS,voltageV,
  body:{positionM,linearVelocityMps:[0,0,0],rotation:[0,0,0,1],...extra}});
const context={conditions:{id:'ground',scenarioId:'straight-lane'},controllerId:'chassis',vehicleScale:10};
const code=name=>error=>isProjectError(error)&&error.code===name;
const near=(actual,expected,tolerance=1e-6)=>assert.ok(Math.abs(actual-expected)<=tolerance,actual+' vs '+expected);
const closeVector=(a,b)=>a.forEach((value,i)=>near(value,b[i]));

test('trial samples use the guest clock, reject invalid poses and distinguish missing data from zero',()=>{
  assert.equal(sample(NaN),null);
  assert.equal(sample(-1),null);
  assert.equal(sample(0,[0,1,NaN]),null);
  const raw={timeS:0,body:{positionM:[1,0,0]}},first=trialSample(raw);
  raw.body.positionM[0]=100;
  assert.deepEqual(first.positionM,[1,0,0]);
  assert.equal(first.headingXZ,null);
  assert.equal(first.tiltDeg,null);
  assert.equal(first.speedMps,null);
  assert.equal(first.voltageV,null);
  assert.equal(sample(0,[1,0,0],0).voltageV,0);
  const tilted=sample(10,undefined,12,{rotation:[1,0,0,1],linearVelocityMps:[3,4,0]});
  near(tilted.tiltDeg,90);
  assert.equal(tilted.headingXZ,null);
  assert.equal(tilted.speedMps,5);
});

test('limits are finite, inclusive, typed and do not create an invalid trial',()=>{
  const recorder=createCourseTrials();
  assert.throws(()=>recorder.start({},context),code('TRIAL_NOT_READY'));
  assert.throws(()=>recorder.finish(),code('NO_ACTIVE_TRIAL'));
  assert.throws(()=>recorder.read(4),code('UNKNOWN_TRIAL'));
  recorder.ingest(sample(0));
  for(const invalid of [{metric:'__proto__'},{metric:'constructor'},{min:2,max:1},{min:'4'},{max:NaN},{max:Infinity},{min:null}]){
    assert.throws(()=>recorder.start(invalid,context),code('INVALID_TRIAL_RANGE'));
  }
  for(const durationS of [0,.02,NaN,86401,'3'])assert.throws(()=>validateTrialRule({durationS}),code('INVALID_TRIAL_DURATION'));
  assert.equal(recorder.recording,false);
  const start=recorder.start({min:5,max:5},context);
  assert.equal(start.rule.metric,'horizontalDisplacementM');
  assert.throws(()=>recorder.start(),code('TRIAL_IN_PROGRESS'));
  recorder.ingest(sample(0,[1,0,0]));
  assert.equal(recorder.status().current.samples,1);
  recorder.ingest(sample(1,[3,12,-4],11,{linearVelocityMps:[1,0,0]}));
  const result=recorder.finish();
  assert.equal(result.outcome,'passed');
  assert.equal(result.value,5);
  assert.equal(result.metrics.forwardDisplacementM,4);
  assert.equal(result.metrics.distanceM,13);
  assert.equal(result.metrics.verticalM,12);
  assert.equal(result.metrics.minVoltageV,11);
  assert.equal(result.metrics.peakSpeedMps,1);
  assert.equal(result.context.vehicleScale,10);
  assert.equal(result.samples,2);
  result.context.conditions.id='water';
  assert.equal(recorder.read(1).context.conditions.id,'ground');
});

test('signed progress uses the initial heading only and distinguishes reversal from lateral or vertical movement',()=>{
  const r=createCourseTrials();
  r.ingest(sample(4,[5,2,1],12,{rotation:[0,1,0,1]}));
  r.start({metric:'forwardDisplacementM',min:0},context);
  r.ingest(sample(5,[8,5,7]));
  const end=r.finish();
  assert.equal(end.outcome,'failed');
  near(end.value,-3);
  assert.ok(end.metrics.horizontalDisplacementM>6);
  const s=sample(7,undefined,12,{rotation:[0,0,0,0]});
  r.ingest(s);
  r.start({metric:'forwardDisplacementM',min:0},context);
  r.ingest(sample(8));
  assert.equal(r.finish().outcome,'insufficient');
});

test('a timed trial waits for a real sample past the deadline, counts no pause time and cannot pass early',()=>{
  const r=createCourseTrials();
  r.ingest(sample(.1));
  r.start({durationS:.2,min:0},context);
  r.ingest(sample(.1));
  r.ingest(sample(.25));
  assert.equal(r.recording,true);
  r.ingest(sample(.3));
  assert.equal(r.recording,false);
  assert.equal(r.read().outcome,'passed');
  r.start({durationS:.25,min:0},context);
  r.ingest(sample(.61));
  assert.equal(r.read().last.timeS,.61);
  r.start({durationS:1,min:0},context);
  r.ingest(sample(.8));
  const early=r.finish();
  assert.equal(early.outcome,'interrupted');
  assert.equal(early.reason,'early-finish');
});

test('missing feedback never passes numerical limits and blank bounds only record',()=>{
  const r=createCourseTrials();
  r.ingest(sample(0));
  r.start({metric:'minVoltageV',min:0},context);
  assert.equal(r.finish().outcome,'insufficient');
  r.start({metric:'minVoltageV',min:0},context);
  r.ingest(sample(2,undefined,null));
  r.ingest(sample(3,undefined,11));
  assert.equal(r.finish().outcome,'insufficient');
  const first=r.start({},{conditions:{id:'water'},vehicleScale:4});
  assert.equal(first.rule.metric,'distanceM');
  r.ingest(sample(4,[0,0,-1]));
  r.ingest(sample(5));
  const result=r.finish();
  assert.equal(result.metrics.distanceM,2);
  assert.equal(result.metrics.displacementM,0);
  assert.equal(result.outcome,'recorded');
});

test('clock reversal, configuration changes or invalid feedback interrupt a run and prevent mixed results',()=>{
  for(const reason of ['clock-reset','conditions','runtime','reposition','no-sample']){
    const r=createCourseTrials();
    r.ingest(sample(2));
    r.start({max:1},context);
    r.ingest(sample(4));
    if(reason==='clock-reset')r.ingest(sample(0));
    else if(reason==='no-sample')r.ingest(null);
    else r.invalidate(reason);
    assert.equal(r.read().reason,reason);
    assert.equal(r.read().outcome,'interrupted');
    assert.equal(r.ready,reason==='clock-reset');
    assert.equal(r.recording,false);
    r.clear();
    assert.equal(r.status().history.length,0);
  }
});

test('bounded traces preserve endpoints, all-sample peaks, paging, CSV units and most recent eight runs',()=>{
  const r=createCourseTrials();
  r.ingest(sample(0));
  r.start({metric:'peakSpeedMps',max:20},context);
  for(let i=1;i<=8223;i++)r.ingest(sample(i,[0,0,-i],12,{linearVelocityMps:[0,0,i===5001?30:1]}));
  const completed=r.finish(),report=r.export(completed.id);
  assert.equal(report.samples,8224);
  assert.equal(report.outcome,'failed');
  assert.equal(report.value,30);
  assert.equal(report.metrics.distanceM,8223);
  assert.ok(report.stored<=2048);
  assert.equal(report.points.length,report.stored);
  assert.equal(report.points[0].timeS,0);
  assert.equal(report.points.at(-1).timeS,8223);
  assert.equal(report.frame,'device-m-y-up');
  assert.deepEqual(r.read(1,{limit:2,offset:3}).points,report.points.slice(3,5));
  const csv=trialCsv(report).trim().split('\r\n');
  assert.equal(csv.length,report.stored+1);
  assert.ok(csv[0].includes('forwardDisplacementM'));
  assert.equal(csv.at(-1).split(',').at(-1),'10');
  for(let i=1;i<=TRIAL_HISTORY_LIMIT;i++){r.start({},context);r.ingest(sample(8223+i));r.finish();}
  assert.throws(()=>r.read(1),code('UNKNOWN_TRIAL'));
  assert.deepEqual(r.status().history.map(item=>item.id),Array.from({length:TRIAL_HISTORY_LIMIT},(_,i)=>TRIAL_HISTORY_LIMIT+1-i));
  assert(TRIAL_HISTORY_LIMIT>=9,'Retain every road trial for a full comparison');
});

test('following changes observer translation only and scales framing to the displayed vehicle',()=>{
  const a=vehicleObserverView({positionM:[1,2,3]},1),b=vehicleObserverView({positionM:[1,2,3]},10);
  near((b.eyeM[0]-1)/(a.eyeM[0]-1),10);
  const before={eyeM:[3,6,-5],targetM:[1,2,4]};
  const after=translatedObserverView(before,[1,2,3],[2,4,2]);
  assert.deepEqual(after,{eyeM:[4,8,-6],targetM:[2,4,3]});
  assert.deepEqual(before.eyeM,[3,6,-5]);
});

test('Stackoma returns to a course start with zero speed and fresh encoder windows, preserving charge and clock',async()=>{
  const plant=await createProductPlant(createStackomaV6PlantSpec());
  const drive=['rf','lf','lr','rr'].map(id=>({instanceId:'wheel-'+id,enabled:true,targetSpeedRadS:1.831,currentLimitA:.2,supplyVoltageV:12}));
  try{
    for(const id of ['ground','water']){
      const scenarioId=id==='ground'?'straight-lane':listCourseScenarios({preset:playgroundPreset(id)}).scenarios[0].id;
      const config={id,scenarioId,vehicleScale:10};
      const reference=plant.setPlayground(config);
      for(let i=0;i<110;i++)plant.step({drive});
      const prior=plant.snapshot();
      assert.ok(prior.driveFeedback.some(row=>Math.abs(row.speedRadS)>.1));
      const unchanged=plant.setPlayground({...config,parameters:{windSpeedMps:1}});
      assert.deepEqual(unchanged.driveFeedback,prior.driveFeedback);
      const after=plant.setPlayground(config,{reposition:true});
      assert.equal(after.step,prior.step);
      assert.equal(after.simTimeS,prior.simTimeS);
      assert.deepEqual(after.battery,prior.battery);
      closeVector(after.playground.worldVehicle.positionM,reference.playground.worldVehicle.positionM);
      for(const body of after.bodies)closeVector(body.linearVelocityMps,[0,0,0]);
      for(const wheel of after.driveFeedback)near(wheel.speedRadS,0);
    }
  }finally{plant.dispose();}
});

test('StampFly repositions in NED without rewinding firmware or resetting PWM',()=>{
  const plant=createFlightPlant(),scenarioId=listCourseScenarios({preset:playgroundPreset('air')}).scenarios[0].id;
  const config={id:'air',scenarioId,vehicleScale:2};
  plant.setPlayground(config);
  const reference=plant.snapshot();
  plant.setMotors(Array.from({length:4},()=>({duty:.2,frequencyHz:20000})));
  plant.advanceTo(24e6);
  const prior=plant.snapshot();
  assert.notDeepEqual(prior.positionM,reference.positionM);
  plant.setPlayground(config,{reposition:true});
  const after=plant.snapshot();
  assert.equal(after.cycle,prior.cycle);
  assert.equal(after.guestTime,prior.guestTime);
  assert.deepEqual(after.positionM,reference.positionM);
  assert.deepEqual(after.quaternionXyzw,reference.quaternionXyzw);
  assert.deepEqual(after.velocityMps,[0,0,0]);
  assert.deepEqual(after.motors,prior.motors);
});

test('first companion boot belongs to a cold trial, later image changes interrupt it and preserve the pose',()=>{
  const state=(status,key)=>({status,scene:{productId:'head'},network:{ignored:true},serial:'excluded',
    firmware:{artifacts:key?[{sha256:key,kind:'app',bytes:200,url:'excluded'}]:[]}});
  const evidence=trialControllerEvidence('primary',state('configured'));
  const trials=createCourseTrials();
  trials.ingest(sample(0,[0,0,0]));
  trials.start({},{...context,controllers:[evidence]});
  trials.observeCompanion('primary',state('loading'));
  trials.observeCompanion('primary',state('ready','a'));
  trials.observeCompanion('primary',state('running','a'));
  trials.ingest(sample(1,[0,0,-.05]));
  const run=trials.status().current;
  assert.equal(run.context.controllers[0].initialStatus,'configured');
  assert.deepEqual(run.context.controllers[0].firmware,[{sha256:'a',kind:'app',bytes:200}]);
  assert.doesNotMatch(JSON.stringify(run.context),/excluded|network|serial/);
  trials.observeCompanion('primary',state('loading'));
  assert.equal(trials.status().history[0].reason,'runtime');
  assert.equal(trials.ready,true);
  trials.start({},{...context,controllers:run.context.controllers});
  trials.observeCompanion('primary',state('running','b'));
  assert.equal(trials.status().history[0].reason,'runtime');
  assert.equal(trials.status().history[0].context.controllers[0].firmware[0].sha256,'a');
});

test('venue suggestions require a driven cylinder on the same joint or an enabled flight plant',()=>{
  assert.equal(courseSuggestion({}),null);
  const plant=createStackomaV6PlantSpec();
  assert.equal(courseSuggestion({plant}),'ground');
  assert.equal(courseSuggestion({plant,flight:{enabled:true}}),'air');
  assert.equal(courseSuggestion({plant,flight:{enabled:false}}),'ground');
  const stationary={...plant,actuators:[]};
  assert.equal(courseSuggestion({plant:stationary}),null);
  const unlinked={...plant,actuators:plant.actuators.map(a=>({...a,jointId:'missing'}))};
  assert.equal(courseSuggestion({plant:unlinked}),null);
});

test('initial observer follows the spawn heading and backs away in portrait without moving the target',()=>{
  const spawn={headingDeg:90,positionM:[10,2,4]};
  const framing={spanM:.42,originM:[.04,.02,.08],centerYM:.1,aspect:1.9};
  const view=vehicleStartView(spawn,10,framing);
  const narrow=vehicleStartView(spawn,10,{...framing,aspect:.46});
  assert.deepEqual(view.targetM,narrow.targetM);
  assert.ok(view.targetM[0]<10&&view.eyeM[0]>10&&narrow.eyeM[0]>view.eyeM[0]);
  assert.ok(Math.abs(view.targetM[2]-3.6)<1e-9);
  const unscaled=vehicleStartView(spawn,1,framing);
  for(const field of ['eyeM','targetM'])for(const [axis,start] of spawn.positionM.entries()){
    assert.ok(Math.abs((unscaled[field][axis]-start)*10-(view[field][axis]-start))<1e-9);
  }
  assert.deepEqual(spawn,{headingDeg:90,positionM:[10,2,4]});
});

test('ground chase follows yaw without importing chassis pitch or dropping orbit edits at the angle wrap',()=>{
  const at=(positionM,yaw)=>({positionM,rotation:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)]});
  const p=at([2,1,-5],Math.PI-.01),q=at([4,2,-8],.01-Math.PI);
  const frame=vehicleObserverView(p,10,{chase:true}),expected=vehicleObserverView(q,10,{chase:true});
  const turn=vehicleYaw(q)-vehicleYaw(p);
  const next=translatedObserverView(frame,p.positionM,q.positionM,turn);
  for(const key of ['eyeM','targetM'])next[key].forEach((n,i)=>near(n,expected[key][i]));
  const edited={eyeM:[-17,30,12],targetM:[4,-1,7]};
  const moved=translatedObserverView(edited,p.positionM,q.positionM,turn);
  const span=v=>Math.hypot(...v.eyeM.map((n,i)=>n-v.targetM[i]));
  near(span(moved),span(edited));near(moved.eyeM[1],31);
  const tunnel=vehicleObserverView(at([0,0,0],0),9,{chase:true,tunnel:true});
  assert.ok(tunnel.eyeM[1]<4.2&&tunnel.eyeM[2]>0&&tunnel.targetM[2]<0);
  assert.equal(vehicleYaw({rotation:[Math.SQRT1_2,0,0,Math.SQRT1_2]}),null);
});

test('traffic chase keeps the stop line and pedestrian in view while preserving the low tunnel camera',()=>{
  const pose={positionM:[0,0,0],rotation:[0,0,0,1]};
  const plain=vehicleObserverView(pose,10,{chase:true});
  const high=vehicleObserverView(pose,10,{chase:true,traffic:true});
  assert.ok(high.eyeM[1]>plain.eyeM[1]&&high.eyeM[0]>0&&high.eyeM[2]>0);
  assert.ok(high.targetM[2]<plain.targetM[2]);
  const nextPose={positionM:[2,1,-5],rotation:[0,Math.SQRT1_2,0,Math.SQRT1_2]};
  const turned=translatedObserverView(high,pose.positionM,nextPose.positionM,Math.PI/2);
  const expected=vehicleObserverView(nextPose,10,{chase:true,traffic:true});
  for(const key of ['eyeM','targetM'])turned[key].forEach((n,i)=>near(n,expected[key][i]));
  const tunnel={chase:true,tunnel:true};
  assert.deepEqual(vehicleObserverView(pose,9,tunnel),vehicleObserverView(pose,9,{...tunnel,traffic:true}));
  assert.deepEqual(vehicleObserverView(pose,10),vehicleObserverView(pose,10,{traffic:true}));
});

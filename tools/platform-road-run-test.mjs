import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareRoadRoute,createRoadMonitor,roadSteering,maxSteeringAngleDeg} from '../web/platform/v3/playground/road-route.js';
import {roadScenarioIds,roadRoute,seriesResult} from '../web/platform/v3/examples/stackoma-v6/road-run.js';
import {createStackomaLap,legacyStackomaLap} from '../web/platform/v3/examples/stackoma-v6/lap-run.js';
import {STACKOMA_V6_ASSEMBLY_SHA} from '../web/platform/v3/examples/stackoma-v6/products.js';

// Small numerical fixtures exercise the monitor without loading a simulator.
// Browser trials establish actual controller, radio and contact behaviour.
const straight={
  id:'fixture',scale:10,pathM:[[0,10,0],[0,10.5,-10]],
  gates:[{id:'a',stationM:2},{id:'b',stationM:5},{id:'c',stationM:8}],
  maxOffsetM:.45,finishToleranceM:1,headingToleranceDeg:8,maxTimeS:15,
};
const pose=(s,timeS=s,{x=0,y=10.34+s*.05,yaw=0,speedMps=1}={})=>({
  timeS,positionM:[x,y,-s],rotation:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)],speedMps,
});
const monitor=options=>createRoadMonitor(prepareRoadRoute({...straight,...options}));

test('road stations retain rollback, overshoot, height and right-hand offset',()=>{
  const route=prepareRoadRoute(straight);
  for(const s of [-.23,0,4,10,10.24]){
    const p=route.project(pose(s,s,{x:.3}).positionM);
    assert.equal(p.stationM,s);
    assert.equal(p.offsetM,.3);
    assert.equal(p.roadY,10+s*.05);
  }
  const m=monitor();
  for(let i=0;i<=50;i++)m.sample(pose(i*.2));
  const end=m.finish(pose(10.12,10.5,{speedMps:0}));
  assert.equal(end.failure,null);assert(end.crossed);
  assert.equal(end.samples,52);assert.equal(end.distanceM,10.12);
  assert.deepEqual(end.gates.map(g=>[g.id,g.stationM]),[['a',2],['b',5],['c',8]]);
  assert.deepEqual(m.trace().at(-1).y,pose(10.12).positionM[1]);
});

test('a reset, stale pose, off-road excursion, missing speed or reverse cannot earn a finish',()=>{
  for(const [reason,samples] of [
    ['wrong-start',[pose(.5)]],
    ['wrong-way',[pose(0),pose(.4),pose(-.2,1)]],
    ['no-pose',[{...pose(0),speedMps:null}]],
    ['no-pose',[{...pose(0),rotation:[0,0,0,2]}]],
    ['off-road',[pose(0),pose(.1,.1,{y:10.8})]],
    ['off-road',[pose(0),{...pose(.1),rotation:[1,0,0,0]}]],
    ['off-course',[pose(0),pose(.5,.5,{x:.451})]],
    ['discontinuous',[pose(0),pose(.1,0)]],
    ['discontinuous',[pose(0),pose(10,.1)]],
    ['discontinuous',[pose(0),pose(.5,1.81)]],
    ['timeout',Array.from({length:17},(_,i)=>pose(i*.1,i))],
  ]){
    const m=monitor();
    for(const raw of samples)m.sample(raw);
    assert.equal(m.read().failure,reason);
    assert.equal(m.sample(pose(10)).crossed,false);
  }
  const m=monitor();m.sample(pose(0));m.sample(pose(0));
  assert.equal(m.read().samples,1);
  for(let i=1;i<=10;i++)m.sample(pose(i));
  assert.equal(m.finish(pose(10.1,10.4,{yaw:.15})).failure,'exit-heading');
});

test('steering follows curvature, cross-track sign and the guest yaw limit',()=>{
  const right=prepareRoadRoute({...straight,pathM:[[0,0,0],[0,0,-5],[5,0,-5]]});
  const left=prepareRoadRoute({...straight,pathM:[[0,0,0],[0,0,-5],[-5,0,-5]]});
  const steer=(route,stationM,offsetM=0,headingError=0)=>roadSteering({stationM,offsetM,headingError},route);
  assert.equal(steer(right,1),0);
  assert(steer(right,1,.2)>0);assert(steer(right,1,-.2)<0);
  assert.equal(steer(right,4.72),-600);assert.equal(steer(left,4.72),600);
  assert.equal(steer(left,1,0,-1),-600);assert.equal(steer(right,1,0,1),600);
});

test('a leader must trigger braking, including when the vehicle passes the final nominal station',()=>{
  let observation=0;
  const make=signal=>monitor({id:'lead-braking',createJudge:()=>({
    sample:p=>({brake:signal&&p.stationM>=8.25,metrics:{observation:++observation}}),
    braking:p=>({metrics:{commandStationM:p.stationM}}),
    finish:p=>({failure:p.speedMps>.06?'stop-unconfirmed':null,metrics:{restStationM:p.stationM}}),
  })});
  const fail=make(false);
  for(let i=0;i<=10;i++)fail.sample(pose(i));
  assert.equal(fail.read().failure,'brake-missed');assert.equal(fail.read().crossed,false);
  const m=make(true);
  for(let i=0;i<=8;i++)m.sample(pose(i));
  assert.equal(m.read().crossed,false);
  assert(m.sample(pose(8.25)).crossed);
  m.braking(pose(8.3));m.sample(pose(8.43));
  const end=m.finish(pose(8.46,9,{speedMps:0}));
  assert.equal(end.failure,null);
  assert.equal(end.metrics.commandStationM,8.3);assert.equal(end.metrics.restStationM,8.46);
  assert.equal(m.finish(pose(8.55,9.2)).failure,'stop-unconfirmed');
});

function projectValue(){
  return {scene:{productId:'m5stack-k151'},models:[{id:'stackoma-v6',kind:'imported-mesh',assetId:'mesh'}],
    resources:[{id:'mesh',sha256:STACKOMA_V6_ASSEMBLY_SHA}],workspace:{},controllers:{
      targets:[{id:'primary'},{id:'chassis',scene:{productId:'m5stack-k010-v11'}}],
      links:[{id:'control-radio',kind:'esp-now-logical'}]}};
}

function preflight(doc,{observe,manualBusy,onUpdate}={}){
  return createStackomaLap({
    project:{get:()=>doc,getContext:()=>({projectId:'road-fixture',epoch:0})},
    playground:()=>({vehicleSample:()=>({})}),runtimes:{observe},manualBusy,onUpdate,
  });
}

test('readiness distinguishes independent routes and the parked versus moving firmware generations',()=>{
  const doc=projectValue(),driver=preflight(doc);
  try{
    const plan=driver.status('road-series').plannedOnStart;
    assert.deepEqual(plan.scenarioIds,['straight-lane','lead-braking','pedestrian-crosswalk','grade-control','bridge-deck','tunnel-entry','s-bend','double-lane-change','hairpin']);
    assert.equal(plan.transition,'reset-start');assert.equal(plan.caseCount,9);
    for(const id of roadScenarioIds){
      const route=roadRoute(id),p=driver.status(id).plannedOnStart;
      assert.equal(p.vehicleScale,plan.vehicleScales[id]);
      assert.equal(p.stopCommand,route.park?'PARK':'STOP');
      assert(route.lengthM>0&&route.gates.length>=2);
      assert.deepEqual(p.gates.map(g=>g.id),route.gates.map(g=>g.id));
    }
    assert.equal(driver.status().plannedOnStart.scenarioId,'circle-lap');
    assert.throws(()=>driver.status('mountain-hairpin-meeting'),/Unknown guided route/);
    doc.build={selection:{type:'import'},imported:{fingerprint:'07fa11b93c53fc1bfe453e2f6c82ab0ddd672b14344deaf1aa32962438c97cb7'}};
    for(const id of ['grade-control','hairpin','road-series']){
      assert(legacyStackomaLap(doc,id));assert.equal(driver.status(id).block,'old-firmware');
    }
    for(const id of ['straight-lane','bridge-deck','pedestrian-crosswalk','tunnel-entry','s-bend','double-lane-change','lead-braking','circle-lap','hairpin-turn']){
      assert(!legacyStackomaLap(doc,id));assert.equal(driver.status(id).block,null);
    }
    doc.files={'firmware/primary/main/head.c':'STACKOMA HEAD MANUAL FORWARD'};
    doc.controllers.targets[1].system={plant:{bodies:[{id:'wheel-rf',collision:{heightM:.05334}}]}};
    for(const [id,label] of [['hairpin-turn','Flat hairpin'],['circle-lap','Circle'],['s-bend','Select this road']]){
      const status=driver.status(id);
      assert.equal(status.block,'old-firmware');
      assert(status.nextStep.includes('New example project'));
      assert(status.nextStep.includes(label+' → Run test'));
    }
    assert.deepEqual(doc.workspace,{});
  }finally{driver.dispose();}
});

test('preflight failure ends the group once, retains the child and never changes the project',async()=>{
  const doc=projectValue(),copy=structuredClone(doc),stages=[];
  let calls=0;
  const driver=preflight(doc,{observe:async()=>{
    calls++;return {targets:doc.controllers.targets,logicalLinks:[{id:'control-radio',enabled:false}]};
  },onUpdate:s=>stages.push([s.stage,s.scenarioId,s.currentScenarioId])});
  try{
    const receipt=await driver.run({scenarioId:'road-series',signal:new AbortController().signal,check(){}});
    assert.equal(calls,1);assert.equal(receipt.reason,'link-down');assert(!receipt.passed);
    assert.equal(receipt.results.length,1);assert.equal(receipt.results[0].driveIssued,false);
    assert.deepEqual(stages,[['checking','road-series','straight-lane'],['failed','road-series','straight-lane']]);
    const status=driver.status('straight-lane');assert.equal(status.reason,'link-down');
    status.metrics.tamper=true;assert.deepEqual(driver.status().results[0].metrics,{});
    assert.equal(driver.status('s-bend').stage,'idle');assert.deepEqual(doc,copy);
  }finally{driver.dispose();}
});

test('series totals exclude reset travel and retain individual native scales',()=>{
  const results=roadScenarioIds.map((scenarioId,i)=>{
    const vehicleScale=roadRoute(scenarioId).scale;
    return {scenarioId,vehicleScale,trialId:i+1,stage:'passed',reason:null,passed:true,progress:1,
      wheelStopConfirmed:true,simulationPaused:true,stopped:true,driveIssued:true,samples:12,totalSimTimeS:4,
      totalCourseDistanceM:vehicleScale*2,nativeTotalDistanceM:2};
  });
  const first=results[0],switching=seriesResult([first],first,'switching');
  assert(switching.active&&!switching.passed);assert.equal(switching.caseIndex,0);
  assert.equal(switching.progress,.1111);assert.equal(switching.totalSimTimeS,4);
  const interim=seriesResult([first],{...results[1],passed:false,progress:.5,stage:'driving'});
  assert.equal(interim.results.length,1);assert.equal(interim.caseIndex,1);assert.equal(interim.progress,.1667);
  assert.equal(interim.totalSimTimeS,8);assert(!interim.passed);
  const stopped=seriesResult([first],first,'interrupted','cancelled');
  assert(!stopped.active&&!stopped.passed);assert.equal(stopped.results.length,1);
  const complete=seriesResult(results,results.at(-1));
  assert(complete.passed&&!complete.active);assert.equal(complete.vehicleScale,null);
  assert.equal(complete.samples,108);assert.equal(complete.totalSimTimeS,36);
  assert.equal(complete.totalCourseDistanceM,174);assert.equal(complete.nativeTotalDistanceM,18);
  assert.equal(complete.results.at(-1),complete.currentResult);
});

test('an explicit stop during initial observation cancels the group before either guest loads',async()=>{
  const doc=projectValue();
  let resume;
  const driver=preflight(doc,{observe:()=>new Promise(resolve=>{resume=resolve;})});
  try{
    const run=driver.run({scenarioId:'road-series',requestId:'this-run',signal:new AbortController().signal,check(){}});
    assert.equal(driver.status('s-bend').currentScenarioId,'straight-lane');
    assert.equal(driver.status().block,'in-progress');
    assert.equal(driver.stop('different-run').requested,false);
    assert.throws(()=>driver.run({scenarioId:'circle-lap'}),e=>e.code==='LAP_IN_PROGRESS');
    const stop=driver.stop('this-run');
    resume({targets:[],logicalLinks:[]});
    const [receipt,ack]=await Promise.all([run,stop]);
    assert(ack.requested);assert.equal(receipt.stage,'interrupted');assert.equal(receipt.reason,'cancelled');
    assert.equal(receipt.results.length,1);assert(!receipt.driveIssued&&!receipt.passed&&!receipt.stopped);
    assert.equal(driver.activeStage,null);assert.equal(driver.stop().reason,'no-active-lap');
  }finally{driver.dispose();}
});

test('a flat start checks all four actual axles, independent of wheel spin and chassis heading',()=>{
  const heading=2.9;
  const axle=(steer,spin)=>{
    const h=(heading+steer)/2,s=spin/2;
    return [Math.cos(h)*Math.sin(s),Math.sin(h)*Math.cos(s),-Math.sin(h)*Math.sin(s),Math.cos(h)*Math.cos(s)];
  };
  const rotation=axle(0,0);
  const wheels=['wheel-rf','wheel-lf','wheel-lr','wheel-rr'].map((id,i)=>({id,rotation:axle(0,i*1.7)}));
  assert(maxSteeringAngleDeg({rotation,wheels})<1e-6);
  wheels[1].rotation=axle(35*Math.PI/180,1.2);
  assert(Math.abs(maxSteeringAngleDeg({rotation,wheels})-35)<1e-6);
  assert.equal(maxSteeringAngleDeg({rotation,wheels:wheels.slice(1)}),null);
  wheels[1].rotation=[0,1,1,0];assert.equal(maxSteeringAngleDeg({rotation,wheels}),null);
});

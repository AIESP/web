import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmedLap,isRoadTest,lapEvidence,lapModelNote,lapProblem,lapReadings,lapTitle,roadRows}
  from '../web/platform/v3/playground/lap-result.js';
import {roadReport} from '../web/platform/v3/examples/stackoma-v6/road-ui.js';

const zh=(a,b)=>a,en=(a,b)=>b;
// Synthetic receipts exercise the reader, not simulated driving or firmware.
function fixture(){
  const cases=[
    ['straight-lane',['cruise-entry','cruise-mid','cruise-exit'],{envelope:'wheel-poses',minLaneClearanceM:.19,
      targetSpeedMps:.9,steadySpeedMps:.88,steadySeconds:6,maxSpeedErrorMps:.07,stopLineGapM:1.6},
      {minLaneClearanceM:0,minStopLineGapM:.5,targetSpeedMps:.9,minSteadySeconds:4,maxSpeedErrorMps:.2}],
    ['pedestrian-crosswalk',['approach','crosswalk'],{collision:false,roadCleared:true,triggerSpeedMps:.89,
      conflictS:1.3,pedestrianSpeedMps:1.5,pedestrianTravelM:15.7,crossingS:10.6,yieldLeadS:1.8,
      stopCommandDelayS:.07,stoppingTimeS:.72,reactionTimeS:.22,brakingDistanceM:.27,minGapM:4.06,
      minLineGapM:.9,lineGapM:.91,triggerLineGapM:1.23,maxYieldSpeedMps:.02,minLaneClearanceM:.16},
      {minTriggerSpeedMps:.65,minConflictS:.1,maxReactionTimeS:.75,maxBrakingDistanceM:1.15,
        minLineGapM:.15,maxLineGapM:1.4,minGapM:3,maxYieldSpeedMps:.06}],
    ['bridge-deck',['deck-entry','over-underpass','deck-exit'],{envelope:'wheel-poses',minLaneClearanceM:.16,
      minGuardrailClearanceM:4.65,minDeckHeightM:7.5,deckClearanceM:7.2,maxTiltDeg:.4,crossingSamples:31},
      {minLaneClearanceM:0,minGuardrailClearanceM:.5,minDeckHeightM:7.44,minDeckClearanceM:7,maxTiltDeg:8,minCrossingSamples:3}],
    ['tunnel-entry',['entry','interior','exit'],{envelope:'wheel-poses',minLaneClearanceM:.21,
      opticsMeasured:false,entryZ:-350.04,exitZ:-219.96,insideSamples:2500,coveredDistanceM:130.08,
      minWallClearanceM:4.46,minRoofClearanceM:3.14,exitClearanceM:12.4},
      {minLaneClearanceM:0,minWallClearanceM:0,minRoofClearanceM:0,minExitClearanceM:0,coveredDistanceM:130.08}],
    ['hairpin',['entry','apex','exit'],{rollbackM:0,holdS:1.1,climbM:4.54,turnDeg:179.4,minWheelCentreClearanceM:.30},
      {maxRollbackM:.25,minClimbM:4.3,holdS:1,minWheelCentreClearanceM:0}],
    ['s-bend',['right-bend','left-bend','final-right'],{envelope:'wheel-poses',minLaneClearanceM:.08,peakLeftDeg:17,peakRightDeg:22},
      {minLaneClearanceM:0}],
    ['double-lane-change',['entry','avoid','hold','return'],{envelope:'wheel-poses',minLaneClearanceM:.12,minConeClearanceM:.27,maxShiftM:3.45,returnErrorM:.1},
      {minLaneClearanceM:0,minConeClearanceM:0,minShiftM:3.05,maxReturnErrorM:.45}],
    ['grade-control',['launch','climb','upper'],{rollbackM:.016,holdS:1.2,climbM:.6,minWheelCentreClearanceM:.27},
      {maxRollbackM:.25,minClimbM:.54,holdS:1,minWheelCentreClearanceM:0}],
    ['lead-braking',['approach','following'],{triggerSpeedMps:1.17,collision:false,leadStopped:true,minGapM:.54,
      triggerGapM:1.12,leadSpeedMps:.48,leadTravelM:4.42,stopCommandDelayS:.07,stoppingTimeS:.80,
      stoppingGapM:.55,brakingDistanceM:.32,reactionTimeS:.22},
      {minTriggerSpeedMps:.65,maxReactionTimeS:.75,maxBrakingDistanceM:1.25,minGapM:.25,maxStoppingGapM:2}],
  ];
  const order=['straight-lane','lead-braking','pedestrian-crosswalk','grade-control','bridge-deck','tunnel-entry','s-bend','double-lane-change','hairpin'];
  cases.sort((a,b)=>order.indexOf(a[0])-order.indexOf(b[0]));
  const results=cases.map(([scenarioId,ids,metrics,limits],i)=>({
    scenarioId,stage:'passed',passed:true,active:false,trialId:1+i,vehicleScale:10,driveIssued:true,
    stopped:true,wheelStopConfirmed:true,simulationPaused:true,reason:null,crossed:true,progress:1,
    samples:123,lapTimeS:22,lapDistanceM:20,nativeLapDistanceM:2,totalSimTimeS:24,totalCourseDistanceM:20.2,
    nativeTotalDistanceM:2.02,stationM:20.2,routeLengthM:20,maxErrorM:.15,maxAllowedErrorM:.45,
    headingErrorDeg:-1.25,headingToleranceDeg:8,fromFinishM:.2,finishToleranceM:[1,2].includes(i)?null:1,
    speedMps:.015,maxTimeS:100,metrics,limits,gateCount:ids.length,checkpoints:ids.length,
    gates:ids.map((id,j)=>({id,stationM:3+j*4,elapsedS:3+j*4,offsetM:-.03,speedMps:1.03})),
  }));
  return {scenarioId:'road-series',stage:'passed',active:false,transition:'reset-start',caseCount:9,caseIndex:8,
    scenarioIds:results.map(r=>r.scenarioId),currentScenarioId:results.at(-1).scenarioId,currentResult:results.at(-1),
    results,totalSimTimeS:216,totalCourseDistanceM:181.8,nativeTotalDistanceM:18.18,samples:1107,progress:1,passed:true,
    stopped:true,wheelStopConfirmed:true,simulationPaused:true};
}

test('readiness names the actual UI actions and keeps mountain and flat hairpins distinct',()=>{
  const idle=scenarioId=>({stage:'idle',canStart:true,plannedOnStart:{scenarioId}});
  assert.equal(lapTitle(idle('hairpin'),zh),'山地发卡弯');
  assert.equal(lapTitle(idle('hairpin-turn'),zh),'平地发卡弯');
  assert(!isRoadTest(idle('hairpin-turn')));
  assert(isRoadTest(idle('road-series')));
  assert.match(lapEvidence(idle('road-series'),zh)[0],/道路联测.*9.*重新定位/);
  assert.match(lapEvidence(idle('hairpin'),en)[0],/Mountain hairpin → Run test/);
  assert.match(lapEvidence(idle('hairpin-turn'),en)[0],/Flat hairpin → Run test/);
  assert.match(lapModelNote({...idle('grade-control'),canStart:false,block:'old-firmware'},false),/PARK.*CLIMB/);
  assert.equal(roadReport(idle('road-series')),null);
});

test('a complete series reports only its own stop, gates and simulated measurements',()=>{
  const s=fixture();
  assert(confirmedLap(s));
  assert(s.results.every(confirmedLap));
  const rows=roadRows(s,zh);
  assert.deepEqual(rows.map(r=>r.scenarioId),s.scenarioIds);
  assert(rows.every(r=>r.outcome==='passed'));
  assert.match(rows[8].detail,/爬升 4.54 m.*回转角 179.4°/);
  assert.match(rows[1].detail,/制动响应 0.220 s.*停车净距 0.55 m/);
  assert.match(lapReadings(s,en).flat().join(' '),/Total sim time 216.00 s.*Total course distance 181.80 m/);
  assert.match(lapReadings(s.results[1],en).flat().join(' '),/Trigger speed 1.17 m\/s.*Time to trigger/);
  assert(!lapReadings(s.results[1],en).flat().join(' ').includes('From finish'));
  assert.match(lapModelNote(s,true),/9\/9 项通过/);
  assert.match(lapModelNote(s,false),/Wheel stop verified/);
  s.results[1].releaseConfirmed=true;
  s.results[1].startWheelAngleDeg=1.25;
  const timing={controllers:[{id:'primary',startTimeS:1,endTimeS:25,dropped:0}],maxSteerGapS:.15,maxPoseGapMs:122};
  s.results[1].guidanceFeedback={...timing,interruptMessage:'private',logs:'private'};
  const report=roadReport({...s,firmware:{private:true},project:{private:true}});
  assert.equal(report.passedCount,9);
  assert.equal(report.transition,'reset-start');
  assert.deepEqual(report.results.at(-1).gates,s.results.at(-1).gates);
  assert.equal(report.results[1].lapEndpoint,'brake-trigger');
  assert.equal(report.results[2].lapEndpoint,'brake-trigger');
  assert.equal(report.results[0].lapEndpoint,'finish-line');
  assert.equal(report.results[1].releaseConfirmed,true);
  assert.equal(report.results[1].startWheelAngleDeg,1.25);
  assert.deepEqual(report.results[1].guidanceFeedback,timing);
  assert(!JSON.stringify(report).includes('private'));
});

test('braking and hill hold times preserve measured milliseconds',()=>{
  const s=fixture();
  s.results[1].metrics.reactionTimeS=.155;
  s.results[8].metrics.holdS=1.025;
  assert.match(lapEvidence(s,zh).join(' '),/制动响应 0.155 s/);
  assert.match(lapReadings(s.results[8],en).flat().join(' '),/Hold 1.025 s/);
});

test('both climbs require positive measured wheel-centre clearance in single and series reports',()=>{
  for(const index of [8,3])for(const change of [
    r=>delete r.metrics.minWheelCentreClearanceM,
    r=>r.metrics.minWheelCentreClearanceM=0,
    r=>r.metrics.minWheelCentreClearanceM=-.0748,
    r=>r.metrics.minWheelCentreClearanceM=Infinity,
    r=>delete r.limits.minWheelCentreClearanceM,
    r=>r.limits.minWheelCentreClearanceM=-1,
  ]){
    const series=fixture(),row=series.results[index];
    change(row);
    assert(!confirmedLap(row));
    assert(!confirmedLap(series));
    assert(!roadReport(row).passed);
    assert(!roadReport(series).passed);
  }
});

test('no missing, duplicated, stale, contradictory or out-of-range evidence can certify the series',()=>{
  for(const change of [
    s=>s.results.pop(),s=>s.results.reverse(),s=>s.scenarioIds.reverse(),s=>s.results[1].trialId=1,
    s=>s.currentScenarioId='straight-lane',s=>s.currentResult=null,s=>s.currentResult={...s.currentResult,stage:'interrupted'},
    s=>s.transition=null,s=>s.active=true,s=>s.caseIndex=1,s=>s.totalCourseDistanceM+=20,s=>s.samples--,
    s=>s.results[0].wheelStopConfirmed=false,s=>s.results[1].simulationPaused=false,s=>s.results[2].crossed=false,
    s=>s.results[3].speedMps=.2,s=>s.results[3].driveIssued=false,s=>s.results[1].reason='cancelled',
    s=>s.results[8].metrics.turnDeg=90,s=>s.results[8].metrics.holdS=.8,s=>s.results[8].metrics.climbM=0,
    s=>s.results[6].gates.reverse(),s=>s.results[6].gates[1].offsetM=null,s=>s.results[6].gates[2].elapsedS=1,
    s=>s.results[6].metrics.envelope='chassis-box',s=>s.results[7].metrics.envelope=null,
    s=>s.results[1].releaseConfirmed=false,s=>Object.assign(s.results[1],{releaseConfirmed:true,startWheelAngleDeg:6}),
    s=>s.results[6].limits.minLaneClearanceM=null,s=>s.results[7].limits.minConeClearanceM=null,
    s=>s.results[7].limits.minShiftM=null,s=>s.results[1].limits.minTriggerSpeedMps=null,s=>s.results[1].limits.minGapM=null,
    s=>s.results[6].metrics.minLaneClearanceM=0,s=>s.results[1].maxErrorM=.5,s=>s.results[7].metrics.minConeClearanceM=-.1,
    s=>s.results[7].metrics.maxShiftM=1,s=>s.results[7].metrics.returnErrorM=.5,s=>s.results[7].gates[3].id='wrong',
    s=>s.results[3].metrics.rollbackM=.3,s=>s.results[3].fromFinishM=1.2,s=>s.results[3].headingErrorDeg=null,
    s=>s.results[1].metrics.collision=true,s=>s.results[1].metrics.leadStopped=false,s=>s.results[1].metrics.stoppingGapM=2.1,
    s=>s.results[1].metrics.stopCommandDelayS=.4,s=>s.results[1].metrics.leadTravelM=0,
    s=>s.results[1].metrics.reactionTimeS=1,s=>s.results[1].metrics.brakingDistanceM=0,s=>s.results[1].limits=null,
  ]){
    const s=fixture();change(s);
    assert(!confirmedLap(s),String(change));
    assert.deepEqual(lapReadings(s,zh),[]);
    assert(!roadReport(s)?.passed);
  }
  const total=fixture();total.samples--;
  assert.equal(lapEvidence(total,zh)[0],'道路联测 · 结果待核实');
  assert.match(lapEvidence(total,en)[1],/Incomplete measurements/);
  assert.equal(roadReport(total).reason,'incomplete-evidence');
});

test('during motion and an interrupted drive, previous outcomes and skipped roads stay distinct',()=>{
  const s=fixture();
  const current={...s.results[1],active:true,stage:'driving',passed:false,progress:.5,crossed:false,
    wheelStopConfirmed:false,stopped:false,simulationPaused:false};
  Object.assign(s,{active:true,stage:'driving',passed:false,caseIndex:1,currentScenarioId:'lead-braking',currentResult:current,
    progress:.1667,results:s.results.slice(0,1),stopped:false,wheelStopConfirmed:false,simulationPaused:false});
  const outcomes=()=>roadRows(s,en).map(row=>row.outcome);
  assert.deepEqual(outcomes(),['passed','running',...Array(7).fill('pending')]);
  assert.match(lapModelNote(s,true),/2\/9 前车急刹/);
  assert.equal(roadReport(s),null);
  Object.assign(current,{active:false,stage:'interrupted',reason:'cancelled',stopped:true,wheelStopConfirmed:true,simulationPaused:true});
  Object.assign(s,{active:false,stage:'interrupted',reason:'cancelled',stopped:true,wheelStopConfirmed:true,simulationPaused:true});
  s.results.push(current);
  assert(!confirmedLap(s));
  assert.deepEqual(outcomes(),['passed','interrupted',...Array(7).fill('skipped')]);
  assert.deepEqual(roadReport(s).results.map(r=>r.outcome),outcomes());
  assert.match(lapEvidence(s,zh).join(' '),/已中止.*1\/9 项通过.*未执行/);
  assert(!lapEvidence(s,zh).join(' ').includes('0.08 m'));
  Object.assign(s,{stage:'failed',reason:'lane-departure'});
  Object.assign(current,{stage:'failed',reason:'lane-departure'});
  assert.equal(outcomes()[1],'failed');
  assert.match(lapProblem(s,en),/left the lane/);
  assert.equal(roadReport(s).results[1].reason,'lane-departure');
  assert.equal(roadReport(s).results[2].metrics,undefined);
  Object.assign(s,{driveIssued:true,stopped:false,wheelStopConfirmed:false});
  Object.assign(current,{driveIssued:false,stopped:false,wheelStopConfirmed:false});
  assert.match(lapProblem(s,zh),/起点.*未发车/);
  assert(!lapProblem(s,en).includes('Check that the chassis stopped'));
});

test('cancelling between starts preserves the finished trial without certifying the next one',()=>{
  const s=fixture();
  s.results=s.results.slice(0,1);
  Object.assign(s,{passed:false,stage:'switching',active:true,caseIndex:0,currentResult:s.results[0],currentScenarioId:'straight-lane'});
  assert.deepEqual(roadRows(s,en).map(r=>r.outcome),['passed',...Array(8).fill('pending')]);
  Object.assign(s,{stage:'interrupted',active:false,reason:'cancelled'});
  const report=roadReport(s);
  assert(!report.passed);
  assert.equal(report.passedCount,1);
  assert.equal(report.outcome,'interrupted');
  assert.match(lapProblem(s,en),/before the next start/);
  assert.deepEqual(report.results.map(r=>r.outcome),['passed',...Array(8).fill('skipped')]);
  assert(!report.results[1].trialId);
});

test('mixed-scale tests retain the measured native totals and wheel-based clearance',()=>{
  const s=fixture();
  s.vehicleScale=null;
  for(const row of s.results.slice(5,8)){
    row.vehicleScale=9;row.nativeLapDistanceM=2.2222;row.nativeTotalDistanceM=2.2444;
    row.metrics.maxYawRateDegS=5.308;
  }
  s.vehicleScales=Object.fromEntries(s.results.map(r=>[r.scenarioId,r.vehicleScale]));
  s.nativeTotalDistanceM=18.8532;
  assert(confirmedLap(s));
  assert.match(lapEvidence(s,zh).join(' '),/麋鹿双移线 · 9×/);
  assert.match(lapEvidence(s,zh).join(' '),/连续 S 弯 · 9×/);
  assert.match(lapReadings(s.results[7],en).flat().join(' '),/Peak yaw rate 5.31 °\/s/);
  assert.match(lapReadings(s,en).flat().join(' '),/Total native distance 18.853 m/);
  assert.equal(roadReport(s).results[7].vehicleScale,9);
  assert.equal(roadReport(s).nativeTotalDistanceM,18.8532);
  s.vehicleScales['double-lane-change']=10;
  assert(!confirmedLap(s));
});

test('measured gates stay on the route and cannot lie ahead of the stopped vehicle',()=>{
  for(const [i,change] of [
    [2,r=>r.gates.at(-1).stationM=1000],
    [2,r=>r.gates.at(-1).stationM=r.routeLengthM+.1],
    [0,r=>r.routeLengthM=null],
    [4,r=>r.stationM=6],
    [1,r=>r.stationM=NaN],
  ]){
    const s=fixture(),r=s.results[i];
    change(r);
    assert(!confirmedLap(r));
    assert(!confirmedLap(s));
    assert(!roadReport(s).results[i].passed);
  }
  const stopped=fixture().results[7];
  stopped.gates.at(-1).stationM=stopped.routeLengthM;
  assert(stopped.stationM>stopped.routeLengthM&&confirmedLap(stopped),'A stop just past the finish is valid');
});

test('the final status must match the last recorded case after a JSON round trip',()=>{
  const s=JSON.parse(JSON.stringify(fixture()));
  s.currentResult.metrics=Object.fromEntries(Object.entries(s.currentResult.metrics).reverse());
  assert(confirmedLap(s),'Field order and object identity do not affect the verdict');
  for(const change of [
    r=>r.metrics.climbM=4.56,
    r=>r.gates[1].elapsedS+=.1,
    r=>r.limits.minClimbM=4.2,
    r=>r.totalSimTimeS+=.2,
  ]){
    const copy=structuredClone(s);
    change(copy.currentResult);
    assert(confirmedLap(copy.currentResult)&&confirmedLap(copy.results.at(-1)));
    assert(!confirmedLap(copy));
    assert.equal(roadReport(copy).reason,'incomplete-evidence');
    assert.equal(lapEvidence(copy,zh)[0],'道路联测 · 结果待核实');
  }
});

test('straight, crossing, bridge and tunnel require their measured evidence before declaring a pass',()=>{
  for(const [id,fields] of [
    ['straight-lane',{envelope:null,steadySeconds:3.99,steadySpeedMps:1.2,maxSpeedErrorMps:.3,stopLineGapM:.45}],
    ['pedestrian-crosswalk',{roadCleared:false,collision:true,yieldLeadS:.19,triggerLineGapM:.2,conflictS:.01,
      maxYieldSpeedMps:.07,minLineGapM:.11,lineGapM:1.42,minGapM:2.9,pedestrianTravelM:null,stoppingTimeS:.05}],
    ['bridge-deck',{minLaneClearanceM:0,minDeckHeightM:0,deckClearanceM:6.99,maxTiltDeg:9,crossingSamples:2,minGuardrailClearanceM:.5}],
    ['tunnel-entry',{minRoofClearanceM:0,minWallClearanceM:-1,insideSamples:0,coveredDistanceM:129.2,
      entryZ:null,exitClearanceM:0,opticsMeasured:true}],
  ])for(const [key,value] of Object.entries(fields)){
    const series=fixture(),row=series.results.find(r=>r.scenarioId===id);
    row.metrics[key]=value;
    assert(!confirmedLap(row),key);
    assert(!confirmedLap(series),key);
    assert.equal(roadReport(series).passedCount,8);
  }
});
test('line margin is measured throughout braking and waiting, including slight motion away from the line',()=>{
  const row=fixture().results.find(r=>r.scenarioId==='pedestrian-crosswalk');
  Object.assign(row.metrics,{triggerLineGapM:1.2485,lineGapM:1.2984,minLineGapM:1.0247});
  assert(confirmedLap(row));
  const details=lapReadings(row,zh).flat().join(' ');
  assert.match(details,/停车距停止线 1.30 m/);
  assert.match(details,/距停止线最近距离 1.02 m/);
  assert.match(details,/触发时距停止线 1.25 m/);
  assert(!details.includes('距终点'));
});

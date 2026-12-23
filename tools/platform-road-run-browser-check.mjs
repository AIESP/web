// Read-only. After a complete road-series command in an isolated workbench,
// run with the same Playwright CLI session: run-code --filename <this file>.
// Compare the driver's course measurements against the native physics trial,
// independently of the displayed text, charts or downloadable UI summary.
async page=>page.evaluate(async()=>{
  const call=(name,args={})=>window.aiespWorkbench.execute(name,args);
  const check=(ok,what)=>{if(!ok)throw Error(what);};
  const rounded=(actual,reported)=>Number.isFinite(actual)&&Number.isFinite(reported)&&
    Math.abs(actual-reported)<=.00005001;
  const expected=['straight-lane','lead-braking','pedestrian-crosswalk','grade-control','bridge-deck',
    'tunnel-entry','s-bend','double-lane-change','hairpin'];
  // Match the running page even if Pages was deployed again during the drive.
  const assets=new URL(document.getElementById('platform-bootstrap')?.src||document.baseURI);
  const demoModule=name=>{
    const url=new URL('./v3/examples/stackoma-v6/'+name+'.js',document.baseURI);
    if(assets.searchParams.has('v'))url.searchParams.set('v',assets.searchParams.get('v'));
    return import(url.href);
  };
  const {roadRoute,roadPlan}=await demoModule('road-run');
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const within=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
  const positive=value=>Number.isFinite(value)&&value>0;
  function measurements(result,verify){
    const {scenarioId:id,metrics:m,limits:l}=result;
    const brake=id==='lead-braking'||id==='pedestrian-crosswalk';
    verify(Object.values(m).every(v=>Number.isFinite(v)||typeof v==='boolean'||v==='wheel-poses'),
      'complete measured values, without null or nonfinite readings');
    if(brake){
      verify(result.finishToleranceM===null&&result.lapDistanceM<result.totalCourseDistanceM&&
        result.lapTimeS<result.totalSimTimeS&&result.stationM<result.routeLengthM,
        'brake-trigger before rest and before the end of the lane');
      verify(m.collision===false&&m.triggerSpeedMps>=l.minTriggerSpeedMps&&m.minGapM>=l.minGapM&&
        within(m.stopCommandDelayS,0,m.reactionTimeS)&&within(m.reactionTimeS,0,l.maxReactionTimeS)&&
        positive(m.stoppingTimeS)&&m.stoppingTimeS>=m.reactionTimeS&&
        positive(m.brakingDistanceM)&&m.brakingDistanceM<=l.maxBrakingDistanceM,'braking response, distance and clearance');
      if(id==='lead-braking'){
        verify(m.leadStopped===true&&m.leadSpeedMps>=.25&&m.leadTravelM>=.5&&positive(m.speedAtBrakeMps)&&
          within(m.triggerGapM,m.minGapM,2.1)&&within(m.stoppingGapM,m.minGapM,l.maxStoppingGapM),
          'moving lead vehicle, trigger and stopped gap');
      }else{
        verify(m.roadCleared===true&&positive(m.pedestrianSpeedMps)&&positive(m.pedestrianTravelM)&&
          positive(m.crossingS)&&m.conflictS>=l.minConflictS&&m.yieldLeadS>=.2&&m.yieldLeadS<m.crossingS&&
          within(m.maxYieldSpeedMps,0,l.maxYieldSpeedMps),'stop before pedestrian entry and hold until clear');
        // Centimetres of backwards creep while waiting can increase the final margin.
        // The nearest sample must precede or match both the trigger and final gaps.
        verify(within(m.triggerLineGapM,m.minLineGapM,1.25)&&m.minLineGapM>=l.minLineGapM&&
          within(m.lineGapM,m.minLineGapM,l.maxLineGapM)&&Number.isFinite(m.minLaneClearanceM)&&m.minLaneClearanceM>=0,
          'stop before the zebra crossing and stay in lane');
      }
      return;
    }
    verify(within(result.fromFinishM,0,result.finishToleranceM),'stop at finish-line');
    if(id==='grade-control'||id==='hairpin'){
      verify(m.climbM>=l.minClimbM&&positive(m.gradePct)&&positive(m.roadRiseM)&&m.holdS>=l.holdS&&
        within(m.rollbackM,0,l.maxRollbackM)&&within(m.launchRollbackM,0,m.rollbackM)&&
        m.minWheelCentreClearanceM>l.minWheelCentreClearanceM,'climb, hill hold, rollback and wheel-centre clearance');
      if(id==='hairpin')verify(Math.abs(m.turnDeg-180)<=result.headingToleranceDeg,'measured mountain U-turn');
      return;
    }
    verify(m.envelope==='wheel-poses'&&m.minLaneClearanceM>l.minLaneClearanceM,'measured tyre envelope inside lane');
    if(id==='straight-lane'){
      verify(m.targetSpeedMps===l.targetSpeedMps&&Math.abs(m.steadySpeedMps-l.targetSpeedMps)<=l.maxSpeedErrorMps&&
        within(m.maxSpeedErrorMps,0,l.maxSpeedErrorMps)&&m.steadySeconds>=l.minSteadySeconds&&
        m.stopLineGapM>l.minStopLineGapM,'steady speed and stop-line gap');
    }else if(id==='bridge-deck'){
      verify(m.minDeckHeightM>=l.minDeckHeightM&&m.deckClearanceM>=l.minDeckClearanceM&&
        m.minGuardrailClearanceM>l.minGuardrailClearanceM&&within(m.maxTiltDeg,0,l.maxTiltDeg)&&
        Number.isInteger(m.crossingSamples)&&m.crossingSamples>=l.minCrossingSamples,'upper deck, guardrails and crossing samples');
    }else if(id==='tunnel-entry'){
      verify(m.entryZ===-350.04&&m.exitZ===-219.96&&m.coveredDistanceM===130.08&&m.coveredDistanceM===l.coveredDistanceM&&
        Number.isInteger(m.insideSamples)&&m.insideSamples>0&&m.minWallClearanceM>l.minWallClearanceM&&
        m.minRoofClearanceM>l.minRoofClearanceM&&m.exitClearanceM>l.minExitClearanceM&&m.opticsMeasured===false,
        'full tunnel passage, wall, roof and rear clearance, geometry only');
    }else if(id==='s-bend'){
      verify(positive(m.peakLeftDeg)&&positive(m.peakRightDeg)&&positive(m.maxYawRateDegS),'opposing turns and yaw');
    }else{
      verify(id==='double-lane-change'&&m.minConeClearanceM>l.minConeClearanceM&&m.maxShiftM>=l.minShiftM&&
        within(m.returnErrorM,0,l.maxReturnErrorM)&&positive(m.maxYawRateDegS),'cone clearance, outward shift and return');
    }
  }
  const report=await call('playground_lap_status',{scenarioId:'road-series'});
  check(report.scenarioId==='road-series'&&!report.active&&report.passed&&report.stage==='passed'&&
    report.wheelStopConfirmed&&report.stopped&&report.simulationPaused,'A completed, stopped series is required');
  check(report.transition==='reset-start'&&report.caseCount===expected.length&&report.results.length===expected.length&&
    same(report.scenarioIds,expected)&&report.caseIndex===expected.length-1&&report.currentScenarioId===expected.at(-1)&&
    same(report.currentResult,report.results.at(-1)),'Unexpected plan, number of completed tests or last receipt');
  const group=await call('run_controllers');
  check(group.targets.length===2&&group.targets.every(t=>t.status==='paused'),'Both controllers must be paused');
  const flash=t=>t.firmware?.find(f=>f.kind==='flash')?.sha256;
  const firmware=Object.fromEntries(group.targets.map(t=>[t.id,flash(t)]));
  check(['primary','chassis'].every(id=>/^[0-9a-f]{64}$/.test(firmware[id])),'Expected two measured firmware digests');
  const trials=[];
  let previousId=0,previousTime=-Infinity;
  for(const [i,id] of expected.entries()){
    const result=report.results[i],scale=result.vehicleScale;
    const verify=(ok,what)=>check(ok,id+' — '+what);
    const course=roadRoute(id),plan=roadPlan(course);
    verify(result.scenarioId===id&&result.trialId>previousId&&scale===report.vehicleScales[id]&&scale===course.scale&&
      scale===(['tunnel-entry','s-bend','double-lane-change'].includes(id)?9:10),'trial identity and scale');
    verify(result.passed&&result.stage==='passed'&&!result.active&&result.crossed&&result.driveIssued&&result.stopped&&
      result.wheelStopConfirmed&&result.simulationPaused&&result.reason===null&&within(result.speedMps,0,.06),
      'drive, crossing and measured rest');
    verify(result.routeLengthM===plan.lengthM&&same(result.limits,plan.limits)&&
      ['stopCommand','maxTimeS','maxAllowedErrorM','headingToleranceDeg','finishToleranceM','gateCount']
        .every(key=>result[key]===plan[key]),'criteria match the authored route');
    verify(positive(result.lapTimeS)&&result.lapTimeS<=plan.maxTimeS&&result.totalSimTimeS>=result.lapTimeS&&
      positive(result.lapDistanceM)&&result.totalCourseDistanceM>=result.lapDistanceM&&
      Math.abs(result.lapDistanceM/scale-result.nativeLapDistanceM)<.0001&&
      within(result.maxErrorM,0,plan.maxAllowedErrorM)&&within(result.headingErrorDeg,-plan.headingToleranceDeg,plan.headingToleranceDeg),
      'endpoint time, distance, offset and heading');
    measurements(result,verify);
    const feedback=result.guidanceFeedback;
    verify(feedback?.controllers.length===2&&['primary','chassis'].every(controllerId=>{
      const clock=feedback.controllers.find(c=>c.id===controllerId);
      return Number.isFinite(clock?.startTimeS)&&Number.isFinite(clock.endTimeS)&&clock.endTimeS>clock.startTimeS&&
        Number.isInteger(clock.dropped)&&clock.dropped>=0;
    })&&feedback.maxSteerGapS>0&&feedback.maxPoseGapMs>0&&!feedback.interruptMessage,
    'two advancing guest clocks, guidance and feedback');
    verify(result.checkpoints===result.gateCount&&result.gates.length===result.gateCount&&
      result.gates.every((gate,n,gates)=>gate.id===plan.gates[n].id&&gate.stationM>=plan.gates[n].stationM&&
        gate.stationM>(gates[n-1]?.stationM??0)&&gate.stationM<=Math.min(result.stationM,plan.lengthM)&&
        within(gate.offsetM,-result.maxErrorM,result.maxErrorM)&&Number.isFinite(gate.speedMps)&&gate.speedMps>=0&&
        gate.elapsedS>(gates[n-1]?.elapsedS??0)&&gate.elapsedS<=result.lapTimeS),
      'ordered gate observations before braking');
    if(report.results[i-1]?.stopCommand==='PARK'){
      verify(result.releaseConfirmed&&Number.isFinite(result.startWheelAngleDeg)&&result.startWheelAngleDeg<=5,
        'wheel feedback and straight axles after leaving the grade');
    }
    const t=await call('playground_trial_read',{id:result.trialId,limit:1}),c=t.context;
    verify(t.id===result.trialId&&t.outcome==='passed'&&c.measurement==='guided-lap'&&c.source==='rigid-body-course'&&
      c.conditions.scenarioId===id&&c.vehicleScale===scale&&c.controllerId==='chassis'&&c.bodyId==='chassis',
      'physical trial binding');
    verify(c.controllers.length===2&&['primary','chassis'].every(id=>
      c.controllers.some(target=>target.id===id&&flash(target)===firmware[id])),
      'both trial firmware records match the running project');
    verify(t.start.timeS>=previousTime&&t.last.timeS>t.start.timeS&&t.samples===result.samples&&
      rounded(t.metrics.elapsedS,result.totalSimTimeS),'sample count and simulated time');
    verify(rounded(t.metrics.horizontalDistanceM,result.nativeTotalDistanceM)&&
      rounded(t.metrics.horizontalDistanceM*scale,result.totalCourseDistanceM),'device and course metres');
    verify(same(t.assessment,result),'stored assessment matches this trial');
    const saved=await call('playground_lap_status',{scenarioId:id});
    verify(saved.trialId===result.trialId&&saved.passed&&saved.scenarioId===id&&same(saved.metrics,result.metrics)&&
      same(saved.gates,result.gates),'individual result survives course changes');
    previousId=t.id;previousTime=t.last.timeS;
    trials.push({id,trialId:t.id,scale,samples:t.samples,elapsedS:result.totalSimTimeS,
      lapEndpoint:course.trafficStop?'brake-trigger':'finish-line',metrics:result.metrics,
      courseDistanceM:result.totalCourseDistanceM,nativeDistanceM:result.nativeTotalDistanceM});
  }
  for(const key of ['samples','totalSimTimeS','totalCourseDistanceM','nativeTotalDistanceM']){
    check(rounded(report.results.reduce((n,r)=>n+r[key],0),report[key]),'Series should exclude transfers from '+key);
  }
  return {firmware,trials};
})

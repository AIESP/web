// Read-only. After a complete road-series command in an isolated workbench,
// run with the same Playwright CLI session: run-code --filename <this file>.
// Compare the driver's course measurements against the native physics trial,
// independently of the displayed text, charts or downloadable UI summary.
async page=>page.evaluate(async()=>{
  const call=(name,args={})=>window.aiespWorkbench.execute(name,args);
  const check=(ok,what)=>{if(!ok)throw Error(what);};
  const rounded=(actual,reported)=>Number.isFinite(actual)&&Number.isFinite(reported)&&
    Math.abs(actual-reported)<=.00005001;
  const expected=['hairpin','s-bend','double-lane-change','grade-control','lead-braking'];
  const report=await call('playground_lap_status',{scenarioId:'road-series'});
  check(report.scenarioId==='road-series'&&!report.active&&report.passed&&report.stage==='passed'&&
    report.wheelStopConfirmed&&report.stopped&&report.simulationPaused,'A completed, stopped series is required');
  check(report.transition==='reset-start'&&report.caseCount===expected.length&&report.results.length===expected.length&&
    report.scenarioIds.every((id,i)=>id===expected[i]),'Unexpected plan or number of completed tests');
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
    verify(result.scenarioId===id&&result.trialId>previousId&&scale===report.vehicleScales[id],'trial identity and scale');
    verify(result.passed&&result.crossed&&result.driveIssued&&result.stopped&&result.wheelStopConfirmed&&
      result.simulationPaused&&result.reason===null&&result.speedMps<=.06,'drive, crossing and measured rest');
    const feedback=result.guidanceFeedback;
    verify(feedback?.controllers.length===2&&['primary','chassis'].every(controllerId=>{
      const clock=feedback.controllers.find(c=>c.id===controllerId);
      return Number.isFinite(clock?.startTimeS)&&Number.isFinite(clock.endTimeS)&&clock.endTimeS>clock.startTimeS&&
        Number.isInteger(clock.dropped)&&clock.dropped>=0;
    })&&feedback.maxSteerGapS>0&&feedback.maxPoseGapMs>0&&!feedback.interruptMessage,
    'two advancing guest clocks, guidance and feedback');
    verify(result.checkpoints===result.gateCount&&result.gates.length===result.gateCount&&
      result.gates.every((gate,n,gates)=>gate.stationM>(gates[n-1]?.stationM??0)&&
        gate.elapsedS>(gates[n-1]?.elapsedS??0)&&gate.elapsedS<=result.lapTimeS),
      'ordered gate observations before braking');
    if(report.results[i-1]?.stopCommand==='PARK'){
      verify(result.releaseConfirmed&&Number.isFinite(result.startWheelAngleDeg)&&result.startWheelAngleDeg<=5,
        'wheel feedback and straight axles after leaving the grade');
    }
    const t=await call('playground_trial_read',{id:result.trialId,limit:1}),c=t.context;
    verify(t.outcome==='passed'&&c.measurement==='guided-lap'&&c.source==='rigid-body-course'&&
      c.conditions.scenarioId===id&&c.vehicleScale===scale&&c.controllerId==='chassis'&&c.bodyId==='chassis',
      'physical trial binding');
    verify(c.controllers.length===2&&c.controllers.every(target=>flash(target)===firmware[target.id]),
      'both trial firmware records match the running project');
    verify(t.start.timeS>=previousTime&&t.last.timeS>t.start.timeS&&t.samples===result.samples&&
      rounded(t.metrics.elapsedS,result.totalSimTimeS),'sample count and simulated time');
    verify(rounded(t.metrics.horizontalDistanceM,result.nativeTotalDistanceM)&&
      rounded(t.metrics.horizontalDistanceM*scale,result.totalCourseDistanceM),'device and course metres');
    verify(JSON.stringify(t.assessment)===JSON.stringify(result),'stored assessment matches this trial');
    const saved=await call('playground_lap_status',{scenarioId:id});
    verify(saved.trialId===result.trialId&&saved.passed&&saved.scenarioId===id,'individual result survives course changes');
    previousId=t.id;previousTime=t.last.timeS;
    trials.push({id,trialId:t.id,samples:t.samples,elapsedS:result.totalSimTimeS,
      courseDistanceM:result.totalCourseDistanceM,nativeDistanceM:result.nativeTotalDistanceM});
  }
  for(const key of ['samples','totalSimTimeS','totalCourseDistanceM','nativeTotalDistanceM']){
    check(rounded(report.results.reduce((n,r)=>n+r[key],0),report[key]),'Series should exclude transfers from '+key);
  }
  return {firmware,trials};
})

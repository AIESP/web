// Run on the simulation tab after a road series has finished or been stopped.
// Compare the visible UI, downloaded report and recorded trials to the same
// job. This check never starts another driver, resets a stage or loads images.
async page=>{
  const check=(ok,label)=>{if(!ok)throw Error(label);};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  // Pin the intended sequence and read back visible values in either locale.
  // Precision here is the displayed precision, not that of the JSON receipt.
  const cases=[
    ['straight-lane',10,[['steadySpeedMps',3,'m/s'],['steadySeconds',2,'s'],['stopLineGapM',2,'m']]],
    ['lead-braking',10,[['reactionTimeS',3,'s'],['stoppingGapM',2,'m'],['brakingDistanceM',2,'m']]],
    ['pedestrian-crosswalk',10,[['lineGapM',2,'m'],['pedestrianTravelM',2,'m'],['yieldLeadS',3,'s']]],
    ['grade-control',10,[['climbM',2,'m'],['rollbackM',3,'m'],['holdS',3,'s']]],
    ['bridge-deck',10,[['deckClearanceM',2,'m'],['minGuardrailClearanceM',3,'m']]],
    ['tunnel-entry',9,[['coveredDistanceM',2,'m'],['minWallClearanceM',3,'m'],['minRoofClearanceM',3,'m']]],
    ['s-bend',9,[['minLaneClearanceM',3,'m'],['peakLeftDeg',1,'°'],['peakRightDeg',1,'°']]],
    ['double-lane-change',9,[['minConeClearanceM',3,'m'],['maxShiftM',2,'m'],['returnErrorM',2,'m']]],
    ['hairpin',10,[['climbM',2,'m'],['turnDeg',1,'°'],['minWheelCentreClearanceM',3,'m']]],
  ];
  const endpoint=id=>['lead-braking','pedestrian-crosswalk'].includes(id)?'brake-trigger':'finish-line';
  const fields=['trialId','reason','driveFaultReason','vehicleScale','samples','driveIssued','releaseConfirmed',
    'startWheelAngleDeg','wheelStopConfirmed','stopped','stopCommand','simulationPaused','crossed','gateCount',
    'checkpoints','gates','lapTimeS','lapDistanceM','nativeLapDistanceM','totalSimTimeS','totalCourseDistanceM',
    'nativeTotalDistanceM','routeLengthM','stationM','speedMps','maxErrorM','maxAllowedErrorM','headingErrorDeg',
    'headingToleranceDeg','fromFinishM','finishToleranceM','maxTimeS','metrics','limits'];
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const report=await call('playground_lap_status',{scenarioId:'road-series'});
  check(!report.active&&['passed','interrupted','failed'].includes(report.stage),'Finish or stop the road series first.');
  check(report.scenarioId==='road-series'&&report.transition==='reset-start'&&report.caseCount===cases.length&&
    same(report.scenarioIds,cases.map(([id])=>id))&&report.results.length<=cases.length&&
    cases.every(([id,scale])=>report.vehicleScales[id]===scale),'Nine road tests in order at their planned scales');
  const passed=report.results.filter(r=>r.passed).length;
  check(report.passed===(report.stage==='passed')&&(!report.passed||passed===cases.length),'No incomplete pass');
  const before=page.viewportSize();
  const panel=page.locator('.v3-road-panel'),review=panel.locator('.v3-road-review');
  const open=async()=>{
    if(!await panel.isVisible())await page.locator('.v3-road-last').click();
    if(!await review.isVisible())await panel.locator('.v3-road-review-toggle').click();
  };
  const fits=async()=>{
    const ok=await panel.evaluate(el=>[el,...el.querySelectorAll('.v3-road-review,.v3-road-row,.v3-road-measures,.v3-lap-actions')]
      .every(node=>node.scrollWidth<=node.clientWidth+1)&&document.body.scrollWidth<=innerWidth+1);
    check(ok,'Result controls and measurements fit the current viewport');
  };
  try{
    await open();
    check(await panel.getAttribute('data-route')==='road-series','Showing the correct job');
    check(await panel.getAttribute('data-phase')===report.stage,'Visible phase matches the measured verdict');
    const rows=review.locator('.v3-road-row');
    check(await rows.count()===cases.length,'One row per planned test');
    check((await panel.locator('.v3-road-title').innerText()).includes(passed+'/'+cases.length),'Visible pass count');
    const [download]=await Promise.all([page.waitForEvent('download'),panel.locator('.v3-road-download').click()]);
    check(download.suggestedFilename()==='aiesp-road-series.json'&&!await download.failure(),'Download the series JSON');
    let body='';
    for await(const chunk of await download.createReadStream())body+=chunk.toString('utf8');
    const saved=JSON.parse(body);
    check(saved.schemaVersion===1&&saved.time==='simulated-seconds'&&saved.passedCount===passed&&
      saved.results.length===cases.length&&saved.outcome===report.stage&&
      ['scenarioId','transition','guidance','passed','reason','caseCount','vehicleScales','stopped','wheelStopConfirmed',
        'simulationPaused','nativeTotalDistanceM','totalCourseDistanceM','totalSimTimeS'].every(key=>same(saved[key],report[key])),
      'Series outcome, scales, stop evidence and measured totals');
    for(const [i,[id,scale]] of cases.entries()){
      const row=rows.nth(i),actual=report.results[i],result=saved.results[i];
      const outcome=actual?.stage??'skipped';
      check(await row.getAttribute('data-scenario')===id&&await row.getAttribute('data-outcome')===outcome&&
        result.scenarioId===id&&result.outcome===outcome&&result.passed===(outcome==='passed'),
        'Visible and exported outcome for '+id);
      if(!actual){
        check(!result.trialId&&!result.metrics&&!result.gates&&!result.lapEndpoint&&!result.passed&&
          await row.locator('summary').count()===0,'No invented evidence for '+id);
        continue;
      }
      check(actual.scenarioId===id&&actual.vehicleScale===scale&&result.lapEndpoint===endpoint(id)&&
        fields.every(key=>same(actual[key],result[key])),'Exported measurements, limits and endpoint for '+id);
      if(actual.guidanceFeedback){
        const {controllers,maxSteerGapS,maxPoseGapMs}=actual.guidanceFeedback;
        check(same(result.guidanceFeedback?.controllers,controllers)&&result.guidanceFeedback.maxSteerGapS===maxSteerGapS&&
          result.guidanceFeedback.maxPoseGapMs===maxPoseGapMs,'Recorded controller clocks and update gaps for '+id);
      }
      if(actual.passed){
        check(actual.trialId&&actual.checkpoints===actual.gateCount&&actual.gates.length===actual.gateCount&&
          actual.wheelStopConfirmed&&actual.stopped&&actual.simulationPaused,'Completed gates and stop for '+id);
        if(endpoint(id)==='brake-trigger'){
          check(result.finishToleranceM===null&&result.lapDistanceM<result.totalCourseDistanceM&&
            result.lapTimeS<result.totalSimTimeS&&result.metrics.collision===false&&
            (id==='lead-braking'?result.metrics.leadStopped:result.metrics.roadCleared),'Brake event and subsequent rest for '+id);
        }else check(Number.isFinite(result.fromFinishM)&&result.fromFinishM<=result.finishToleranceM,'Stop at finish for '+id);
        if(id==='tunnel-entry')check(result.metrics.opticsMeasured===false,'Tunnel results describe geometry only');
      }
      if(actual.trialId){
        const trial=await call('playground_trial_read',{id:actual.trialId,limit:1});
        check(trial.id===actual.trialId&&trial.context.conditions.scenarioId===id&&trial.context.vehicleScale===scale&&
          trial.context.controllers.length===2&&
          trial.context.controllers.every(c=>c.firmware.some(f=>f.sha256?.length===64)),'Firmware and trial evidence for '+id);
        if(actual.passed)check(trial.outcome==='passed'&&trial.assessment.passed&&same(trial.assessment.metrics,result.metrics)&&
          same(trial.assessment.gates,result.gates),'Completed trial agrees with the downloaded measurements for '+id);
      }
    }
    for(const width of [960,390,320]){
      await page.setViewportSize({width,height:844});
      await page.waitForTimeout(250);await open();await fits();
      for(const [i,actual] of report.results.entries()){
        const [id,scale,readings]=cases[i];
        const row=rows.nth(i),summary=row.locator('summary');
        if(!await row.evaluate(el=>el.open))await summary.click();
        await fits();
        const table=await row.locator('tbody tr').evaluateAll(rows=>rows.map(r=>Array.from(r.cells).slice(1).map(c=>c.textContent)));
        check(same(table,actual.gates.map(g=>[g.elapsedS.toFixed(2)+' s',g.speedMps.toFixed(2)+' m/s',g.offsetM.toFixed(2)+' m'])),
          id+' gate time, speed and offset at '+width);
        if(actual.passed){
          const proof=await row.locator('.v3-road-proof').innerText();
          check(proof.includes(scale+'×')&&proof.includes('#'+actual.trialId),id+' trial and scale at '+width);
          const values=await row.locator('dl dd').allTextContents();
          for(const [key,digits,unit] of readings){
            const value=actual.metrics[key];
            check(Number.isFinite(value)&&values.includes(value.toFixed(digits)+(unit==='°'?'':' ')+unit),
              id+' missing '+key+' at '+width);
          }
        }
        await summary.click();
      }
    }
    await panel.locator('.v3-lap-close').click();
    check(await page.locator('.v3-road-last').isVisible(),'Reopen this report without rerunning');
    await open();
    const after=await call('playground_lap_status',{scenarioId:'road-series'});
    check(!after.active&&after.stage===report.stage&&after.samples===report.samples&&same(after.results,report.results),
      'Review did not restart the simulation or alter the measured trials');
    return {stage:report.stage,passed:saved.passedCount,outcomes:saved.results.map(r=>r.outcome)};
  }finally{
    if(before)await page.setViewportSize(before);
  }
}

// Run on the simulation tab after a road series has finished or been stopped.
// Compare the visible UI, downloaded report and recorded trials to the same
// job. This check never starts another driver, resets a stage or loads images.
async page=>{
  const check=(ok,label)=>{if(!ok)throw Error(label);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const report=await call('playground_lap_status',{scenarioId:'road-series'});
  check(!report.active&&['passed','interrupted','failed'].includes(report.stage),'Finish or stop the road series first.');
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
    check(await rows.count()===5,'One row per planned test');
    const [download]=await Promise.all([page.waitForEvent('download'),panel.locator('.v3-road-download').click()]);
    check(download.suggestedFilename()==='aiesp-road-series.json'&&!await download.failure(),'Download the series JSON');
    let body='';
    for await(const chunk of await download.createReadStream())body+=chunk.toString('utf8');
    const saved=JSON.parse(body);
    check(saved.transition==='reset-start'&&saved.passed===report.passed&&saved.outcome===report.stage&&
      saved.nativeTotalDistanceM===report.nativeTotalDistanceM&&saved.totalCourseDistanceM===report.totalCourseDistanceM&&
      saved.totalSimTimeS===report.totalSimTimeS&&saved.results.length===5,'Series outcome and measured totals');
    for(let i=0;i<5;i++){
      const row=rows.nth(i),id=report.scenarioIds[i],actual=report.results[i],result=saved.results[i];
      const outcome=actual?.stage??'skipped';
      check(await row.getAttribute('data-scenario')===id&&await row.getAttribute('data-outcome')===outcome&&
        result.scenarioId===id&&result.outcome===outcome,'Visible and exported outcome for '+id);
      if(!actual){
        check(!result.trialId&&!result.metrics&&!result.passed,'No invented evidence for '+id);
        continue;
      }
      check(actual.scenarioId===id&&actual.trialId===result.trialId&&actual.reason===result.reason&&
        actual.vehicleScale===result.vehicleScale&&actual.wheelStopConfirmed===result.wheelStopConfirmed&&
        JSON.stringify(actual.gates)===JSON.stringify(result.gates)&&JSON.stringify(actual.metrics)===JSON.stringify(result.metrics),
        'Report agrees with sampled '+id);
      if(actual.trialId){
        const trial=await call('playground_trial_read',{id:actual.trialId,limit:1});
        check(trial.context.conditions.scenarioId===id&&trial.context.controllers.length===2&&
          trial.context.controllers.every(c=>c.firmware.some(f=>f.sha256?.length===64)),'Firmware and trial evidence for '+id);
        if(actual.passed)check(trial.outcome==='passed'&&trial.assessment.passed,'Completed trial for '+id);
      }
    }
    for(const width of [960,390,320]){
      await page.setViewportSize({width,height:844});
      await page.waitForTimeout(250);await fits();
      for(let i=0;i<report.results.length;i++){
        const row=rows.nth(i),summary=row.locator('summary');
        if(!await row.evaluate(el=>el.open))await summary.click();
        await fits();
        check(await row.locator('tbody tr').count()===report.results[i].gates.length,'Measured gates at '+width);
        await summary.click();
      }
    }
    await panel.locator('.v3-lap-close').click();
    check(await page.locator('.v3-road-last').isVisible(),'Reopen this report without rerunning');
    await open();
    const after=await call('playground_lap_status',{scenarioId:'road-series'});
    check(!after.active&&after.stage===report.stage&&after.samples===report.samples,'Review did not restart the simulation');
    return {stage:report.stage,passed:saved.passedCount,outcomes:saved.results.map(r=>r.outcome)};
  }finally{
    if(before)await page.setViewportSize(before);
  }
}

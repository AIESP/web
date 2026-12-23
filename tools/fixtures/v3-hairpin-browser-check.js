// Use a fresh Pro instance. No stubs for firmware, controllers or the plant.
// Start through the UI, check the observer and an isolated per-route result,
// then interrupt the other course to ensure the completed trial survives.
async page=>{
  const check=(value,label)=>{if(!value)throw Error(label);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const route={scenarioId:'hairpin-turn'};
  const status=(args=route)=>call('playground_lap_status',args);
  const wait=stages=>page.waitForFunction(stages=>stages.includes(aiespWorkbench.playground.lap.status().stage),
    stages,{timeout:230000});
  const panel=page.locator('.v3-lap-panel');
  const fits=()=>panel.evaluate(n=>n.clientWidth>0&&n.scrollWidth<=n.clientWidth+1&&document.body.scrollWidth<=innerWidth);
  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground?.lap);
  const initial=await page.evaluate(()=>aiespWorkbench.getProject().projectId);
  const preflight=await status();
  check(preflight.stage==='idle'&&preflight.canStart&&preflight.currentCourse===null,'Readiness cannot configure the pad');
  check(preflight.plannedOnStart.scenarioId===route.scenarioId&&preflight.plannedOnStart.turnDeg===180&&
    preflight.firmware.images.length===2&&preflight.firmware.requiresCompilation===false,'Two built-in binaries and the correct plan');
  const scenario=await call('playground_course',{playgroundId:'ground',...route});
  check(scenario.guidedRun?.args.scenarioId===route.scenarioId,'Guided course in the catalogue');
  const demo=await page.locator('.v3-hairpin-demo-link').getAttribute('href');
  check(new URL(demo).searchParams.get('demo')==='stackoma-hairpin'&&!new URL(demo).hash,'Independent demo link');
  try{
    await page.locator('[data-workspace="simulate"]').click();
    await page.locator('.v3-lap-invite .v3-road-chooser').selectOption('hairpin-turn');
    await page.locator('.v3-lap-invite .v3-road-start').click();
    await wait(['driving','failed','interrupted']);
    const live=await status();
    check(live.stage==='driving'&&live.scenarioId===route.scenarioId&&live.currentCourse.vehicleScale===10,'Started: '+live.reason);
    check((await panel.getAttribute('data-route'))===route.scenarioId&&await fits(),'Current route and panel width');
    const circle={scenarioId:'circle-lap'};
    check(!(await status(circle)).canStart,'Do not race a second driver');
    const wrong=await call('playground_lap_stop',{scope:'lap',runRequestId:'not-this-run'});
    check(!wrong.requested&&(await status()).active,'An unrelated cancellation cannot stop this drive');
    const follow=page.getByRole('button',{name:/^(跟随载具|Follow vehicle)$/});
    await follow.click();
    check(await follow.getAttribute('aria-pressed')==='true','Follow the real vehicle');
    await page.getByRole('button',{name:/^(发卡弯全程|Full hairpin)$/}).click();
    check(await follow.getAttribute('aria-pressed')==='false','Return to test view');
    await wait(['passed','failed','interrupted']);
    const result=await status();
    check(result.passed&&result.stopped&&result.wheelStopConfirmed&&result.simulationPaused,'Verified braking: '+result.reason);
    check(result.checkpoints===3&&result.gates.map(g=>g.id).join(',')==='entry,apex,exit'&&
      result.gates.every((g,i)=>g.elapsedS>(i?result.gates[i-1].elapsedS:0)&&g.elapsedS<result.lapTimeS&&g.speedMps>0),'Real timed gates');
    check(result.crossed&&result.lapDistanceM>45&&result.lapDistanceM<55&&result.maxErrorM<=.75&&
      Math.abs(result.headingErrorDeg)<=12&&result.fromFinishM<=1&&result.fromStartM>9,'Correct endpoint and measured path');
    check((await status(circle)).stage==='idle'&&(await status(circle)).lastResult===null,'A hairpin cannot certify a circle');
    check(/距终点|From finish/.test(await panel.innerText()),'Stop relative to finish');
    const toggle=panel.locator('.v3-lap-review-toggle'),gates=panel.locator('.v3-lap-review');
    await toggle.click();
    check(await gates.isVisible()&&await gates.locator('tbody tr').count()===3,'Offer gate details');
    for(const [i,g] of result.gates.entries()){
      const row=await gates.locator('tbody tr').nth(i).innerText();
      check(row.includes(g.elapsedS.toFixed(2))&&row.includes(g.speedMps.toFixed(2))&&
        row.includes(Math.abs(g.offsetM).toFixed(2)),'Report real cumulative time, speed and absolute offset');
    }
    const record=await call('playground_trial_read',{id:result.trialId,limit:2});
    check(record.outcome==='passed'&&record.assessment.gates[1].elapsedS===result.gates[1].elapsedS&&
      record.context.controllers.length===2&&record.context.controllers.every(t=>t.firmware.some(f=>f.sha256?.length===64)),
      'Trial identity, timed gates and firmware evidence');
    const photo=await call(result.lapPhoto.tool,result.lapPhoto.args);
    check(photo.id==='course'&&photo.scenarioId===route.scenarioId&&photo.framing==='active-test-area'&&photo.frameId,'Correct course photo');
    const [file]=await Promise.all([page.waitForEvent('download'),panel.getByText(/CSV/).click()]);
    check(file.suggestedFilename()==='aiesp-hairpin-turn.csv'&&!await file.failure(),'Route CSV');
    for(const width of [960,390,320]){
      await page.setViewportSize({width,height:844});await page.waitForTimeout(250);
      check(await fits()&&await gates.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Overflow at '+width);
    }
    await toggle.click();
    await panel.locator('.v3-lap-alternate').click();
    await wait(['driving','failed','interrupted']);
    const other=await status(circle);
    check(other.stage==='driving'&&other.scenarioId===circle.scenarioId,'Switch to a circle: '+other.reason);
    await panel.locator('.v3-lap-stop').click();
    await wait(['interrupted','failed']);
    const interrupted=await status(circle);
    check(interrupted.stage==='interrupted'&&!interrupted.passed&&interrupted.stopped,'Manual interruption');
    const trials=await call('playground_trial_read');
    check(trials.history[1].id===result.trialId&&trials.history[1].outcome==='passed'&&
      trials.history[0].outcome==='interrupted','Retain the prior result in its own trial');
    check(await page.evaluate(()=>aiespWorkbench.getProject().projectId)===initial,'Never replace the current project');
    return {passed:true,result,aborted:interrupted.stage};
  }finally{
    if((await status({})).active)await call('playground_lap_stop',{scope:'lap'}).catch(()=>{});
  }
}

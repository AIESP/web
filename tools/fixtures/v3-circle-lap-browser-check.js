// Fresh workbench storage. This exercises the shipped firmware and users' UI.
// One full measured lap, then a narrow-screen interruption from the same project.
async page=>{
  const check=(ok,what)=>{if(!ok)throw Error(what);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const status=()=>call('playground_lap_status');
  const waitPhase=stages=>page.waitForFunction(stages=>stages.includes(aiespWorkbench.playground.lap.status().stage),stages,{timeout:195000});
  const panel=page.locator('.v3-lap-panel');
  const fits=async()=>check(await panel.evaluate(n=>n.clientWidth>0&&n.scrollWidth<=n.clientWidth+1&&document.body.scrollWidth<=innerWidth),'Lap controls fit the available width');
  const next=async()=>{
    await waitPhase(['driving','failed','interrupted']);
    const receipt=await status();
    check(receipt.stage==='driving','Did not begin driving: '+receipt.reason);
    await fits();
  };
  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground?.lap);
  const project=()=>page.evaluate(()=>aiespWorkbench.getProject().projectId);
  const initial=await project();
  const ready=await status();
  const scoped=await call('playground_lap_status',{scenarioId:'circle-lap'});
  check(scoped.stage==='idle'&&scoped.canStart===ready.canStart&&scoped.currentCourse===null,'Explicit status scope never selects or drives');
  // Playwright serialises thrown errors without custom properties. Check
  // code in the page, independently of the translated validation message.
  const wrong=await page.evaluate(()=>aiespWorkbench.execute('playground_lap_status',{scenarioId:'other'})
    .then(()=>false,error=>error.code==='INVALID_ARGUMENTS'));
  check(wrong,'Reject the wrong scenario instead of returning a result for a different test');
  check(ready.canStart&&ready.stage==='idle','Expected the bundled car without other active trials');
  check(ready.currentCourse===null&&ready.plannedOnStart.scenarioId==='circle-lap'&&ready.lastResult===null,
    'The planned pad is not a configured course or a prior measurement');
  check(ready.firmware.images.length===2&&ready.firmware.images.every(t=>t.prebuilt)&&ready.firmware.requiresCompilation===false,
    'The example includes both binaries even with no build host');
  const scenario=await call('playground_course',{playgroundId:'ground',scenarioId:'circle-lap'});
  check(scenario.guidedRun.tool==='playground_lap_run'&&scenario.guidedRun.args.scenarioId==='circle-lap',
    'Discover the driver without modifying the project');
  check((await status()).stage==='idle'&&(await project())===initial,'Readiness does not start a trial');
  try{
    await page.locator('[data-workspace="simulate"]').click();
    check(await page.locator('.v3-course-choice').count()===3,'Preserve all three venues');
    await page.locator('.v3-lap-invite .v3-road-chooser').selectOption('circle-lap');
    await page.locator('.v3-lap-invite .v3-road-start').click();
    await next();
    const pose=()=>page.evaluate(()=>aiespWorkbench.playground.vehicleSample());
    const before=await pose();
    check(before.controllerId==='chassis'&&before.scale===10&&before.scenarioId==='circle-lap'&&before.ready,'Actual vehicle placement');
    check(await page.evaluate(()=>aiespWorkbench.stage==='scene'&&aiespWorkbench.playground.sceneVisible()),'Show the 3D scene');
    check(await page.evaluate(()=>aiespWorkbench.getControllerContext().id)==='primary','Preserve the source editor target');
    const duplicate=await call('playground_lap_run',{scenarioId:'circle-lap'}).then(()=>false,e=>/already running|LAP_IN_PROGRESS/.test(e.message));
    check(duplicate,'Disallow simultaneous laps');
    const unrelated=await call('playground_lap_stop',{scope:'lap',runRequestId:'unrelated'});
    check(!unrelated.requested&&unrelated.reason==='different-lap'&&(await status()).active,'Ignore cancellation of a different lap');
    const follow=page.getByRole('button',{name:/^(跟随载具|Follow vehicle)$/});
    await follow.click();
    check(await follow.getAttribute('aria-pressed')==='true','Follow during a lap');
    await page.getByRole('button',{name:/^(整圈视角|Lap overview)$/}).click();
    check(await follow.getAttribute('aria-pressed')==='false'&&(await status()).active,'Restore the test view without interrupting the lap');
    await waitPhase(['passed','failed','interrupted']);
    const lap=await status();
    check(lap.passed&&lap.stopped&&lap.wheelStopConfirmed&&lap.simulationPaused,'Drive and stop failed: '+lap.reason);
    check(lap.currentCourse?.scenarioId===lap.scenarioId&&lap.currentCourse.vehicleScale===10,'The pad is now the active course');
    const photo=await call(lap.lapPhoto.tool,lap.lapPhoto.args);
    check(photo.id==='course'&&photo.framing==='active-test-area'&&photo.scenarioId===lap.scenarioId&&photo.frameId,
      'Capture the entire lap without changing the viewport');
    const venue=await call('playground_capture',{cameraId:'overview'});
    check(venue.framing==='entire-venue'&&venue.frameId!==photo.frameId,'Distinct venue panorama');
    const observer=await call('playground_view',{mode:'course'});
    check(observer.scenarioId===lap.scenarioId&&!observer.following,'Agent and human observers can both return to the current test');
    check(lap.checkpoints===3&&lap.crossed&&lap.samples>40&&lap.maxErrorM<=1.15,'Verify the loop using observed samples');
    check(lap.lapDistanceM>28&&lap.lapDistanceM<42&&Math.abs(lap.lapDistanceM/10-lap.nativeLapDistanceM)<.001,'Separate course and device metres');
    check(lap.lapTimeS>0&&lap.lapTimeS<lap.totalSimTimeS&&lap.fromStartM<=.8&&lap.speedMps<=.06,'Measured finish and stationary pose');
    const final=await pose();await page.waitForTimeout(500);
    check(final.phase==='paused'&&(await pose()).timeS===final.timeS,'Hold the resting pose');
    const log=await call('playground_trial_read',{id:lap.trialId,limit:4});
    check(log.assessment.passed&&log.outcome==='passed'&&log.context.controllers.length===2&&log.points.length===4,'Linked trial with both firmware records');
    check(log.context.controllers.every(c=>c.firmware.some(image=>image.sha256?.length===64)),'Measured actual guest images');
    const [file]=await Promise.all([page.waitForEvent('download'),panel.getByText(/CSV/).click()]);
    check(file.suggestedFilename()==='aiesp-circle-lap.csv'&&!await file.failure(),'CSV download');
    await page.setViewportSize({width:390,height:844});
    await page.emulateMedia({colorScheme:'dark'});
    await fits();
    await panel.locator('.v3-primary:visible').click();
    await next();
    await call('run_pause');
    await waitPhase(['paused']);
    await panel.locator('.v3-lap-stop').click();
    await waitPhase(['failed','interrupted']);
    const stopped=await status();
    check(stopped.stage==='interrupted'&&!stopped.passed&&stopped.wheelStopConfirmed&&stopped.simulationPaused,'Stop while paused');
    const trials=await call('playground_trial_read');
    check(trials.history[0].outcome==='interrupted'&&trials.history[1].outcome==='passed','Preserve independent trial history');
    check(await project()===initial,'Keep current project');
    await fits();
    return {passed:true,lap,stopped};
  }finally{
    if((await status()).active)await call('playground_lap_stop',{scope:'lap'}).catch(()=>{});
    await call('run_pause').catch(()=>{});
  }
}

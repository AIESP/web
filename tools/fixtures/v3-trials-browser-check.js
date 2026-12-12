// Run against the bundled Stackoma project in a clean local browser context.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  const call=(name,args={})=>page.evaluate(({name,args})=>aiespWorkbench.execute(name,args),{name,args});
  const panel=id=>page.evaluate(id=>{aiespWorkbench.openPanel(id);aiespWorkbench.showWorkspace();},id);
  const seen=()=>page.evaluate(()=>aiespWorkbench.playground.observe());
  const f=page.locator('.v3-trials-panel'),drive=page.locator('.v3-drive-bar');
  const wait=(fn,arg,timeout=20000)=>page.waitForFunction(fn,arg,{timeout});
  await wait(()=>!!window.aiespWorkbench?.playground);
  await page.getByRole('button',{name:'仿真',exact:true}).click();
  await call('playground_configure',{id:'ground',scenarioId:'straight-lane',vehicleScale:10});
  await panel('course-trials');
  await wait(()=>aiespWorkbench.playground.observe().measurement.ready);
  await call('playground_view',{mode:'follow'});
  check((await call('playground_status')).presentation.followingVehicle,'Follow not enabled');
  try{
    await page.getByRole('button',{name:/^▶ 启动/}).click();
    await wait(()=>document.querySelector('[aria-label="暂停仿真"]')?.disabled===false);
    await call('run_assert_serial',{controllerId:'chassis',includes:'STACKOMA CHASSIS STATUS',port:'uart0',timeoutMs:24000});
    await call('run_assert_serial',{controllerId:'primary',includes:'STACKOMA HEAD STATUS',port:'uart0',timeoutMs:17000});
    const denied=await page.evaluate(async()=>{try{await aiespWorkbench.execute('playground_reset_start',{});}catch(e){return e.code;}});
    check(denied==='PLAYGROUND_PAUSE_REQUIRED','Unsafe reset '+denied);
    await call('run_pause');
    const reset=await call('playground_reset_start');
    check(reset.controllerId==='chassis'&&reset.vehicleScale===10,'Wrong vehicle');
    await f.getByLabel('测试指标').selectOption('horizontalDisplacementM');
    await f.getByLabel('测试下限').fill('100');
    await f.getByRole('button',{name:'开始记录'}).click();
    await wait(()=>aiespWorkbench.playground.observe().measurement.recording);
    await drive.getByRole('button',{name:'前进',exact:true}).click();
    await wait(()=>document.querySelector('.v3-drive-bar').innerText.includes('已接收行驶'),null,35000);
    await wait(time=>aiespWorkbench.playground.observe().simTimeS>=time+2,reset.simTimeS,40000);
    await drive.getByRole('button',{name:'停车',exact:true}).click();
    await wait(()=>document.querySelector('.v3-drive-bar').innerText.includes('已停车'),null,36000);
    await call('run_pause');
    await f.getByRole('button',{name:'结束记录'}).click();
    await f.locator('[data-outcome="failed"]').waitFor();
    const first=(await call('playground_trial_read')).history[0];
    check(first.outcome==='failed'&&first.samples>2&&first.metrics.elapsedS>=2,'Must fail an impossible threshold');
    check(Number.isFinite(first.metrics.forwardDisplacementM)&&first.context.firmware.every(a=>a.sha256?.length===64)
      &&first.context.firmware.length>0,'Missing signed movement or loaded image receipts');
    const trace=await call('playground_trial_read',{id:first.id,offset:1,limit:2});
    check(trace.points.length===2&&trace.points[0].timeS>first.start.timeS,'Invalid sample paging');
    for(const kind of ['CSV','JSON']){
      const [download]=await Promise.all([page.waitForEvent('download'),f.getByRole('button',{name:kind,exact:true}).click()]);
      check(download.suggestedFilename().endsWith('.'+kind.toLowerCase())&&!await download.failure(),'Download failed '+kind);
      await download.delete();
    }
    const before=await seen(),again=await call('playground_reset_start');
    check(Math.abs(before.simTimeS-again.simTimeS)<1e-8&&again.coursePositionM.every((v,i)=>Math.abs(v-reset.coursePositionM[i])<1e-4),'Reset must retain guest time and return to origin');
    await call('playground_trial_start',{metric:'minVoltageV',min:18,durationS:.25});
    const inProgress=await call('playground_trial_read');
    const guests=inProgress.current.context.controllers;
    check(['primary','chassis'].every(id=>guests.find(g=>g.id===id)?.firmware.some(f=>f.sha256?.length===64)),'Both loaded images belong in the record');
    let blocked;
    try{await call('playground_reset_start');}catch(error){blocked=error.message;}
    check(blocked&&(await call('playground_trial_read')).current?.id===inProgress.current.id,'Returning to start must not discard an active trial');
    await call('run_start');
    await wait(()=>!aiespWorkbench.playground.observe().measurement.recording);
    await f.locator('[data-outcome="passed"]').waitFor();
    await call('run_pause');
    const timed=(await call('playground_trial_read')).history[0];
    check(timed.value>=18&&timed.metrics.elapsedS>=.25-1e-9,'Time or voltage threshold was not met');
    const wheel=await call('run_signals',{controllerId:'chassis',instanceId:'wheel-rf'});
    check(wheel.signals.some(s=>s.id==='drive:wheel-rf:rpm'&&s.unit==='RPM')&&wheel.signals.some(s=>s.id==='drive:wheel-rf:target'),'Drive scope');
    check(!(await call('run_signals',{controllerId:'primary',instanceId:'wheel-rf'})).total,'Cross-controller telemetry');
    await panel('sensors');
    await page.getByLabel('传感器主控').selectOption('chassis');
    await page.getByLabel('信号分组').selectOption('drive');
    await page.getByLabel('当前信号').selectOption('drive:wheel-rf:rpm');
    await page.locator('output[data-signal-id="drive:wheel-rf:rpm"]').waitFor();
    await panel('serial');
    const serial=page.getByLabel('串口主控'),input=page.locator('#serial-input'),log=page.locator('#serial-output');
    await serial.selectOption('chassis');
    await wait(()=>document.getElementById('serial-output').textContent.includes('CHASSIS STATUS'));
    await input.fill('drive-draft');
    check(!(await log.innerText()).includes('~AIESP_RADIO:'),'Raw radio default');
    await page.getByLabel('链路帧',{exact:true}).check();
    await wait(()=>document.getElementById('serial-output').textContent.includes('~AIESP_RADIO:'));
    await page.getByLabel('链路帧',{exact:true}).uncheck();
    await page.getByPlaceholder('筛选日志').fill('CHASSIS STATUS');
    await wait(()=>{
      const rows=document.getElementById('serial-output').textContent.trim().split('\n');
      return rows.length>0&&rows.every(row=>row.includes('CHASSIS STATUS'));
    });
    await serial.selectOption('primary');
    await wait(()=>document.getElementById('serial-output').textContent.includes('HEAD STATUS'));
    check(!await input.inputValue()&&!(await log.innerText()).includes('CHASSIS STATUS'),'Mixed serial');
    await input.fill('head-draft');
    await serial.selectOption('chassis');
    check(await input.inputValue()==='drive-draft'&&await page.getByPlaceholder('筛选日志').inputValue()==='CHASSIS STATUS','Lost per-controller context');
    await call('playground_trial_start',{metric:'peakSpeedMps',max:20});
    await call('playground_configure',{id:'ground',parameters:{windSpeedMps:3}});
    const changed=(await call('playground_trial_read')).history[0];
    check(changed.outcome==='interrupted'&&changed.reason==='conditions','Mixed course conditions');
    return {samples:first.samples,threshold:first.outcome,voltage:timed.outcome,changed:changed.reason,signals:wheel.total,serial:'isolated'};
  }finally{await call('run_pause').catch(()=>{});}
}

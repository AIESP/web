// Fresh isolated zh-CN Stackoma V6, desktop. Test motion outside the guided lap.
// Verify guest readiness, drive acceptance, measured displacement, stopping and reset separately.
async page=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const frames=n=>page.evaluate(async n=>{while(n-->0)await new Promise(r=>requestAnimationFrame(r))},n);
  const preset=page.locator('select[aria-label="预设场地"]');
  const cat=page.locator('select[aria-label="项目类别"]');
  const sel=page.locator('select[aria-label="测试项目"]');
  const area=page.locator('.v3-ground-course');
  const clickRail=async()=>{await page.getByRole('button',{name:'场地',exact:true}).first().click();await preset.waitFor()};

  const ready=async id=>{await page.waitForFunction(id=>aiespWorkbench.getProject().workspace?.playground?.id===id&&aiespWorkbench.stage==='scene',id);await frames(8)};
  const ground=async()=>{await clickRail();await preset.selectOption("ground");await ready("ground");await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample().ready)};

  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground);
  await ground();await cat.selectOption('junctions');await sel.selectOption("unsignalised-junction");
  await area.locator('.v3-primary').click();const f=page.locator('.v3-trials-panel');
  const strip=f.locator('.v3-vehicle-readouts');
  await strip.waitFor();await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample().ready);await frames(6);
  const context=()=>page.evaluate(()=>aiespWorkbench.getControllerContext().id);
  const id=await context(),info=await strip.innerText();
  const r=await call('playground_trial_read');
  const locator=strip.locator('.v3-vehicle-locator');
  const marker=locator.locator('.v3-vehicle-mark');
  const origin=await marker.getAttribute('transform');
  check((await marker.boundingBox()).width>=5,'a generic button icon style collapsed the vehicle marker');
  await locator.click();
  const aimed=await call('playground_status');
  check(aimed.presentation.observerPose.positionM[1]<12,'camera did not frame the vehicle');
  await strip.locator('.v3-motion-signal').click();
  const speed=page.locator('output[data-signal-id="body:chassis:horizontal"]');
  await speed.waitFor({timeout:5200});check(id===await context(),'target changed');
  await page.getByRole('button',{name:/^▶ 启动/}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="暂停仿真"]')?.disabled===false);
  await call('run_assert_serial',{controllerId:'chassis',includes:'STACKOMA CHASSIS STATUS',port:'uart0',timeoutMs:24000});
  await page.locator('.v3-drive-actions').getByRole('button',{name:'前进',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.v3-drive-bar output').textContent.includes('底盘已接收行驶指令'),null,{timeout:24000});
  const ok=await page.locator('.v3-drive-bar output').innerText();
  await page.waitForFunction(()=>{const s=aiespWorkbench.playground.vehicleSample();return s.positionM[2]<-161&&s.speedMps>.12},null,{timeout:28000});
  await page.locator('.v3-scene-actions').getByRole('button',{name:'跟随载具'}).click();await frames(12);
  const v=await call('playground_trial_read');const signal=await call('run_signals',{controllerId:'chassis',instanceId:'chassis'});
   const ds=await page.locator('.v3-drive-motion').textContent();
  const reading=await speed.textContent();
  const driven=await call('playground_status',{limit:1});
  await area.getByRole('button',{name:'场地测试'}).click();await strip.waitFor();await frames(6); const dashboard=await strip.innerText();
  check(await marker.getAttribute('transform')!==origin,'map position did not follow the vehicle');
  await page.locator('.v3-drive-actions').getByRole('button',{name:'停车',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.v3-drive-bar output')?.textContent.includes('已停车'),null,{timeout:21000});
  await area.locator('.v3-primary').click();
  await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample()?.phase==='paused');
  await frames(10);
  const reset=await call('playground_status',{limit:1});
  check(driven.presentation.followingVehicle&&driven.measurement.readings.courseHorizontalOffsetM>1,'measured travel missing');
  check(driven.measurement.readings.voltageV>0&&v.latest.timeS>r.latest.timeS&&reading.length>0,'missing feedback');
  check(Math.abs(reset.vehicle.positionM[0]-146.75)<.02&&Math.abs(reset.vehicle.positionM[2]+160)<.02,'reset start');
  check(reset.simTimeS>=driven.simTimeS&&reset.active.scenarioId==='unsignalised-junction','reset changed time or course');
  return {info,id,ok,ds,dashboard,readings:driven.measurement.readings,before:r.latest,native:v.latest,signal:signal.signals?.slice(0,2),reading,position:driven.vehicle?.positionM,following:driven.presentation.followingVehicle,returnTo:reset.vehicle?.positionM,simTime:reset.simTimeS}
}

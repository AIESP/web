// In a fresh zh-CN Stackoma V6 project, keep a live scene across breakpoints.
// Locating a real vehicle must reveal its 3D tab, even while the test panel covers it.
async page=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const resize=async(width,height)=>{
    await page.setViewportSize({width,height});
    await page.evaluate(async()=>{for(let i=0;i<6;i++)await new Promise(r=>requestAnimationFrame(r));});
  };
  await resize(1512,930);
  const badge=page.locator('.v3-course-badge');
  const id='ground',scenarioId='unsignalised-junction',preview='signalised-junction';
  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground);
  await page.getByRole('button',{name:'仿真',exact:true}).click();
  await call('playground_configure',{id,scenarioId});
  await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample().ready);
  await call('playground_view',{scenarioId:preview});
  const revision=()=>page.evaluate(()=>aiespWorkbench.getProject().revision);
  const start=await revision();
  for(const width of [1250,834,390,320]){
    await resize(width,width===320?568:844);
    const status=await call('playground_status');
    check(await badge.isVisible()&&status.presentation.selection.previewId===preview,'lost preview at '+width);
    check(Math.abs(status.presentation.observerPose.positionM[0]-32.25)<.01,'camera jumped on resize');
  }
  await page.locator('.v3-playground-commands .v3-mobile-trials').click();
  const trials=page.locator('.v3-trials-panel');
  const locate=trials.locator('.v3-vehicle-locator');
  await locate.waitFor();
  check(await trials.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'horizontal overflow');
  check((await trials.innerText()).includes('无信号路口'),'dashboard reflected preview instead of applied start');
  await locate.click();
  await badge.waitFor();
  const atVehicle=await call('playground_status');
  check(atVehicle.presentation.selection.previewId===null&&atVehicle.presentation.observerPose.positionM[1]<12,'did not frame vehicle');
  await badge.click();
  const area=page.locator('.v3-ground-course');
  check(await area.locator('[aria-label="测试项目"]').inputValue()===scenarioId,'applied badge focused wrong test');
  await area.locator('.v3-browse-course').click();
  const map=page.locator('.v3-course-browser');
  await map.getByRole('searchbox').fill('无红绿灯');
  check(await map.evaluate(n=>[n,n.querySelector('.v3-course-browser-content')].every(e=>e.scrollWidth<=e.clientWidth+1)),'map overflow');
  await map.locator('.v3-preview-area').click();
  await badge.waitFor();
  await resize(1512,930);
  const latest=await call('playground_status');
  check(await badge.isVisible()&&latest.active.scenarioId===scenarioId&&await revision()===start,'layout changed the project or lost the scene');
  return {widths:[1512,1250,834,390,320,1512],preview,applied:latest.active.scenarioId,located:atVehicle.presentation.observerPose.positionM};
}

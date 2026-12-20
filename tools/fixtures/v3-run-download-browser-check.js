// Isolated zh-CN ?workbench=3&example=none. Respond 503 once to the engine
// request, then boot the same project with the actual local guest and ROM.
async page=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  check(new URL(page.url()).searchParams.get('example')==='none','Disposable project required');
  const fingerprint=()=>page.evaluate(async()=>{
    const {projectId,files,resources,system}=aiespWorkbench.getProject();
    const data=new TextEncoder().encode(JSON.stringify({projectId,files,resources,system}));
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).join('.');
  });
  await page.locator('.v3-project-button').click();
  await page.locator('[data-project-action=new]').click();
  const starter=page.locator('.v3-starter-dialog');
  await starter.locator('[value=servo-bench]').check();
  await starter.locator('.v3-primary').click();
  await page.locator('.v3-motion-panel canvas').first().waitFor();
  const before=await fingerprint();
  const detach=await page.evaluateHandle(()=>{
    const events=[];
    const off=espTester.subscribe(event=>{
      if(event.type==='state'||event.type==='error')events.push({
        value:event.state?.status??event.error?.code,ref:event.errorRef
      });
    });
    return {events,off};
  });
  const asset=/\/wasm\/esp32sim\.wasm(?:\?.*)?$/;
  const deny=route=>route.fulfill({status:503,contentType:'text/plain',body:'fixture body'});
  await page.route(asset,deny,{times:1});
  try{
    const start=page.locator('#start-runtime');
    await start.click();
    const dialog=page.locator('#workbench-error[open]');
    await dialog.waitFor({timeout:12000});
    const message=await dialog.innerText();
    check(message.includes('仿真引擎下载失败')&&!/停止码|固件错误|fixture body/.test(message),'Wrong failure type');
    await dialog.getByRole('button',{name:'返回工作台'}).click();
    await page.evaluate(()=>{aiespWorkbench.openPanel('timeline');aiespWorkbench.showWorkspace();});
    const faults=page.locator('.v3-event-list [data-event-kind=fault]');
    const fault=await faults.allTextContents();
    check(fault.length===1&&/第 1 批.*资源下载异常.*HTTP 503/s.test(fault[0])&&!fault[0].includes('fixture body'),'Download error not linked');
    const events=await detach.evaluate(o=>o.events);
    const failure=events.find(e=>e.value==='error'),report=events.find(e=>e.value==='HTTP_ERROR');
    check(Number.isSafeInteger(failure?.ref)&&failure.ref===report?.ref,'Different error references');
    check(before===await fingerprint(),'Failure changed saved inputs');
    await start.click();
    // A click may return before the asynchronous load replaces the previous
    // error. Wait for the UI's running state before reading new guest data.
    await page.waitForFunction(()=>document.getElementById('pause-runtime')?.disabled===false,null,{timeout:25000});
    const running=await page.evaluate(async()=>{
      await espTester.waitFor({port:'uart0',serialIncludes:'BENCH angle=',timeoutMs:24000});
      const state=await espTester.observe();
      return state.status==='running'&&state.serialByPort.uart0.includes('BENCH angle=')&&!state.lastError;
    });
    check(running&&before===await fingerprint(),'Retry failed or changed source or mechanism');
    check(await faults.count()===1&&await faults.textContent()===fault[0],'Retry replaced the earlier diagnostic');
    const loads=await detach.evaluate(o=>o.events.filter(e=>e.value==='loading').length);
    check(loads===2&&!await dialog.isVisible(),'Unexpected retry count or lingering dialog');
    return {passed:true,loads,linked:true,download:503,serial:'BENCH angle=',inputsRetained:true};
  }finally{
    await page.unroute(asset,deny);
    await detach.evaluate(o=>o.off());await detach.dispose();
    if(await page.evaluate(async()=>(await espTester.observe()).status==='running'))
      await page.evaluate(()=>aiespWorkbench.execute('run_pause'));
  }
}

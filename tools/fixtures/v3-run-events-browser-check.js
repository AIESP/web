// Isolated zh-CN ?workbench=3&example=none. Starts the real servo bench.
// The diagnostic string and code 1 below are injected into the primary worker
// message channel for UI verification. This is not a spontaneous runner fault.
async page=>{
  const ensure=(ok,msg)=>{if(!ok) throw Error(msg)};
  const call=async(name,args={})=>{
    const r=await page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
    return r;
  };
  const menu=async action=>{await page.locator('.v3-project-button').click();await page.locator('[data-project-action="'+action+'"]').click();};
  const ready=async name=>await page.waitForFunction(n=>aiespWorkbench.getProject().name===n&&
    document.querySelector('.v3-project-button').textContent.includes(n)&&
    !document.querySelector('.v3-project-progress, .v3-project-choice, #v3-header[inert]'),name,{timeout:25000});
  const create=async(name,starter='servo-bench')=>{
    await menu('new');
    await page.locator('.v3-starter-dialog [name="starter"][value="'+starter+'"]').check();
    await page.locator('.v3-starter-dialog input[maxlength="240"]').fill(name);
    await page.locator('.v3-starter-dialog .v3-primary').click();await ready(name);
  };
  const save=async()=>ensure(await page.evaluate(async()=>{
    const r=await aiespWorkbench.saveProject({wait:true});return !!r&&r.persistent!==false;
  }),'A durable test store is required');
  const open=async name=>{
    await menu('open');await page.locator('.v3-project-choice[aria-label="'+name+'"]').click();await ready(name);
  };
  ensure(await page.evaluate(()=>new URL(location.href).searchParams.get('example')==='none'&&
    aiespWorkbench.getProject().name==='设备实验台'),'Requires an empty isolated profile');
  const watch='秒表测试',name='舵机与车轮体验';
  await call('controller_replace',{controllerId:'primary',productId:'m5stack-stopwatch'});
  await call('project_rename',{name:watch});await save();await create(name);
  const panel=id=>page.evaluate(id=>{aiespWorkbench.openPanel(id);aiespWorkbench.showWorkspace();},id);
  const dialog=page.locator('#workbench-error[open]');
  const dismiss=async()=>{await dialog.getByRole('button',{name:'返回工作台'}).click();await dialog.waitFor({state:'detached'});};
  const timeline=page.locator('.v3-event-list'),output=page.locator('#serial-output');
  const filter=page.getByRole('searchbox',{name:'筛选日志'}),run=page.getByLabel('串口运行批次');
  const originalWorker=await page.evaluateHandle(()=>window.Worker);
  await page.evaluate(()=>{
    window.Worker=class extends Worker {
      constructor(url,...rest){
        super(url,...rest);
        if(new URL(url,location.href).pathname.endsWith('/wasm/worker.js'))window.fixtureDeviceWorker=this;
      }
    };
    window.fixtureSerial=data=>fixtureDeviceWorker.dispatchEvent(new MessageEvent('message',
      {data:{text:JSON.stringify({t:'serial',src:'uart0',data})}}));
  });
  try{
    const prompt=page.locator('.v3-ai-composer textarea');
    await page.evaluate(()=>aiespWorkbench.showAi());
    await prompt.fill('启动期间保留的草稿');
    // Click and submit in the very same tick. Do not send a stale prompt
    // after a controller load. No model and no API credentials are involved.
    await page.evaluate(()=>{
      document.querySelector('#start-runtime').click();
      document.querySelector('.v3-ai-composer').requestSubmit();
    });
    await page.waitForFunction(()=>!document.querySelector('#start-runtime[aria-busy=true]')&&
      !document.querySelector('[aria-label="暂停仿真"]')?.disabled,null,{timeout:20000});
    ensure(await prompt.inputValue()==='启动期间保留的草稿'&&await page.locator('.v3-message-user').count()===0,'A draft escaped during launch');
    const first=await call('run_assert_serial',{controllerId:'primary',includes:'BENCH angle=',port:'uart0',timeoutMs:22000});
    await call('run_pause');
    await page.evaluate(()=>{
      fixtureSerial('\n[LGFX] i2c write');
      fixtureSerial(' error : ack wait (common.cpp:1663 writeBytes)\nfixture-only-one\n');
    });
    ensure(!await dialog.count(),'Firmware message was promoted to a modal');
    await panel('timeline');
    const i2c=timeline.locator('[data-event-kind="i2c"]').first();
    await i2c.locator('summary').click();
    ensure((await i2c.innerText()).includes('单凭这条日志无法判断模拟器是否停止'),'Firmware warning needs its own context');
    await i2c.getByRole('button').click();
    await page.waitForFunction(()=>document.querySelector('#serial-output').textContent.includes('fixture-only-one'));
    const one=await run.inputValue();
    ensure(one&&await page.locator('#serial-port').inputValue()==='uart0','Incorrect UART or missing run');
    const hint=page.locator('.v3-run-hint');
    await filter.fill('NO_LOG_MATCH_9485');
    await page.waitForFunction(()=>document.querySelector('.v3-run-hint').textContent.includes('筛选后'));
    ensure(!await output.textContent(),'Filter hint became part of UART data');
    await filter.fill('ack wait');
    await page.waitForFunction(()=>document.querySelector('#serial-output').textContent.includes('[LGFX]'));
    ensure(!(await output.innerText()).includes('fixture-only-one')&&!(await hint.textContent()),'Search stopped working');
    await filter.fill('');
    await call('run_start');await call('run_pause');
    ensure(await run.inputValue()===one,'Resume replaced the run');
    // A thrown script error with this text is not a native resize notice.
    await page.evaluate(()=>{
      const message='ResizeObserver loop completed with undelivered notifications.';
      dispatchEvent(new ErrorEvent('error',{message,error:new Error(message),lineno:7}));
    });
    await dialog.waitFor();
    ensure((await dialog.innerText()).includes('ResizeObserver'),'A page exception must remain visible');
    await dismiss();
    ensure((await call('run_read')).status==='paused','Page error was reported as a simulator stop');
    await page.evaluate(()=>fixtureDeviceWorker.dispatchEvent(new MessageEvent('message',{data:{stopped:1}})));
    await dialog.waitFor();
    ensure((await dialog.innerText()).includes('原因尚未确定'),'Injected stop needs a neutral explanation');
    await dismiss();await panel('timeline');
    const stop=timeline.locator('[data-event-kind="fault"]').filter({hasText:'EMULATOR_STOPPED'});
    ensure(await stop.count()===1,'Stop deduplication');
    await stop.locator('summary').click();
    ensure((await stop.innerText()).includes('停止码 1')&&await timeline.locator('[data-event-kind="page"]').count()===1,'Independent page error or stop missing');
    ensure(!(await timeline.innerText()).includes('fixture-only-one'),'Timeline leaked arbitrary UART text');
    await call('run_restart',{paused:true});
    await page.evaluate(()=>fixtureSerial('\nfixture-only-two\n'));
    await stop.getByRole('button').click();
    await page.waitForFunction(()=>document.getElementById('serial-output').textContent.includes('fixture-only-one'));
    ensure(await run.inputValue()===one&&!(await output.innerText()).includes('fixture-only-two'),'Old run mixed with new one');
    const two=await run.locator('option').nth(1).getAttribute('value');
    ensure(two!==one,'Restart re-used the same run ID');
    ensure(await page.locator('#clear-console').isDisabled()&&await page.locator('#serial-form button[type=submit]').isDisabled()&&
      await page.locator('.v3-run-current').isVisible(),'Historical logs should not send to the new run or clear all logs');
    await call('run_restart',{paused:true});
    await page.evaluate(()=>fixtureSerial('\nfixture-only-three\n'));
    await page.waitForFunction(()=>document.getElementById('serial-output').textContent.includes('fixture-only-one'));
    const three=await run.locator('option').nth(1).getAttribute('value');
    ensure(three!==two&&await run.inputValue()===one&&await page.locator('#serial-input').evaluate(el=>el.readOnly)&&
      !(await output.innerText()).includes('fixture-only-three'),'A background restart abandoned the read-only selection');
    await page.locator('.v3-run-current').click();
    ensure(await run.inputValue()===''&&!await page.locator('#clear-console').isDisabled(),'Return to live console failed');
    await run.selectOption(two);
    await page.waitForFunction(()=>document.getElementById('serial-output').textContent.includes('fixture-only-two'));
    ensure(!(await output.innerText()).includes('fixture-only-one'),'New run contains old records');
    await run.selectOption('');
    await page.waitForFunction(()=>document.getElementById('serial-output').textContent.includes('fixture-only-one'));
    ensure((await output.innerText()).includes('fixture-only-two'),'All retained output missing');
    await save();await open(watch);await panel('serial');
    ensure(!(await output.innerText()).includes('fixture-only'),'Console crossed project identity');
    await panel('timeline');ensure(!await timeline.locator('[data-event-kind="fault"]').count(),'Timeline crossed project identity');
    await open(name);await panel('timeline');
    ensure(await stop.count()===1,'Historical stop missing after reopen');
    if(!await stop.getByRole('button').isVisible())await stop.locator('summary').click();
    await stop.getByRole('button').click();
    await page.waitForFunction(()=>document.getElementById('serial-output').textContent.includes('fixture-only-one'));
    ensure(await run.inputValue()===one&&!(await output.innerText()).includes('fixture-only-two'),'Old batch mismatch after reopen');
    // Exercise retention through the display index only. These 61 extra
    // batches are synthetic, and are not additional firmware restarts.
    const retained=await page.evaluate(()=>{
      const {runs,render}=aiespWorkbench.consoleView;
      const id=runs.begin();
      runs.append('uart0','Z'.repeat(65536)+'retained-tail');
      render();
      return String(id);
    });
    await page.waitForFunction(()=>document.querySelector('.v3-run-hint').textContent.includes('缓存范围'));
    ensure(await run.inputValue()===one&&!(await output.textContent()),'A new stream appeared in an expired batch');
    await run.selectOption(retained);
    await page.waitForFunction(()=>document.querySelector('.v3-run-hint').textContent.includes('后段'));
    ensure((await output.textContent()).endsWith('retained-tail'),'Tail missing from partial run');
    await page.evaluate(()=>{
      const {runs}=aiespWorkbench.consoleView;
      for(let i=0;i<60;i++)runs.begin();
      runs.append('uart0','fixture-sixtieth');
    });
    await page.waitForFunction(()=>document.querySelector('.v3-run-hint').textContent.includes('最近 60 批'));
    ensure(await run.inputValue()===retained&&!(await output.textContent())&&await page.locator('#serial-input').evaluate(el=>el.readOnly),
      'Evicting a retained run restored the live console');
    await page.locator('.v3-run-current').click();
    await page.waitForFunction(()=>document.querySelector('#serial-output').textContent.endsWith('fixture-sixtieth'));
    ensure(!(await hint.textContent())&&!await page.locator('#serial-input').evaluate(el=>el.readOnly),'Return to live serial did not clear eviction notice');
    return {passed:true,boot:first.status,first:one,second:two,third:three,controlled:['LGFX','page','EMULATOR_STOPPED'],sameControllerTwoProjects:true,retentionChecked:true};
  }finally{
    await page.evaluate(original=>{window.Worker=original;delete window.fixtureSerial;delete window.fixtureDeviceWorker;},originalWorker);
    await originalWorker.dispose();
  }
}

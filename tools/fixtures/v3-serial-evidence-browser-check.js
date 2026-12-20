// Run in a fresh, isolated zh-CN workbench=3 context with the bundled bench.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const button=(root,name)=>root.getByRole('button',{name,exact:true});
  const tests=()=>page.getByRole('tab',{name:/运行断言/}).click();
  const form=page.locator('form[data-accessory-tests][data-controller-id="primary"]');
  const expected=form.getByLabel('期望出现的文字');
  const method=form.getByLabel('测试方式');
  const limit=form.getByLabel('等待上限（秒）');
  const submit=()=>button(form,'执行测试').click();
  const result=async outcome=>{
    const output=form.locator('.v3-test-result[data-outcome="'+outcome+'"]');
    await output.waitFor({timeout:16000});
    return output.innerText();
  };
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject().models?.length);
  const initial=await page.evaluate(()=>aiespWorkbench.getProject().projectId);
  await page.locator('.v3-project-button').click();
  await page.getByRole('menuitem',{name:'新建项目',exact:true}).click();
  await page.locator('[name="starter"][value="servo-bench"]').check();
  await button(page.getByRole('dialog'),'确定').click();
  const motion=page.locator('.v3-motion-panel');
  await motion.locator('.ps-viewport canvas').waitFor();
  check(await page.evaluate(id=>aiespWorkbench.getProject().projectId!==id,initial),'Expected an independent bench');
  await page.getByRole('button',{name:/^▶ 启动/}).click();
  try{
    await page.waitForFunction(()=>!document.querySelector('[aria-label="暂停仿真"]')?.disabled);
    await call('run_assert_serial',{port:'uart0',includes:'BENCH angle=',timeoutMs:22000});
    // A matching line from an earlier load must not appear under a new
    // assertion, even when both runs belong to the same controller.
    await motion.getByRole('button',{name:/^右摆 · /}).click();
    await call('run_assert_serial',{port:'uart0',includes:'BENCH PWM R ESP_OK',timeoutMs:12000});
    await call('run_restart',{paused:false});
    await call('run_assert_serial',{port:'uart0',includes:'BENCH angle=',timeoutMs:22000});
    await motion.getByRole('button',{name:/^左摆 · /}).click();
    await call('run_assert_serial',{port:'uart0',includes:'BENCH PWM L ESP_OK',timeoutMs:12000});
    await button(page,'编程').click();
    await tests();
    await form.getByLabel('测试对象').selectOption('device');
    await method.selectOption('serial');
    await form.getByRole('combobox',{name:'串口',exact:true}).selectOption('uart0');
    await expected.fill('BENCH angle=');
    await limit.fill('10');
    const before=await page.evaluate(async()=>(await espTester.observe()).serialByPort.uart0.length);
    await submit();
    const pass=await result('passed');
    const sample=pass.match(/匹配片段 · (BENCH angle=-?\d+ deg raw=\d+)/)?.[1];
    check(sample&&pass.includes('固件新串口输出')&&pass.includes('仿真时间'),'Missing measured UART0 angle');
    check(await page.evaluate(async([offset,value])=>(await espTester.observe()).serialByPort.uart0.slice(offset).includes(value),
      [before,sample]),'Excerpt absent from fresh guest output');
    await expected.fill('NOT_A_REAL_BENCH_OUTPUT_8274');
    check(!await form.locator('.v3-test-result').isVisible(),'Stale verdict after editing the expectation');
    await limit.fill('2');
    await submit();
    const timeout=await result('failed');
    check(timeout.includes('等待超时（2 秒）')&&!timeout.includes('匹配片段'),'Missing timeout reason or fabricated match');
    await button(form,'查看 UART0').click();
    await page.locator('#serial-output').waitFor();
    check(await page.locator('#serial-port').inputValue()==='uart0','Wrong serial destination');
    await page.waitForFunction(sample=>document.querySelector('#serial-output').textContent.includes(sample),sample);
    const batch=await page.locator('.v3-run-filter').inputValue();
    check(batch&&timeout.includes('第 '+batch+' 批')&&!(await page.locator('#serial-output').innerText()).includes('BENCH PWM R ESP_OK'),
      'The assertion jump mixed a previous run into the current evidence');
    await page.locator('.v3-run-filter').selectOption('');
    await page.waitForFunction(()=>document.querySelector('#serial-output').textContent.includes('BENCH PWM R ESP_OK'));
    await tests();
    await method.selectOption('buffer');
    await submit();
    const absent=await result('failed');
    check(absent.includes('已有日志中没有期望文字')&&!absent.includes('超时'),'Log miss incorrectly labeled timeout');
    await expected.fill('BENCH PWM L');
    await submit();
    const buffered=await result('passed');
    check(buffered.includes('现有串口日志')&&buffered.includes('匹配片段 · BENCH PWM L ESP_OK'),'Missing historical evidence');
    await method.selectOption('serial');
    await limit.fill('10');
    await submit();
    await button(form,'取消').click();
    await form.getByText(/测试已取消/).waitFor();
    await submit();
    await button(form,'取消').waitFor();
    await call('run_pause');
    await form.getByText(/固件已暂停，等待中断/).waitFor();
    check(!await form.locator('.v3-test-result').isVisible()&&!await button(form,'复制回执').isVisible(),
      'An interruption must not leave a verdict');
    return {sample,batch,timeout:true,buffered:true,cancelled:true,paused:true,serial:'uart0'};
  }finally{
    if((await call('run_read')).status==='running')await call('run_pause');
  }
}

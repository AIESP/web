// Fresh isolated zh-CN Stackoma V6. The temporary conditions file is written to output/playwright/.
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

  const active=()=>page.evaluate(()=>({r:aiespWorkbench.getProject().revision,c:aiespWorkbench.getProject().workspace.playground}));
  const env=page.locator('.v3-playground-environment');
  const combo=name=>env.locator('[data-condition-set="'+name+'"]');
  const act=name=>env.locator('[data-condition-action="'+name+'"]');
  const wait=async r=>page.waitForFunction(r=>aiespWorkbench.getProject().revision>r,r);
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground);
  await ground();await cat.selectOption('junctions');await sel.selectOption('signalised-junction');
  await area.locator('.v3-primary').click();
  await page.waitForFunction(()=>aiespWorkbench.getProject().workspace.playground.scenarioId==='signalised-junction');
  await env.locator('summary').first().click();
  const initial=await active();await combo('rain').click();
  await act('apply').scrollIntoViewIfNeeded();await frames(3);
  check(equal(await active(),initial),'preview changed state');await act('cancel').click();check(equal(await active(),initial),'cancel changed state');
  await combo('rain').click();await act('apply').click();await wait(initial.r);
  const rain=await active();check(rain.c.parameters.rainIntensity===.8&&rain.c.lights.every(l=>l.type!=='sun'||l.enabled===false),'night rain');
  const [d]=await Promise.all([page.waitForEvent('download'),act('export').click()]);
  await d.saveAs('output/playwright/conditions-check.json');
  await combo('clear').click();await act('apply').click();await wait(rain.r);const clear=await active();
  check(clear.c.parameters.rainIntensity===0&&clear.c.parameters.lightingLux===30000,'clear');
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),act('import').click()]);
  await chooser.setFiles('output/playwright/conditions-check.json');await act('apply').waitFor();
  check(equal(await active(),clear),'imported without preview');await act('apply').click();await wait(clear.r);
  const restored=await active();check(equal(restored.c,rain.c),'restore');
  await sel.selectOption('unsignalised-junction');await frames(3);
  const diff=area.locator('.v3-course-difference');
  await diff.scrollIntoViewIfNeeded();
  check((await diff.textContent()).includes('0.8'),'difference');await diff.locator('input').check();
  await area.getByRole('button',{name:'仅设置起点'}).click();await wait(restored.r);
  const moved=await active(); check(equal({...restored.c,scenarioId:'unsignalised-junction'},moved.c),'preserve');
  await page.getByRole('button',{name:/^▶ 启动/}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="暂停仿真"]')?.disabled===false);
  await page.waitForFunction(()=>document.querySelector('[data-condition-set="rain"]').disabled);
  const rejected=await page.evaluate(async()=>{
    try{await aiespWorkbench.execute('playground_configure',{id:'ground',conditionSet:'snow'});return false;}
    catch(error){return error.code;}
  });
  check(rejected==='PLAYGROUND_PAUSE_REQUIRED','agent changed conditions while running');
  const lock=await env.locator('.v3-condition-message').innerText();
  await sel.selectOption("signalised-junction");await frames(3);check(await area.locator('.v3-primary').isDisabled(),'switch while running');
  const running=await active(); check(equal(running.c,moved.c),'running preview changed start');
  await call('run_pause');await page.waitForFunction(()=>!document.querySelector('[data-condition-set="rain"]').disabled);
  await area.getByRole('button',{name:'设置起点与环境'}).click();await wait(running.r);const reset=await active();
  check(equal(reset.c,initial.c),'baseline');
  return {initial:initial.r,rain:rain.c.parameters,clear:clear.r,restored:restored.r,moved:moved.r,lock,reset:reset.r,filename:d.suggestedFilename()}
}

// Fresh browser storage. Routes here never leave the browser.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  const url=new URL('/__thinking_fixture/v1',page.url()).href;
  const connect=async(protocol="openai-compatible",model="fixture-vision")=>{
    await page.evaluate(()=>{aiespWorkbench.openSettings("model")});
    const d=page.locator('.v3-model-connection:has(.v3-direct-choice)');
    if(!await d.evaluate(e=>e.open))await d.locator('summary').click();
    await d.locator('select').selectOption(protocol);
    await d.locator('input[type=url]').fill(url);
    await d.locator('input[type=text]').fill(model);
    await d.locator('input[type=checkbox]').check();
    await d.locator('button[type=submit]').click();
    await page.locator('.v3-input-dialog[open] button').first().click();
    await page.evaluate(()=>{aiespWorkbench.showAi()});
   };
  const setting=page.locator('.v3-model-thinking'),controls=setting.locator('button');
  const show=()=>page.evaluate(()=>aiespWorkbench.openSettings('model'));
  const close=()=>page.evaluate(()=>aiespWorkbench.closeSettings());
  const progress=page.locator('.v3-ai-progress'),prompt=page.locator('.v3-ai-composer textarea');
  const params=[];
  let next='success',release,entered;
  const marker='INTERNAL_FIXTURE_NOT_FOR_CHAT';
  await page.route(url+'/**',async route=>{
    const body=route.request().postDataJSON();
    const anthro=route.request().url().endsWith('/messages');
    const {thinking,reasoning_effort,chat_template_kwargs,enable_thinking}=body;
    params.push(JSON.parse(JSON.stringify({thinking,reasoning_effort,chat_template_kwargs,enable_thinking})));
    if(next==='reject')return route.fulfill({status:400,json:{error:marker}});
    if(next==='parameter')return route.fulfill({status:400,json:{error:{param:'enable_thinking',message:marker}}});
    if(next==='ignore')return route.fulfill({contentType:'text/event-stream',body:'data: '+JSON.stringify({choices:[{delta:{reasoning_content:marker}}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{content:'OK'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'});
    if(next==='tool'){
      await new Promise(resolve=>{release=resolve;entered();});
      next='success';
      return route.fulfill({json:{choices:[{message:{role:'assistant',tool_calls:[{id:'t',function:{name:'project_list_files',arguments:'{}'}}]},finish_reason:'tool_calls'}]}});
    }
    return route.fulfill({json:anthro?{content:[{type:'text',text:'OK'}],stop_reason:'end_turn'}:{choices:[{message:{role:'assistant',content:'OK'},finish_reason:'stop'}]}});
  });
  await show();
  check(await controls.first().getAttribute('aria-pressed')==='true'&&!await setting.locator('select').isVisible(),'Setting must initially follow the service');
  await close();
  await connect();
  const run=async (test,status='completed')=>{
    next=test;
    await prompt.fill('thinking fixture '+test);
    const held=new Promise(resolve=>{entered=resolve;});
    const response=page.waitForResponse(r=>r.url().startsWith(url)).catch(()=>null);
    await prompt.press('Enter');
    if(test==='tool'){
      await Promise.race([held,response]);
      check(release,'First round was not intercepted');
      try{await show();await controls.first().click();await close();}finally{release();}
    }
    check(await response,'No model response for '+test+' '+await progress.innerText());
    await page.locator('.v3-ai-progress[data-ai-status="'+status+'"]').waitFor();
    return params.at(-1);
  };
  check(Object.keys(await run('success')).length===0,'Default sent a thinking override');
  await show();
  await controls.last().click();
  check(await setting.locator('select').isVisible(),'Missing compatibility setting');
  check(await setting.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'Settings overflow');
  await close();
  check((await run('tool')).reasoning_effort==='none'&&params.at(-2).reasoning_effort==='none','Preference changed mid-task');
  check(Object.keys(await run('success')).length===0,'Next task did not pick up the setting');
  await show();await controls.last().click();await setting.locator('select').selectOption('enable');await close();
  check((await run('ignore')).enable_thinking===false,'Manual setting missing');
  check(/思考状态|reported thinking/i.test(await progress.innerText()),'Server ignored off without feedback');
  check(!await page.evaluate(m=>document.body.innerText.includes(m)||JSON.stringify(aiespWorkbench.getAgentState()).includes(m),marker),'Thinking text leaked into UI or session');
  const count=params.length;
  await run('reject','failed');
  check(params.length===count+1&&await progress.getAttribute('data-error-code')==='MODEL_HTTP_400','Unexpected HTTP rejection or silent retry');
  check(!/检查思考|Check thinking|INTERNAL_FIXTURE/.test(await progress.innerText()),'Unknown rejection blamed thinking or echoed the gateway');
  await run('parameter','failed');
  check((await progress.innerText()).includes('enable_thinking'),'Explicitly rejected field missing');
  await progress.locator('button').click();
  check(await setting.evaluate(el=>el.contains(document.activeElement)),'Model setting did not receive focus');
  await close();
  await connect('anthropic');
  check((await run('success')).thinking?.type==='disabled','Anthropic accepted an unrelated compatibility option');
  await page.reload();
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  await show();
  check(await controls.last().getAttribute('aria-pressed')==='true'&&await setting.locator('select').inputValue()==='enable','Preference did not survive reload');
  check(await page.evaluate(()=>!JSON.stringify(localStorage).includes('fixture-vision')),'Transient connection information was persisted');
  await controls.first().click();await close();
  return {passed:true,requests:params.length};
}

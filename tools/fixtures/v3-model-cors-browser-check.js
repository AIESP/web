// Use a fresh workbench=3 context. No request leaves the fixture route.
// The browser maps both network failures and blocked CORS replies to fetch rejection.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  const base=new URL('/__aiesp_model_fixture/v1',page.url());
  const route=base.href+'/chat/completions';
  let calls=0,reply='blocked';
  await page.route(route,async request=>{
    calls++;
    if(reply==='blocked')return request.abort('failed');
    if(reply==='auth')return request.fulfill({status:401,json:{error:'fixture only'}});
    return request.fulfill({json:{choices:[{message:{content:'connection restored'}}]}});
  });
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copiedOrigin=value;}}});
    aiespWorkbench.openSettings('model');
  });
  const dialog=page.locator('.v3-settings-dialog');
  const direct=dialog.locator('.v3-model-connection:has(.v3-direct-choice)');
  await direct.locator('summary').click();
  await direct.locator('input[type=url]').fill(base.href);
  await direct.locator('input[type=text]').fill('connection-fixture');
  await direct.locator('input[type=password]').fill('fixture-only-value');
  await direct.locator('input[type=checkbox]').check();
  await direct.locator('button[type=submit]').click();
  await page.locator('.v3-input-dialog[open] button').first().click();
  const prompt=page.locator('.v3-ai-composer textarea');
  if(!await prompt.isVisible())await page.locator('.v3-ai-toggle:visible,[data-mobile-view=ai]:visible').first().click();
  async function run(status){
    await prompt.fill('Check the connection.');
    await prompt.press('Enter');
    await page.locator('.v3-ai-progress'+status).waitFor({state:'visible'});
  }
  const help=page.locator('.v3-ai-progress .v3-model-help-link');
  await run('[data-error-code=MODEL_NETWORK_OR_CORS][data-ai-status=failed]');
  // A failed request and a multiline draft must leave both actions reachable on a short screen.
  const original=page.viewportSize();
  await page.setViewportSize({width:736,height:380});
  await page.waitForFunction(()=>document.body.dataset.responsiveBand==='mobile');
  if(!await prompt.isVisible())await page.evaluate(()=>aiespWorkbench.showAi());
  await prompt.fill('Next request\n'.repeat(18));
  for(const action of [help,page.locator('.v3-composer-actions .v3-primary')]){
    check(await action.evaluate(button=>{
      const rect=button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
    }),'Failure obscured the connection guide or Send');
  }
  await prompt.fill('');
  await page.setViewportSize(original);
  await page.waitForFunction(mobile=>(document.body.dataset.responsiveBand==='mobile')===mobile,original.width<768);
  if(!await prompt.isVisible())await page.evaluate(()=>aiespWorkbench.showAi());
  check(calls===1,'Browser transport failure replayed a POST');
  await help.click();
  const guide=dialog.locator('.v3-model-cors[open]');
  await guide.waitFor();
  check(await guide.locator('summary').evaluate(s=>s===document.activeElement),'Focus did not follow the link');
  check(await guide.locator('code').innerText()===base.origin,'Unexpected browser origin');
  const instructions=await guide.innerText();
  for(const term of ['OPTIONS','POST','Access-Control-Allow-Origin','Authorization','Content-Type','anthropic-version','x-api-key','anthropic-dangerous-direct-browser-access']){
    check(instructions.includes(term),'Missing '+term);
  }
  await guide.locator('button').click();
  check(await page.evaluate(()=>window.copiedOrigin===location.origin),'Copy must include only the origin');
  check(await direct.locator('input[type=password]').inputValue()==='','Key remains in settings');
  check(await dialog.evaluate(el=>el.scrollHeight<=el.clientHeight+1&&el.querySelector('.v3-model-cors').scrollWidth<=el.querySelector('.v3-model-cors').clientWidth+1),'Connection guide overflow');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  check(await prompt.isVisible(),'Closing settings also dismissed the AI panel');
  reply='auth';
  await run('[data-error-code=MODEL_AUTH]');
  check(calls===2&&!await help.isVisible(),'Authentication incorrectly shows a CORS failure');
  reply='ok';
  await run('[data-ai-status=completed]');
  check(calls===3&&!await help.isVisible(),'Connection did not recover');
  // Use an intercepted, reserved origin. No live provider or browser credentials.
  let blocked=0;
  const cross='https://connection-check.invalid/private-path';
  await page.route(cross+'/**',route=>{blocked++;return route.abort('failed');});
  for(const protocol of ['anthropic','openai-compatible']){
    await page.evaluate(()=>aiespWorkbench.openSettings('model'));
    if(!await direct.locator('form').isVisible())await direct.locator('summary').click();
    await direct.locator('select').selectOption(protocol);
    await direct.locator('input[type=url]').fill(cross);
    await direct.locator('input[type=text]').fill('connection-fixture');
    await direct.locator('input[type=password]').fill(protocol==='anthropic'?'fixture-only-value':'');
    await direct.locator('input[type=checkbox]').check();
    await direct.locator('button[type=submit]').click();
    await page.locator('.v3-input-dialog[open] button').first().click();
    await run('[data-error-code=MODEL_NETWORK_OR_CORS][data-ai-status=failed]');
    await help.click();
    await guide.locator('.v3-gateway-checklist button').click();
    const note=await page.evaluate(()=>window.copiedOrigin);
    check(note.includes(base.origin)&&note.includes('POST')&&note.includes('Content-Type'),'Missing administrator checklist');
    check(!['fixture-only-value','connection-fixture','Check the connection.','private-path','connection-check.invalid'].some(term=>note.includes(term)),'Checklist exposes connection details');
    check(!note.includes('Authorization')&&note.includes('x-api-key')===(protocol==='anthropic'),'Stale or incorrect header advice');
    check(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Checklist overflows');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
  }
  check(blocked===2,'Blocked cross-origin requests were replayed');
  return {passed:true,calls,blocked};
}

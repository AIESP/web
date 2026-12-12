// In a fresh default project, intercept only the model endpoint. The firmware,
// vehicle, trial, agent session and workbench all run normally.
async page=>{
  const check=(ok,why)=>{if(!ok)throw Error(why);};
  await page.waitForFunction(()=>window.aiespWorkbench?.playground?.lap&&document.querySelector('#scene-mount')?.dataset.modelStatus==='ready');
  const url=new URL('/__controlled_lap_fixture/v1',page.url()).href;
  const requests=[];
  await page.route(url+'/**',async route=>{
    const body=route.request().postDataJSON();
    requests.push(body.messages);
    const first=requests.length===1;
    const message=first?{role:'assistant',content:'Starting.',tool_calls:[
      {id:'lap-one',type:'function',function:{name:'playground_lap_run',arguments:'{"scenarioId":"circle-lap"}'}},
    ]}:{role:'assistant',content:''};
    await route.fulfill({status:200,json:{choices:[{message,finish_reason:first?'tool_calls':'stop'}],usage:{prompt_tokens:200,completion_tokens:1}}});
  });
  await page.evaluate(()=>{aiespWorkbench.openSettings('model');});
  const d=page.locator('.v3-model-connection:has(.v3-direct-choice)');
  if(!await d.evaluate(e=>e.open))await d.locator('summary').click();
  await d.locator('select').selectOption('openai-compatible');
  await d.locator('input[type=url]').fill(url);
  await d.locator('input[type=text]').fill('fixture-lap');
  await d.locator('input[type=checkbox]').check();
  await d.locator('button[type=submit]').click();
  await page.locator('.v3-input-dialog[open] button').first().click();
  await page.evaluate(()=>{aiespWorkbench.showAi();});
  const input=page.locator('.v3-ai-composer textarea'),progress=page.locator('.v3-ai-progress');
  async function run(prompt){
    await input.fill(prompt);
    await Promise.all([page.waitForResponse(r=>r.url().startsWith(url)),input.press('Enter')]);
    await page.locator('.v3-ai-progress[data-error-code="EMPTY_MODEL_RESPONSE"]').waitFor({timeout:180000});
  }
  try{
    await run('让 StackChan 小车跑一圈，停稳后汇报圈速。');
    const lap=await page.evaluate(()=>aiespWorkbench.execute('playground_lap_status'));
    check(lap.passed&&lap.stopped&&lap.wheelStopConfirmed,'Car must have passed and stopped');
    check(requests.length===2,'No automatic retry or duplicate ride');
    const reply=requests[1].at(-1);
    check(reply.role==='tool'&&reply.content.includes('单圈过线用时')&&reply.content.includes('不要重新发车'),'Guide the next reply with measured data');
    const card=page.locator('.v3-inline-tool[data-tool-name=playground_lap_run][data-task-status=complete]');
    const evidence=await card.locator('.v3-task-evidence').allTextContents();
    check(evidence.length===2&&evidence[0].includes(lap.lapTimeS.toFixed(2))&&evidence[0].includes(lap.lapDistanceM.toFixed(2))&&
      evidence[1].includes(lap.fromStartM.toFixed(2)),'Keep the actual measurements when a model returns no text');
    check(/绕圈已通过并停稳|lap passed and the car stopped/.test(await progress.textContent()),'Separate the stop confirmation from a missing summary');
    await run('请简单解释仿真的作用');
    check(requests.length===3&&!/绕圈已通过并停稳|lap passed and the car stopped/.test(await progress.textContent()),'Do not reuse the previous receipt on another task');
    check(await card.count()===1,'No additional drive');
    return {passed:true,evidence};
  }finally{await page.evaluate(()=>aiespWorkbench.execute('run_pause').catch(()=>{}));}
}

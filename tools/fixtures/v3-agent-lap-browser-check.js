// In a fresh default project, intercept only the model endpoint. The firmware,
// vehicle, trial, agent session and workbench all run normally.
// Exercise both routes in sequence, with a usage pause before the photo.
async page=>{
  const check=(ok,why)=>{if(!ok)throw Error(why);};
  await page.waitForFunction(()=>window.aiespWorkbench?.playground?.lap&&document.querySelector('#scene-mount')?.dataset.modelStatus==='ready');
  const url=new URL('/__controlled_lap_fixture/v1',page.url()).href;
  const requests=[];
  await page.route(url+'/**',async route=>{
    const body=route.request().postDataJSON();
    requests.push(body.messages);
    const step=requests.length;
    const message=step===1||step===4?{role:'assistant',content:'Starting.',tool_calls:[
      {id:'lap-'+step,type:'function',function:{name:'playground_lap_run',arguments:JSON.stringify({scenarioId:step===1?'circle-lap':'hairpin-turn'})}},
    ]}:step===5?{role:'assistant',content:'',tool_calls:[
      {id:'photo',type:'function',function:{name:'playground_capture',arguments:'{"cameraId":"course"}'}},
    ]}:{role:'assistant',content:step===6?'原尺寸里程为 99.99 m':''};
    await route.fulfill({status:200,json:{choices:[{message,finish_reason:message.tool_calls?'tool_calls':'stop'}],usage:{prompt_tokens:step===5?16000:200,completion_tokens:1}}});
  });
  await page.evaluate(()=>{aiespWorkbench.openSettings('model');});
  await page.locator('.v3-usage-setting summary').click();
  await page.locator('.v3-usage-setting select').nth(1).selectOption('16000');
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
  async function run(prompt,{pauseForPhoto=false,empty=true}={}){
    await input.fill(prompt);
    await Promise.all([page.waitForResponse(r=>r.url().startsWith(url)),input.press('Enter')]);
    if(pauseForPhoto){
      await page.locator('.v3-ai-progress[data-ai-status="paused"]').waitFor({timeout:180000});
      check(requests.length===5&&await page.locator('.v3-lap-receipt').count()===2,'Keep both lap receipts before taking a photo');
      check(!await page.locator('.v3-inline-tool[data-tool-name=playground_capture]').count(),'No photo before resume');
      await page.locator('.v3-composer-actions .v3-button').first().click();
    }
    await page.locator(empty?'.v3-ai-progress[data-error-code="EMPTY_MODEL_RESPONSE"]':'.v3-ai-progress[data-ai-status="completed"]').waitFor({timeout:180000});
  }
  try{
    await run('让 StackChan 小车在定圆区跑一圈，停稳后汇报圈速。');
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
    const results=page.locator('.v3-ai-chat .v3-lap-receipt');
    check(await results.count()===1&&!await results.locator('img').count(),'Receipt belongs to this completed lap, without an unrequested photo');
    const first=await results.first().innerText();
    check(first.includes(lap.nativeLapDistanceM.toFixed(3))&&first.includes(lap.totalSimTimeS.toFixed(2)),'Keep native mileage and braking time visually distinct');
    await run('请简单解释仿真的作用');
    check(requests.length===3&&!/绕圈已通过并停稳|lap passed and the car stopped/.test(await progress.textContent()),'Do not reuse the previous receipt on another task');
    check(await card.count()===1,'No additional drive');
    check(await results.count()===1,'No stale receipt on the next response');
    await run('再跑个平地发卡弯，停稳后拍平地发卡弯全程照片并报告原尺寸里程。',{pauseForPhoto:true,empty:false});
    const second=await page.evaluate(()=>aiespWorkbench.execute('playground_lap_status'));
    check(requests.length===6&&second.passed&&second.trialId!==lap.trialId&&second.scenarioId==='hairpin-turn',
      'Only the requested hairpin ran');
    check(requests[3].some(m=>m.role==='system'&&m.content.includes('hairpin-turn')),'Use the hairpin instructions');
    check(requests[4].at(-1).content.includes('距终点')&&!requests[4].at(-1).content.includes('单圈过线用时'),'Ground the answer in hairpin measurements');
    check(await results.count()===2&&await results.first().innerText()===first,'Earlier result unchanged');
    const last=results.last(),native=second.nativeLapDistanceM.toFixed(3);
    check((await page.locator('.v3-message-assistant').last().innerText()).includes('99.99'),'Preserve model wording');
    const measurements=await last.locator('dd').allTextContents();
    check(measurements.length===10&&measurements.includes(native+' m')&&measurements.includes(second.fromFinishM.toFixed(2)+' m')&&measurements.includes(second.gates[1].elapsedS.toFixed(2)+' s')&&!measurements.join('').includes('99.99'),'Source the receipt from the simulator');
    check(await last.locator('img').evaluate(async n=>{await n.decode();return n.naturalWidth===480&&n.naturalHeight===270;}),'Show this trial’s course frame');
    const [download]=await Promise.all([page.waitForEvent('download',{timeout:8000}),last.locator('a[download]').click()]);
    check(!await download.failure()&&download.suggestedFilename()==='aiesp-lap-'+second.trialId+'.jpg','Download the course JPEG');
    check(!await results.first().locator('img').count(),'No retroactive image attachment');
    await page.setViewportSize({width:320,height:740});
    await page.waitForFunction(()=>aiespWorkbench.band==='mobile');
    check(await page.evaluate(()=>{
      const spaces=document.querySelector('.v3-spaces'),start=document.getElementById('start-runtime');
      return spaces.getBoundingClientRect().right+3<=start.getBoundingClientRect().left&&
        [...spaces.querySelectorAll('button')].every(el=>el.scrollWidth<=el.clientWidth+1);
    }),'Space labels and the paused runtime controls must not overlap');
    await page.evaluate(()=>{aiespWorkbench.showAi();});
    await last.scrollIntoViewIfNeeded();
    check(await last.evaluate(el=>el.clientWidth>0&&el.scrollWidth<=el.clientWidth+1&&
      [...el.querySelectorAll('dt,dd,a')].every(n=>n.scrollWidth<=n.clientWidth+1)),'Receipt fits narrow screens');
    return {passed:true,evidence,measurements,photo:download.suggestedFilename()};
  }finally{await page.evaluate(()=>aiespWorkbench.execute('run_pause').catch(()=>{}));}
}

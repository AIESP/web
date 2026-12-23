// Fresh disposable zh-CN Stackoma V6 project. Only the model replies are
// controlled, with no key or external provider. The default never drives.
// Pass 'lead-braking' or 'road-series' as a second argument for a live
// dual-firmware run. Allow about 18 simulation minutes for the series.
async (page,driveCase)=>{
  const check=(ok,why)=>{if(!ok)throw Error(why);};
  const call=(name,args={})=>page.evaluate(([n,a])=>aiespWorkbench.execute(n,a),[name,args]);
  const status='playground_lap_status',drive='playground_lap_run',stop='playground_lap_stop';
  const view='playground_view',configure='playground_configure',selection=()=>call('playground_status',{scope:'selection'});
  const changes=[drive,stop,configure,'run_start','run_restart','run_send_serial','firmware_load','project_save','project_write_file','project_create'];
  const search=['tool_search',{names:changes}];
  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground?.lap);
  if(driveCase!==undefined)check(['lead-braking','road-series'].includes(driveCase),'Unknown test mode');
  const seriesPrompt='让 Stackoma 跑一圈，按顺序报告每段是否通过和停车证据。';
  const {cases,names}=await page.evaluate(async()=>{
    // Match the running page even if Pages was deployed again during the drive.
    const assets=new URL(document.getElementById('platform-bootstrap')?.src||document.baseURI);
    const demoModule=name=>{
      const url=new URL('./v3/examples/stackoma-v6/'+name+'.js',document.baseURI);
      if(assets.searchParams.has('v'))url.searchParams.set('v',assets.searchParams.get('v'));
      return import(url.href);
    };
    return {cases:(await demoModule('road-run-ids')).roadScenarioIds,names:(await demoModule('road-titles')).roadTitles};
  });
  await page.getByRole('button',{name:'仿真',exact:true}).click();
  const project=()=>page.evaluate(()=>{const p=aiespWorkbench.getProject();return {id:p.projectId,revision:p.revision};});
  const start='signalised-junction',id='ground';
  check((await call(status)).stage==='idle','Expected a fresh project at rest');
  await call(configure,driveCase?{id,scenarioId:start}:{id,scenarioId:start,conditionSet:'rain'});
  await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample().ready);
  const before=await project(),initial=await selection();
  const readiness={};
  for(const scenarioId of ['road-series',...cases,'circle-lap','hairpin-turn']){
    const s=await call(status,{scenarioId});
    check(s.stage==='idle'&&s.plannedOnStart?.scenarioId===scenarioId,'Wrong readiness route '+scenarioId);
    check(s.canStart||s.block==='old-firmware','Unexpected readiness block '+s.block);
    if(scenarioId==='road-series')check(JSON.stringify(s.plannedOnStart.scenarioIds)===JSON.stringify(cases),'Wrong case sequence');
    readiness[scenarioId]=s.block||'ready';
  }
  const url=new URL('/__road_agent_fixture/v1',page.url()).href;
  let plan=[],events=[],requests=0;
  const handle=async route=>{
    const body=route.request().postDataJSON();
    const [name,args]=plan.shift()??[null,'Unexpected request.'];
    const names=(body.tools??[]).map(t=>t.function.name);
    const last=body.messages.at(-1),content=last.role==='tool'?last.content:'';
    events.push({names,offered:!name||names.includes(name),content,system:body.messages[0].content});
    const message=name?{role:'assistant',content:'',tool_calls:[{
      id:'route-'+(++requests),type:'function',function:{name,arguments:JSON.stringify(args)},
    }]}:{role:'assistant',content:args};
    await route.fulfill({status:200,json:{choices:[{message,finish_reason:name?'tool_calls':'stop'}],usage:{prompt_tokens:180,completion_tokens:12}}});
  };
  await page.route(url+'/**',handle);
  try{
    await page.evaluate(()=>aiespWorkbench.openSettings('model'));
    const d=page.locator('.v3-model-connection:has(.v3-direct-choice)');
    if(!await d.evaluate(e=>e.open))await d.locator('summary').click();
    await d.locator('select').selectOption('openai-compatible');
    await d.locator('input[type=url]').fill(url);
    await d.locator('input[type=text]').fill('road-agent-test');
    await d.locator('input[type=checkbox]').check();
    await d.locator('button[type=submit]').click();
    await page.locator('.v3-input-dialog[open] button').first().click();
    await page.evaluate(()=>aiespWorkbench.showAi());
    const input=page.locator('.v3-ai-composer textarea'),progress=page.locator('.v3-ai-progress');
    async function run(prompt,steps,allowed,expected='completed'){
      events=[];plan=[...steps];
      await input.fill(prompt);
      await Promise.all([page.waitForResponse(r=>r.url().startsWith(url)),input.press('Enter')]);
      await page.waitForFunction(()=>['failed','completed','unverified','stopped'].includes(document.querySelector('.v3-ai-progress')?.dataset.aiStatus),null,{timeout:driveCase?1800000:30000});
      check(await progress.getAttribute('data-ai-status')===expected,prompt+' · '+await progress.innerText());
      check(!plan.length&&events.length===steps.length&&events.every(e=>e.offered),prompt+' · Unexpected tool offer or retry');
      check(events.every(e=>!e.names.some(n=>changes.includes(n)&&n!==allowed)),prompt+' · Unexpected write authority');
      return events;
    }
    if(driveCase){
      const series=driveCase==='road-series',args={scenarioId:driveCase};
      check(readiness[driveCase]==='ready','A fresh bundled project with both firmwares is required');
      const calls=await run(series?seriesPrompt:'跑一次紧急制动',
        [[status,args],[drive,args],[null,'请查看驾驶栏的实测结果。']],drive);
      const receipt=await call(status,args);
      const expected=series?cases:[driveCase],trials=series?receipt.results:[receipt];
      check(receipt.scenarioId===driveCase&&receipt.passed&&!receipt.active&&trials?.length===expected.length,
        'The guidance command never completed the requested drive');
      check(trials.every((t,i)=>t.scenarioId===expected[i]&&t.passed&&t.trialId&&t.wheelStopConfirmed&&t.simulationPaused&&
        t.checkpoints===t.gateCount&&t.samples>0&&t.guidanceFeedback?.controllers?.length===2&&
        t.guidanceFeedback.controllers.every(c=>c.dropped===0&&c.endTimeS>c.startTimeS)),
        'Require an ordered, independently measured trial and both controller clocks for each stop');
      check(calls.length===3&&await page.locator('.v3-lap-receipt[data-scenario="'+driveCase+'"]').count()===1,
        'The chat must present measured evidence even without a model verdict');
      return {stage:receipt.stage,scenarioId:driveCase,seconds:receipt.totalSimTimeS,samples:receipt.samples,
        cases:trials.map(t=>t.scenarioId),trialIds:trials.map(t=>t.trialId)};
    }
    const query=await run('Stackoma 能跑一圈吗？先别发车。',[[status,{}],search,[null,'已检查条件，尚未启动。']]);
    const scoped=JSON.parse(query[1].content.split('\n')[0]).value;
    check(scoped.stage==='idle'&&scoped.plannedOnStart?.scenarioId==='road-series'&&query[1].content.includes('尚未发车'),
      'No scoped readiness evidence');
    if(readiness['road-series']==='old-firmware'){
      check(!scoped.canStart&&scoped.block==='old-firmware'&&query[1].content.includes('驻坡'),'Old firmware warning missing');
    }else check(scoped.canStart&&query[1].content.includes('道路联测'),'Road series instructions missing');
    check(query[0].system.includes(cases.join(', ')),'The model did not receive the configured order');
    const previews=[];
    for(const scenarioId of cases){
      if(!['straight-lane','pedestrian-crosswalk','bridge-deck','tunnel-entry'].includes(scenarioId))continue;
      const title=names[scenarioId][0];
      const logs=await run('查看上次跑'+title+'的记录。',[[status,{}],search,[null,'尚无记录。']]);
      check(JSON.parse(logs[1].content.split('\n')[0]).value.plannedOnStart?.scenarioId===scenarioId,'Incorrect history scope '+title);
      await run('只预览'+title+'，不要发车。',[[view,{scenarioId}],search,[null,'仅预览场地。']]);
      const shown=await selection();
      check(shown.presentation.selection.previewId===scenarioId&&shown.active.scenarioId===start,'Preview changed the start '+title);
      previews.push(scenarioId);
    }
    for(const prompt of ['跑一圈，测试行人遮挡','Run a lap under the bridge']){
      await run(prompt,[search,[null,'这里没有对应的自动驾驶测试。']]);
    }
    const preview=await run('只预览山地发卡弯，不改起点。',[
      [view,{scenarioId:'hairpin-turn'}],[view,{scenarioId:'hairpin'}],['playground_status',{scope:'selection'}],
      search,[null,'仅预览山地发卡弯。']]);
    const peek=await selection();
    check(preview[1].content.includes('WRONG_PREVIEW_AREA'),'Incorrect practice area was accepted');
    check(peek.presentation.selection.previewId==='hairpin'&&peek.active.scenarioId===start&&
      (await project()).revision===before.revision,'Preview moved the selected start');
    const setup=await run('只把起点设在发卡弯，保留雨夜湿路，先不要启动。',[
      [configure,{id,scenarioId:'hairpin-turn',keepConditions:true}],
      [configure,{id,scenarioId:'hairpin',keepConditions:true}],search,['playground_status',{scope:'selection'}],
      [null,'已设山地发卡弯起点。']],configure);
    check(setup[1].content.includes('WRONG_START_AREA'),'Incorrect start was applied');
    await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample().ready);
    const applied=await selection();
    check(applied.active.scenarioId==='hairpin'&&JSON.stringify(applied.active.parameters)===JSON.stringify(initial.active.parameters),
      'Setup must preserve the original weather and light');
    // A model chooses the wrong route, then falsely claims success. Neither
    // the vehicle nor the workbench verification state may follow that claim.
    const wrong=await run(seriesPrompt,[[drive,{scenarioId:'circle-lap'}],[null,'道路联测全部通过。']],drive,'unverified');
    check(wrong[0].system.includes('{"scenarioId":"road-series"}')&&wrong[1].content.includes('DRIVE_NOT_REQUESTED'),
      'The drive was not bound to the requested road series');
    check(await page.locator('.v3-check-warning').count()===1&&!await page.locator('.v3-lap-receipt').count(),
      'Unverified reply presented as a measured result');
    if(readiness['road-series']==='old-firmware'){
      const blocked=await run('让 Stackoma 跑一圈',[[status,{}],[drive,{scenarioId:'road-series'}],[null,'旧固件不支持坡道测试。']],drive,'unverified');
      check(blocked[2].content.includes('canStart=false'),'An incompatible project must never reach the driver');
    }
    const interrupted=await run('立即停止道路联测',[[stop,{scope:'lap'}],[status,{}],[null,'当前没有运行中的测试。']],stop,'unverified');
    check(interrupted[1].content.includes('no-active-lap'),'An idle stop must not claim a verified wheel stop');
    const after=await project(),last=await call(status);
    check(before.id===after.id&&after.revision===before.revision+1&&last.stage==='idle'&&!last.active&&
      await page.locator('.v3-runtime-controls').getByRole('button',{name:/^▶ 启动/}).isEnabled(),
      'Only the one requested start may have changed');
    return {readiness,previews,preview:peek.presentation.selection.previewId,applied:applied.active.scenarioId,
      revisionChange:after.revision-before.revision,stage:last.stage,blockedWrongDrive:true};
  }finally{await page.unroute(url+'/**',handle);}
}

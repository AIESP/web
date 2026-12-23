// Fresh isolated zh-CN Stackoma V6 only. Mock only the model response on
// the page origin. Do not connect a provider, persist a key or touch user projects.
async page=>{
  const check=(ok,why)=>{if(!ok)throw Error(why);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground);
  await page.getByRole('button',{name:'仿真',exact:true}).click();
  const id='ground',start='signalised-junction',view='unsignalised-junction';
  await call('playground_configure',{id,scenarioId:start});
  await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample().ready);
  const before=await call('playground_status'),rev=()=>page.evaluate(()=>aiespWorkbench.getProject().revision);
  const initial=await rev();
  const url=new URL('/__course_fixture/v1',page.url()).href;
  const events=[];
  const plan=[
    ['playground_course',{query:'无信号路口',limit:2}],
    ['playground_view',{scenarioId:view}],
    ['playground_status',{scope:'selection'}],
    ['tool_search',{names:['playground_configure','playground_lap_run','run_start']}],
    [null,'仅预览无信号路口，未移动载具。'],
    ['playground_configure',{id,scenarioId:view,conditionSet:'rain'}],
    ['playground_status',{scope:'selection'}],
    [null,'已设置起点，还没运行。'],
  ];
  await page.route(url+'/**',async route=>{
    const {tools=[],messages}=route.request().postDataJSON();
    const step=events.length;
    const [name,args]=plan[step]??[null,'意外重试'];
    const toolsSent=tools.map(t=>t.function.name),last=messages.at(-1);
    const output=last.role==='tool'?String(last.content):'';
    events.push({step,tools:toolsSent,offered:toolsSent.includes(name),last:output.length,readback:output.includes(view),
       hasPreview:output.includes('previewId'),hasActive:output.includes('activeId'),
       pageOnly:output.includes('directoryHint'),measured:output.includes('coursePositionM')});
    const message=name?{role:'assistant',content:'',tool_calls:[
       {id:'call-'+step,type:'function',function:{name,arguments:JSON.stringify(args)}}
    ]}:{role:'assistant',content:args};
    await route.fulfill({status:200,json:{choices:[{message,finish_reason:name?'tool_calls':'stop'}],usage:{prompt_tokens:180,completion_tokens:22}}});
  });
  await page.evaluate(()=>aiespWorkbench.openSettings('model'));
  const d=page.locator('.v3-model-connection:has(.v3-direct-choice)');
  if(!await d.evaluate(e=>e.open))await d.locator('summary').click();
  await d.locator('select').selectOption('openai-compatible');
  await d.locator('input[type=url]').fill(url);
  await d.locator('input[type=text]').fill('course-fixture');
  await d.locator('input[type=checkbox]').check();
  await d.locator('button[type=submit]').click();
  await page.locator('.v3-input-dialog[open] button').first().click();
  await page.evaluate(()=>{aiespWorkbench.showAi();});
  const input=page.locator('.v3-ai-composer textarea'),progress=page.locator('.v3-ai-progress');
  async function run(prompt){
    await input.fill(prompt);
    await Promise.all([page.waitForResponse(r=>r.url().startsWith(url)),input.press('Enter')]);
    await page.waitForFunction(()=>['failed','completed','stopped'].includes(document.querySelector('.v3-ai-progress')?.dataset.aiStatus),null,{timeout:24000});
    return progress.getAttribute('data-ai-status');
  }
  const one=await run('只预览无信号路口的停车位置，不改起点。');
  const after=await call('playground_status'),rev1=await rev();
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  check(one==='completed'&&initial===rev1&&after.presentation.selection.activeId===start&&
    after.presentation.selection.previewId===view,'preview changed the start or failed to move the observer');
  check(same(before.vehicle,after.vehicle)&&same(before.active,after.active),'preview moved the vehicle or changed conditions');
  check(events.length===5&&events.every(e=>e.tools.every(name=>[
    'playground_course','playground_view','playground_capture','playground_status','tool_search',
  ].includes(name))),'writing or driving after tool search');
  check(events[1].readback&&events[1].pageOnly&&events[2].hasPreview&&events[3].hasActive&&events[3].measured,'preview evidence missing');
  const query=await call('playground_course',{query:'无信号路口',limit:2});
  check(query.scenarios.length===1&&query.zones.length===30&&query.zones.some(z=>z.id==='hairpin-pad')&&!query.directoryHint,'public directory was pruned');
  const note=tool=>page.locator('.v3-inline-tool[data-tool-name="'+tool+'"] .v3-task-evidence').last().innerText();
  const preview=await note('playground_view');
  check(preview.includes('仅预览「无信号路口」')&&preview.includes('起点「信号灯路口」'),'ambiguous preview receipt');
  const two=await run('请把地面试验场起点设在无信号路口，切换到雨夜湿路，先不要启动。');
  await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample().ready);
  const final=await call('playground_status'),compact=await call('playground_status',{scope:'selection'});
  check(two==='completed'&&await rev()===initial+1&&final.presentation.selection.activeId===view&&
    final.active.parameters.rainIntensity===.8&&final.active.parameters.lightingLux===50,'incorrect applied start');
  check(events.length===plan.length&&events.every(e=>!plan[e.step][0]||e.offered)&&events[7].hasActive,'tool discovery or readback failed');
  check(!compact.physics&&!compact.cameras&&same(final.presentation.selection,compact.presentation.selection)&&
    same(final.measurement,compact.measurement)&&same(final.active.parameters,compact.active.parameters),'compact status mismatch');
  const applied=await note('playground_configure');
  check(applied.includes('起点「无信号路口」')&&applied.includes('雨强 0.8')&&applied.includes('50 lx'),'ambiguous apply receipt');
  check(await page.locator('.v3-runtime-controls').getByRole('button',{name:/^▶ 启动/}).isEnabled(),'unexpected device start');
  const failure=await page.evaluate(async()=>{
    try{await aiespWorkbench.execute('playground_status',{scope:'selection',targetId:'other'});return false;}
    catch(error){return error.code;}
  });
  check(failure==='INVALID_ARGUMENTS','selection with a target must fail, received '+failure);
  const result={one,two,rev:[initial,rev1,await rev()],preview,applied,reading:await note('playground_status'),
    toolCharacters:events.map(e=>e.last),previewToolCount:events[0].tools.length};

  // A guided route is also a normal selectable starting area. Moving the
  // observer, configuring the pad and actually driving must stay independent.
  const pad='hairpin-turn',previous=await rev(),offset=plan.length;
  plan.push(
    ['playground_view',{scenarioId:pad}],['playground_status',{scope:'selection'}],[null,'仅预览发卡弯。'],
    ['playground_configure',{id,scenarioId:pad,keepConditions:true}],
    ['tool_search',{names:['playground_lap_run','run_start','project_save']}],
    ['playground_status',{scope:'selection'}],[null,'已切换起点，未发车。'],
  );
  check(await run('只预览平地发卡弯，不改起点。')==='completed','Hairpin preview');
  const peek=await call('playground_status',{scope:'selection'});
  check(await rev()===previous&&peek.presentation.selection.activeId===view&&
    peek.presentation.selection.previewId===pad,'Preview must leave the selected start in place');
  check(await run('把起点设在平地发卡弯，保留雨夜湿路，先不要启动。')==='completed','Hairpin start');
  await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample().ready);
  const configured=await call('playground_status',{scope:'selection'});
  check(await rev()===previous+1&&configured.active.scenarioId===pad&&
    configured.active.parameters.rainIntensity===.8&&configured.active.parameters.lightingLux===50,'Keep existing rain and light settings');
  check(events.length===plan.length&&events.slice(offset).every(e=>e.tools.every(n=>
    !['run_start','playground_lap_run','project_save','project_write_file'].includes(n))),'Setup must not enable driving or unrelated writes');
  check((await call('playground_lap_status')).stage==='idle'&&
    await page.locator('.v3-runtime-controls').getByRole('button',{name:/^▶ 启动/}).isEnabled(),'The car started during setup');
  return {...result,pad:configured.active.scenarioId,setup:await note('playground_configure')};
}

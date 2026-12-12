// Run in a fresh default project. Requests are intercepted before any network call.
async page=>{
  const check=(value,label)=>{if(!value)throw Error(label);};
  const ready=()=>page.waitForFunction(()=>window.aiespWorkbench?.getProject()&&document.querySelector('#scene-mount')?.dataset.modelStatus==='ready');
  await ready();
  const url=new URL('/__controlled_model_fixture/v1',page.url()).href;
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
  const call=(name,args)=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const view=()=>page.evaluate(()=>{
    const mount=document.querySelector('#scene-mount');
    const visible=sel=>{const canvas=mount.querySelector(sel);return !!canvas&&!canvas.hidden&&canvas.clientWidth>0&&canvas.clientHeight>0;};
    return {stage:aiespWorkbench.stage,is2d:visible('canvas.flat-display'),is3d:visible('canvas:not(.flat-display)'),label:document.querySelector('#model-origin').textContent};
  });
  const assertView=async(mode,stage='device')=>{
    const v=await view();
    check(v.stage===stage&&v['is'+mode]&&v.is3d!==v.is2d,JSON.stringify({mode,stage,v}));
    if(stage==='device')check(v.label.includes(mode.toUpperCase()),'wrong caption '+v.label);
  };
  const action=page.locator('.v3-ai-composer textarea');
  const status=page.locator('.v3-ai-progress');
  let kind,requests=[];
  await page.route(url+'/**',async route=>{
    const body=route.request().postDataJSON(),index=requests.length;
    const tools=body.tools?.map(x=>x.function.name)??[];
    const images=body.messages.flatMap(m=>Array.isArray(m.content)?m.content:[]).filter(x=>x.type==='image_url').map(x=>x.image_url.url);
    const receipt=body.messages.filter(m=>m.role==='tool').at(-1)?.content||'';
    requests.push({tools,images,receipt});
    if(kind==='reject'&&images.length){await route.fulfill({status:400,json:{error:'no vision'}});return;}
    const tool=kind!=='text'&&(index===0||kind==='repeat');
    const name=({repeat:'playground_capture',unknown:'fake_capture',reject:'workbench_capture'})[kind]||kind;
    const message=tool?{role:'assistant',content:null,tool_calls:[{id:'img'+index,type:'function',function:{name,arguments:'{}'}}]}:{role:'assistant',content:'OK'};
    await route.fulfill({status:200,json:{choices:[{message,finish_reason:tool?'tool_calls':'stop'}],usage:{prompt_tokens:110,completion_tokens:38}}});
  });
  const send=async(test,value,local=false)=>{
    kind=test;requests=[];
    await page.evaluate(()=>aiespWorkbench.showAi());
    const count=await page.locator('.v3-message-user').count();
    await action.fill(value);
    if(local)await action.press('Enter');
    else await Promise.all([page.waitForResponse(r=>r.url().startsWith(url)),action.press('Enter')]);
    await page.locator('.v3-message-user').nth(count).waitFor({state:'attached'});
    await page.locator('.v3-ai-progress:is([data-ai-status=completed],[data-ai-status=failed])').waitFor({state:'attached'});
    if(local)check(!requests.length,'local action unexpectedly called a model');
    return await status.getAttribute('data-error-code');
  };
  const showModel=()=>call('workbench_open_panel',{panel:'models'});
  await connect();
  try{
    check(!await send('run_capture','请截取固件屏幕'),'no frame recovery');
    check(requests.at(-1).receipt.includes('NO_FRAME'),'missing display precondition');
    check(await send('repeat','截图，请检查场地')==='REPEATED_CAPTURE_FAILURE'&&requests.length===3,'failed capture loop');
    check(await send('unknown','截图，检查未知工具')==='UNKNOWN_TOOL_CALL','unknown tool');
    await page.evaluate(async()=>{const w=aiespWorkbench;await w.execute('firmware_load',{controllerId:'primary',source:'project'});await w.execute('run_start',{});});
await page.evaluate(async()=>{
 const w=aiespWorkbench;
 await w.execute('run_assert_serial',{controllerId:'primary',port:'uart0',includes:'STACKOMA HEAD BOOT',timeoutMs:23500});
 const deadline=performance.now()+8000;
 while(performance.now()<deadline){
  const state=await w.execute('run_read',{controllerId:'primary'});
  if(state.frame?.frameNumber>=2)return;
  await new Promise(r=>setTimeout(r,80));
 }
 throw Error('Missing real LCD');
});
    const initial=await page.evaluate(()=>aiespWorkbench.getProject().revision);
    check(!await send('run_capture','固件屏幕截图'),'LCD capture');
    check(requests[0].tools.includes('run_capture')&&requests[0].tools.includes('workbench_capture'),'no display tools');
    const display=requests.at(-1);
    check(display.images.length===1&&display.images[0].startsWith('data:image/jpeg;base64,')&&display.receipt.includes('solidRects'),'LCD summary and photo');
    check(await page.locator('.v3-inline-tool .v3-tool-preview').count()===1,'tool preview');
    await assertView('3d');
    await page.locator('#view-2d').click();
    await assertView('2d');
    await showModel();
    await assertView('3d','models');
    await call('workbench_open_panel',{panel:'device'});
    await assertView('2d');
    await send('text','不要切换到 3d，只告诉我如何操作');
    check(requests.length===1&&requests[0].tools.includes('workbench_device_view'),'compound prompt misrouted');
    await assertView('2d');
    check(!await send('text','切换到 3d',true),'local 3d command');
    await assertView('3d');
    check(!await send('workbench_capture','现在截取设备的 3D 模型'),'3d capture');
    check(requests.at(-1).images.length===1&&requests.at(-1).receipt.includes('device-'),'3D receipt');
    check(await send('reject','再截图')==='MODEL_IMAGE_HTTP_400','incompatible model error');
    await page.evaluate(()=>aiespWorkbench.openSettings('model'));
    await page.locator('.v3-model-screenshot input').uncheck();
    await page.keyboard.press('Escape');
    await send('run_capture','固件屏幕截图，只发摘要');
    check(!requests.at(-1).images.length&&requests.at(-1).receipt.includes('solidRects')&&requests.at(-1).receipt.includes('No image is attached'),'text only summary');
    check(await page.locator('.v3-inline-tool .v3-tool-preview').count()===4,'summary-only local preview');
    check(!await send('text','Switch to 2D',true),'local 2d command');
    await assertView('2d');
    await call('workbench_space',{space:'simulate'});
    await showModel();await assertView('3d','models');
    const actual=await call('workbench_device_view',{mode:'3d'});
    check(actual.verified&&actual.mode==='3d'&&actual.panel==='device','verified result');
    await assertView('3d');
    const state=await call('run_read',{controllerId:'primary'});
    check(state.frame?.frameNumber>=2,'display lost');
    check(initial===await page.evaluate(()=>aiespWorkbench.getProject().revision),'view changed the project revision');
    await call('run_pause',{});
    await page.reload();await ready();
    await call('workbench_open_panel',{panel:'device'});await assertView('3d');
    return {passed:true,display:'real firmware',active:'3D',revision:initial};
  }finally{await call('run_pause',{}).catch(()=>{});}
}

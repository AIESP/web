// Isolated zh-CN context with example=none, mock provider only. This
// exercise uses the real chat, WASM core and tool handlers, never a key.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  check(new URL(page.url()).searchParams.get('example')==='none','Use a disposable project only');
  await page.evaluate(async()=>{
    const w=aiespWorkbench;
    if(w.getProject().models?.length)throw Error('Expected an empty temporary project');
    if(w.getProject().scene.productId!=='m5stack-stopwatch')
      await w.execute('controller_replace',{controllerId:'primary',productId:'m5stack-stopwatch'});
  });
  const endpoint=new URL('/__case_fixture/v1',page.url()).href;
  await page.evaluate(()=>aiespWorkbench.openSettings('model'));
  const settings=page.locator('.v3-model-connection:has(.v3-direct-choice)');
  if(!await settings.evaluate(e=>e.open))await settings.locator('summary').click();
  await settings.locator('input[type=url]').fill(endpoint);
  await settings.locator('input[type=text]').fill('round-case-fixture');
  await settings.locator('input[type=checkbox]').check();
  await settings.locator('button[type=submit]').click();
  await page.locator('.v3-input-dialog[open] button').first().click();
  const side=page.locator('.v3-ai'),input=side.locator('.v3-ai-composer textarea'),chat=side.locator('.v3-ai-chat');
  const steps=[],history=[];
  let request=0;
  const call=(name,args={})=>({id:'step'+(++request),type:'function',function:{name,arguments:JSON.stringify(args)}});
  await page.route(endpoint+'/**',async route=>{
    const step=steps.shift(),body=route.request().postDataJSON();
    history.push({shortlist:body.tools?.map(t=>t.function.name)??[],size:JSON.stringify(body).length});
    const message=typeof step==='string'?{role:'assistant',content:step}:{role:'assistant',tool_calls:step};
    await route.fulfill({json:{choices:[{message,finish_reason:message.tool_calls?'tool_calls':'stop'}]}});
  });
  async function run(prompt,sequence,status){
    const start=Date.now();
    steps.push(...sequence);history.length=0;
    await page.evaluate(()=>aiespWorkbench.showAi());
    await input.fill(prompt);
    await Promise.all([page.waitForResponse(r=>r.url().startsWith(endpoint)),input.press('Enter')]);
    await page.waitForFunction(()=>!document.querySelector('.v3-ai-composer button[type=submit]').disabled,null,{timeout:12000});
    const observed=await page.evaluate(()=>aiespWorkbench.getAgentState().status);
    check(observed===status,'Unexpected task status: '+observed);
    check(!steps.length&&sequence.length===history.length,'Unexpected retry or missing step');
    return {observed,elapsed:Date.now()-start,offered:history[0].shortlist.filter(n=>n.startsWith('model_')),
      requests:history.length,characters:history.reduce((sum,r)=>sum+r.size,0)};
  }
  const productId=await page.evaluate(()=>aiespWorkbench.getProject().scene.productId);
  await page.evaluate(async()=>{const w=aiespWorkbench;await w.setSpace('build');w.showResource('models');w.openPanel('models');w.showAi()});
  await page.waitForFunction(()=>aiespWorkbench.projectModels.getPresentation().status==='ready');
  const prompt="给当前 StopWatch 新建一个挂绳外壳，绑定当前产品，壁厚 2.4 mm，挂绳孔径 6 mm，保存后读回整套装配";
  const modelId='cover';
  const full=await run(prompt,[[call('model_context')],[call('model_case_create',{id:modelId,productId,wallMm:2.4,boreMm:6})],[call('model_part_read',{modelId})],'已读回 16 个部件，外径 57.6 mm，挂绳孔径 6 mm。'],'completed');
  const text=await chat.innerText();
  check(text.includes("外径 57.6 mm · 壁厚 2.4 mm · 挂绳孔径 6 mm"),'Missing dimensions in chat');
  const edit="请把挂绳外壳的左耳座 left-lug 的圆角半径改为 1.1 mm，保存后读回。";
  const left=()=>call('model_part_read',{modelId,partId:'left-lug'});
  const single=await run(edit,[[left()],[call('model_part_set',{modelId,part:{id:'left-lug',radiusM:.0011}})],[left()],'已读回，左耳座圆角半径 1.1 mm。'],'completed');
  const changed=await page.evaluate(()=>aiespWorkbench.getProject().models[0].parts.find(p=>p.id==="left-lug"));
  check(changed.radiusM===.0011&&changed.parentId==="eye",'Partial edit');
  const falseEdit=await run(edit.replace('1.1','1.2'),[[left()],'已读回，左耳座圆角半径 1.2 mm。'],'unverified');
  const nextCase='cover2';
  const mismatch=await run(prompt.replace('6 mm','7 mm'),[[call('model_context')],[call('model_case_create',{id:nextCase,productId})],[call('model_part_read',{modelId:nextCase})],'已读回，挂绳孔径 7 mm。'],'unverified');
  const msg=await chat.innerText();
  check(msg.includes("未确认目标尺寸为 挂绳孔径 7 mm，保存值为 6 mm"),"No measured difference");
  check(full.offered.includes('model_case_create')&&!full.offered.includes('model_save'),'Competing creation paths in first request');
  check(!single.offered.includes('model_case_create')&&single.offered.includes('model_part_set'),'Unnecessary new case for editing');
  const final=await page.evaluate(()=>aiespWorkbench.getProject().models);
  check(final.length===2&&final[0].parts.find(p=>p.id==='left-lug').radiusM===.0011,'Earlier edit was overwritten');
  const eye=final[1].parts.find(p=>p.id==='eye');
  check(Math.abs(eye.sizeM[0]-2*eye.wallM-.006)<1e-9,'Unexpected automatic correction');
  return {full,single,falseEdit,mismatch};
}

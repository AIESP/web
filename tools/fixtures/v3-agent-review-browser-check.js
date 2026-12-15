// Use an isolated zh-CN desktop with demo=seeed-xiao-robot-kit.
// Intercept only the provider. Source, parts, receipts and WASM are real.
async page=>{
  const check=(ok,why)=>{if(!ok)throw Error(why);};
  await page.waitForFunction(()=>window.aiespWorkbench?.getProject()?.models?.some(m=>m.id==='seeed-xiao-robot-kit'));
  const endpoint=new URL('/__review/v1',page.url()).href;
  await page.evaluate(()=>aiespWorkbench.openSettings('model'));
  const settings=page.locator('.v3-model-connection:has(.v3-direct-choice)');
  if(!await settings.evaluate(e=>e.open))await settings.locator('summary').click();
  await settings.locator('input[type=url]').fill(endpoint);
  await settings.locator('input[type=text]').fill('local-review');
  await settings.locator('input[type=checkbox]').check();
  await settings.locator('button[type=submit]').click();
  await page.locator('.v3-input-dialog[open] button').first().click();
  await page.evaluate(()=>aiespWorkbench.showAi());
  const side=page.locator('.v3-ai'),input=side.locator('.v3-ai-composer textarea');
  const steps=[],history=[];
  let request=0;
  const call=(name,args={})=>({id:'step'+(++request),type:'function',function:{name,arguments:JSON.stringify(args)}});
  await page.route(endpoint+'/**',async route=>{
    const entry=steps.shift();
    history.push(route.request().postDataJSON());
    const message=typeof entry==='string'?{role:'assistant',content:entry}:{role:'assistant',tool_calls:entry};
    await route.fulfill({json:{choices:[{message,finish_reason:message.tool_calls?'tool_calls':'stop'}]}});
  });
  async function run(prompt,sequence){
    history.length=0;
    steps.push(...sequence);
    await input.fill(prompt);
    await Promise.all([page.waitForResponse(r=>r.url().startsWith(endpoint)),input.press('Enter')]);
    await page.waitForFunction(()=>!document.querySelector('.v3-ai-composer button[type=submit]').disabled,null,{timeout:12000});
    const state=await page.evaluate(()=>aiespWorkbench.getAgentState());
    check(!steps.length&&state.timing.requests===sequence.length,'Wrong number of requests');
    return state.status;
  }
  const changed=()=>page.evaluate(()=>aiespWorkbench.getProject().models.find(m=>m.id==='seeed-xiao-robot-kit')
    .placements.filter(p=>p.color==='#ffff00').map(p=>p.nodeId).sort());
  const color=ids=>call('model_mesh_color',{id:'seeed-xiao-robot-kit',nodeIds:ids,color:'#ffff00'});
  const parts=['foot-left','foot-right','leg-left','leg-right'],prompt='前腿改成黄色，保留固件';
  const partial=await run(prompt,[[call('model_context')],[color(parts.slice(0,2))],'四个部件都已完成。']);
  check(partial==='unverified','Missing arm colors reported as successful');
  check(JSON.stringify(await changed())===JSON.stringify(parts.slice(0,2)),'System silently expanded a partial edit');
  const hint=JSON.parse(history[1].messages.at(-1).content).matchingPartsWithoutReceipt;
  check(hint&&JSON.stringify(hint.nodeIds.sort())===JSON.stringify(parts),'Missing candidate parts for the model');
  const card=side.locator('.v3-task-recovery[data-reason=parts_unconfirmed]').last();
  check((await card.innerText()).includes('leg-left'),'Missing part IDs not shown');
  check(!(await side.locator('.v3-ai-chat').innerText()).includes('四个部件都已完成'),'Unverified claim left visible');
  const full=await run(prompt,[[call('model_context')],[color(parts)],'改色结果已保存。']);
  check(full==='completed'&&JSON.stringify(await changed())===JSON.stringify(parts),'Four saved colors not verified');
  const file='main/main.c',original='// preserve user work\nvoid app_main(void) {}\n';
  await page.evaluate(({file,original})=>aiespWorkbench.execute('project_write_file',{path:file,content:original}),{file,original});
  const read=()=>call('project_read_file',{path:file});
  const noWrite=await run('修改固件一行，不编译',['已修改并读回。']);
  check(noWrite==='unverified'&&!((await side.locator('.v3-ai-chat').innerText()).includes('已修改并读回。')),'A claim alone confirmed an edit');
  const blind=await run('修改固件',[[read(),call('project_write_file',{path:file,content:'// blind'})],'源码已改好。']);
  check(blind==='unverified'&&await side.locator('[data-reason=write_unconfirmed]').last().isVisible(),'Blind write was not reported');
  check(await page.evaluate(f=>aiespWorkbench.getProject().files[f],file)===original,'Blind write overwrote the source');
  const edited=await run('仅修改源码注释并读回，不用编译。',[[read()],[call('project_write_file',{path:file,content:'// rejected',expectedContent:null})],
    [call('project_replace_text',{path:file,oldText:'user work',newText:'user edits'})],[read()],'已读回。']);
  check(history[2].messages.at(-1).content.includes('EXPECTED_CONTENT_MISMATCH'),'Bad precondition misreported as a concurrent edit');
  check(edited==='edited'&&(await side.locator('.v3-ai-progress').innerText()).includes('已读回'),'Intentional skip misreported');
  check(await page.evaluate(f=>aiespWorkbench.getProject().files[f],file)===original.replace('user work','user edits'),'Unexpected source changes');
  await page.waitForFunction(()=>window.aiespWorkbench?.modelPresentation?.()?.assemblyBoundsM);
  const rightEdge=await page.evaluate(()=>aiespWorkbench.modelPresentation().assemblyBoundsM.maxM[0]);
  const bracket={id:'review-bracket',name:'Bracket',parts:[{id:'plate',shape:'box',sizeM:[.04,.02,.003],color:'#00AA00'}]};
  const created=await run('新增一个绿色支架',[[call('model_save',bracket)],'已添加。']);
  const saved=()=>page.evaluate(()=>aiespWorkbench.getProject().models.find(m=>m.id==='review-bracket'));
  const model=await saved();
  check(created==='completed'&&model.positionM[0]-.02>rightEdge,'New part placed inside the assembly');
  const conflict=await run('新增一个蓝色支架',[[call('model_save',{...bracket,name:'Replacement'})],'已添加。']);
  check(conflict==='unverified'&&JSON.stringify(model)===JSON.stringify(await saved()),'New model replaced a user model');
  return {partial,full,noWrite,blind,edited,created,conflict,rightEdge,centerX:model.positionM[0]};
}

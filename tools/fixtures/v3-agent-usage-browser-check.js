// Playwright CLI run-code fixture. Use a fresh project in an isolated context.
// The registry and Rust worker are real. Only the model responses are controlled.
async page=>{
  const check=(condition,message)=>{if(!condition)throw Error(message);};
  const endpoint=new URL('/__aiesp_usage_fixture/v1',page.url()).href;
  const progress=page.locator('.v3-ai-progress'),meter=page.locator('.v3-usage-meter');
  const settings=page.locator('.v3-usage-setting'),fields=settings.locator('select');
  const name='tests/usage-once.cpp',content='int usage_once = 42;';
  const tool=(id,fn,args)=>({id,type:'function',function:{name:fn,arguments:JSON.stringify(args)}});
  const errors=[],requests=[];
  const onError=e=>errors.push(e.name);
  page.on('pageerror',onError);
  let scenario='long',round=0;
  const pattern=/\/(?:chat\/completions|messages|responses)\/?(?:\?.*)?$/;
  async function handle(route){
    if(route.request().url()!==endpoint+'/chat/completions'){errors.push('Unexpected endpoint');return route.abort();}
    const body=route.request().postDataJSON();
    const n=++round;
    requests.push({scenario,n,receipts:body.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content)),max:body.max_tokens});
    let action;
    if(scenario==='long'&&n<10)action=tool('round-'+n,'project_list_files',{limit:n});
    if(scenario==='pause'&&n===1)action=tool('write','project_write_file',{path:name,content,expectedContent:null});
    if(scenario==='pause'&&n===2)action=tool('read','project_read_file',{path:name});
    if(scenario==='stop')action=tool('never','project_write_file',{path:name,content:'not applied',expectedContent:content});
    const message=action?{role:'assistant',content:'',tool_calls:[action]}:{role:'assistant',content:'Checked.'};
    const usage=scenario==='long'?{prompt_tokens:11900,completion_tokens:100}:{total_tokens:scenario==='stop'?16000:8200};
    await route.fulfill({status:200,json:{choices:[{message,finish_reason:action?'tool_calls':'stop'}],usage}});
  }
  await page.route(pattern,handle);
  async function connect(){
    await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
    await page.evaluate(()=>aiespWorkbench.openSettings('model'));
    const direct=page.locator('.v3-model-connection:has(.v3-direct-choice)');
    if(!await direct.evaluate(el=>el.open))await direct.locator('summary').click();
    await direct.locator('select').selectOption('openai-compatible');
    await direct.locator('input[type=url]').fill(endpoint);
    await direct.locator('input[type=text]').fill('controlled-usage');
    await direct.locator('input[type=checkbox]').check();
    await direct.locator('button[type=submit]').click();
    await page.locator('.v3-input-dialog[open] button').first().click();
    await page.evaluate(()=>aiespWorkbench.showAi());
  }
  async function send(){
    const field=page.locator('.v3-ai-composer textarea');
    await field.fill('Check project files for '+scenario+'.');
    await field.press('Enter');
  }
  async function wait(status){
    await page.waitForFunction(status=>{
      const s=document.querySelector('.v3-ai-progress')?.dataset.aiStatus;
      return (s===status||s==='failed')&&!document.querySelector('.v3-ai-composer button[type=submit]').disabled;
    },status,{timeout:45000});
    check(await progress.getAttribute('data-ai-status')===status,'Unexpected task status '+await progress.innerText());
  }
  const project=()=>page.evaluate(path=>{const p=aiespWorkbench.getProject();return {text:p.files[path],revision:p.revision};},name);
  const layout=()=>page.evaluate(()=>{
    const el=document.querySelector('.v3-usage-meter');
    return {width:innerWidth,scroll:document.scrollingElement.scrollWidth,
      clipped:[...el.children].some(child=>child.scrollWidth>child.clientWidth+1)};
  });
  const actions=page.locator('.v3-composer-actions .v3-button');
  try{
    await connect();
    check(!((await project()).text),'This check needs a fresh project.');
    await send();await wait('completed');
    const first=await page.evaluate(()=>aiespWorkbench.getAgentState());
    check(first.usage.totalTokens===120000&&first.usage.inputTokens===119000,'Final cumulative usage did not update.');
    check(requests.length===10&&requests.at(-1).receipts.length===9,'The original cumulative limit still interrupted the task.');
    check(requests.every(r=>r.max===4096),'A cumulative counter silently reduced per-response output.');
    check((await meter.innerText()).includes('120,000'),'Meter missed the last reply.');
    const size=await layout();
    check(size.width===size.scroll&&!size.clipped,'The usage meter is clipped.');
    await meter.click();
    check(await settings.evaluate(el=>el.open),'The meter did not reveal the usage preferences.');
    check((await settings.locator('.v3-usage-readout').innerText()).includes('119,000'),'Missing input/output details.');
    check(await fields.nth(1).inputValue()==='0','New profiles should not have a cumulative cap.');
    await fields.nth(0).selectOption('24');await fields.nth(1).selectOption('16000');
    await page.evaluate(()=>aiespWorkbench.closeSettings());
    scenario='pause';round=0;
    const before=await project();
    await send();await wait('paused');
    const written=await project();
    check(written.revision===before.revision+1&&written.text===content,'Missing or duplicated write.');
    check(round===2&&await page.locator('.v3-inline-tool[data-tool-name=project_read_file]').count()===0,'The pending read started too soon.');
    check((await progress.innerText()).includes('16,400')&&(await meter.innerText()).includes('2/24'),'Pause did not explain actual usage.');
    check(/读取源码|Reading source/.test(await progress.innerText()),'Pending tool not identified before resume.');
    await page.reload();await connect();
    await page.waitForFunction(()=>!document.querySelector('.v3-composer-actions .v3-button').disabled);
    check((await progress.innerText()).includes('16,400')&&/读取源码|Reading source/.test(await progress.innerText())&&(await meter.innerText()).includes('2/24'),'Usage pause lost after reload.');
    const restored=await page.evaluate(()=>aiespWorkbench.getAgentState());
    check(restored.status==='paused'&&restored.usage.totalTokens===16400,'The API did not expose the restored pause.');
    await actions.first().click();await wait('completed');
    const after=await project(),last=requests.at(-1);
    check(after.revision===written.revision&&after.text===content,'Resume committed an accepted change twice.');
    check(round===3&&last.receipts.length===2&&last.receipts[0].name==='project_write_file'&&last.receipts[1].name==='project_read_file'&&last.receipts[1].value.content===content,'The pending call was not resumed exactly once.');
    check(/已改动 1 个文件|Changed 1 file/.test(await progress.innerText()),'Resume forgot the file committed before pause.');
    check((await meter.innerText()).includes('24,600'),'Report-only usage did not survive resume.');
    scenario='stop';round=0;
    await send();await wait('paused');
    check(/写入源码|Writing source/.test(await progress.innerText()),'Could not see the next write before stopping.');
    await actions.nth(1).click();await wait('cancelled');
    check(await page.evaluate(()=>aiespWorkbench.getAgentState().status==='cancelled'),'The session stayed paused after Stop.');
    check(round===1&&(await project()).text===content,'Stopping an automatic pause executed the pending write.');
    scenario='stop';round=0;
    await send();await wait('paused');
    const changed=await page.evaluate(async()=>{
      const path='tests/independent.txt';
      await aiespWorkbench.execute('project_apply_files',{changes:[{type:'writeFile',path,content:'local',expectedContent:null}]});
      return aiespWorkbench.getProject().files[path];
    });
    await page.waitForFunction(()=>document.querySelector('.v3-ai-progress')?.dataset.aiStatus==='cancelled');
    await page.waitForFunction(()=>aiespWorkbench.getAgentState().status==='cancelled');
    check(changed==='local'&&round===1&&await actions.first().isDisabled()&&(await project()).text===content,'A changed project still offers stale work.');
    check(!errors.length,'Unexpected browser error');
    return {passed:true,layout:size,defaultTokens:first.usage.totalTokens,autoPause:16400,resumedTotal:24600,projectChanges:after.revision-before.revision,requests:requests.length};
  }finally{
    await page.unroute(pattern,handle);
    page.off('pageerror',onError);
  }
}

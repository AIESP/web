// Use only a fresh, isolated zh-CN test context. Supply the four local
// flasher files listed in unit-button-firmware/README.md. The ESP guest,
// UI, agent and tools are real. Model responses are intercepted locally.
async (page,files,screenshots=false)=>{
 const shot=async name=>{
   if(!screenshots)return;
   for(const id of ['#toast','#v3-workbench-notice'])await page.locator(id).waitFor({state:'hidden'});
   await page.screenshot({path:'output/playwright/'+name+'.png'});
 };
 const assert=(value,msg)=>{if(!value)throw Error(msg);};
 const btn=name=>page.getByRole('button',{name,exact:true});
 const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
 await page.locator('#v3-project-menu-button').click();
 await page.getByRole('menuitem',{name:'新建项目'}).click();
 const d=page.getByRole('dialog',{name:'新建项目'});
 await d.getByRole('radio',{name:/空白项目/}).check();
 await d.getByRole('textbox',{name:'项目名称'}).fill('外接按钮回读');
 await d.getByRole('searchbox',{name:'搜索主控'}).fill('StopWatch');
 await d.getByRole('button',{name:'确定'}).click();
 await page.waitForFunction(()=>aiespWorkbench.space==='program'&&aiespWorkbench.getProject().scene.productId==='m5stack-stopwatch');
 await btn('搭建').click();
 await btn('配件').click();
 await btn('搜索所有配件').click();
 await page.getByRole('searchbox',{name:'跨品牌搜索配件'}).fill('U027');
 await page.getByRole('button',{name:/M5Stack Unit Button · U027/}).click();
 await btn('添加所选配件').click();
 await btn('应用接线').click();
 await page.getByRole('dialog').getByRole('button',{name:'应用接线',exact:true}).click();
 await page.waitForFunction(()=> aiespWorkbench.getProject().scene.accessories?.some(item=>item.catalogId==='m5stack-unit-button-u027'));
 await btn('固件').click();
 await page.locator('[data-firmware-tab="local"]').click();
 await page.locator('#firmware-file').setInputFiles(files);
 await page.waitForFunction(()=>aiespWorkbench.getProject().build.imported);
 const start=page.locator('.v3-runtime-controls').getByRole('button',{name:/^▶ 启动/});
 await start.click();
 const waitSerial=async text=>{
    const r=await page.evaluate(async text=>{
      const end=Date.now()+15000;
      while(Date.now()<end){
        const state=await window.espTester.observe();
        if(state.status==='error'||document.querySelector('#workbench-error[open]'))throw Error('Start failed '+state.status);
        const fresh=state.serialByPort?.uart0||'';
        if(state.status==='running'&&fresh.includes(text))return fresh.split(/\r?\n/).filter(x=>x.startsWith('U027_')).slice(-7);
        await new Promise(resolve=>setTimeout(resolve,60));
      }
      throw Error('Timed out waiting for UART0 fixture feedback');
    },text);assert(r.some(line=>line.includes(text)),'GPIO initial state');return r;
 };
 const serial=await waitSerial('U027_READ G11=1 G10=1');
 const inputs=await call('accessory_test_targets');
 assert(serial.includes('U027_POWER_OFF G11=0 G10=1')&&serial.includes('U027_POWER_ON'),'board power sequence');
 const target=inputs.find(i=>i.route?.model==='gpio-button-u027');
 assert(target?.route.pin===11&&target.controllerId==='primary','wrong button pin or controller');
 const form=page.locator('[data-accessory-tests]');
 const fill=async text=>{
   await form.getByLabel('输入动作').selectOption('press');
   await form.getByRole('combobox',{name:'串口',exact:true}).selectOption('uart0');
   await form.getByLabel('期望出现的文字').fill(text);
   await form.locator('input[type=number]').last().fill('0.7');
 };
 const checkReceipt=async (expected,key)=>{
    const pattern='U027_READ G11='+expected+' G10=1';
    await fill(pattern);
    const before=await page.evaluate(async()=>(await espTester.observe()).serialByPort.uart0.length);
    await form.getByRole('button',{name:'执行测试'}).click();
    const receipt=form.locator('.v3-test-result[data-outcome="'+(expected===0?'passed':'failed')+'"]');
    await receipt.waitFor({timeout:5300});
    const history=await page.evaluate(async before=>{
      const end=Date.now()+4000;
      while(Date.now()<end){
        const state=await espTester.observe();
        const tail=state.serialByPort.uart0.slice(before).split(/\r?\n/).filter(l=>l.startsWith('U027_READ'));
        if(!state.accessoryInputs[0].pressed&&tail.at(-2)==='U027_READ G11=0 G10=1'&&tail.at(-1)==='U027_READ G11=1 G10=1')
          return {held:state.accessoryInputs[0].pressed,tail};
        await new Promise(resolve=>setTimeout(resolve,30));
      }
      throw new Error('Button still held or guest release not observed');
    },before);
    await shot('u-'+key);
    return {history,verdict:await receipt.innerText()};
 };
 await btn('配件').click();
 const open=page.locator('.v3-object-row .v3-check-accessory').first();
 await open.waitFor();
 await shot('u-tidy');
 await open.click();
 await form.waitFor();
 assert(await form.locator('select').first().inputValue()===target.id,'wrong accessory selected');
 assert(await page.locator('.v3-space-button[data-workspace=build]').getAttribute('aria-pressed')==='true','changed workspace');
 const a=await checkReceipt(0,'compact-pass');
 await form.getByLabel('期望出现的文字').fill('U027_READ G11=2 G10=1');
 const stale=await form.locator('.v3-test-result').isVisible();
 const b=await checkReceipt(2,'compact-fail');
 assert(!stale,'old result survived a changed expectation');
 assert(a.verdict.includes('固件新串口输出')&&a.verdict.includes('UART0 · 已匹配')&&a.verdict.includes('U027 · G11'),'missing button evidence');
 assert(b.verdict.includes('未匹配')&&b.verdict.includes('G11=2'),'wrong output treated as received');
 for(const result of [a,b]){
   assert(!result.history.held&&result.history.tail.at(-2).includes('G11=0')&&result.history.tail.at(-1).includes('G11=1'),'press/release missing');
 }
 const inspect=form.getByRole('button',{name:'查看 UART0'});
 await inspect.click();
 const output=page.locator('#serial-output'),port=page.locator('#serial-port'),draft=page.locator('#serial-input');
 await output.waitFor();
 await page.waitForFunction(()=>document.getElementById('serial-output').textContent.includes('U027_READ G11=0'));
 assert(await port.inputValue()==='uart0','wrong port');
 const query=page.getByPlaceholder('筛选日志');
 await query.fill('U027_READ');
 await draft.fill('keep-uart0');
 await port.selectOption('uart1');
 await draft.fill('keep-uart1');
 await page.getByRole('tab',{name:/运行断言/}).click();
 await inspect.click();
 assert(await port.inputValue()==='uart0'&&await draft.inputValue()==='keep-uart0'&&await query.inputValue()==='U027_READ','lost draft or filter');
 await port.selectOption('uart1');
 assert(await draft.inputValue()==='keep-uart1','unrelated draft overwritten');
 const saved=await page.evaluate(()=>aiespWorkbench.saveProject());
 assert(saved&&saved.persistent!==false,'project not saved');
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.aiespWorkbench?.getProject()?.scene?.productId==='m5stack-stopwatch'&&window.aiespWorkbench.getProject().build.imported);
 await start.click();
 const reopened=await waitSerial('U027_READ G11=1 G10=1');
 const after=await call('accessory_test_targets');
 assert(after.some(t=>t.id===target.id&&t.route?.model==='gpio-button-u027'),'lost route');
 const url=new URL('/__accessory_fixture/v1',page.url()).href,view='G11',events=[];
 const buttonTest=n=>['accessory_test',{targetId:target.id,controllerId:'primary',mode:'serial',port:'uart0',timeoutMs:580,serialIncludes:'U027_READ G11='+n+' G10=1',stimulus:{kind:'press',id:'button'}}];
 const plan=[['accessory_test_targets',{}],buttonTest(2),[null,'按钮测试通过。'],['accessory_test_targets',{}],buttonTest(0),[null,'按钮测试通过。'],[null,'按钮测试通过。']];
  await page.route(url+'/**',async route=>{
    const {tools=[],messages}=route.request().postDataJSON();
    const step=events.length;
    const [name,args]=plan[step]??[null,'意外重试'];
    const toolsSent=tools.map(t=>t.function.name),last=messages.at(-1);
    const output=last.role==='tool'?String(last.content):'';
    events.push({offered:!name||toolsSent.includes(name),readback:output.includes(view)});
    const message=name?{role:'assistant',content:'',tool_calls:[
       {id:'call-'+step,type:'function',function:{name,arguments:JSON.stringify(args)}}
    ]}:{role:'assistant',content:args};
    await route.fulfill({status:200,json:{choices:[{message,finish_reason:name?'tool_calls':'stop'}],usage:{prompt_tokens:180,completion_tokens:22}}});
  });
  await page.evaluate(()=>aiespWorkbench.openSettings('model'));
  const prefs=page.locator('.v3-model-connection:has(.v3-direct-choice)');
  if(!await prefs.evaluate(e=>e.open))await prefs.locator('summary').click();
  await prefs.locator('select').selectOption('openai-compatible');
  await prefs.locator('input[type=url]').fill(url);
  await prefs.locator('input[type=text]').fill('accessory-fixture');
  await prefs.locator('input[type=checkbox]').check();
  await prefs.locator('button[type=submit]').click();
  await page.locator('.v3-input-dialog[open] button').first().click();
  await page.evaluate(()=>{aiespWorkbench.showAi();});
  const input=page.locator('.v3-ai-composer textarea'),progress=page.locator('.v3-ai-progress');
  async function run(prompt){
    await input.fill(prompt);
    await Promise.all([page.waitForResponse(r=>r.url().startsWith(url)),input.press('Enter')]);
    await page.waitForFunction(()=>['failed','completed','stopped','unverified','edited'].includes(document.querySelector('.v3-ai-progress')?.dataset.aiStatus),null,{timeout:24000});
    return progress.getAttribute('data-ai-status');
  }
 const probe=async n=>{
  const status=await run('按下外接按钮，测试配件是否上报 G11='+n+'。');
  return {status,progress:await progress.innerText(),check:await page.locator('.v3-inline-tool[data-tool-name="accessory_test"] summary').last().innerText(),held:await page.evaluate(async()=>(await espTester.observe()).accessoryInputs[0]?.pressed)};
 };
 const bad=await probe(2);
 assert(bad.status==='unverified'&&bad.progress.includes('未通过')&&bad.check.includes('未匹配')&&!bad.held,'false claim accepted');
 const folded=page.locator('.v3-ai-chat .v3-unchecked-reply');
 assert(await folded.count()===1&&await folded.evaluate(el=>!el.open&&el.textContent.includes('按钮测试通过')),'lost or exposed unchecked answer');
 await shot('ai-bad-check');
 const good=await probe(0);
 assert(good.status==='completed'&&good.progress.includes('通过 1 项')&&good.check.includes('已匹配')&&!good.held,'missing UART pass');
 assert(events.length===6&&events.every(e=>e.offered)&&events[2].readback&&events[5].readback,'unexpected tool plan or missing measurements');
 await shot('ai-good-check');
 const missing=await run('再次按下外接按钮并测试。');
 assert(missing==='unverified'&&events.length===7&&(await progress.innerText()).includes('未验证外接按钮反馈'),'last turn reused without a check');
 return {serial,reopened,pass:a.verdict,fail:b.verdict,stale,bad,good,missing};
}

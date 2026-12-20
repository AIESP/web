// Run in a task-owned browser origin with the Stackoma example loaded.
// The mechanical checks use real runtime readback. The transcript uses an
// explicitly controlled session to test ordering and disclosure, not an LLM.
async page => {
  const assert=(value,message)=>{if(!value)throw Error(message);};
  const checks=[];
  const resize=async(width,height)=>{
    await page.setViewportSize({width,height});
    await page.waitForFunction(width=>aiespWorkbench.band===(width>=1440?'desktop':width>=1024?'compact':width>=768?'tablet':'mobile'),width);
  };
  await page.waitForFunction(()=>Boolean(window.aiespWorkbench));
  for(const [width,height] of [[1440,1000],[390,844],[320,568],[844,390]]){
    await resize(width,height);
    await page.evaluate(()=>aiespWorkbench.showResource('accessories'));
    await page.getByRole('button',{name:'搜索所有配件',exact:true}).click();
    const layout=await page.locator('#accessory-search-dialog').evaluate(el=>{
      const results=el.querySelector('.device-search-results');
      return {outer:el.scrollHeight-el.clientHeight,inner:results.scrollHeight-results.clientHeight,
        bottom:el.getBoundingClientRect().bottom,top:el.getBoundingClientRect().top,
        overflow:getComputedStyle(el).overflowY,viewport:innerHeight};
    });
    assert(layout.outer<=1&&layout.inner>0&&layout.overflow==='hidden',`${width}: only results scroll`);
    assert(layout.top>=0&&layout.bottom<=layout.viewport,`${width}: dialog stays within viewport`);
    await page.getByRole('searchbox',{name:'跨品牌搜索配件',exact:true}).fill('impossible-no-accessory');
    assert(await page.getByText('没有匹配的型号，试试其他名称或 SKU。',{exact:true}).isVisible(),'Search empty state remains accessible');
    await page.getByRole('button',{name:'关闭配件搜索',exact:true}).click();
    checks.push({width,height,dialog:layout});
  }
  await resize(390,568);
  await page.evaluate(()=>aiespWorkbench.openSettings('model'));
  await page.locator('.v3-settings-dialog .v3-model-connection').evaluateAll(nodes=>nodes.forEach(node=>node.open=true));
  const settings=await page.locator('.v3-settings-dialog').evaluate(el=>{
    const panel=el.querySelector('.v3-settings-panel:not([hidden])');
    return {outer:el.scrollHeight-el.clientHeight,inner:panel.scrollHeight-panel.clientHeight};
  });
  assert(settings.outer<=1&&settings.inner>0,'Expanded model settings keep one content scroll area');
  await page.locator('.v3-settings-dialog').getByRole('button',{name:'关闭',exact:true}).click();
  await resize(1440,1000);
  await page.evaluate(()=>aiespWorkbench.showResource('controller'));
  await page.locator('.v3-controller-card[data-controller-id="chassis"]').click();
  await page.evaluate(()=>aiespWorkbench.showResource('models'));
  await page.getByRole('button',{name:'关节与驱动',exact:true}).click();
  await page.waitForSelector('.product-system-panel');
  await page.evaluate(()=>aiespWorkbench.openPanel('mechanics').group.api.maximize());
  const targets=await page.evaluate(()=>aiespWorkbench.execute('controller_list',{}));
  const chassis=targets.find(target=>target.id==='chassis');
  assert(chassis,'Mechanical fixture requires the default Stackoma chassis');
  const devices=page.locator('.ps-runtime select').nth(1);
  await devices.selectOption('servo2');
  const instanceId=await devices.inputValue();
  const before=await page.evaluate(args=>aiespWorkbench.execute('system_observe',args),{controllerId:chassis.id,instanceId});
  const precise=page.getByRole('spinbutton',{name:'设置 VCC · 精调 (V)',exact:true});
  const next=before.device.logicVoltageV===3.2?3.3:3.2;
  await precise.fill(String(next));
  await precise.press('Tab');
  const waitForVoltage=expected=>page.evaluate(async({expected,...args})=>{
    const end=performance.now()+5000;
    do{
      const state=await aiespWorkbench.execute('system_observe',args);
      if(state.device.logicVoltageV===expected)return;
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }while(performance.now()<end);
    throw Error('Voltage change did not reach the selected controller');
  },{controllerId:chassis.id,instanceId,expected});
  await waitForVoltage(next);
  const slider=page.getByRole('slider',{name:'设置 VCC',exact:true});
  assert(Number(await slider.inputValue())===next,'Numeric adjustment and slider share actual voltage readback');
  await slider.evaluate((input,value)=>{input.value=String(value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));},before.device.logicVoltageV);
  await waitForVoltage(before.device.logicVoltageV);
  const columns=await page.locator('.ps-runtime').evaluate(el=>new Set([...el.querySelectorAll(':scope > .ps-control:not([hidden])')].map(child=>Math.round(child.getBoundingClientRect().left))).size);
  assert(columns>1,'Wide mechanical panel uses multiple control columns');
  await page.evaluate(()=>aiespWorkbench.openPanel('mechanics').group.api.exitMaximized());
  await page.evaluate(()=>{
    const workbench=aiespWorkbench;
    workbench.setAgentSession({dispose(){},async run(){
      workbench.onAgentEvent({type:'text',requestId:'ui-before',text:'先读取主控。'});
      workbench.onAgentEvent({type:'tool_start',requestId:'ui-controller-list',at:1700000000000,call:{name:'controller_list',arguments:{}}});
      workbench.onAgentEvent({type:'tool_result',requestId:'ui-controller-list',at:1700000001250,result:{ok:true,stage:'executed',value:{controllers:['primary','chassis']}}});
      workbench.onAgentEvent({type:'text',requestId:'ui-after',text:'检查完成，两个主控分别保留。'});
      return {status:'completed',output:'检查完成，两个主控分别保留。'};
    }},'Controlled UI fixture');
    workbench.showAi();
  });
  await page.getByRole('textbox',{name:'向 AI 发送项目任务',exact:true}).fill('检查工具调用在聊天中的顺序');
  await page.getByRole('textbox',{name:'向 AI 发送项目任务',exact:true}).press('Enter');
  await page.waitForFunction(()=>document.querySelector('.v3-ai-progress').dataset.aiStatus==='completed');
  const transcript=await page.locator('.v3-ai-chat').evaluate(el=>[...el.children].filter(node=>node.matches('.v3-message,.v3-inline-tool')).map(node=>({text:node.textContent,tool:node.matches('.v3-inline-tool')})));
  const first=transcript.findIndex(node=>node.text==='先读取主控。');
  const call=transcript.findIndex(node=>node.tool);
  const final=transcript.findIndex(node=>node.text.includes('检查完成，两个主控分别保留。'));
  assert(first>=0&&first<call&&call<final,'Assistant text, inline tool call and final answer follow event order');
  const inline=page.locator('.v3-ai-chat .v3-inline-tool');
  assert(await inline.getAttribute('data-operation-source')==='ai','Inline operation identifies AI origin');
  await inline.locator('summary').click();
  assert((await inline.innerText()).includes('controllers')&&(await inline.innerText()).includes('1.3 s'),'Expanded call shows actual event result and elapsed time');
  await page.getByRole('tab',{name:'日志',exact:true}).click();
  assert(await page.locator('.v3-ai-task-list .v3-task-row').count()===1,'Log records the same call once');
  assert(await page.getByText('记录对话中的 AI 工具调用和本地快捷指令。',{exact:true}).isVisible(),'Log scope is stated truthfully');
  await page.evaluate(()=>{
    aiespWorkbench.setAgentSession({dispose(){},async run(){
      aiespWorkbench.onAgentEvent({type:'tool_start',requestId:'ui-missing-result',call:{name:'controller_list',arguments:{}}});
      throw Error('Controlled interruption before a tool receipt');
    }},'Controlled interrupted fixture');
  });
  await page.getByRole('textbox',{name:'向 AI 发送项目任务',exact:true}).fill('检查调用没有结果时的提示');
  await page.getByRole('textbox',{name:'向 AI 发送项目任务',exact:true}).press('Enter');
  await page.waitForFunction(()=>document.querySelector('.v3-ai-progress').dataset.aiStatus==='failed');
  assert(await page.locator('.v3-ai-chat .v3-inline-tool[data-task-status="unconfirmed"]').count()===1,'An interrupted call is marked unconfirmed rather than left running');
  return {passed:true,checks,settings,mechanics:{controllerId:chassis.id,instanceId,columns,voltageRestored:true},transcript,
    scope:'Real mechanical runtime readback and browser layouts; controlled agent events test UI only.'};
}

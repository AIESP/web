// Fresh storage, zh-CN, no build host. All provider requests are intercepted.
async page=>{
 const ok=(v,msg)=>{if(!v)throw Error(msg)};
 await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
 const w=page.locator('.v3-ai'),heading=w.locator('.v3-sidebar-heading'),provider=heading.locator('.v3-provider-button');
 if(!await w.isVisible())await page.evaluate(()=>aiespWorkbench.showAi());
 await provider.click();
 const model="DeepSeek-V4-Flash-0731.local.chat.xxxxxxxxxxx";
 const endpoint=new URL('/__chat_fixture/v1',page.url()).href;
 const settings=page.locator('.v3-model-connection:has(.v3-direct-choice)');
 if(!await settings.evaluate(e=>e.open))await settings.locator('summary').click();
 await settings.locator('input[type=url]').fill(endpoint);
 await settings.locator('input[type=text]').fill(model);
 await settings.locator('input[type=checkbox]').check();
 await settings.locator('button[type=submit]').click();
 await page.locator('.v3-input-dialog[open] button').first().click();
 await page.evaluate(()=>aiespWorkbench.showAi());
 ok((await provider.getAttribute('title')).includes(model),'lost full model name');
 const dims=await heading.evaluate(e=>{const b=q=>e.querySelector(q).getBoundingClientRect();
 return {a:b('h2').right,b:b('.v3-provider-button').left,c:b('.v3-provider-button').right,d:b('.v3-icon-button').left,x:e.scrollWidth-e.clientWidth};});
 ok(dims.a<=dims.b&&dims.c<=dims.d&&dims.x<2,'Overlap '+JSON.stringify(dims));
 const tools=[];const text='Let me continue searching';
 await page.route(endpoint+'/**',async route=>{
   const body=route.request().postDataJSON();
   tools.push(body.tools?.map(t=>t.function.name)||[]);
   if(tools.length===1)return route.fulfill({json:{choices:[{message:{role:'assistant',tool_calls:[{id:'inspect',function:{name:'firmware_status',arguments:'{"controllerId":"primary"}'}}]},finish_reason:'tool_calls'}]}});
   const items=[text,'<','｜DS','ML｜tool_calls>','<｜DSML｜invoke name="firmware_build">','</｜DSML｜invoke></｜DSML｜tool_calls>'];
   await route.fulfill({contentType:'text/event-stream',body:items.map(content=>'data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\n').join('')+'data: [DONE]\n\n'});
 });
 const editor=w.locator('textarea');
 await editor.fill('检查能不能编译 XIAO 固件，不要改项目');
 await editor.press('Enter');
 await page.waitForFunction(()=>['completed','failed','paused'].includes(document.querySelector('.v3-ai-progress').dataset.aiStatus),null,{timeout:9000});
 const p=w.locator('.v3-ai-progress');
 const out={dims,code:await p.getAttribute('data-error-code'),status:await p.innerText(),tools,body:await w.locator('.v3-ai-chat').innerText()};
 ok(out.code==='MODEL_TOOL_FORMAT'&&!out.body.includes(text)&&!out.body.includes('DSML'),'unexpected result '+JSON.stringify(out));
 ok(tools.length===2&&tools[0].includes('firmware_status')&&!tools.flat().includes('firmware_build'),'offered disconnected compiler');

 await w.locator('[data-ai-tab=tasks]').click();
 const timing=await page.evaluate(()=>aiespWorkbench.getAgentState().timing);
 ok(timing.requests===2&&timing.tools===1&&timing.modelMs>=0&&timing.toolMs>=0,'missing timing for failed reply');
 ok((await w.locator('.v3-agent-timing').innerText()).includes('模型请求 2 次'),'missing timing in log');
 await provider.click();
 ok(await settings.isVisible(),'model settings did not open from Log');
 await page.evaluate(()=>aiespWorkbench.closeSettings());
 return out;
}

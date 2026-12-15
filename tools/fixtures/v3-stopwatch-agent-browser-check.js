// Disposable desktop context, ?workbench=3&lang=zh-CN&example=none.
// All model responses are controlled. Pass {pairingFile,scenario} only for
// an isolated ESP-IDF host on this origin. Never embed pairing tokens.
async (page,{scenario='interrupted',pairingFile}={})=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const sample=scenario==='serial-read';
  const serial=sample||['serial','wrong-output'].includes(scenario);
  const missing=scenario==='missing-output';
  const native=serial||missing||['build','conflict','retry','bad-code'].includes(scenario);
  check(!native||pairingFile,'Provide a test host pairing file');
  await page.evaluate(async()=>{const w=aiespWorkbench;const p=w.getProject();if(p.scene.productId!=='m5stack-stopwatch')await w.execute("controller_replace",{controllerId:"primary",productId:"m5stack-stopwatch"});await w.setSpace('build');w.showResource('models');w.openPanel("models");w.showAi()});
  const side=page.locator('.v3-ai'),entry=side.locator('.v3-provider-button');
  await entry.click();
  const endpoint=new URL('/__stopwatch/v1',page.url()).href;
  const settings=page.locator('.v3-model-connection:has(.v3-direct-choice)');
  if(!await settings.evaluate(e=>e.open))await settings.locator('summary').click();
  await settings.locator('input[type=url]').fill(endpoint);
  await settings.locator('input[type=text]').fill('StopWatch.test');
  await settings.locator('input[type=checkbox]').check();
  await settings.locator('button[type=submit]').click();
  const temporary=async()=>{
    await page.locator('.v3-input-dialog[open] button').first().click();
    await page.evaluate(()=>aiespWorkbench.showAi());
  };
  await temporary();
  async function connect(open=false){
    if(!open)await entry.click();
    const host=page.locator('details.v3-model-connection:has(input[type=file])');
    if(!await host.evaluate(e=>e.open))await host.locator('summary').click();
    await host.locator('input[type=file]').setInputFiles(pairingFile);
    await page.waitForFunction(()=>document.querySelector('details.v3-model-connection input[type=password]')?.value.length>3);
    await host.locator('button[type=submit]').click();
    await temporary();
  }
  const retry=scenario==='retry',initialCompiler=native&&!retry;
  if(initialCompiler)await connect();
  const prompt=side.locator('.v3-ai-composer textarea');
  const claim=scenario==='claim',file='main/main.c',userSource='// retained human source';
  const request=claim?'实现秒表':sample?'实现秒表并编译，启动固件，验证 UART0 输出包含 “REVIEW_STOPWATCH_MS=1”':missing?'实现秒表并编译，启动并验证串口输出':serial?'实现秒表并编译，运行固件验证输出':'实现秒表并编译验证';
  const original=await page.evaluate(()=>aiespWorkbench.getProject().files['main/main.c']);
  const source=scenario==='bad-code'?'void app_main(void) { ! }':"#include <stdio.h>\n#include \"freertos/FreeRTOS.h\"\n#include \"freertos/task.h\"\nvoid app_main(void) {\n    TickType_t t = xTaskGetTickCount();\n    for (;;) {\n        printf(\"REVIEW_STOPWATCH_MS=%lu\\n\", (unsigned long)((xTaskGetTickCount()-t)*portTICK_PERIOD_MS));\n        fflush(stdout);\n        vTaskDelay(pdMS_TO_TICKS(1000));\n    }\n}\n";
  let sequence=0,released,arrived,posts=0;
  const hold=new Promise(resolve=>released=resolve),entered=new Promise(resolve=>arrived=resolve);
  const reply=(name,args)=>({role:'assistant',tool_calls:[{id:'call'+sequence,type:'function',function:{name,arguments:JSON.stringify(args)}}]});
  const board={controllerId:'primary'};
  const buildRequest=r=>r.method()==='POST'&&r.url().endsWith('/v1/builds');
  page.on('request',r=>{if(buildRequest(r))posts++;});
  await page.route(endpoint+'/**',async route=>{
    const i=++sequence;
    if(!native&&!claim&&i===2){arrived();await hold;}
    // Poll the asynchronous API explicitly. A Promise can satisfy a synchronous
    // wait predicate before the guest has printed even its first line.
    if(sample&&i===7)await page.evaluate(async()=>{
      const deadline=performance.now()+45000;
      while(performance.now()<deadline){
        const observed=await aiespWorkbench.execute('run_read',{controllerId:'primary'});
        if(observed.serial.uart0?.includes('REVIEW_STOPWATCH_MS=1'))break;
        await new Promise(resolve=>setTimeout(resolve,100));
      }
    });
    const message=claim?{role:'assistant',content:'编译验证已完成。'}:i===1?reply('project_read_file',{path:file}):i===2?reply('project_write_file',{path:file,content:source}):
      initialCompiler&&i===3?reply('firmware_status',board):initialCompiler&&i===4?reply('firmware_build',board):
      serial&&i===5?reply('firmware_load',{...board,source:'build'}):serial&&i===6?reply('run_start',board):
      sample&&i===7?reply('run_read',board):
      scenario==='wrong-output'&&i===7?reply('run_assert_serial',{...board,port:'uart0',includes:'MISSING_TEXT',timeoutMs:300}):
      serial&&i===(scenario==='wrong-output'?8:7)?reply('run_assert_serial',{...board,port:'uart0',includes:'REVIEW_STOPWATCH_MS=1',timeoutMs:45000}):
      {role:'assistant',content:missing?'串口验证已成功。':'编译验证已完成。'};
    await route.fulfill({json:{choices:[{message,finish_reason:message.tool_calls?'tool_calls':'stop'}]}}).catch(()=>{});
  });
  const editSource=()=>page.evaluate(content=>aiespWorkbench.execute('project_write_file',{path:'main/main.c',content}),userSource);
  const add=()=>page.getByRole('button',{name:'添加部件',exact:true}).click();
  const wait=()=>page.waitForFunction(()=>['completed','unverified','interrupted','failed','cancelled','build_checked'].includes(
    document.querySelector('.v3-ai-progress').dataset.aiStatus)&&!document.querySelector('.v3-ai-composer button[type=submit]').disabled,null,{timeout:150000});
  const draft=scenario==='draft',editor=page.locator('.cm-content').first();
  if(draft){
    await page.evaluate(()=>aiespWorkbench.setSpace('program'));
    await editor.waitFor();
  }
  let started=initialCompiler?page.waitForRequest(buildRequest):null;
  await prompt.fill(request);await prompt.press('Enter');
  if(!native&&!claim){
    try{
      await Promise.race([entered,page.waitForTimeout(8000)]);
      check(sequence===2,'Source read was not followed by a second turn');
      if(draft){
        await editor.click();
        await page.keyboard.press('Control+Home');
        await page.keyboard.insertText(userSource+'\n');
        await page.waitForFunction(()=>aiespWorkbench.sourceSelection.dirty);
      }else if(scenario==='interrupted')await editSource();else await add();
    }finally{released();}
  }
  const card=side.locator('.v3-task-recovery');
  const action=name=>card.getByRole('button',{name,exact:true});
  if(retry){
    await wait();
    await action('仅编译当前源码').click();
    await connect(true);
    started=page.waitForRequest(buildRequest);
    await action('仅编译当前源码').click();
  }
  if(native){
    await started;
    if(scenario==='conflict')await editSource();else await add();
  }
  if(retry)await page.waitForFunction(()=>!document.querySelector('.v3-recovery-actions button:last-child')?.disabled,null,{timeout:150000});
  await wait();
  const {status,src,installed,run,model}=await page.evaluate(async()=>{
    const api=aiespWorkbench;
    return {status:api.getAgentState().status,src:api.getProject().files['main/main.c'],
      installed:await api.execute('firmware_status',{controllerId:'primary'}),
      run:(await api.execute('run_read',{controllerId:'primary'})).status,model:api.getProject().models?.length};
  });
  check(posts===(native?1:0),'Unexpected or duplicate build');
  if(serial){
    check(run==='running'&&installed.buildState==='current'&&model===1,'Running build or model not retained');
    const receipts=await side.locator('.v3-inline-tool[data-tool-name=run_assert_serial] .v3-task-detail:last-child pre').allTextContents();
    if(sample){
      check(receipts.length===0,'Unexpected synthetic assertion');
      const card=side.locator('.v3-inline-tool[data-tool-name=run_read]');
      await card.locator('summary').click();
      check(!await card.locator('.v3-serial-sample').filter({hasText:'EMULATOR'}).count(),'Host diagnostic shown as a guest sample');
      const preview=card.locator('.v3-serial-sample').filter({hasText:'UART0'});
      check(await preview.isVisible()&&(await preview.innerText()).includes('REVIEW_STOPWATCH_MS='),'Missing serial preview');
      const detail=card.locator('.v3-task-detail:last-child');
      const expand=detail.getByRole('button',{name:'查看完整记录'});
      if(await expand.count())await expand.click();
      const reads=await detail.locator('pre').allTextContents();
      check(reads.length===1,'Expected one user-visible serial read');
      const measured=JSON.parse(reads[0]).result;
      check(measured?.controllerId==='primary'&&measured.firmware?.segments?.length===3&&
        measured.serial?.uart0?.includes('REVIEW_STOPWATCH_MS=1'),'Missing actual tool trace');
      check(status==='completed'&&(await side.locator('.v3-ai-progress').innerText()).includes('采样匹配 UART0'),'Observed output unverified');
      const collapse=detail.getByRole('button',{name:'收起记录'});
      const expanded=await collapse.count()===1;
      if(expanded){
        await collapse.click();
        check(await expand.isVisible()&&(await detail.locator('pre').textContent()).length<reads[0].length,'Receipt did not collapse');
      }
      return {status,posts,segments:measured.firmware.segments.length,observed:true,expanded};
    }
    const segments=JSON.parse(receipts.at(-1))?.result?.firmware?.segments;
    check(segments?.length===3&&segments.every(s=>s.sha256&&Number.isInteger(s.offset)),'Missing segment hashes');
    if(scenario==='wrong-output'){
      check(status==='unverified'&&await card.getAttribute('data-reason')==='assertion_failed','Unrelated success cleared failed assertion');
      check(!(await side.locator('.v3-ai-chat').innerText()).includes('编译验证已完成'),'Unchecked reply visible');
    }else check(status==='completed'&&(await side.locator('.v3-ai-progress').innerText()).includes('串口检查通过'),'Matching firmware unverified');
    return {status,posts,segments:segments.length,assertions:receipts.length};
  }
  check(run==='configured','Unexpected guest start');
  if(missing){
    check(status==='unverified'&&installed.buildState==='current','Build alone cannot verify serial output');
    check(await card.getAttribute('data-reason')==='assertion_missing','Missing assertion was not explained');
    check((await card.innerText()).includes('已编译通过')&&await action('仅编译当前源码').count()===0,'Successful build should not have to run again');
    check(!(await side.locator('.v3-ai-chat').innerText()).includes('串口验证已成功'),'Unverified runtime claim visible');
    await action('查看串口').click();
    check(await page.getByRole('tab',{name:/串口与事件/}).first().isVisible(),'Serial review not reachable');
    return {status,posts,run,serial:false};
  }
  const clash=['conflict','interrupted'].includes(scenario);
  if(claim){
    check(status==='unverified'&&sequence===1&&src===original,'Text alone cannot verify firmware');
    check(!(await side.locator('.v3-ai-chat').innerText()).includes('编译验证已完成'),'Unverified claim visible');
    return {status,posts,unchanged:true};
  }
  if(draft){
    check(status==='interrupted'&&src!==source,'Draft did not block the AI write');
    check(await card.getAttribute('data-reason')==='draft','Unsaved edit was not explained');
    await action('查看源码').click();
    check((await editor.innerText()).includes(userSource),'Review lost the draft');
    return {status,posts,draftKept:true};
  }
  check(src===(clash?userSource:source),'Source overwritten');
  check(clash||model===1,'Part lost');
  if(clash||!native||scenario==='bad-code'){
    check(status===(clash?'interrupted':'unverified'),'Unverified result was presented as successful');
    check(installed.buildState!=='current','Stale artifact attached');
    check(!(await side.locator('.v3-ai-chat').innerText()).includes('编译验证已完成'),'Unverified claim still visible');
    const rounds=sequence;
    await prompt.fill('另一个草稿');await action('取回原请求').click();
    check(await prompt.inputValue()==='另一个草稿','Existing composer draft overwritten');
    await prompt.fill('');await action('取回原请求').click();
    check(await prompt.inputValue()===request&&sequence===rounds,'Unexpected resubmission');
    await action('查看源码').click();
    check(await page.evaluate(()=>aiespWorkbench.sourceSelection.path==='main/main.c'),'Source not shown');
    return {status,posts,requestRestored:true};
  }
  check(status===(retry?'build_checked':'completed'),'Missing build result');
  check(installed.buildState==='current'&&installed.sourceFingerprint===installed.builtFingerprint,'Wrong artifact');
  const measured=await page.evaluate(async()=>{
    const api=aiespWorkbench,board={controllerId:'primary'};
    await api.execute('firmware_load',{source:'build',...board});
    await api.execute('run_start',board);
    await api.execute('run_assert_serial',{...board,port:'uart0',includes:'REVIEW_STOPWATCH_MS=1',timeoutMs:45000});
    return [...(await api.execute('run_read',board)).serial.uart0.matchAll(/REVIEW_STOPWATCH_MS=(\d+)/g)].map(match=>Number(match[1]));
  });
  check(measured[0]===0&&measured[1]>=1000,'Elapsed guest time did not advance');
  return {status,posts,guestMs:measured.slice(0,2)};
}

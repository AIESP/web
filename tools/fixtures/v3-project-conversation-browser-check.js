// Fresh disposable zh-CN profile with ?workbench=3&example=none. Controlled
// agent events exercise the UI. The project commands and saved projects are real.
async page=>{
  const ensure=(ok,msg)=>{if(!ok) throw Error(msg)};
  const call=async(name,args={})=>{
    const r=await page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
    return r;
  };
  const menu=async action=>{await page.locator('.v3-project-button').click();await page.locator('[data-project-action="'+action+'"]').click();};
  const ready=async name=>await page.waitForFunction(n=>aiespWorkbench.getProject().name===n&&
    document.querySelector('.v3-project-button').textContent.includes(n)&&
    !document.querySelector('.v3-project-progress, .v3-project-choice, #v3-header[inert]'),name,{timeout:25000});
  const create=async(name,starter='servo-bench')=>{
    await menu('new');
    await page.locator('.v3-starter-dialog [name="starter"][value="'+starter+'"]').check();
    await page.locator('.v3-starter-dialog input[maxlength="240"]').fill(name);
    await page.locator('.v3-starter-dialog .v3-primary').click();await ready(name);
  };
  const save=async()=>ensure(await page.evaluate(async()=>{
    const r=await aiespWorkbench.saveProject({wait:true});return !!r&&r.persistent!==false;
  }),'A durable test store is required');
  const open=async name=>{
    await menu('open');await page.locator('.v3-project-choice[aria-label="'+name+'"]').click();await ready(name);
  };
  ensure(await page.evaluate(async()=>{
    if(new URL(location.href).searchParams.get('example')!=='none')return false;
    const {createProjectStore}=await import('./v3/project-storage.js');
    const store=createProjectStore();
    try{
      const p=aiespWorkbench.getProject(),items=await store.list();
      return p.name==='设备实验台'&&items.length===1&&items[0].projectId===p.projectId;
    }finally{store.close();}
  }),'Use a fresh test profile');
  await call('project_rename',{name:'AI模型测试'});
  await page.evaluate(()=>{
    const w=aiespWorkbench;let lastScope,previous;
    w.showAi();w.setAgentSession({state:{status:'completed',output:'previous page output'},dispose(){},async cancel(){},async run(value,{eventScope}){
      const p=w.getProject(),context={projectId:p.projectId,epoch:p.epoch,revision:p.revision};
      const requestId='same-request';
      const call={name:'model_save',arguments:{id:value,name:value,parts:[{id:'base',shape:'box',sizeM:[.016,.006,.003]}]}};
      w.onAgentEvent({type:'tool_start',requestId,call,context,eventScope});
      if(previous){
        // Same ID, late text and a late successful receipt from the other project.
        w.onAgentEvent({type:'text',requestId,eventScope:lastScope,text:'unsafe-late-message'});
        w.onAgentEvent({type:'tool_result',requestId,result:{ok:true,context:previous,value:{id:'unsafe-late-result'}}});
        w.onAgentEvent({type:'tool_start',requestId:'old',context:previous,call:{name:'foreign',arguments:{}}});
        w.onAgentEvent({type:'tool_result',requestId,result:{ok:true,context,value:{id:'unsafe-late-unscoped'}}});
      }
      previous=context;lastScope=eventScope;
      const result={ok:true,name:call.name,value:await w.execute(call.name,call.arguments),stage:"executed",context};
      w.onAgentEvent({type:'tool_result',requestId,result,eventScope});
      w.onAgentEvent({type:'tool_result',requestId,eventScope,result:{ok:true,context,value:{id:'unsafe-duplicate'}}});
      return {status:'completed',output:'ok'};
    }},'fixture');
  });
  const prompt=page.locator('.v3-ai-composer textarea'),send=async id=>{
    await prompt.fill(id);await prompt.press('Enter');
    await page.waitForFunction(()=>!document.querySelector('.v3-ai-composer button[type="submit"]').disabled);
  };
  const tab=async id=>page.locator('[data-ai-tab="'+id+'"]').click();
  const first=await page.evaluate(()=>aiespWorkbench.getProject().projectId);
  await send('test-block');
  await call('project_write_file',{path:'main/watch.h',content:'#define WATCH_BUILD 17\n',expectedContent:null});
  ensure(await page.locator('.v3-change-entry').count()===1,'Source change missing');
  await page.evaluate(()=>{window.fixtureOldChange=document.querySelector('.v3-change-entry');});
  await tab('tasks');await save();await prompt.fill('first draft');
  const previousEpoch=await page.evaluate(()=>aiespWorkbench.getProject().epoch);
  await open('AI模型测试');
  await page.evaluate(()=>aiespWorkbench.showAi());await tab('tasks');
  ensure(await page.evaluate(epoch=>aiespWorkbench.getAgentState().status==='idle'&&
      aiespWorkbench.getProject().epoch===epoch&&!document.querySelector('.v3-change-entry')&&
      document.querySelectorAll('.v3-chat-boundary').length===1,previousEpoch),
    'Same-ID reopen must retire old actions without resetting the guest');
  ensure(await prompt.inputValue()==='first draft'&&await page.locator('.v3-ai-task-list .v3-task-row').count()===1,
    'Opening the same project should retain its own draft and calls');
  await create('舵机与车轮体验');
  await page.evaluate(()=>aiespWorkbench.showAi());await tab('tasks');
  const transcript=()=>page.locator('.v3-ai-body').textContent();
  const rows=page.locator('.v3-ai-task-list .v3-task-row');
  ensure((await transcript()).includes('舵机与车轮体验'),'Current project missing');
  ensure(!/test-block|watch\.h|unsafe/.test(await transcript())&&await rows.count()===0,'Foreign history in new project');
  ensure(await prompt.inputValue()===''&&await page.evaluate(()=>aiespWorkbench.getAgentState().status==='idle'),'Old input or agent state');
  ensure(await page.evaluate(()=>{
    const w=aiespWorkbench;
    window.fixtureOldChange.click();
    w.onAgentEvent({type:'tool_result',requestId:'same-request',result:{ok:true,value:{id:'unsafe-idle-result'}}});
    return !w.sourceSelection.path&&!w.getProject().models?.some(m=>m.id==='test-block');
  }),'Inactive change opened an unrelated editor or changed project');
  await send('bench-block');
  await tab('tasks');
  ensure(await rows.count()===1&&!(await transcript()).includes('unsafe')&&
    (await transcript()).includes('bench-block')&&!(await transcript()).includes('test-block'),'Late or duplicate receipt attached');
  const second=await page.evaluate(()=>aiespWorkbench.getProject().projectId);
  ensure(second!==first&&await rows.first().getAttribute('data-project-id')===second,'Incorrect owner');
  await prompt.fill('bench draft');
  await save();await open('AI模型测试');await page.evaluate(()=>aiespWorkbench.showAi());await tab('tasks');
  ensure(await prompt.inputValue()==='first draft'&&await rows.count()===1&&
    (await transcript()).includes('test-block')&&!/unsafe|bench-block/.test(await transcript()),'Original project history not isolated');
  ensure(await rows.first().getAttribute('data-project-id')===first,'Wrong original owner');
  ensure(await page.evaluate(()=>document.querySelectorAll('.v3-chat-boundary').length===1),'Stale history not distinguished');
  await call('project_rename',{name:'舵机与车轮体验'});
  ensure(await rows.first().getAttribute('data-project-id')===first&&(await transcript()).includes('test-block'),'Rename discarded conversation');
  await call('project_rename',{name:'模型复核'});
  await save();await open('舵机与车轮体验');
  await page.evaluate(()=>aiespWorkbench.showAi());await tab('tasks');
  ensure(await prompt.inputValue()==='bench draft'&&await rows.count()===1&&
    (await transcript()).includes('bench-block')&&!/unsafe|test-block/.test(await transcript()),'New draft lost or history leaked');
  ensure(await page.evaluate(()=>Array.from(document.querySelectorAll('.v3-ai-body,.v3-ai-task-list')).every(el=>el.scrollWidth<=el.clientWidth+2)),'Log overflow');
  return {passed:true,projects:2,logs:2,drafts:2,sameIdReopened:true,lateAndDuplicateIgnored:true};
}

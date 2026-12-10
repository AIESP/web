// Playwright CLI run-code fixture. The caller opens its task-owned V3 page first.
// All model endpoints are intercepted; no LAN/cloud model or native build is used.
async (page) => {
  const ensure=(condition,message)=>{if(!condition)throw new Error(message);};
  await page.setViewportSize({width:1440,height:900});
  await page.waitForFunction(()=>window.aiespWorkbench?.version==='3.0');
  page.setDefaultTimeout(15000);
  const endpoint=new URL('/__aiesp_checkpoint_fixture/v1',page.url()).href;
  const pattern=/\/(?:chat\/completions|messages|responses)\/?(?:\?.*)?$/;
  const path='tests/checkpoint-ui-once.txt',content='checkpoint-ui-once';
  const held=new Map(),bodies=[];let requests=0,unexpectedModelRequests=0;
  const errors=[];const onError=error=>errors.push(String(error.message||error));page.on('pageerror',onError);
  const response=message=>JSON.stringify({choices:[{message,finish_reason:message.tool_calls?.length?'tool_calls':'stop'}],usage:{prompt_tokens:100,completion_tokens:30}});
  const tool=(id,name,args)=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
  const handler=async route=>{
    if(route.request().url()!==endpoint+'/chat/completions'){unexpectedModelRequests++;await route.abort('blockedbyclient');return;}
    const number=++requests;const body=route.request().postDataJSON();bodies.push(body);
    if(number===1||number===3){
      await new Promise(resolve=>held.set(number,resolve));
      try{await route.abort('aborted');}catch{}
      return;
    }
    if(number===2){await route.fulfill({status:200,contentType:'application/json',body:response({role:'assistant',content:'',tool_calls:[tool('write-ui-once','project_write_file',{path,content,expectedContent:null})]})});return;}
    if(number===4){await route.fulfill({status:200,contentType:'application/json',body:response({role:'assistant',content:'',tool_calls:[tool('read-ui-once','project_read_file',{path})]})});return;}
    if(number===5){await route.fulfill({status:200,contentType:'application/json',body:response({role:'assistant',content:'Controlled UI checkpoint test finished after the actual source read.'})});return;}
    await route.abort('blockedbyclient');
  };
  await page.route(pattern,handler);
  const waitFor=async condition=>{const end=Date.now()+15000;while(!condition()){if(Date.now()>end)throw new Error('Controlled model request did not arrive.');await new Promise(resolve=>setTimeout(resolve,20));}};
  async function connect(){
    const dialog=page.locator('.v3-settings-dialog');
    if(!await dialog.isVisible()){
      if(!await page.locator('.v3-provider-button').isVisible())await page.getByRole('button',{name:'打开 AI 智能体',exact:true}).click();
      await page.locator('.v3-provider-button').click();
    }
    await page.getByRole('tab',{name:'模型服务',exact:true}).click();
    const direct=page.locator('.v3-model-connection').filter({has:page.locator('summary').filter({hasText:'浏览器直连'})});
    if(await direct.getAttribute('open')===null)await direct.locator('summary').click();
    await page.getByLabel('服务地址',{exact:true}).fill(endpoint);
    await page.getByLabel('模型名称',{exact:true}).fill('controlled-ui-fixture');
    await page.getByLabel('API Key',{exact:true}).fill('controlled-ui-dummy-key');
    await page.getByRole('checkbox',{name:'允许浏览器直连此模型服务',exact:true}).check();
    await page.getByRole('button',{name:'连接项目工具',exact:true}).click();
    await page.getByRole('button',{name:'仅本次使用',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.v3-provider-button')?.textContent.includes('controlled-ui-fixture'));
  }
  const project=()=>page.evaluate(()=>window.aiespWorkbench.getProject());
  const runtime=()=>page.evaluate(async()=>{const state=await window.espTester.observe();return {status:state.status,cycles:state.stats?.cycles??null};});
  const pauseMeta=()=>page.evaluate(async()=>{
    const {createTaskCheckpointStore}=await import(new URL('./v3/agent/task-checkpoints.js',location.href));
    const getContext=()=>{const value=window.aiespWorkbench.getProject();return {projectId:value.projectId,revision:value.revision,epoch:value.epoch};};
    const store=createTaskCheckpointStore({getContext});try{return await store.peek();}finally{store.close();}
  });
  let result;
  try{
    await connect();const before=await project(),runBefore=await runtime();ensure(!(path in before.files),'Use a fresh task-owned browser profile.');
    await page.getByRole('textbox',{name:'向 AI 发送项目任务',exact:true}).fill('受控暂停续接测试：写入 tests/checkpoint-ui-once.txt 并读回。不要编译或启动设备。');
    await page.getByRole('button',{name:'发送',exact:true}).click();await waitFor(()=>requests===1);
    await page.getByRole('button',{name:'暂停任务',exact:true}).click();
    await page.getByRole('button',{name:'继续任务',exact:true}).waitFor({state:'visible'});
    const first=await pauseMeta();ensure(first?.resumable,'The model-stage pause was not durably resumable.');
    held.get(1)?.();
    await page.reload();await page.waitForFunction(()=>window.aiespWorkbench?.version==='3.0');await connect();
    await page.getByRole('button',{name:'继续任务',exact:true}).click();await waitFor(()=>requests===3);
    const afterWrite=await project();ensure(afterWrite.files[path]===content,'The real project write did not apply.');
    await page.getByRole('button',{name:'暂停任务',exact:true}).click();
    await page.getByRole('button',{name:'继续任务',exact:true}).waitFor({state:'visible'});
    const second=await pauseMeta();ensure(second?.resumable&&second.taskId===first.taskId,'The settled write pause lost the original task identity.');
    held.get(3)?.();
    await page.reload();await page.waitForFunction(()=>window.aiespWorkbench?.version==='3.0');
    const restored=await project();
    ensure(restored.files[path]===content&&restored.revision===afterWrite.revision,'The paused checkpoint was stored before its source revision became durable.');
    await connect();await page.getByRole('button',{name:'继续任务',exact:true}).click();
    await page.locator('.v3-ai-progress[data-ai-status="completed"]').waitFor({state:'visible'});
    await page.getByRole('button',{name:'发送',exact:true}).waitFor({state:'visible'});
    const after=await project(),runAfter=await runtime();
    const receipts=bodies.at(-1).messages.filter(message=>message.role==='tool').map(message=>JSON.parse(message.content));
    ensure(requests===5&&unexpectedModelRequests===0,'Unexpected model request count.');
    ensure(receipts.filter(receipt=>receipt.name==='project_write_file'&&receipt.ok&&receipt.stage==='applied').length===1,'The accepted write was duplicated or absent.');
    ensure(receipts.filter(receipt=>receipt.name==='project_read_file'&&receipt.ok&&receipt.stage==='executed'&&JSON.stringify(receipt.value).includes(content)).length===1,'The actual source read was absent.');
    ensure(after.files[path]===content&&after.revision===before.revision+1&&after.epoch===before.epoch,'Project state changed more than once.');
    ensure(JSON.stringify(runBefore)===JSON.stringify(runAfter),'Agent controls changed the guest runtime state.');
    ensure(await pauseMeta()===null,'The completed task retained a replayable pause point.');
    result={passed:true,modelRequests:requests,controlledModel:true,lanModelRequests:0,modelStagePause:true,settledWritePause:true,documentReloads:2,restoredTaskIdentity:true,acceptedWrites:1,acceptedReads:1,projectRevisionDelta:after.revision-before.revision,guestRuntimeUnchanged:true,pausePointConsumed:true,unexpectedPageErrors:errors.length};
    ensure(errors.length===0,'Unexpected browser page error.');
  }finally{
    for(const release of held.values())release();
    await page.unroute(pattern,handler);page.off('pageerror',onError);
  }
  console.log(JSON.stringify(result));
}

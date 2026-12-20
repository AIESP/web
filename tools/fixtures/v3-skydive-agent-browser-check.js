// Isolated zh-CN workbench, example=none, no credentials or real provider.
// Browser, workbench, registry, model storage and WASM session are real.
async (page,{deepseek=false}={})=>{
  const check=(ok,why)=>{if(!ok)throw Error(why);};
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  check(new URL(page.url()).searchParams.get('example')==='none','Use a disposable project only');
  await page.evaluate(async()=>{
    const w=aiespWorkbench;
    if(w.getProject().scene.productId!=='m5stack-stopwatch')await w.execute('controller_replace',{controllerId:'primary',productId:'m5stack-stopwatch'});
    await w.execute('project_rename',{name:'AI模型测试'});
  });
  const endpoint=new URL('/__skydive/v1',page.url()).href;
  await page.evaluate(()=>aiespWorkbench.openSettings('model'));
  const settings=page.locator('.v3-model-connection:has(.v3-direct-choice)');
  if(!await settings.evaluate(e=>e.open))await settings.locator('summary').click();
  await settings.locator('input[type=url]').fill(endpoint+'/chat/completions/');
  const override=deepseek?'thinking':'reasoning_effort';
  const other=deepseek?'reasoning_effort':'thinking';
  await settings.locator('input[type=text]').fill(deepseek?'DeepSeek-fixture':'skydive-test');
  await settings.locator('input[type=checkbox]').check();
  await settings.locator('button[type=submit]').click();
  await page.locator('.v3-input-dialog[open] button').first().click();
  await page.evaluate(()=>aiespWorkbench.showAi());
  const side=page.locator('.v3-ai'),input=side.locator('.v3-ai-composer textarea');
  const steps=[],history=[];
  let request=0;
  const call=(name,args={})=>({id:'step'+(++request),type:'function',function:{name,arguments:JSON.stringify(args)}});

  const marker='SYNTHETIC_PRIVATE_DETAIL';
  const loggedFields=['max_tokens','max_completion_tokens','reasoning_effort','thinking','stream_options','tools'];
  await page.route(endpoint+'/**',async route=>{
    const step=steps.shift(),body=route.request().postDataJSON(),last=body.messages.at(-1);
    const next=last.role==='tool'?JSON.parse(last.content).nextPartCheck:null;
    history.push({fields:loggedFields.filter(field=>Object.hasOwn(body,field)),stream:body.stream,
      disabled:deepseek?body.thinking?.type==='disabled':body.reasoning_effort==='none',
      correctURL:route.request().url()===endpoint+'/chat/completions',next});
    if(step?.http)return route.fulfill({status:step.http,json:{error:{param:step.param,message:marker}}});
    const message=typeof step==='string'?{role:'assistant',content:step}:{role:'assistant',tool_calls:step};
    await route.fulfill({json:{choices:[{message,finish_reason:message.tool_calls?'tool_calls':'stop'}]}});
  });
  const progress=side.locator('.v3-ai-progress'),chat=side.locator('.v3-ai-chat');
  const controls=page.locator('.v3-compatibility select');
  const close=()=>page.evaluate(()=>{aiespWorkbench.closeSettings();aiespWorkbench.showAi();});
  async function run(prompt,sequence,status){
    steps.push(...sequence);history.length=0;
    await page.evaluate(()=>aiespWorkbench.showAi());
    await input.fill(prompt);
    await Promise.all([page.waitForResponse(r=>r.url().startsWith(endpoint)),input.press('Enter')]);
    await page.waitForFunction(()=>!document.querySelector('.v3-ai-composer button[type=submit]').disabled,null,{timeout:12000});
    check(await page.evaluate(()=>aiespWorkbench.getAgentState().status)===status,'Unexpected task status: '+status);
    check(!steps.length&&sequence.length===history.length&&history.every(h=>h.correctURL),'Unexpected retry or endpoint');
    check(!await page.evaluate(tag=>document.body.textContent.includes(tag)||JSON.stringify(aiespWorkbench.getAgentState()).includes(tag),marker),'Unsafe gateway detail');
    return history[0];
  }
  const productId=await page.evaluate(()=>aiespWorkbench.getProject().scene.productId);
  check(productId==='m5stack-stopwatch','Wrong isolated project target');
  const part={id:'plate',shape:'box',sizeM:[.012,.012,.012],color:'#0000ff'};
  const prompt='新建一个立方体模型，先红后蓝并读回';
  const saved=id=>page.evaluate(id=>aiespWorkbench.getProject().models.find(m=>m.id===id),id);
  const save=(id,color,link={})=>call('model_save',{id,name:'测试支架',parts:[{...part,color}],...link});
  const bad='我已经先红后蓝并读回了。';
  await run(prompt,[[save('single','#0000ff')],bad],'unverified');
  const card=chat.locator('.v3-task-recovery[data-reason=parts_unconfirmed]').last();
  check((await card.innerText()).includes('#FF0000')&&!(await chat.innerText()).includes(bad),'Collapsed history claimed success');
  check((await saved('single')).parts[0].color==='#0000ff'&&!((await saved('single')).productId),'Changed unbound model');
  check((await chat.innerText()).includes('未绑定产品'),'No independent model evidence');
  await card.getByRole('button',{name:'查看模型'}).click();
  check(await page.evaluate(()=>aiespWorkbench.stage)==='models','Review link did not show the model');
  await page.evaluate(()=>aiespWorkbench.showAi());
  const update=modelId=>call('model_part_set',{modelId,part});
  const read=modelId=>call('model_part_read',{modelId,partId:part.id});
  await run(prompt+'，绑定当前产品',[[save('ordered','#FF0000',{productId})],[update('ordered')],[read('ordered')],'已读回，已绑定产品。'],'completed');
  const verified=await saved('ordered');
  check(verified.productId===productId&&verified.parts[0].color==='#0000ff','Model or binding mismatch');
  check(history[1].next?.save==='#0000ff'&&history[2].next?.read==='model_part_read'&&!history[3].next,'Missing per-step advice');
  check((await progress.innerText()).includes('已读回部件'),'No host read-back evidence');
  check((await chat.innerText()).includes('绑定产品 '+productId),'No product evidence');
  await run(prompt,[[save('ordered','#ffff00')],bad],'unverified');
  check(JSON.stringify(verified)===JSON.stringify(await saved('ordered')),'Duplicate model replaced an earlier edit');
  await run(prompt,[[save('no-read','#ff0000')],[update('no-read')],bad],'unverified');
  check((await card.innerText()).includes('未读回'),'Missing read-back not flagged');
  await run(prompt,[[save('false-link','#ff0000',{productId})],[update('false-link')],[read('false-link')],'部件未绑定产品。'],'unverified');
  check((await card.innerText()).includes('不符'),'Contradictory product link not flagged');

  // Keep the single direct-blue failure distinct from a successful scoped
  // recolour. The two tool calls share a model turn. Coordinates and sizes
  // are synthetic and are checked again through the editor's mm fields.
  const modelId='bracket',posts=[1,2,3,4].map(n=>({
    id:'post-'+n,shape:'cylinder',sizeM:[.01,.03,.01],
    positionM:[n%2?-.02:.02,.015,n<3?-.02:.02],color:'#ff0000',
  }));
  const bracket='创建一个托架，先把四根立柱都设为 #ff0000，再只把 post-1、post-2 改为 #0000ff，最后读回整个托架';
  const expected=posts.map((p,i)=>({...p,color:i<2?'#0000ff':'#ff0000'}));
  const paint=expected.slice(0,2).map(p=>call('model_part_set',{modelId,part:{id:p.id,shape:p.shape,sizeM:p.sizeM,color:p.color}}));
  await run(bracket,[[call('model_save',{id:modelId,name:'四柱托架',parts:posts})],paint,[call('model_part_read',{modelId})],
    '已将 post-1、post-2 改为蓝色，另外两根保持红色。已读回。'],'completed');
  check(history[1].next?.partId==='post-1'&&history[2].next?.read==='model_part_read'&&!history[3].next,'Suggested repaint of an unrequested part');
  check((await progress.innerText()).includes('已读回部件'),'Bracket read-back not verified');
  for(const area of [chat,side.locator('.v3-ai-task-list')]){
    const result=area.locator('[data-tool-name="model_part_read"]').last();
    const colors=await result.locator('.v3-part-colors').allTextContents();
    check(colors.length===2&&colors[0].includes('#0000FF · post-1、post-2')&&colors[1].includes('#FF0000 · post-3、post-4'),'Missing per-part color evidence');
  }
  const actual=(await saved(modelId)).parts;
  check(actual.length===4&&actual.every((p,i)=>p.id===expected[i].id&&p.color===expected[i].color&&
    String(p.sizeM)===String(expected[i].sizeM)&&String(p.positionM)===String(expected[i].positionM)),'Changed pose, dimensions or other posts');
  if(await page.evaluate(()=>innerWidth>1100)){
    await page.evaluate(()=>{aiespWorkbench.showResource('models');aiespWorkbench.openPanel('models');});
    const panel=page.locator('.v3-mesh-panel');
    const vector=async label=>(await panel.getByRole('group',{name:label,exact:true}).getByRole('spinbutton').evaluateAll(a=>a.map(e=>Number(e.value))));
    for(const post of expected){
      await page.evaluate(({modelId,partId})=>aiespWorkbench.execute('model_select',{kind:'parametric',modelId,partId}),{modelId,partId:post.id});
      await panel.locator('.v3-mesh-primitive').waitFor({state:'visible'});
      check(await panel.locator('.v3-mesh-primitive input[type=color]').inputValue()===post.color,'Editor color mismatch '+post.id);
      check(String(await vector('尺寸 · mm'))===String(post.sizeM.map(n=>n*1000)),'Editor dimensions mismatch '+post.id);
      check(String(await vector('相对位置 · mm'))===String(post.positionM.map(n=>n*1000)),'Editor position mismatch '+post.id);
    }
  }

  const firmware='为秒表编写固件';
  const reject=param=>run(firmware,[{http:400,param}],'failed');
  const thinking=async choice=>{
    await page.evaluate(()=>aiespWorkbench.openSettings('model'));
    await page.locator('.v3-thinking-choice button').nth(choice).click();
    await close();
  };
  for(const mode of [1,0]){
    await thinking(mode);
    const attempt=await reject('max_tokens');
    check(attempt.fields.includes(override)===!!mode&&attempt.disabled===!!mode&&!attempt.fields.includes(other),'Unexpected thinking override');
    check((await progress.innerText()).includes('max_tokens')&&!(await progress.innerText()).includes('思考'),'Misattributed 400');
    const notice=chat.locator('.v3-request-fields').last();
    await notice.locator('summary').click();
    const fields=await notice.locator('code').innerText();
    check(fields.includes(override)===!!mode&&!fields.includes(other)&&fields.includes('max_tokens'),'Displayed fields differ from request');
  }
  check(await chat.locator('.v3-request-fields').count()===2,'Did not retain one diagnostic per failed task');
  await progress.locator('button').click();
  check(await controls.first().evaluate(e=>e===document.activeElement),'Wrong settings target');
  await controls.first().selectOption('max_completion_tokens');
  await close();
  const stream=await reject('stream_options');
  check(!stream.fields.includes('max_tokens')&&stream.fields.includes('max_completion_tokens'),'Token parameter not applied');
  await progress.locator('button').click();
  check(await controls.last().evaluate(e=>e===document.activeElement),'Wrong streaming settings target');
  await controls.last().selectOption('plain');
  await close();
  const plain=await run('查看项目',['OK'],'completed');
  check(plain.fields.includes('tools')&&plain.stream&&!plain.fields.includes('stream_options'),'Plain streaming dropped tools or sent usage');
  await page.evaluate(()=>aiespWorkbench.openSettings('model'));
  await controls.last().selectOption('off');await close();
  const off=await run('查看项目',['OK'],'completed');
  check(!off.stream&&off.fields.includes('max_completion_tokens')&&off.fields.includes('tools'),'Non-streaming lost tools or output cap');
  await reject(marker);
  const last=chat.locator('.v3-request-fields').last();
  await last.locator('summary').click();
  check((await last.innerText()).includes('非流式'),'Rejected mode did not match the last request');
  check((await progress.innerText()).includes('安全显示')&&!(await progress.innerText()).includes('思考'),'Unknown error not handled');
  check(JSON.stringify(verified)===JSON.stringify(await saved('ordered')),'Provider failure changed the model');
  return {passed:true,productId,override,protected:verified.parts[0].color,streamModes:['usage','plain','off']};
}

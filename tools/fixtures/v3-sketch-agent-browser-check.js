// Isolated zh-CN context with example=none, mock provider only. This
// exercise uses the real chat, WASM core and tool handlers, never a key.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  check(new URL(page.url()).searchParams.get('example')==='none','Use a disposable project only');
  await page.evaluate(async()=>{
    const w=aiespWorkbench;
    if(w.getProject().models?.length)throw Error('Expected an empty temporary project');
    if(w.getProject().scene.productId!=='m5stack-k132')
      await w.execute('controller_replace',{controllerId:'primary',productId:'m5stack-k132'});
  });
  const endpoint=new URL('/__sketch_fixture/v1',page.url()).href;
  await page.evaluate(()=>aiespWorkbench.openSettings('model'));
  const settings=page.locator('.v3-model-connection:has(.v3-direct-choice)');
  if(!await settings.evaluate(e=>e.open))await settings.locator('summary').click();
  await settings.locator('input[type=url]').fill(endpoint);
  await settings.locator('input[type=text]').fill('sketch-fixture');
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
  const modelId='shell',partId='part-1',where={modelId,partId};
  const job='用草图拉伸新建独立的矩形带底盒，按当前设备尺寸，单侧间隙 0.5 mm，壁厚 2 mm，底厚 1.6 mm，四个对称孔，孔径 3.2 mm。保存后读回。';
  const sketch={modelId,action:'create',name:'设备外壳',mode:'tray',outline:'rectangle',widthMm:84,heightMm:54,depthMm:19.7,clearanceMm:.5,wallMm:2,floorMm:1.6,cornerMm:4,
    holes:[{diameterMm:3.2,xMm:32,yMm:14,mirrorX:true,mirrorY:true}]};
  const {widthMm,heightMm,depthMm,...fromCatalog}=sketch;
  fromCatalog.fromControllerId='primary';
  const read=()=>call('model_part_read',where);
  const edit=wallMm=>call('model_extrude',{...where,action:'edit',wallMm});
  const report='已保存并读回，四个孔，壁厚 2 mm。';
  const full=await run(job,[[call('model_context')],[call('model_extrude',fromCatalog)],[read()],report],'completed');
  check(full.offered.includes('model_extrude')&&!full.offered.includes('model_save'),'Unclear creation route');
  check((await chat.innerText()).includes('内腔 85 × 55 × 19.7 mm'),'Missing exact dimensions in chat');
  const patch='把草图拉伸件 shell 的壁厚改为 3 mm，保存后读回。';
  const updated=await run(patch,[[read()],[edit(3)],[read()],'壁厚已改为 3 mm，已读回。'],'completed');
  check(updated.offered.includes('model_extrude'),'Missing sketch editing tools');
  const mismatch=await run(patch.replace('3 mm','4 mm'),[[read()],[edit(2.5)],[read()],'已读回，壁厚为 4 mm。'],'unverified');
  check((await chat.innerText()).includes('保存值为 2.5 mm'),'No actual wall value');
  const noRead=await run(patch,[[read()],[edit(3)],'已修改并读回。'],'unverified');
  const missingCut=await run(job,[[call('model_context')],[call('model_extrude',{...sketch,modelId:'two',holes:[{...sketch.holes[0],mirrorY:false}]})],
    [call('model_part_read',{modelId:'two',partId})],report],'unverified');
  const wrongDevice=await run(job,[[call('model_context')],[call('model_extrude',{...sketch,modelId:'wrong-device',widthMm:85})],
    [call('model_part_read',{modelId:'wrong-device',partId})],report],'unverified');
  const inaccurate=await run('把草图拉伸件 shell 的水平孔距改为 60 mm，垂直孔距 28 mm，保存后读回。',
    [[read()],[call('model_extrude',{...where,action:'edit',holeChange:{op:'edit',group:1,xMm:31}})],[read()],'水平孔距是 60 mm。'],'unverified');
  const only=await run('只读，查看安装板的尺寸。',[[read()],'已读取。'],'completed');
  check(!only.offered.includes('model_extrude')&&!only.offered.includes('model_part_stl'),'Read-only must not write or download');
  const cut=holeChange=>call('model_extrude',{...where,action:'edit',holeChange});
  const add=await run('给安装板 shell 再加一个孔，孔径 6 mm，保存后读回。',
    [[read()],[cut({op:'add',diameterMm:6,xMm:0,yMm:0})],[read()],'新增一个直径 6 mm 的孔。'],'completed');
  const editSecond=await run('把草图拉伸件 shell 第 2 组孔的孔径改成 7 mm，保存后读回。',
    [[read()],[cut({op:'edit',group:2,diameterMm:7})],[read()],'第二组孔径已改为 7 mm。'],'completed');
  const suppress=await run('停用草图拉伸件 shell 第 2 组孔，保存后读回。',
    [[read()],[cut({op:'edit',group:2,suppressed:true})],[read()],'第二组孔已停用。'],'completed');
  check([add,editSecond,suppress].every(r=>r.offered.includes('model_extrude')),'Missing group editing tools');
  const asked=await run('请问这个草图拉伸件怎么导出 STL？只讲步骤。',['在模型中选择已保存的部件。'],'completed');
  check(!asked.offered.includes('model_part_stl'),'Download offered for a help question');
  const previous=await page.evaluate(()=>aiespWorkbench.getContext?.().revision??aiespWorkbench.getProject().revision);
  const downloadPrompt='把已保存的草图拉伸件 shell 里 part-1 导出为 STL 并下载。';
  const noExport=await run(downloadPrompt,[[read()],'已请求下载单件 STL，单位为 mm。'],'unverified');
  check((await chat.innerText()).includes('没有核对到读回后发起的单件 STL 下载'),'Missing download guidance');
  const [file,exported]=await Promise.all([page.waitForEvent('download',{timeout:6000}),run(downloadPrompt,
    [[read()],[call('model_part_stl',where)],'已请求下载单件 STL，单位为 mm。'],'completed')]);
  const filename=file.suggestedFilename();
  check(exported.offered.includes('model_part_stl')&&filename.endsWith('-mm.stl')&&!await file.failure(),'Missing STL download');
  const after=await page.evaluate(()=>aiespWorkbench.getContext?.().revision??aiespWorkbench.getProject().revision);
  check(Number.isInteger(previous)&&previous===after,'Downloading a saved part should not change the project');
  check(!exported.offered.includes('model_save')&&!exported.offered.includes('model_extrude'),'Export only needs a read and a download');
  check((await side.innerText()).includes('已请求下载 '+filename),'No browser request receipt');
  const final=await page.evaluate(()=>aiespWorkbench.getProject().models);
  const saved=final.find(m=>m.id===modelId).parts[0];
  check(final.length===3&&saved.profile.wallMm===3&&saved.sizeM[0]===.091&&!final[0].productId,'Wrong final sketch');
  check(saved.profile.holes[0].mirrorY&&!final[1].parts[0].profile.holes[0].mirrorY,'Unexpected automatic repair');
  const [first,second]=saved.profile.holes;
  check(first.xMm===31&&first.diameterMm===3.2&&first.mirrorX&&second.diameterMm===7&&second.suppressed,'Wrong group edited');
  return {productId,full,updated,mismatch,noRead,missingCut,wrongDevice,inaccurate,only,add,editSecond,suppress,asked,noExport,exported,filename};
}

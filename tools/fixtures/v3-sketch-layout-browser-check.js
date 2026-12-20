// Playwright function. Use a new, empty context with example=none.
// Chinese desktop exercises XZ, Chinese mobile exercises the resource drawer,
// and English (any width) exercises an independent open frame.
async page=>{
  const check=(ok,hint)=>{if(!ok)throw Error(hint);};
  const close=(a,b)=>a.length===b.length&&a.every((n,i)=>Math.abs(n-b[i])<1e-6);
  const url=new URL(page.url()),en=url.searchParams.get('lang')?.startsWith('en');
  check(url.searchParams.get('example')==='none','Only in an empty disposable project');
  const narrow=page.viewportSize().width<705;
  await page.evaluate(async()=>{
    const w=aiespWorkbench;
    if(w.getProject().models?.length)throw Error('Expected an empty project');
    await w.execute('controller_replace',{controllerId:'primary',productId:'m5stack-k010-v11'});
    await w.setSpace('build');w.openPanel('models');w.showResource('models');
  });
  await page.waitForFunction(()=>aiespWorkbench.projectModels.getPresentation().status==='ready'&&!!aiespWorkbench.observerCamera.get());
  const panel=page.locator('.v3-mesh-panel'),modal=page.locator('dialog.v3-sketch');
  const wait=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const btn=(name,root=modal)=>root.getByRole('button',{name,exact:true});
  const key=k=>modal.locator('[data-value="'+k+'"]');
  const set=async(k,v)=>{await key(k).fill(String(v));await key(k).blur();};
  const fit=async()=>{
    await wait();
    const overflow=await modal.evaluate(d=>[d,...d.querySelectorAll('.cad-toolbar,.cad-stage,.cad-trail,.cad-controls,.cad-metrics,.cad-foot,.cad-head,.cad-body,.cad-groups')]
      .filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className));
    check(!overflow.length,'overflow '+overflow.join(','));
    check(await modal.locator('.cad-surface-area').evaluate(n=>n.clientHeight>60),'preview collapsed');
  };
  const step=async i=>{await modal.locator('button[data-step="'+i+'"]').click();await fit();};
  const create=async()=>{
    await btn(en?'Create part':'创建部件').click();
    await modal.waitFor({state:'detached'});await wait();
    return page.evaluate(()=>aiespWorkbench.getProject().models[0]);
  };
  await panel.locator('.v3-sketch-add').click();
  await fit();
  if(en){
    await btn('Capsule').click();await step(1);await step(2);await btn('Open frame').click();
    await btn('Section').click();await fit();await step(3);
    check(!await btn('Add cut').isVisible(),'frame cuts available');
    const m=await create();check(m.parts[0].profile.mode==='frame','missing frame');
    return {frame:m.parts[0].profile};
  }
  if(narrow){
    await modal.locator('.cad-use-device').click();await fit();await step(1);await step(2);
    await btn('剖面').click();await fit();await step(3);
    await btn('添加孔组').click();await set('xMm',15);await set('yMm',8);
    await key('mirrorX').check();await key('mirrorY').check();await fit();
    await btn('剖面').click();await fit();await create();
    const again=btn('编辑草图与特征',panel);
    if(!await again.isVisible())await page.locator('.v3-mobile-nav [data-mobile-view="resources"]').click();
    await again.click();await step(3);
    check(await key('xMm').inputValue()==='30'&&await key('yMm').inputValue()==='16','pitch changed on reopen');
    await btn('取消').click();
    return {mobile:true,reopened:true};
  }
  await btn('自绘').click();await wait();
  const box=await modal.locator('.cad-bounds').boundingBox();
  for(const [x,y] of [[.1,.8],[.9,.8],[.9,.4],[.6,.4],[.6,.2],[.1,.2]])
    await page.mouse.click(box.x+box.width*x,box.y+box.height*y);
  await btn('闭合轮廓').click();await set('widthMm',65);await set('heightMm',42);
  await step(1);await btn('顶面 XZ').click();await set('depthMm',3);await step(3);
  await btn('添加孔组').click();await set('xMm',-14);await set('yMm',-5);
  await btn('横槽').click();await set('lengthMm',12);await key('mirrorX').check();await btn('三维').click();
  const m=await create(),part=m.parts[0];
  check(part.profile.vertices.length===6&&close(part.sizeM,[.065,.042,.003]),'free outline');
  check(close(part.rotation,[-Math.SQRT1_2,0,0,Math.SQRT1_2]),'plane');
  const revision=()=>page.evaluate(()=>aiespWorkbench.getProject().revision);
  const normal=v=>{
    const k=v.eyeMm.map((n,i)=>n-v.targetMm[i]),d=Math.hypot(...k);return k.map(n=>n/d);
  };
  const facing=()=>page.evaluate(()=>aiespWorkbench.observerCamera.get()).then(normal);
  const before=await revision();
  check(close(await facing(),[0,1,0]),'new XZ part initially shown edge-on');
  await btn('查看整机',panel).click();await wait();
  check(close(await facing(),[0,0,1]),'assembly front');
  await btn('正对草图',panel).click();await wait();
  check(close(await facing(),[0,1,0]),'human view');
  await btn('查看整机',panel).click();
  const result=await page.evaluate(q=>aiespWorkbench.execute('model_select',q),{
    modelId:m.id,partId:part.id,kind:'parametric',normalToSketch:true});
  check(close(normal(result.view),[0,1,0])&&close(result.view.up,[0,0,-1]),'tool view');
  check(await revision()===before,'camera modified the project');
  return {vertices:part.profile.vertices.length,up:result.view.up,normal:normal(result.view)};
}

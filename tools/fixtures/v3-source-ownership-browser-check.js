// Run in an isolated desktop v3 browser context, with either Chinese or English UI.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const call=(tool,input)=>page.evaluate(([tool,input])=>aiespWorkbench.execute(tool,input),[tool,input]);
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getControllerContext);
  const en=await page.evaluate(()=>document.documentElement.lang.startsWith('en'));
  const name='StopWatch source search',productId='m5stack-stopwatch';
  const created=await call('project_create',{starter:'blank',productId,name});
  await page.locator('#v3-project-menu-button').click();
  await page.locator('[data-project-action=open]').click();
  await page.getByRole('dialog').getByRole('button',{name,exact:true}).click();
  await page.waitForFunction(id=>aiespWorkbench.getProject().projectId===id&&!document.querySelector('.v3-project-progress'),created.projectId);
  await call('controller_add',{id:'extra',firmware:'separate',productId});
  await page.evaluate(async()=>{
    await aiespWorkbench.setSpace('program');
    aiespWorkbench.showResource('project');
  });
  await page.locator('#v3-code-editor-mount .cm-content').waitFor();
  const search=page.locator('.v3-source-search'),hits=page.locator('.v3-source-match');
  const primary='firmware/primary/main/main.c',extra='firmware/extra/main/main.c';
  const hit=path=>hits.filter({hasText:path}),badge=path=>hit(path).locator('.v3-source-owner');
  const open=async(path,id)=>{
    await hit(path).click();
    await page.waitForFunction(([path,id])=>aiespWorkbench.sourceSelection.path===path&&
      aiespWorkbench.getControllerContext().id===id&&
      document.querySelector('#v3-code-editor-mount .cm-lineNumbers .cm-activeLineGutter')?.textContent.trim()==='6'&&
      document.querySelector('#v3-code-editor-mount .cm-activeLine')?.textContent.includes('AIESP_BUILD_OK'),[path,id]);
  };
  await search.fill('AIESP_BUILD_OK');
  check(await hits.count()===2,'Expected two source hits');
  for(const [path,id] of [[primary,'primary'],[extra,'extra']]){
    check((await hit(path).locator('span').innerText())===path+':6','Wrong hit path or line');
    check((await hit(path).locator('code').innerText()).includes('AIESP_BUILD_OK'),'Missing source excerpt');
    check((await badge(path).innerText()).includes('('+id+')'),'Identical hardware needs a controller ID');
  }
  await open(extra,'extra');
  await open(primary,'primary');
  await call('controller_remove',{id:'extra'});
  const editOnly=en?'Unassigned · edit only':'无关联主控 · 仅编辑';
  check(await badge(extra).innerText()===editOnly,'A retained source gained an owner');
  check((await badge(primary).innerText()).includes('StopWatch'),'Missing actual controller name');
  await open(extra,'primary');
  const build=page.locator('.v3-build-output');
  check(await build.locator('.v3-build-freshness').getAttribute('data-state')==='unassigned'&&
    await build.locator('.v3-code-toolbar .v3-primary').isDisabled(),'Build must be blocked for retained source');
  await open(primary,'primary');
  check(await build.locator('.v3-build-freshness').getAttribute('data-state')!=='unassigned','Build scope did not recover');
  await call('controller_add',{id:'peer',firmware:'shared',productId});
  await call('controller_select',{controllerId:'peer',focus:false});
  const shared=await badge(primary).innerText();
  check([en?'Shared source':'共享源码','(primary)','(peer)'].every(part=>shared.includes(part)),'Missing shared owners');
  await open(primary,'peer');
  await search.fill('main/main.c');
  check(await hits.count()===2&&await badge(extra).innerText()===editOnly&&await badge(primary).innerText()===shared,'Path hits lost ownership');
  check(await hits.evaluateAll(rows=>rows.every(row=>row.scrollWidth<=row.clientWidth+1)),'Search result overflows');
  return {passed:true,shared,editOnly,line:6};
}

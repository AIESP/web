// Fresh zh-CN context. Check the actual destinations after using the guide.
async page=>{
  const check=(ok,reason)=>{if(!ok)throw Error(reason);};
  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground);
  const guide=page.locator('.v3-workflow-guide');
  const open=async()=>{
    const help=page.getByRole('button',{name:'帮助与说明',exact:true});
    if(!await help.isVisible())await page.locator('.v3-more').click();
    await help.click();
    await guide.waitFor();
    check(await guide.evaluate(node=>node.clientWidth===node.scrollWidth&&node.getBoundingClientRect().bottom<=innerHeight+1),'Single-column guide fits the viewport');
  };
  const step=async name=>{
    await open();
    await guide.getByRole('button',{name,exact:true}).click();
  };
  const jump=async(id,path)=>{
    await open();
    const button=guide.locator('[data-target="'+id+'"]');
    check((await button.textContent()).includes(path),'Readable scoped source path');
    await button.click();
    await page.waitForFunction(({id,path})=>aiespWorkbench.getControllerContext().id===id&&aiespWorkbench.sourceSelection.path===path,{id,path});
    await page.locator('.cm-content').first().waitFor();
  };
  await jump('chassis','firmware/chassis/main/chassis.c');
  await jump('primary','firmware/primary/main/head.c');
  await step('系统连接图');
  await page.locator('.pd-docked .pd-node').first().waitFor();
  await step('模型部件');
  await page.getByRole('treeitem').filter({hasText:'右前轮'}).first().waitFor();
  await open();
  const joints=guide.locator('select option');
  check(await joints.count()===18,'Use the current project bindings');
  const wheel=joints.filter({hasText:'axle-rf'});
  await guide.locator('select').selectOption(await wheel.getAttribute('value'));
  await guide.getByRole('button',{name:'查看驱动与供电'}).click();
  const summary=page.locator('.ps-route-summary');
  await summary.waitFor();
  check((await summary.innerText()).includes('roller-rf-12v')&&await page.evaluate(()=>aiespWorkbench.getControllerContext().id==='chassis'),'Exact drive and supply');
  await step('选择测试场地');
  await page.locator('.v3-course-choice[data-playground="ground"]').click();
  await page.waitForFunction(()=>aiespWorkbench.getProject().workspace.playground?.scenarioId==='straight-lane');
  await step('场地测试');
  await page.locator('.v3-trials-panel').waitFor();
  await page.waitForFunction(()=>document.querySelector('.v3-trial-identity')?.textContent.includes('chassis'));
  await open();
  await page.keyboard.press('Escape');
  await guide.waitFor({state:'detached'});
  return {passed:true,viewport:page.viewportSize(),sourceTargets:2,joints:18,trial:'chassis'};
}

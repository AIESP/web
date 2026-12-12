// Fresh zh-CN context, default Stackoma project. Exercise the real split panel.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  await page.setViewportSize({width:1440,height:920});
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject()?.models?.length);
  const panel=page.locator('.v3-connections-panel'),canvas=panel.locator('.pd-viewport'),details=panel.locator('.pd-inspector');
  const cards=panel.locator('.pd-node'),scope=panel.locator('.pd-scope');
  const select=view=>panel.locator('[data-diagram-view="'+view+'"]').click();
  const fullyVisible=async selector=>{
    const box=await canvas.boundingBox(),node=await cards.filter({hasText:selector}).first().boundingBox();
    return node&&node.x>=box.x&&node.x+node.width<=box.x+box.width&&node.y>=box.y&&node.y+node.height<=box.y+box.height;
  };
  await cards.first().waitFor();
  check(await fullyVisible('Core2')&&await fullyVisible('StackChan')&&await fullyVisible('I²C')&&await fullyVisible('servo2'),'Show both controllers and a complete bus route above the fold');
  check(await canvas.locator('[data-kind=logical-link]').count()===1,'Show the declared inter-controller link');
  await cards.filter({hasText:'wheel-rf'}).click();
  const inspect=details.getByRole('button',{name:'查看驱动与供电'});
  check(await inspect.isVisible()&&(await details.innerText()).includes('Core2'),'Wheel details are visible and scoped to Core2');
  await page.keyboard.press('Escape');
  check(!await details.isVisible()&&await cards.filter({hasText:'wheel-rf'}).evaluate(node=>document.activeElement===node),'Escape restores the selected device');
  await scope.selectOption('primary');
  check(await cards.count()===1&&await cards.first().evaluate(n=>n.textContent.includes('StackChan')),'Isolate the head');
  await scope.selectOption('');
  await select('power');
  check(await canvas.locator('[data-kind=power-pack]').count()===2,'Both configured packs');
  await panel.getByRole('button',{name:'适配宽度'}).click();
  check(await canvas.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'Fit power tree');
  await select('mechanical');
  const row=canvas.locator('.pd-relation-row').filter({hasText:'steer-rf'}).first();
  for(const value of ['PWM CH4','执行器 · steer-rf','关节 · steer-rf','刚体 · steering-rf'])check((await row.innerText()).includes(value),'Missing '+value);
  await row.getByRole('button',{name:'关节 · steer-rf',exact:true}).click();
  await inspect.click();
  const summary=page.locator('.ps-route-summary');
  await summary.locator('button[aria-pressed=true]').filter({hasText:'steer-rf'}).waitFor();
  check((await summary.innerText()).includes('6 V')&&await page.evaluate(()=>aiespWorkbench.getControllerContext().id==='chassis'),'Joint opens exact chassis actuator with its supply');
  check(await page.evaluate(()=>!document.querySelector('.v3-dock-mount').scrollTop&&!document.scrollingElement.scrollTop),'Inspecting the joint must not move the workbench');
  return {passed:true,visibleControllers:2,drive:'steer-rf',channel:4};
}

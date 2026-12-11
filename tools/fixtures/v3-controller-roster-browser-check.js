// Run in a task-owned profile with the built-in Stackoma V6 project.
// Adds then explicitly removes one unloaded controller; original guests stay intact.
async page => {
  const check=(value,message)=>{if(!value)throw Error(message);};
  await page.waitForFunction(()=>!!window.aiespWorkbench);
  await page.evaluate(()=>aiespWorkbench.showResource('controller'));
  check(!(await page.locator('#manufacturer-select').isVisible()),'Multi-controller projects hide catalog manufacturer browsing');
  check(!(await page.locator('#product-select').isVisible()),'Multi-controller projects hide catalog model replacement');
  const primaryRow=page.locator('.v3-controller-item').filter({has:page.locator('[data-controller-id="primary"]')});
  await primaryRow.getByRole('button',{name:/^更多操作：/}).click();
  check(await page.getByRole('menuitem',{name:/^移除/}).isDisabled(),'Primary removal remains visible with a reason');
  check((await page.getByRole('menu').innerText()).includes('项目主实例'),'Primary removal explains its limitation');
  await page.keyboard.press('Escape');
  const before=await page.evaluate(async()=>({project:aiespWorkbench.getProject(),guests:await Promise.all(['primary','chassis'].map(controllerId=>aiespWorkbench.execute('run_read',{controllerId})))}));
  await page.locator('[data-controller-id="chassis"]').click();
  const selected=await page.evaluate(()=>({id:aiespWorkbench.selectedControllerId,project:aiespWorkbench.getProject(),title:document.getElementById('stage-title').textContent,
    scope:document.querySelector('[aria-label="固件目标"]').value,system:document.querySelector('.v3-system-target').textContent}));
  check(selected.id==='chassis'&&selected.scope==='chassis','Card, firmware and system selection agree');
  check(selected.system.includes('Core2'),'System inspector identifies the selected hardware');
  check(selected.title.includes('Stackoma V6')&&selected.title.includes('整机'),'Device remains the whole assembly');
  check(JSON.stringify(selected.project)===JSON.stringify(before.project),'Viewing a controller does not mutate the project');
  await page.getByRole('button',{name:'添加主控',exact:true}).click();
  await page.getByRole('searchbox',{name:'跨品牌搜索设备',exact:true}).fill('INK4');
  await page.locator('#device-search-dialog [data-product-id="metalio-ink4-plus"]').click();
  const sharing=page.locator('dialog[open]');
  check((await sharing.innerText()).includes('独立固件目录'),'Adding a controller asks for source ownership');
  await sharing.getByRole('button',{name:'独立固件目录',exact:true}).click();
  await page.waitForFunction(()=>aiespWorkbench.getProject().controllers.targets.length===3);
  const added=await page.evaluate(async()=>({id:aiespWorkbench.selectedControllerId,project:aiespWorkbench.getProject(),guests:await Promise.all(['primary','chassis'].map(controllerId=>aiespWorkbench.execute('run_read',{controllerId})))}));
  check(added.id!=='primary'&&added.id!=='chassis','New controller receives a third identity');
  check(added.project.scene.productId===before.project.scene.productId,'Adding INK4 never replaces StackChan');
  check(JSON.stringify(added.guests)===JSON.stringify(before.guests),'Original runtime states, firmware and clocks survive catalog addition');
  const thirdRow=page.locator('.v3-controller-item').filter({has:page.locator(`[data-controller-id="${added.id}"]`)});
  await thirdRow.getByRole('button',{name:/^更多操作：/}).click();
  await page.getByRole('menuitem',{name:'移除',exact:true}).click();
  await page.locator('dialog[open]').getByRole('button',{name:'移除主控',exact:true}).click();
  await page.waitForFunction(()=>aiespWorkbench.getProject().controllers.targets.length===2);
  const after=await page.evaluate(async()=>({project:aiespWorkbench.getProject(),guests:await Promise.all(['primary','chassis'].map(controllerId=>aiespWorkbench.execute('run_read',{controllerId})))}));
  check(JSON.stringify(after.guests)===JSON.stringify(before.guests),'Removing the third controller preserves the two existing guests');
  check(JSON.stringify(after.project.resources)===JSON.stringify(before.project.resources),'Firmware and model assets remain intact');
  return {passed:true,selectedController:selected.id,thirdController:added.id,existingGuestsUnchanged:true,projectHardwareUnchanged:true};
}

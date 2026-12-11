// Run on a fresh task-owned v3-mechanical-models-browser.html. All edits use visible controls.
async page=>{
  const assert=(condition,message)=>{if (!condition) throw new Error(message);};
  await page.waitForFunction(()=>window.mechanicalFixture?.ready);
  await page.getByRole('searchbox',{name:'查找机械部件',exact:true}).fill('右前轮');
  assert(await page.locator('.v3-mesh-count').textContent()==='找到 1 / 27 个部件','Chinese part search did not locate the right front wheel');
  await page.getByRole('treeitem',{name:/右前轮 wheel-rf/}).click();
  assert(await page.getByRole('tab',{name:'编辑',exact:true}).getAttribute('aria-selected')==='true','Selecting a part did not open its editor');
  assert(await page.locator('.v3-mesh-frame').textContent().then(text=>text.includes('只调整外观')&&text.includes('wheel-rf')),'Body-local offset is not distinguished from collision geometry');
  assert(await page.locator('.v3-mesh-size').textContent().then(text=>/\d.*×.*mm/.test(text)),'Actual mesh dimensions are missing');
  const save=page.getByRole('button',{name:'保存修改',exact:true});
  const saveBox=await save.boundingBox();assert(saveBox.y+saveBox.height<=page.viewportSize().height+1,'Saving requires scrolling beyond the selected inspector');
  await page.getByRole('group',{name:'外观安装偏移 · mm',exact:true}).getByRole('spinbutton',{name:'X',exact:true}).fill('5');
  await page.getByRole('button',{name:'撤销输入',exact:true}).click();
  assert(await page.getByRole('group',{name:'外观安装偏移 · mm',exact:true}).getByRole('spinbutton',{name:'X',exact:true}).inputValue()==='0','Reverting draft inputs changed the saved placement');
  await page.getByRole('group',{name:'外观安装偏移 · mm',exact:true}).getByRole('spinbutton',{name:'X',exact:true}).fill('5');
  await save.click();
  await page.waitForFunction(()=>window.mechanicalFixture.project().models[0].placements.find(placement=>placement.nodeId==='wheel-rf').pose.positionM[0]===.005);
  assert(await page.getByRole('tab',{name:'编辑',exact:true}).getAttribute('aria-selected')==='true','Saving lost the selected editor');
  await page.getByText('碰撞与装配',{exact:true}).click();
  await page.getByRole('combobox',{name:'外观随动刚体',exact:true}).selectOption('chassis');
  assert(await page.locator('.v3-mesh-frame').textContent().then(text=>text.includes('底盘')&&text.includes('chassis')),'A pending body binding labels offsets using the old body');
  assert(await page.getByRole('button',{name:'应用物理参数',exact:true}).isDisabled(),'A pending binding permits editing collision parameters on the wrong saved body');
  await page.getByRole('button',{name:'撤销输入',exact:true}).click();
  assert(await page.getByRole('spinbutton',{name:'直径',exact:true}).isVisible() && await page.getByRole('spinbutton',{name:'高度',exact:true}).isVisible(),'Cylinder collision dimensions are unclear');
  await page.getByRole('combobox',{name:'碰撞代理',exact:true}).selectOption('sphere');
  assert(await page.getByRole('spinbutton',{name:'高度',exact:true}).count()===0,'Sphere collision offers an ignored height control');
  await page.getByRole('button',{name:'撤销输入',exact:true}).click();
  await page.getByRole('tab',{name:'← 部件列表',exact:true}).click();
  assert(await page.getByRole('searchbox',{name:'查找机械部件',exact:true}).inputValue()==='右前轮','Returning to parts lost the search context');
  await page.getByRole('searchbox',{name:'查找机械部件',exact:true}).fill('');
  await page.getByRole('button',{name:'添加部件',exact:true}).click();
  const spawn=await page.evaluate(()=>{const f=window.mechanicalFixture,s=f.selection;return {selection:s,bounds:f.models.getBounds(s),assembly:f.models.getBounds({kind:'imported',modelId:'stackoma-v6'})};});
  assert(spawn.selection?.partId==='part-1','Adding a part did not retain selection');
  assert(spawn.bounds.minM[0]>spawn.assembly.maxM[0]+.035,'New part spawned inside the vehicle');
  await page.getByRole('group',{name:'尺寸 · mm',exact:true}).getByRole('spinbutton',{name:'Y',exact:true}).fill('10');
  await page.getByRole('button',{name:'保存修改',exact:true}).click();
  await page.waitForFunction(()=>window.mechanicalFixture.project().models.some(model=>model.parts?.some(part=>part.sizeM[1]===.01)));
  await page.getByRole('button',{name:'设置所属装配的安装与碰撞',exact:true}).click();
  await page.getByText('为几何建立仿真刚体',{exact:true}).click();
  await page.getByRole('combobox',{name:'连接父刚体',exact:true}).selectOption('chassis');
  await page.getByRole('button',{name:'创建刚体并装配',exact:true}).click();
  await page.waitForFunction(()=>window.mechanicalFixture.project().models.some(model=>model.parts && model.mount));
  await page.getByRole('tab',{name:'← 部件列表',exact:true}).click();
  await page.getByRole('searchbox',{name:'查找机械部件',exact:true}).fill('hip-lower-rf');
  await page.getByRole('treeitem',{name:/hip-lower-rf/}).click();
  await page.getByRole('button',{name:'从装配移除',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'从装配移除',exact:true}).click();
  await page.getByRole('checkbox',{name:'显示已移除的源部件',exact:true}).check();
  await page.getByRole('button',{name:/更多操作：.*hip-lower-rf/}).click();
  await page.getByRole('menuitem',{name:'恢复到装配',exact:true}).click();
  await page.waitForFunction(()=>window.mechanicalFixture.project().models[0].placements.find(placement=>placement.nodeId==='hip-lower-rf').visible===true);
  for (const width of [248,320]) {
    await page.evaluate(width=>{document.body.style.gridTemplateColumns=width+'px minmax(0,1fr)';},width);
    assert(await page.evaluate(()=>document.querySelector('aside').scrollWidth<=document.querySelector('aside').clientWidth+1),'Sidebar overflows at '+width+'px');
  }
  const errors=await page.evaluate(()=>window.mechanicalFixture.errors);assert(errors.length===0,'Browser errors: '+errors.join('; '));
  return {checks:14,errors};
}

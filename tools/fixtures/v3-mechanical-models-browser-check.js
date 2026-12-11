// Run with Playwright CLI run-code against v3-mechanical-models-browser.html on a task-owned origin.
async page=>{
  const assert=(condition,message)=>{if (!condition) throw new Error(message);};
  await page.waitForFunction(()=>window.mechanicalFixture?.ready);
  const inspect=()=>page.evaluate(()=>({project:window.mechanicalFixture.project(),selection:window.mechanicalFixture.selection,errors:window.mechanicalFixture.errors}));
  assert(await page.getByRole('treeitem',{name:/stackchan-unit|core2-unit/}).count()===0,'Library electronics leaked into the mechanical tree');
  assert(await page.locator('.v3-mesh-count').textContent()==='27 个机械部件 · 1 个装配','Part count includes the duplicate source root');
  const visibleBeforeStart=await page.evaluate(()=>{const o=window.mechanicalFixture.models.getMeshNode({modelId:'stackoma-v6',nodeId:'chassis'});return o.parent.parent.visible;});
  assert(visibleBeforeStart,'Mechanical parts are hidden before firmware starts');
  await page.getByRole('treeitem',{name:'▣ chassis 刚体',exact:true}).click();
  await page.getByRole('textbox',{name:'名称',exact:true}).fill('Chassis inspection');
  await page.getByRole('group',{name:'转角 · °',exact:true}).getByRole('spinbutton',{name:'Y',exact:true}).fill('15');
  await page.getByRole('button',{name:'保存修改',exact:true}).click();
  await page.waitForFunction(()=>window.mechanicalFixture.project().models[0].placements.some(placement=>placement.name==='Chassis inspection'));
  let value=await inspect();
  const pose=value.project.models[0].placements.find(placement=>placement.nodeId==='chassis').pose;
  assert(Math.abs(pose.rotationRad[1]-Math.PI/12)<1e-8,'Degrees did not convert to saved local radians');
  await page.getByText('碰撞与装配',{exact:true}).click();
  await page.getByRole('spinbutton',{name:'摩擦系数',exact:true}).fill('.55');
  await page.getByRole('button',{name:'应用物理参数',exact:true}).click();
  await page.waitForFunction(()=>window.mechanicalFixture.project().controllers.targets.find(target=>target.id==='chassis').system.plant.bodies.find(body=>body.id==='chassis').collision.friction===.55);
  await page.getByRole('button',{name:'添加部件',exact:true}).click();
  await page.getByRole('textbox',{name:'名称',exact:true}).fill('Bracket');
  await page.getByRole('group',{name:'尺寸 · mm',exact:true}).getByRole('spinbutton',{name:'Y',exact:true}).fill('10');
  await page.getByRole('button',{name:'保存修改',exact:true}).click();
  await page.waitForFunction(()=>window.mechanicalFixture.project().models.some(model=>model.parts?.some(part=>part.name==='Bracket' && part.sizeM[1]===.01)));
  await page.getByRole('button',{name:'添加部件',exact:true}).click();
  value=await inspect();const modelId=value.selection.modelId;
  let primitive=value.project.models.find(model=>model.id===modelId);
  assert(primitive.parts[1].parentId===primitive.parts[0].id,'Added child has no actual visual parent');
  await page.getByRole('button',{name:'移除',exact:true}).click();
  await page.waitForFunction(id=>window.mechanicalFixture.project().models.find(model=>model.id===id)?.parts.length===1,modelId);
  await page.getByRole('treeitem',{name:'机械装配',exact:true}).click();
  const before=await page.evaluate(()=>window.mechanicalFixture.models.getBounds());
  await page.getByText('为几何建立仿真刚体',{exact:true}).click();
  await page.getByRole('combobox',{name:'连接父刚体',exact:true}).selectOption('chassis');
  await page.getByRole('button',{name:'创建刚体并装配',exact:true}).click();
  await page.waitForFunction(id=>!!window.mechanicalFixture.project().models.find(model=>model.id===id)?.mount,modelId);
  value=await inspect();primitive=value.project.models.find(model=>model.id===modelId);
  const plant=value.project.controllers.targets.find(target=>target.id==='chassis').system.plant;
  assert(plant.bodies.some(body=>body.id===primitive.mount.bodyId),'Binding references no real collision body');
  assert(plant.joints.some(joint=>joint.childId===primitive.mount.bodyId && joint.parentId==='chassis' && joint.kind==='fixed'),'Created body has no real fixed joint');
  const after=await page.evaluate(()=>window.mechanicalFixture.models.getBounds());
  for (const name of ['minM','maxM']) before[name].forEach((value,i)=>assert(Math.abs(value-after[name][i])<1e-7,'Creating a body moved its rendered geometry'));
  await page.getByRole('treeitem',{name:'▣ hip-lower-rf 刚体',exact:true}).click();
  await page.getByRole('button',{name:'移除源部件',exact:true}).click();
  await page.waitForFunction(()=>window.mechanicalFixture.project().models[0].placements.some(placement=>placement.nodeId==='hip-lower-rf' && placement.visible===false));
  await page.getByRole('checkbox',{name:'显示已移除的源部件',exact:true}).check();
  await page.getByRole('treeitem',{name:'▣ hip-lower-rf 刚体',exact:true}).click();
  await page.getByRole('button',{name:'恢复部件',exact:true}).click();
  await page.waitForFunction(()=>window.mechanicalFixture.project().models[0].placements.some(placement=>placement.nodeId==='hip-lower-rf' && placement.visible===true));
  for (const width of [1280,768,390]) {
    await page.setViewportSize({width,height:900});
    assert(await page.evaluate(()=>document.querySelector('aside').scrollWidth<=document.querySelector('aside').clientWidth+1),'Sidebar overflows horizontally at '+width);
  }
  value=await inspect();assert(value.errors.length===0,'Browser errors: '+value.errors.join('; '));
  return {checks:12,mechanicalParts:27,controllers:value.project.controllers.targets.length,boundPrimitive:primitive.id,errors:value.errors};
}

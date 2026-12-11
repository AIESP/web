// Run in a fresh task-owned profile on the Chinese v3 workbench.
// UI only: preserve projects/assets on failure; the caller owns browser cleanup.
// The default Stackoma example must be loaded before invoking this fixture.
async page => {
  const check=(value,message)=>{if(!value)throw Error(message);};
  const banner=page.getByRole('banner');
  const projectButton=name=>banner.getByRole('button',{name:new RegExp(`^${name}(?:\\s|$)`)});
  const projectMenu=async(name,item)=>{
    await projectButton(name).click();
    await page.getByRole('menuitem',{name:item,exact:true}).click();
  };
  const freshName=`UI往返验收 ${Date.now()}`;
  const partName=`UI支架 ${Date.now()}`;
  await projectButton('Stackoma V6').waitFor({state:'visible',timeout:30_000});
  await page.getByRole('button',{name:'模型',exact:true}).click();
  await page.getByRole('combobox',{name:'新增部件形状',exact:true}).selectOption({label:'长方体'});
  const before=await page.getByRole('tree',{name:'机械部件',exact:true}).getByRole('treeitem').count();
  await page.getByRole('button',{name:'添加部件',exact:true}).click();
  // Explicitly select the new row so this persistence check also works before
  // the separate creation-focus usability correction has been applied.
  const added=page.getByRole('tree',{name:'机械部件',exact:true}).getByRole('treeitem').filter({hasText:/part-1/}).last();
  await added.click();
  await page.getByRole('textbox',{name:'名称',exact:true}).fill(partName);
  const dimensions=page.getByText('尺寸 · mm',{exact:true}).locator('..');
  await dimensions.getByRole('spinbutton',{name:'X',exact:true}).fill('60');
  await dimensions.getByRole('spinbutton',{name:'Y',exact:true}).fill('4');
  await dimensions.getByRole('spinbutton',{name:'Z',exact:true}).fill('20');
  const position=page.getByText('位置 · mm',{exact:true}).locator('..');
  await position.getByRole('spinbutton',{name:'Y',exact:true}).fill('150');
  await page.getByRole('button',{name:'保存修改',exact:true}).click();
  await page.getByRole('tree',{name:'机械部件',exact:true}).getByRole('treeitem').filter({hasText:partName}).waitFor();
  await projectMenu('Stackoma V6','保存项目');
  // Compact headers hide this presentation label; its text still records the
  // completion state without requiring the wider review viewport.
  await banner.getByText('已保存到浏览器',{exact:true}).waitFor({state:'attached'});
  await projectMenu('Stackoma V6','新建项目');
  const create=page.getByRole('dialog').filter({hasText:'新建项目'});
  await create.getByRole('textbox',{name:'项目名称',exact:true}).fill(freshName);
  await create.getByRole('button',{name:'确定',exact:true}).click();
  await projectButton(freshName).waitFor({state:'visible',timeout:30_000});
  await page.getByRole('button',{name:'文件',exact:true}).click();
  await page.getByRole('button',{name:'main/main.c',exact:true}).click();
  const editor=page.getByRole('textbox',{name:'固件源码',exact:true});
  const source=await editor.innerText();
  await editor.fill(`${source}\n// UI roundtrip acceptance: separate project.\n`);
  await page.getByRole('button',{name:'保存源码',exact:true}).click();
  await page.getByRole('complementary',{name:'项目资源'}).getByText(/修订 1/).waitFor();
  await projectMenu(freshName,'打开项目');
  const open=page.getByRole('dialog').filter({hasText:'打开项目'});
  await open.getByRole('button',{name:'Stackoma V6',exact:true}).click();
  const restored=await Promise.race([
    projectButton('Stackoma V6').waitFor({state:'visible',timeout:30_000}).then(()=>true),
    page.getByRole('dialog').filter({hasText:'STORAGE_CORRUPT'}).waitFor({state:'visible',timeout:30_000}).then(()=>false),
  ]);
  check(restored,'Saved Stackoma must reopen without STORAGE_CORRUPT; original state retained for diagnosis.');
  await page.getByRole('button',{name:'模型',exact:true}).click();
  const tree=page.getByRole('tree',{name:'机械部件',exact:true});
  const restoredPart=tree.getByRole('treeitem').filter({hasText:partName});
  await restoredPart.waitFor();
  await restoredPart.click();
  check(await page.getByRole('textbox',{name:'名称',exact:true}).inputValue()===partName,'Restored model name is preserved.');
  check(await page.getByText('尺寸 · mm',{exact:true}).locator('..').getByRole('spinbutton',{name:'X',exact:true}).inputValue()==='60','Restored part width is preserved.');
  check(await page.getByText('位置 · mm',{exact:true}).locator('..').getByRole('spinbutton',{name:'Y',exact:true}).inputValue()==='150','Restored part pose is preserved.');
  check(await tree.getByRole('treeitem').count()>before,'Saved mechanical part is present after reopening.');
  return {passed:true,roundtrip:'Stackoma → new project → Stackoma',modelName:true,modelDimensions:true,modelPose:true,internalProjectApiUsed:false};
}

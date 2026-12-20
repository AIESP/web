// Run from the local workbench URL. Only the new browser context is modified.
async (host, output) => {
  const base = new URL('./',host.url()), checks = [], errors = [];
  const check = (ok,label) => { if (!ok) throw Error(label); checks.push(label); };
  const context = await host.context().browser().newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  try {
    let blocked = 0;
    await context.route('**/*',route=>{
      if (new URL(route.request().url()).origin===base.origin) return route.continue();
      blocked++;
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    const shot = name => output && page.screenshot({path:output+'/'+name+'.png'});
    const button = name => page.getByRole('button',{name,exact:true});
    const hint = page.locator('#screen-empty'), start = page.locator('#start-runtime');
    const choose = hint.getByRole('button',{name:'选择固件'}), catalog = page.locator('#firmware-select');
    const state = () => page.evaluate(async()=>{
      const p = aiespWorkbench.getProject(), guest = await espTester.observe();
      return {product:guest.scene.productId,status:guest.status,source:!!guest.scene.firmware,
        loaded:!!guest.firmware,imported:!!p.build.imported,built:!!p.build.lastBuild,revision:p.revision};
    });
    const open = async suffix => {
      await page.goto(base.href+'?workbench=3&lang=zh-CN'+suffix);
      await page.waitForFunction(()=>!!window.aiespWorkbench);
    };
    await open('');
    await page.locator('#v3-project-menu-button').click();
    await page.getByRole('menuitem',{name:'新建项目'}).click();
    const dialog = page.getByRole('dialog',{name:'新建项目'});
    await dialog.getByRole('radio',{name:/空白项目/}).check();
    await dialog.getByRole('textbox',{name:'项目名称'}).fill('固件选择练习');
    await dialog.getByRole('searchbox',{name:'搜索主控'}).fill('StopWatch');
    await dialog.getByRole('button',{name:'确定'}).click();
    await page.waitForFunction(()=>aiespWorkbench.space==='program' && aiespWorkbench.getProject().scene.productId==='m5stack-stopwatch');
    await button('搭建').click();
    await button('配件').click();
    await choose.waitFor();
    const blank = await state();
    check(blank.status==='configured' && !blank.loaded && !blank.source && !blank.built && !blank.imported,'Empty StopWatch project');
    check(await start.isDisabled() && /选择固件/.test(await start.getAttribute('title'))
      && !!await start.getAttribute('aria-description'),'Start gives a reason');
    check(!await page.locator('#device-stage #screen-empty').count(),'Device guidance is outside the viewport');
    await shot('01-blank-accessories');
    await choose.click();
    check(await catalog.isVisible() && await catalog.evaluate(node=>node===document.activeElement)
      && await catalog.inputValue()==='','Firmware selector has focus and no selection');
    check(JSON.stringify(blank)===JSON.stringify(await state()),'Opening the picker leaves firmware and project revision unchanged');
    check(!/条目仅收录资料链接/.test(await page.locator('.v3-resources').innerText()),'Blank choice is not a reference entry');
    await shot('02-firmware-picker');
    await catalog.selectOption('m5stack-stopwatch-official');
    await page.waitForFunction(()=>!document.getElementById('start-runtime').disabled);
    const selected = await state();
    check(selected.source && !selected.loaded && !selected.built && !selected.imported
      && selected.status==='configured' && !await start.getAttribute('title') && !await start.getAttribute('aria-description')
      && await choose.isHidden() && /A\+B/.test(await hint.innerText()),'Explicit choice enables Start without compiling or running');
    await shot('03-selected');
    await catalog.selectOption('');
    await choose.waitFor();
    check(await catalog.evaluate(node=>node.selectedIndex>=0 && !node.value)
      && await start.isDisabled() && !(await state()).source,'Clearing firmware restores the unselected option and guidance');
    await button('模型').click();
    await hint.waitFor({state:'hidden'});
    check(await hint.isHidden(),'No startup instructions on the model');
    await button('仿真').click();
    await page.getByRole('combobox',{name:'预设场地'}).selectOption('ground');
    await page.locator('.v3-scene-panel[data-scene-configured=true] #scene-mount').waitFor();
    await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample().assets==='ready');
    check(await hint.isHidden() && !/按下启动|选择固件/.test(await page.locator('.v3-scene-panel').innerText()),'No device startup instructions on the course');
    await shot('04-ground');
    await button('搭建').click();
    await page.evaluate(()=>{aiespWorkbench.openPanel('device');});
    await page.setViewportSize({width:390,height:844});
    await choose.waitFor();
    check(await choose.evaluate(node=>{
      const box=node.getBoundingClientRect(),row=node.closest('.transport');
      return box.left>=0 && box.right<=innerWidth && box.bottom<=innerHeight && row.scrollWidth<=row.clientWidth+1;
    }),'Mobile action fits the device controls');
    await shot('05-mobile-blank');
    await choose.click();
    await catalog.waitFor();
    check(await catalog.evaluate(node=>node===document.activeElement),'Mobile firmware panel opens and receives focus');
    await shot('06-mobile-picker');
    check(!errors.length,'No uncaught errors');
    return {blank,selected,checks,blocked};
  } finally {
    await context.close();
  }
}

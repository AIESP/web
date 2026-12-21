// Run in a fresh Pro context with the built-in Stackoma project, zh-CN or en.
// Uses only the DOM and the local project. Does not send any model requests.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  const resize=async(width,height=820)=>{
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  };
  const fits=locator=>locator.evaluate(element=>[element,...element.querySelectorAll('*')].every(
    node=>!node.clientWidth||node.scrollWidth<=node.clientWidth+1));
  async function centered(selector){
    const button=page.locator(selector);
    await button.waitFor({state:'visible'});
    check(await button.evaluate(element=>{
      const svg=element.querySelector('svg');
      if(!svg||!element.getAttribute('aria-label'))return false;
      const b=element.getBoundingClientRect(),i=svg.getBoundingClientRect();
      return i.width>=12&&i.height>=12&&Math.abs((i.left+i.right)-(b.left+b.right))<=1&&Math.abs((i.top+i.bottom)-(b.top+b.bottom))<=1;
    }),selector+' icon or name');
  }
  await resize(1512);
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject().files['firmware/primary/main/head.c']);
  const en=await page.evaluate(()=>document.documentElement.lang.startsWith('en'));
  await centered('#pause-runtime');
  await centered('#reset-runtime');
  const picker=page.locator('.v3-panel-select');
  const checkPickers=async selectors=>{
    for(const selector of selectors){
      check(await page.locator(selector).evaluateAll(items=>items.length>0&&items.every(el=>{
        const style=getComputedStyle(el),size=parseFloat(style.backgroundSize);
        return style.appearance==='none'&&style.backgroundImage!=='none'&&style.backgroundRepeat==='no-repeat'&&
          style.backgroundPositionY==='50%'&&size>=12&&parseFloat(style.paddingInlineEnd)>=size+10;
      })),'Missing or overlapping chevron on '+selector);
    }
  };
  await checkPickers(['.v3-panel-select','.browser-audio-mode','.v3-instrument-bar select']);
  const groups=page.locator('.v3-dock-mount .dv-tabs-container');
  const distinctTabs=()=>groups.evaluateAll(nodes=>nodes.length===2&&nodes.every(n=>{
    const current=n.querySelector('[role=tab][aria-selected=true]'),other=n.querySelector('[role=tab][aria-selected=false]');
    if(!current||!other)return false;
    const style=getComputedStyle(current);
    return style.backgroundColor!==getComputedStyle(other).backgroundColor&&style.boxShadow.includes('-3px');
  }));
  check(await distinctTabs(),'Visible panels need a persistent tab marker in both groups');
  await page.locator('.dv-tab[data-tab-panel-id=sensors]').click();
  check(await distinctTabs(),'Changing the focused group hid a tab marker');
  // Headless macOS does not operate the OS popup with ArrowDown. Use native type-ahead and Tab.
  const initial=await picker.inputValue();
  await picker.focus();
  if(en){
    await picker.press('m');
    check(await picker.inputValue()==='models','Keyboard type-ahead failed');
  }
  await picker.press('Tab');
  check(await page.evaluate(()=>document.activeElement.dataset.dockAction==='add'),'Tab did not reach Add panel');
  await picker.selectOption(initial);
  await page.emulateMedia({forcedColors:'active'});
  check(await picker.evaluate(el=>getComputedStyle(el).appearance!=='none'),'High contrast mode lost the native picker');
  check(await groups.evaluateAll(nodes=>nodes.every(n=>parseFloat(getComputedStyle(n.querySelector('[aria-selected=true]')).borderBottomWidth)>=2)),'Missing high contrast tab marker');
  await page.emulateMedia({forcedColors:'none'});
  await picker.selectOption('serial');
  await page.locator('[data-dock-action=split]').click();
  await page.evaluate(()=>aiespWorkbench.openPanel('device').group.api.setSize({width:205}));
  const menu=page.locator('.v3-dock-more'),dialog=page.locator('.v3-panel-dialog');
  await menu.click();
  await picker.selectOption('timeline');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'detached'});
  await menu.click();
  check(await picker.inputValue()==='timeline','The narrow group lost the panel selection');
  await dialog.locator('[data-dock-action=reset]').click();
  await picker.waitFor({state:'visible'});
  check(await groups.count()===2&&await picker.inputValue()==='timeline','The panel actions did not return to the toolbar');
  const form=page.locator('.v3-ai-composer'),prompt=form.locator('textarea');
  if(!await prompt.isVisible())await page.locator('.v3-ai-toggle:visible').click();
  const frame=()=>form.evaluate(element=>{
    const panel=getComputedStyle(element),input=element.querySelector('textarea'),field=getComputedStyle(input);
    return {outer:panel.outlineStyle,inner:field.outlineStyle,resize:field.resize,height:input.clientHeight,
      auto:CSS.supports('field-sizing','content'),overflow:input.scrollHeight>input.clientHeight};
  });
  await prompt.fill('hi');
  const small=await frame();
  check(small.outer!=='none'&&small.inner==='none','The prompt needs one outer focus ring');
  await prompt.fill('Line\n'.repeat(32));
  const large=await frame();
  check(large.overflow&&large.height<=160&&(!large.auto||(large.resize==='none'&&large.height>small.height)),'Prompt overflow or growth');
  await prompt.fill('');
  check((await frame()).height===small.height,'Prompt did not shrink');
  await page.keyboard.press('Tab');
  check(await form.evaluate(el=>el.querySelector('button:focus-visible')!==null),'Composer button keyboard focus');
  await page.evaluate(()=>aiespWorkbench.showResource('project'));
  const resources=page.locator('#v3-resources'),tree=resources.locator('.v3-file-tree');
  const folders=tree.locator('details'),search=resources.locator('.v3-source-search');
  const first=folders.first(),other=folders.last();
  check(await folders.count()===2&&await tree.locator('[data-source-file]').count()===18,'Wrong file grouping');
  check((await first.locator('summary').innerText()).includes('StackChan')&&(await other.locator('summary').innerText()).includes('Core2'),'Missing owner');
  check(await first.locator('summary').getByText('firmware/primary/main/',{exact:true}).isVisible(),'Missing folder prefix');
  const head=first.locator('[data-source-file="firmware/primary/main/head.c"]');
  check((await head.innerText()).trim()==='head.c'&&await head.getAttribute('title')==='firmware/primary/main/head.c','Path label or tooltip');
  await head.click();
  check(await head.getAttribute('aria-pressed')==='true','Selection not indicated');
  const y=(await search.boundingBox()).y;
  check(await tree.evaluate(el=>el.scrollHeight>el.clientHeight),'Tree does not scroll');
  await tree.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  check((await search.boundingBox()).y===y&&await resources.evaluate(el=>el.scrollHeight<=el.clientHeight+1),'Nested scrolling or scrolling toolbar');
  await search.fill('link.c');
  const hits=resources.locator('.v3-source-match');
  check(await hits.count()===2&&await hits.locator('.v3-source-owner').count()===2&&!(await tree.isVisible()),'Identical files lost owner labels');
  for(const key of ['Enter','Escape']){
    await search.evaluate((input,key)=>input.dispatchEvent(new KeyboardEvent('keydown',{key,isComposing:true,bubbles:true,cancelable:true})),key);
    check(await search.inputValue()==='link.c'&&await head.getAttribute('aria-pressed')==='true','IME key changed file or query');
  }
  await hits.filter({hasText:'firmware/primary/main/link.c'}).click();
  await search.press('Escape');
  const selected=tree.locator('[aria-pressed=true]');
  check(await selected.getAttribute('data-source-file')==='firmware/primary/main/link.c','Search opened the wrong file');
  check(await selected.evaluate(el=>{
    const b=el.getBoundingClientRect(),p=el.closest('.v3-file-tree').getBoundingClientRect();
    return b.top>=p.top-1&&b.bottom<=p.bottom+1;
  }),'Clearing search did not reveal the selected row');
  await first.locator('summary').click();
  check(!await head.isVisible(),'Closing one group did not hide its files');
  await first.locator('summary').click();
  check(await head.isVisible()&&await fits(resources),'Tree overflows');
  await resize(768);
  await centered('#pause-runtime');
  await centered('#reset-runtime');
  await resize(390);
  await centered('[data-dock-action=reset]');
  await page.locator('.v3-more').click();
  for(const [id,label] of [['pause',en?'Pause':'暂停'],['reset',en?'Restart':'重启']]){
    check((await page.locator('#'+id+'-runtime').innerText()).trim()===label,'Text missing in the mobile menu');
  }
  await page.keyboard.press('Escape');
  await page.evaluate(()=>aiespWorkbench.showResource('project'));
  await resources.waitFor({state:'visible'});
  check(await fits(resources),'Files overflow the mobile drawer');
  await search.fill('head.c');
  await search.press('Escape');
  check(await tree.isVisible()&&!await search.inputValue(),'First Escape must clear search and keep the drawer open');
  await search.press('Escape');
  check(!await resources.isVisible(),'Second Escape should dismiss the drawer');
  await page.locator('[data-mobile-view=ai]').click();
  await prompt.fill('hi');
  check(await fits(form)&&(await frame()).inner==='none','Mobile composer overflow or double outline');
  const send=form.locator('.v3-composer-actions .v3-primary');
  for(const [width,height] of [[736,380],[844,390],[568,320]]){
    await resize(width,height);
    await page.waitForFunction(mobile=>(document.body.dataset.responsiveBand==='mobile')===mobile,width<768);
    if(!await prompt.isVisible())await page.evaluate(()=>aiespWorkbench.showAi());
    for(const value of ['hi','line\n'.repeat(24)]){
      await prompt.fill(value);
      check(await send.evaluate(button=>{
        const rect=button.getBoundingClientRect(),panel=button.closest('#v3-ai').getBoundingClientRect();
        return rect.bottom<=panel.bottom+1&&button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
      }),'Send clipped or covered at '+width+'×'+height);
    }
  }
  await page.locator('[data-mobile-view=workbench]').click();
  check(await page.locator('.v3-header').isVisible()&&!await prompt.isVisible(),'Leaving the landscape drawer did not restore the workspace');
  await resize(320);
  await page.evaluate(()=>aiespWorkbench.openPanel('environment'));
  const longTab=page.locator('.dv-tab[data-tab-panel-id=environment][aria-selected=true]');
  await longTab.waitFor();
  const close=longTab.locator('.dv-default-tab-action');
  check(await close.evaluate(button=>{
    const rect=button.getBoundingClientRect(),parent=button.closest('.dv-tabs-container').getBoundingClientRect();
    return rect.right<=parent.right+1&&button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
  }),'The close control of a long tab is clipped');
  await close.click();
  check(!await longTab.count(),'Could not close the selected panel');
  await resize(390);
  const basic=new URL(page.url());
  basic.search='?workbench=basic&lang='+(en?'en':'zh-CN');
  await page.goto(basic.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.espTester&&!!document.querySelector('#flash-device'));
  await checkPickers(['#manufacturer-select','#product-select','#firmware-select','#accessory-interface']);
  for(const width of [1440,1024,768,390,320]){
    await resize(width);
    check(await fits(page.locator('.firmware-actions')),'Basic firmware action overflows at '+width);
    if(width<=480)check(await page.locator('.configuration').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Basic device panel overflows at '+width);
    if(width<=768)await centered('#reset-runtime');
    for(const id of ['#fullscreen','#capture-frame','#reset-view'])await centered(id);
  }
  const embed=new URL('embed.html',basic);
  embed.searchParams.set('lang',en?'en':'zh-CN');
  await page.goto(embed.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.espTester&&!!document.querySelector('#device-buttons button'));
  for(const width of [768,480,390,320]){
    await resize(width);
    check(await fits(page.locator('.transport')),'Embedded controls overflow at '+width);
  }
  return {passed:true,language:en?'en':'zh-CN',centered:true,files:18,composer:true,tabs:true,selects:true,embed:true};
}

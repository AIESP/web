// Use a fresh workbench=3 Stackoma context. All pages share only this test profile.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const ready=tab=>tab.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  const theme=async (tab,expected,preference)=>{
    await tab.waitForFunction(([next,choice])=>
      document.documentElement.dataset.theme===next &&
      document.querySelector('.v3-header')?.dataset.brandTheme===next &&
      document.querySelector('.v3-theme-choices input:checked')?.value===choice &&
      document.querySelector('.v3-dock-mount .dockview-theme-'+next),[expected,preference]);
    const surfaces=await tab.evaluate(()=>['.v3-header','.v3-statusbar','.v3-settings-list','.v3-ai','.v3-resources'].map(selector=>{
      const style=getComputedStyle(document.querySelector(selector));
      return {bg:style.backgroundColor,fg:style.color};
    }));
    const channel=color=>Number(color.match(/\d+/)?.[0]);
    for(const {bg,fg} of surfaces)check(expected==='dark'?channel(bg)<70&&channel(fg)>135:channel(bg)>200&&channel(fg)<165,'Wrong surface '+JSON.stringify({expected,bg,fg}));
  };
  const settings=()=>page.evaluate(()=>aiespWorkbench.openSettings('general'));
  const select=value=>page.locator('.v3-theme-choices label:has(input[value="'+value+'"])').click();
  const close=()=>page.keyboard.press('Escape');
  await ready(page);
  const geometry=()=>page.evaluate(async()=>{
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    return ['.dv-tab','.dv-default-tab-content','.device-stage'].map(selector=>{
      const node=document.querySelector(selector);
      const {x,y,width,height}=node.getBoundingClientRect();
      return [x,y,width,height,getComputedStyle(node).fontSize];
    });
  });
  await page.emulateMedia({colorScheme:'light'});
  await theme(page,'light','system');
  const light=await geometry();
  await page.emulateMedia({colorScheme:'dark'});
  await theme(page,'dark','system');
  check(JSON.stringify(await geometry())===JSON.stringify(light),'Theme moved the device viewport or resized panel tabs');
  await settings();
  const desktop=page.viewportSize();
  for(const size of [{width:320,height:568},{width:390,height:844},{width:844,height:390},desktop]){
    await page.setViewportSize(size);
    const fits=await page.locator('.v3-settings-dialog').evaluate(dialog=>{
      const choices=dialog.querySelector('.v3-theme-choices');
      return choices.scrollWidth<=choices.clientWidth+1 && dialog.scrollHeight<=dialog.clientHeight+1 &&
        dialog.scrollWidth<=dialog.clientWidth+1 && [...choices.querySelectorAll('label')].every(el=>el.clientWidth>0);
    });
    check(fits,'Settings overflow at '+size.width);
  }
  await select('light');
  await theme(page,'light','light');
  await page.keyboard.press('ArrowRight');
  await theme(page,'dark','dark');
  await page.emulateMedia({colorScheme:'light'});
  await close();
  await page.locator('[data-workspace=program]').click();
  const editor=page.locator('.cm-content:visible').first();
  await editor.waitFor();
  const file=await page.evaluate(()=>aiespWorkbench.sourceSelection.path);
  const original=await editor.innerText();
  await editor.click();
  await page.keyboard.press('Home');
  await page.keyboard.insertText('/* theme probe */');
  await settings();
  await select('system');
  await theme(page,'light','system');
  await select('dark');
  await theme(page,'dark','dark');
  await close();
  check((await editor.innerText()).includes('/* theme probe */'),'Source edit lost on theme change');
  check(await page.evaluate(()=>aiespWorkbench.sourceSelection.path)===file,'Active file changed');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+z');
  check(await editor.innerText()===original,'Editor undo history was reset');
  await page.addInitScript(()=>{
    window.bootThemes=[];
    function sample(){
      const start=document.getElementById('v3-startup');
      if(start&&start.getBoundingClientRect().height)window.bootThemes.push([document.documentElement.dataset.theme,getComputedStyle(start).backgroundColor]);
      if(!window.aiespWorkbench)requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await page.reload();
  await ready(page);
  await theme(page,'dark','dark');
  const samples=await page.evaluate(()=>window.bootThemes);
  check(samples.length>0&&samples.every(([choice,bg])=>choice==='dark'&&Number(bg.match(/\d+/)?.[0])<70),'Startup flashed a light theme');
  const peer=await page.context().newPage();
  try{
    await peer.emulateMedia({colorScheme:'dark'});
    await peer.goto(page.url());await ready(peer);
    await theme(peer,'dark','dark');
    await settings();
    await select('light');
    await theme(peer,'light','light');
    await select('system');
    await theme(page,'light','system');
    await theme(peer,'dark','system');
  } finally {await peer.close();}
  await page.emulateMedia({colorScheme:'dark'});
  await theme(page,'dark','system');
  await close();
  return {passed:true,bootFrames:samples.length,editorUndo:true,crossTab:true};
}

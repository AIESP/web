// Use a fresh zh-CN v3 browser context with system theme and the bundled
// servo bench firmware. This is a UI/worker check, not a hardware test.
async page=>{
  const assert=(value,message)=>{if(!value)throw Error(message);};
  const call=(name,args={})=>page.evaluate(async([name,args])=>{
    try{return await aiespWorkbench.execute(name,args);}
    catch(error){throw Error(name+' '+error.code+' '+error.message);}
  },[name,args]);
  const panel=id=>page.evaluate(id=>{aiespWorkbench.openPanel(id);aiespWorkbench.showWorkspace();},id);
  const theme=async name=>{
    await page.emulateMedia({colorScheme:name});
    await page.waitForFunction(name=>document.documentElement.dataset.theme===name,name);
  };
  const contrast=(node,theme)=>{
    const rgba=value=>value.match(/[\d.]+/g).map(Number);
    function behind(element){
      const [r,g,b,a=1]=rgba(getComputedStyle(element).backgroundColor);
      if(a===1)return [r,g,b];
      const base=behind(element.parentElement);
      return [r,g,b].map((v,i)=>a*v+(1-a)*base[i]);
    }
    const luminance=rgb=>rgb.slice(0,3).reduce((sum,byte,i)=>{
      const v=byte/255;
      return sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    },0);
    if(node.clientWidth<=0||node.scrollWidth>node.clientWidth+1)throw Error('Clipped '+node.className);
    let minimum=Infinity;
    for(const el of node.querySelectorAll('summary,strong,span,p,dt,dd,code')){
      if(!el.textContent.trim()||!el.getClientRects().length)continue;
      const background=luminance(behind(el)),ink=luminance(rgba(getComputedStyle(el).color));
      const ratio=(Math.max(ink,background)+.05)/(Math.min(ink,background)+.05);
      if(theme==='dark'?background>.2:background<.7)throw Error('Wrong '+theme+' background behind '+el.textContent);
      if(!(ratio>=4.5))throw Error(theme+' contrast '+ratio+' for '+el.textContent);
      minimum=Math.min(minimum,ratio);
    }
    if(!Number.isFinite(minimum))throw Error('No visible text in '+node.className);
    return +minimum.toFixed(2);
  };
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  await page.locator('.v3-project-button').click();
  await page.locator('[data-project-action="new"]').click();
  const starter=page.locator('.v3-starter-dialog');
  await starter.locator('input[value="servo-bench"]').check();
  await starter.getByRole('button',{name:'确定',exact:true}).click();
  await page.locator('.v3-motion-panel .ps-viewport canvas').waitFor({timeout:20000});
  await page.waitForFunction(()=>!document.querySelector('.v3-project-progress,#v3-header[inert]'));
  await call('firmware_load',{source:'project',controllerId:'primary'});
  try{
    await call('run_start');
    await page.evaluate(async()=>{await espTester.waitFor({port:'uart0',serialIncludes:'BENCH angle=',timeoutMs:22000});});
  }finally{
    if(await page.evaluate(async()=>(await espTester.observe()).status==='running'))await call('run_pause');
  }
  const initial=await page.evaluate(async()=>{
    const state=await espTester.observe();
    return {status:state.status,limits:state.hardwareDiagnostics?.limits,project:aiespWorkbench.getProject().projectId};
  });
  assert(initial.status==='paused'&&initial.limits?.some(line=>line.startsWith('PM1 wake/sleep')),'Expected raw StopWatch worker limits at pause');
  await panel('environment');
  const tools=page.locator('.v3-environment-panel'),card=tools.locator('.hardware-diagnostics');
  await card.locator('summary').click();
  const limits=await card.locator('.hardware-check-limits').innerText();
  for(const word of ['PM1','唤醒','休眠','重试','实机','I²C','GPIO','CO5300','亮度'])assert(limits.includes(word),'Missing '+word);
  assert(!/wake\/sleep|analog power|nominal controller|physical brightness/.test(limits),'Raw worker limits in Chinese UI');
  const controls=tools.locator('details.connection-tools').filter({hasText:'电源与配件控制'});
  await controls.locator('summary').click();
  const guide=await controls.innerText();
  assert(guide.includes('StopWatch')&&guide.includes('暂不支持调节虚拟电源')&&guide.includes('端口配件'),'Empty control scope');
  const results=[];
  for(const mode of ['dark','light']){
    await theme(mode);
    results.push({theme:mode,diagnostics:await card.evaluate(contrast,mode),controls:await controls.evaluate(contrast,mode)});
  }
  await controls.getByRole('button',{name:'打开对象属性'}).click();
  const properties=page.locator('.v3-properties-panel');
  await properties.waitFor();
  assert(await page.locator('#accessory-list').count()===1&&await properties.locator('#accessory-list').count()===1,'Duplicate or missing live controls');
  await properties.getByRole('button',{name:'浏览配件'}).click();
  const angle=page.locator('[data-owner-controller="primary"][data-object-id="angle"] .v3-object');
  await angle.click();
  const route=page.locator('.ps-route-summary');
  await route.filter({hasText:/as5600.*angle/i}).waitFor();
  await route.getByRole('button',{name:'查看信号'}).click();
  await page.locator('.v3-scope-values output[data-signal-id="sensor:angle:angle"]').waitFor();
  await panel('properties');
  const selected=properties.locator('.v3-selected-peripheral');
  await selected.waitFor();
  const description=await properties.innerText();
  assert(/as5600.*angle/i.test(description)&&description.includes('0x36')&&description.includes('查看信号')&&
    !description.includes('连接 GPS'),'System selection lost or mistaken for a missing port accessory');
  for(const item of results){
    await theme(item.theme);
    item.properties=await properties.evaluate(contrast,item.theme);
  }
  await selected.getByRole('button',{name:'查看机械结构'}).click();
  await route.filter({hasText:/as5600.*angle/i}).waitFor();
  assert(await page.evaluate(async initial=>{
    const current=await espTester.observe();
    return current.status==='paused'&&aiespWorkbench.getProject().projectId===initial.project&&
      JSON.stringify(current.hardwareDiagnostics?.limits)===JSON.stringify(initial.limits);
  },initial),'Inspecting the panels must preserve the paused project and raw worker evidence');
  return {passed:true,minimumContrast:results,signal:'sensor:angle:angle',status:'paused'};
}

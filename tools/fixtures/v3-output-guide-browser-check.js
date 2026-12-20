// Fresh isolated zh-CN profile, ?workbench=3&example=none, assembled local assets.
async page=>{
  const check=(ok,why)=>{if(!ok)throw Error(why);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const action=(root,name)=>root.getByRole('button',{name,exact:true});
  const focusDevice=async()=>{
    await page.evaluate(()=>{aiespWorkbench.openPanel('device');aiespWorkbench.showWorkspace();});
    await page.locator('#view-2d').click();
  };
  const guide=page.locator('.v3-workflow-guide');
  const step=async name=>{
    const help=action(page,'帮助与说明');
    if(!await help.isVisible())await page.locator('.v3-more').click();
    await help.click();
    const label=await guide.innerText();
    check(label.includes('已设起点')&&label.includes('CSV'),'Guide reads the applied start and explains what survives a reload');
    await action(guide,name).click();
    await guide.waitFor({state:'detached'});
  };
  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground);
  await page.locator('#v3-project-menu-button').click();
  await page.getByRole('menuitem',{name:'新建项目',exact:true}).click();
  await page.locator('.v3-starter-dialog [name=starter][value=servo-bench]').check();
  await page.locator('.v3-starter-dialog .v3-primary').click();
  await page.locator('.v3-motion-panel canvas').first().waitFor();
  await focusDevice();
  const hint=page.locator('#screen-empty[data-bench-output]');
  await hint.waitFor({timeout:10000});
  check(/不显示画面.*启动/.test(await hint.innerText()),'Set expectations before starting');
  const size=page.viewportSize();
  if(size){
    await page.setViewportSize({width:390,height:844});
    await page.waitForFunction(()=>aiespWorkbench.band==='mobile');
    await focusDevice();
    check(await hint.evaluate(el=>el.innerText.includes('不显示画面')&&el.closest('.transport').scrollWidth<=el.closest('.transport').clientWidth+1),
      'Mobile guidance and action buttons fit');
    await page.setViewportSize(size);
    await page.waitForFunction(()=>aiespWorkbench.band!=='mobile');
    await focusDevice();
  }
  await action(hint,'查看串口').click();
  const port=page.locator('#serial-port');
  await port.waitFor();
  check(await port.inputValue()==='uart0'&&(await call('run_read')).status==='configured','Opening the console does not start the guest');
  await port.selectOption('uart1');
  await focusDevice();
  await page.locator('#start-runtime').click();
  try{
    await page.waitForFunction(()=>document.querySelector('#pause-runtime')?.disabled===false,null,{timeout:18000});
    await call('run_assert_serial',{port:'uart0',includes:'BENCH angle=',timeoutMs:22000});
    check(/BENCH angle/.test(await hint.innerText())&&!/等待屏幕/.test(await hint.innerText()),'UART-only firmware guidance while running');
    await action(hint,'查看串口').click();
    await page.waitForFunction(()=>document.querySelector('#serial-port').value==='uart0'&&document.querySelector('#serial-output').innerText.includes('BENCH angle='));
    await focusDevice();
    await action(hint,'机构运动').click();
    await page.locator('.v3-motion-panel').getByRole('button',{name:/^左摆 · /}).click();
    await call('run_assert_serial',{port:'uart0',includes:'BENCH PWM L ESP_OK',timeoutMs:12000});
    await page.waitForFunction(()=>Number.parseFloat(document.querySelector('.ps-motion-readings output')?.textContent.match(/实际 ([^°]+)°/)?.[1])< -15);
  }finally{if((await call('run_read')).status==='running')await call('run_pause');}
  await focusDevice();
  check(/不显示画面.*继续/.test(await hint.innerText()),'Resume hint reflects an actual pause');
  await page.evaluate(()=>aiespWorkbench.showResource('firmware'));
  await page.locator('[data-firmware-tab=library]').click();
  await page.locator('#firmware-select').selectOption('m5stack-stopwatch-official');
  await page.waitForFunction(()=>!document.querySelector('#screen-empty[data-bench-output]')&&document.querySelector('#empty-description').innerText.includes('A+B'));
  check(!await page.locator('.v3-bench-actions').isVisible(),'Official firmware keeps its own display instructions');

  await call('playground_configure',{id:'ground',scenarioId:'straight-lane',parameters:{windSpeedMps:1.2}});
  await call('project_save');
  await page.reload();
  await page.waitForFunction(()=>window.aiespWorkbench?.getProject().workspace.playground?.scenarioId==='straight-lane');
  const applied=()=>page.evaluate(()=>aiespWorkbench.getProject().workspace.playground);
  const before=await applied();
  await step('环境与光照');
  const wind=page.locator('input[name=windSpeedMps]');
  await wind.waitFor();
  check(await wind.inputValue()==='1.2'&&await wind.evaluate(el=>document.getElementById(el.getAttribute('aria-describedby')).innerText.includes('风阻')),
    'Reopened the saved environment with field-specific help');
  await step('照片与视频');
  const box=page.locator('.v3-playground-camera'),viewer=page.locator('.v3-camera-preview[open]');
  const enlarge=action(box,'放大预览');
  await action(box,'拍照').click();
  await enlarge.click();
  check(await viewer.locator('img').evaluate(el=>el.src===document.querySelector('.v3-playground-camera img').src),
    'Enlargement keeps the exact captured frame');
  await page.keyboard.press('Escape');
  await viewer.waitFor({state:'hidden'});
  await action(box,'预览视频').click();
  await page.waitForFunction(()=>document.querySelector('.v3-playground-camera video').readyState>=2);
  await enlarge.click();
  await page.waitForFunction(()=>document.querySelector('.v3-camera-preview[open] video')?.readyState>=2);
  check(await viewer.locator('video').evaluate(el=>{
    const small=document.querySelector('.v3-playground-camera video');
    return el.srcObject===small.srcObject&&el.clientWidth>small.clientWidth;
  }),'Large preview uses the original MediaStream');
  const track=await box.locator('video').evaluateHandle(el=>el.srcObject.getVideoTracks()[0]);
  await action(viewer,'收起预览').click();
  check(await track.evaluate(value=>value.readyState==='live'),'Collapsing preserves the live stream');
  await enlarge.click();
  await action(viewer,'关闭视频').click();
  check(await track.evaluate(value=>value.readyState==='ended')&&await enlarge.isHidden(),'Stop releases the video track');
  await track.dispose();
  check(JSON.stringify(before)===JSON.stringify(await applied()),'Guide and preview do not change start, weather or mounts');
  return {passed:true,bench:'UART0 / BENCH PWM L ESP_OK / angle < -15°',venue:before.id,scenario:before.scenarioId,wind:before.parameters.windSpeedMps};
}

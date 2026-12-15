// Fresh zh-CN v3 profile with the bundled WASM, ROM and starter projects.
// Exercises real ESP32-S3 UART, I²C, actuator response and a saved copy.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const project=()=>page.evaluate(()=>aiespWorkbench.getProject().projectId);
  const header=page.locator('.v3-project-button');
  const menu=async name=>{
    await header.click();
    await page.getByRole('menuitem',{name,exact:true}).click();
  };
  const ok=()=>page.getByRole('dialog').getByRole('button',{name:'确定',exact:true}).click();
  const open=async name=>{
    await menu('打开项目');
    await page.getByRole('dialog').getByRole('button',{name,exact:true}).click();
    await page.waitForFunction(name=>document.querySelector('.v3-project-button').innerText.includes(name),name);
  };
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject().models?.length);
  const original=await project();
  await menu('新建项目');
  await page.locator('[name="starter"][value="servo-bench"]').check();
  await ok();
  const box=page.locator('.v3-motion-panel'),canvas=box.locator('.ps-viewport canvas');
  await canvas.waitFor({timeout:15000});
  const bench=await project(),name=(await header.innerText()).replace('⌄','').trim();
  const fw=await call('firmware_status');
  check(bench!==original&&fw.buildState==='current'&&fw.builtTickHz===1000,'Starter must use its own verified image');
  const commands=(await call('serial_commands_read')).items;
  check(commands.length===6&&commands[0].port==='uart0'&&commands[0].data==='L','UART profile');
  const trigger=label=>box.getByRole('button',{name:new RegExp('^'+label+' · ')});
  check(await trigger('左摆').isDisabled(),'Must not send before running');
  await box.getByRole('button',{name:'关节曲线'}).click();
  await page.getByRole('button',{name:/^▶ 启动/}).click();
  const angles=[];
  try{
    await page.waitForFunction(()=>!document.querySelector('[aria-label="暂停仿真"]')?.disabled,null,{timeout:12000});
    await call('run_assert_serial',{includes:'BENCH angle=',port:'uart0',timeoutMs:22000});
    for(const [label,c] of [['左摆','L'],['右摆','R']]){
      await trigger(label).click();
      await call('run_assert_serial',{port:'uart0',includes:'BENCH PWM '+c+' ESP_OK',timeoutMs:12000});
      await page.waitForFunction(c=>Number.parseFloat(document.querySelector('.ps-motion-readings output')?.textContent.match(/实际 ([^°]+)°/)?.[1])*(c==='L'?-1:1)>15,c,{timeout:12000});
      const {signals}=await call('run_signals',{instanceId:'angle'});
      const measured=signals.find(item=>item.id==='sensor:angle:angle');
      check(measured&&(c==='L'?-1:1)*measured.value>10,'Angle sensor must follow each command');
      angles.push(measured.value);
    }
  }finally{await call('run_pause');}
  // Select the real wheel mesh instead of changing the joint dropdown.
  const bounds=await canvas.boundingBox();
  await canvas.click({position:{x:bounds.width*.225,y:bounds.height*.54}});
  await page.waitForFunction(()=>document.querySelector('.ps-motion-info select').value==='axle');
  await page.waitForFunction(()=>!!document.querySelector('.v3-scope-values output[data-signal-id="joint:axle:speed"]'));
  check((await box.locator('.ps-motion-info strong').innerText()).includes('wheel'),'Wheel motion relation');
  await box.getByRole('button',{name:'放大机构'}).click();
  // Leave the arm selected, just as when the bench is first opened. A
  // wheel leaving the viewport must be discoverable without knowing "axle".
  await box.locator('.ps-motion-info select').selectOption('tilt');
  const locate=box.getByRole('button',{name:'找回并跟随车轮'});
  const track=box.getByRole('button',{name:'跟随关节',exact:true});
  await call('run_start');
  let wheel;
  try{
    await trigger('转轮').click();
    await call('run_assert_serial',{port:'uart0',includes:'BENCH PWM W ESP_OK',timeoutMs:12000});
    const start=(await call('run_read')).system.time;
    await locate.click({timeout:12000});
    await page.waitForFunction(()=>document.querySelector('.ps-motion-info select').value==='axle'&&
      document.querySelector('.v3-scope-values output[data-signal-id="joint:axle:speed"]'));
    check(await track.getAttribute('aria-pressed')==='true'&&!await locate.isVisible(),'Follow wheel from offscreen');
    // Use guest time. Slow hosts and background tabs can lag the wall clock.
    const deadline=Date.now()+90000;
    let end=await call('run_read');
    while(end.status==='running' && end.system.time-start<30 && Date.now()<deadline){
      await page.waitForTimeout(750);
      end=await call('run_read');
    }
    check(end.status==='running'&&!end.lastError&&!await page.locator('#workbench-error').count(),'Unexpected runtime stop');
    check(end.system.time-start>=30,'Wheel endurance must span 30 seconds of guest time');
    wheel=end.system.joints.find(j=>j.id==='axle').speedRadS;
    check(wheel>3 && end.system.bodies.find(b=>b.id==='sled').positionM[0]<-2.8,'Wheel must spin at the end stop');
    await trigger('停轮').click();
    await call('run_assert_serial',{port:'uart0',includes:'BENCH PWM S ESP_OK',timeoutMs:12000});
    const stoppedAt=Date.now();
    let stopped;
    do {
      await page.waitForTimeout(200);
      stopped=await call('run_read');
    } while(stopped.status==='running' && Math.abs(stopped.system.joints.find(j=>j.id==='axle').speedRadS)>=0.15 &&
      Date.now()-stoppedAt<5000);
    check(stopped.status==='running'&&Math.abs(stopped.system.joints.find(j=>j.id==='axle').speedRadS)<0.15,
      'S must physically stop the wheel without stopping the firmware');
    await track.click();
    check(await track.getAttribute('aria-pressed')==='false','Exit follow mode');
  }finally{if((await call('run_read')).status==='running')await call('run_pause');}
  await box.getByRole('button',{name:'常用指令'}).click();
  const dialog=page.locator('.v3-commands-dialog');
  await dialog.getByLabel('按钮名称',{exact:true}).first().fill('偏左');
  await dialog.getByRole('button',{name:'保存指令'}).click();
  await dialog.waitFor({state:'hidden'});
  await trigger('偏左').waitFor();
  const edited=(await call('serial_commands_read')).items;
  check(edited[0].label==='偏左'&&edited[0].data==='L','Saved command editor');
  await call('project_save');
  const fork=await call('project_create',{starter:'copy',name:'工具创建的实验台'});
  check(fork.persistent&&!fork.opened&&fork.projectId!==bench&&await project()===bench,'Tools save an independent project without switching');
  const blank=await call('project_create',{starter:'blank',name:'空白测试',productId:'m5stack-k010-v11'});
  check(blank.projectId!==fork.projectId&&await project()===bench,'Tool blank project');
  await menu('另存为副本');
  await page.getByRole('dialog').getByRole('textbox',{name:'项目名称',exact:true}).fill('手动复制的实验台');
  await ok();
  await page.waitForFunction(bench=>aiespWorkbench.getProject().projectId!==bench,bench);
  await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
  const savedCopy=await project();
  check((await call('firmware_status')).buildState==='current','Copy retains the valid build');
  await call('serial_commands_set',{items:edited.slice(1)});
  check((await call('serial_commands_read')).items.length===5,'New project can change its own buttons');
  await call('project_save');
  await open(name);
  check(await project()===bench&&(await call('serial_commands_read')).items.length===6,'Original commands survived copying');
  await open('手动复制的实验台');
  check(await project()===savedCopy&&(await call('serial_commands_read')).items.length===5,'Saved copy reopens with independent buttons');
  await open('空白测试');
  const empty=await call('firmware_status');
  check(empty.productId==='m5stack-k010-v11'&&empty.buildState==='missing'&&(await call('serial_commands_read')).items.length===0,'Blank Core2 must not inherit servo firmware or commands');
  await open('Stackoma V6');
  check(await project()===original,'Default project still opens');
  return {passed:true,angles,wheel,commands:commands.length,independentProjects:5};
}

// Use a task-owned browser profile with the default Stackoma example.
// Loads and runs the two real example guests, then pauses both in finally.
async page => {
  const check=(value,message)=>{if(!value)throw Error(message);};
  await page.waitForFunction(()=>!!window.aiespWorkbench);
  await page.evaluate(async()=>{
    const w=aiespWorkbench;w.openPanel('device');
    await w.execute('firmware_load',{controllerId:'primary',source:'project'});
    await w.execute('run_start',{});
    w.showResource('firmware');
  });
  try {
    await page.waitForFunction(async()=>{
      const w=aiespWorkbench,a=await w.execute('run_read',{controllerId:'primary'}),b=await w.execute('run_read',{controllerId:'chassis'});
      return a.status==='running'&&b.status==='running'&&a.serial?.uart0?.includes('HEAD BOOT')&&b.serial?.uart0?.includes('CHASSIS STATUS');
    });
    const before=await page.evaluate(async()=>Promise.all(['primary','chassis'].map(controllerId=>aiespWorkbench.execute('run_read',{controllerId}))));
    await page.getByRole('combobox',{name:'固件目标',exact:true}).selectOption('chassis');
    check((await page.locator('.v3-target-firmware-heading').innerText()).includes('Core2'),'Selected panel shows Core2');
    await page.waitForFunction(()=>document.querySelector('.v3-target-serial-output')?.textContent.includes('CHASSIS STATUS'));
    await page.screenshot({path:'output/playwright/v3-firmware/firmware-two-guests-integrated-1212.png'});
    await page.getByRole('button',{name:'暂停此主控',exact:true}).click();
    await page.waitForFunction(async()=>(await aiespWorkbench.execute('run_read',{controllerId:'chassis'})).status==='paused');
    const paused=await page.evaluate(async()=>Promise.all(['primary','chassis'].map(controllerId=>aiespWorkbench.execute('run_read',{controllerId}))));
    await page.waitForFunction(async time=>(await aiespWorkbench.execute('run_read',{controllerId:'primary'})).time>time,paused[0].time);
    const after=await page.evaluate(async()=>Promise.all(['primary','chassis'].map(controllerId=>aiespWorkbench.execute('run_read',{controllerId}))));
    check(after[1].time===paused[1].time,'Core2 clock is frozen');
    check(after[0].time>paused[0].time,'StackChan clock continues');
    check(JSON.stringify(before.map(x=>x.firmware))===JSON.stringify(after.map(x=>x.firmware)),'Each firmware identity stays intact');
    await page.getByRole('combobox',{name:'固件目标',exact:true}).selectOption('primary');
    await page.waitForFunction(()=>document.querySelector('.v3-target-serial-output')?.textContent.includes('HEAD BOOT'));
    check(!(await page.locator('.v3-target-serial-output').innerText()).includes('CHASSIS STATUS'),'Primary log does not show secondary output');
    return {passed:true,clocks:{before:before.map(x=>x.time),paused:paused.map(x=>x.time),after:after.map(x=>x.time)},
      firmware:after.map(x=>({board:x.board,hash:x.firmware?.artifacts?.[0]?.sha256})),independentLogs:true};
  } finally {await page.evaluate(()=>aiespWorkbench.execute('run_pause',{}));}
}

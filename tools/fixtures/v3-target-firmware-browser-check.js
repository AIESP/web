// Use a task-owned browser profile with the default Stackoma example.
// Loads and runs the two real example guests, then pauses both in finally.
async page => {
  const check=(value,message)=>{if(!value)throw Error(message);};
  const waitForGuests=(phase,baseline)=>page.evaluate(async({phase,baseline})=>{
    const deadline=Date.now()+15_000;let previous;
    while(Date.now()<deadline){
      const states=await Promise.all(['primary','chassis'].map(controllerId=>aiespWorkbench.execute('run_read',{controllerId})));
      const clocks=states.every(state=>Number.isFinite(state.time));
      if(phase==='boot'&&clocks&&states.every(state=>state.status==='running')&&states[0].serial?.uart0?.includes('HEAD BOOT')&&states[1].serial?.uart0?.includes('CHASSIS STATUS'))return states;
      if(phase==='paused'&&clocks&&states[0].status==='running'&&states[1].status==='paused'&&previous?.[1].time===states[1].time)return states;
      if(phase==='progress'&&clocks&&states[0].status==='running'&&states[0].time>baseline[0].time+.05&&states[1].status==='paused'&&states[1].time===baseline[1].time)return states;
      previous=states;await new Promise(resolve=>setTimeout(resolve,150));
    }
    throw Error(`Timed out waiting for independent guest clocks: ${phase}`);
  },{phase,baseline});
  await page.waitForFunction(()=>!!window.aiespWorkbench);
  await page.evaluate(async()=>{
    const w=aiespWorkbench;w.openPanel('device');
    await w.execute('firmware_load',{controllerId:'primary',source:'project'});
    await w.execute('run_start',{});
    w.showResource('firmware');
  });
  try {
    const before=await waitForGuests('boot');
    await page.getByRole('combobox',{name:'固件目标',exact:true}).selectOption('chassis');
    check((await page.locator('.v3-target-firmware-heading').innerText()).includes('Core2'),'Selected panel shows Core2');
    await page.waitForFunction(()=>document.querySelector('.v3-target-serial-output')?.textContent.includes('CHASSIS STATUS'));
    await page.screenshot({path:'output/playwright/v3-firmware/firmware-two-guests-integrated-1212.png'});
    await page.getByRole('button',{name:'暂停此主控',exact:true}).click();
    // The worker's pause acknowledgement can precede its final cached stats
    // event. Establish a settled clock before asserting independent progress.
    const paused=await waitForGuests('paused');
    const after=await waitForGuests('progress',paused);
    check(after[1].time===paused[1].time,'Core2 clock is frozen');
    check(after[0].time>paused[0].time,`StackChan clock continues (${paused[0].time} → ${after[0].time}; ${after[0].status})`);
    check(JSON.stringify(before.map(x=>x.firmware))===JSON.stringify(after.map(x=>x.firmware)),'Each firmware identity stays intact');
    await page.getByRole('combobox',{name:'固件目标',exact:true}).selectOption('primary');
    await page.waitForFunction(()=>document.querySelector('.v3-target-serial-output')?.textContent.includes('HEAD BOOT'));
    check(!(await page.locator('.v3-target-serial-output').innerText()).includes('CHASSIS STATUS'),'Primary log does not show secondary output');
    return {passed:true,clocks:{before:before.map(x=>x.time),paused:paused.map(x=>x.time),after:after.map(x=>x.time)},
      firmware:after.map(x=>({board:x.board,hash:x.firmware?.artifacts?.[0]?.sha256})),independentLogs:true};
  } finally {await page.evaluate(()=>aiespWorkbench.execute('run_pause',{}));}
}

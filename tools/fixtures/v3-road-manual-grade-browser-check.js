// Run on a fresh desktop Pro demo=stackoma-road-series#space=build&panel=device.
// A manual drive does not place the vehicle again or issue a course verdict.
async page=>{
  const check=(value,why)=>{if(!value)throw Error(why);};
  const call=(name,args)=>page.evaluate(([n,a])=>window.aiespWorkbench.execute(n,a),[name,args]);
  const sample=()=>page.evaluate(()=>{
    const w=window.aiespWorkbench,s=w.playground.vehicleSample();
    return {id:s.scenarioId,t:s.timeS,phase:s.phase,p:s.positionM,speed:s.speedMps,trial:w.playground.lap.status().active,
      feedback:document.querySelector('.v3-drive-bar output')?.textContent};
  });
  const manual=text=>page.locator('.v3-drive-actions').getByRole('button',{name:text,exact:true});
  const message=text=>page.waitForFunction(text=>document.querySelector('.v3-drive-bar output')?.textContent.includes(text),
    text,{timeout:40000});
  const delta=(a,b)=>Math.hypot(b.p[0]-a.p[0],b.p[2]-a.p[2]);
  await page.waitForFunction(()=>window.aiespWorkbench?.playground&&document.querySelector('#scene-mount[data-imported-mesh-preview]'));
  check(new URL(page.url()).searchParams.get('demo')==='stackoma-road-series','Open a separate, idle road demo');
  check(!(await sample()).trial,'A road test is in progress');
  await page.getByRole('button',{name:'仿真',exact:true}).click();
  await call('playground_configure',{id:'ground',scenarioId:'grade-control'});
  await page.waitForFunction(()=>window.aiespWorkbench.playground.vehicleSample().scenarioId==='grade-control');
  const forward=manual('前进'),stop=manual('停车');
  check((await forward.getAttribute('title'))?.includes('先驻坡'),'Show the manual hill-start sequence');
  const result={};
  for(const mode of ['short','cancel','pause','forward']){
    const first=await sample();
    await (mode==='short'?manual('短程演示'):forward).click();
    if(mode==='cancel'){
      await message('正在驻坡');
      await stop.click();
    }else{
      await message('底盘已接收行驶指令');
    }
    const start=await sample();
    if(mode==='pause'){
      await page.locator('#pause-runtime').click();
      await page.waitForFunction(()=>window.aiespWorkbench.playground.vehicleSample().phase==='paused');
      const paused=await sample();
      await stop.click();
      await message('继续仿真后将先驻坡');
      const waiting=await sample();
      check(paused.t===waiting.t&&waiting.phase==='paused','Stop silently resumed a guest');
      await page.locator('#start-runtime').click();
    }
    await message('已停车 · 驻坡已确认');
    const end=await sample();
    check(end.id==='grade-control'&&!end.trial&&end.phase==='running','Manual run changed course or started a test');
    check(end.speed<=.08,'Parking indicated on a moving chassis');
    await page.waitForFunction(t=>window.aiespWorkbench.playground.vehicleSample().timeS>=t,end.t+.6);
    const held=await sample(),moved=delta(start,end),drift=delta(end,held);
    check(drift<=.03,'Vehicle kept rolling after parking');
    check(await forward.isEnabled()&&await stop.isEnabled(),'Drive controls did not recover');
    check(mode==='forward'?end.t-start.t>=10&&moved>2:mode==='short'?end.t-start.t>=2.4&&moved>.5:delta(first,end)<.6,
      'Unexpected travel during '+mode+' '+moved);
    const board=await call('run_read',{controllerId:'chassis'});
    check(/STACKOMA CHASSIS STATUS state=0 .*posture=2 /.test(board.serial.uart0),'No chassis parking feedback');
    result[mode]={start,end,moved,drift};
  }
  await page.locator('#pause-runtime').click();
  await page.waitForFunction(()=>window.aiespWorkbench.playground.vehicleSample().phase==='paused');
  return result;
}

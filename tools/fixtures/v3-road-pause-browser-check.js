// Open ?workbench=pro&demo=stackoma-road-series in a fresh browser context.
// The original project must never be used as a test fixture.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  const read=()=>page.evaluate(async()=>{
    const w=aiespWorkbench,s=w.playground.lap.status(),g=await w.execute('run_controllers');
    return {stage:s.stage,id:s.currentScenarioId,reason:s.reason,passed:s.passed,
      clocks:g.targets.map(t=>[t.id,t.status,t.time]),time:s.totalSimTimeS,
      paused:s.simulationPaused,ack:s.wheelStopConfirmed,stopped:s.stopped,
      error:document.querySelector('dialog[open] pre')?.textContent?.slice(0,100)};
  });
  const wait=async(stage,timeout=15000)=>{
    await page.waitForFunction(stage=>{
      const current=window.aiespWorkbench?.playground?.lap?.status().stage;
      return current===stage||['failed','interrupted','passed'].includes(current);
    },stage,{timeout});
    const s=await read();
    check(s.stage===stage&&!s.error&&s.id==='straight-lane',stage+' '+JSON.stringify(s));
    return s;
  };
  check(new URL(page.url()).searchParams.get('demo')==='stackoma-road-series','Use the isolated series demo');
  try{
    await wait('driving',120000);
    await page.locator('#pause-runtime').click();
    const paused=await wait('paused');
    check(paused.paused&&!paused.stopped&&!paused.ack&&paused.clocks.length===2&&paused.clocks.every(([,status,t])=>status==='paused'&&Number.isFinite(t)),'Both guests pause');
    // Cover several steering deadlines. Neither guest may advance or receive
    // an invalid steering command after the head has accepted the pause.
    await page.waitForTimeout(650);
    const held=await read();
    check(JSON.stringify(held)===JSON.stringify(paused),'Hold position, session and clocks while paused');
    const blocked=await page.evaluate(()=>aiespWorkbench.execute('run_start',{controllerId:'chassis'})
      .then(()=>null,e=>e.code));
    check(blocked==='LAP_IN_PROGRESS','Single-controller intervention stays blocked');
    await page.locator('#start-runtime').click();
    await wait('driving');
    await page.waitForFunction(t=>aiespWorkbench.playground.lap.status().totalSimTimeS>t+.5,paused.time,{timeout:10000});
    const resumed=await read();
    check(!resumed.paused&&resumed.clocks.every(([id,status,t])=>status==='running'&&t>paused.clocks.find(c=>c[0]===id)[2]),'Both guests continue');
    await page.locator('#pause-runtime').click();
    await wait('paused');
    await page.locator('.v3-lap-stop:visible').click();
    const stopped=await wait('interrupted',25000);
    check(!stopped.passed&&stopped.paused&&stopped.stopped&&stopped.ack&&stopped.reason==='cancelled',
      'A stop during pause requires real acknowledgement, never a pass '+JSON.stringify(stopped));
    return {paused,resumed,stopped};
  }finally{
    await page.evaluate(async()=>{
      const w=window.aiespWorkbench;
      if(w?.playground?.lap?.status().active)await w.execute('playground_lap_stop',{scope:'lap'});
    });
  }
}

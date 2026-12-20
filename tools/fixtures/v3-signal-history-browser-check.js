// Use a fresh, disposable zh-CN v3 profile with the bundled project, WASM and ROMs.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const painted=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject().models?.length);
  const original=await page.evaluate(()=>aiespWorkbench.getProject().projectId);
  await page.locator('.v3-project-button').click();
  await page.getByRole('menuitem',{name:'新建项目',exact:true}).click();
  await page.locator('[name="starter"][value="servo-bench"]').check();
  await page.getByRole('dialog').getByRole('button',{name:'确定',exact:true}).click();
  await page.waitForFunction(id=>aiespWorkbench.getProject().projectId!==id&&!document.querySelector('dialog[open]'),original);
  await page.evaluate(()=>{aiespWorkbench.openPanel('sensors');aiespWorkbench.showWorkspace();});
  const panel=page.locator('.v3-sensors-panel'),channel=panel.getByLabel('当前信号');
  const csv=panel.getByRole('button',{name:'CSV',exact:true});
  const count=()=>panel.locator('.v3-scope-graph').evaluate(el=>el.hidden?0:el.querySelector('polyline:last-child').points.numberOfItems);
  const waitForPoints=n=>page.waitForFunction(n=>{
    const graph=document.querySelector('.v3-scope-graph');
    return graph&&!graph.hidden&&graph.querySelector('polyline:last-child').points.numberOfItems>=n;
  },n,{timeout:30000});
  const save=async axis=>{
    const [file]=await Promise.all([page.waitForEvent('download'),csv.click()]);
    try{
      const index=axis==='Y'?1:0;
      check(file.suggestedFilename()==='aiesp-primary-imu-'+index+'-acceleration-'+axis+'-g.csv','Incorrect CSV name');
      let text='';
      for await(const chunk of await file.createReadStream())text+=chunk.toString();
      const [head,...lines]=text.trimEnd().split('\r\n');
      check(head==='"timeS","imu:'+index+' (g)"','CSV compatibility');
      const times=lines.map(line=>{
        const [time,value]=JSON.parse('['+line+']');
        check(value===String(index),'Unexpected acceleration on axis '+axis);
        return Number(time);
      });
      check(times.length===await count()&&times.length>1&&times.length<=320,'Graph and CSV lengths differ');
      check(times.every((t,i)=>Number.isFinite(t)&&(!i||t>times[i-1])),'Invalid or repeated timestamp');
      return {text,times};
    }finally{await file.delete();}
  };
  await panel.getByLabel('信号分组').selectOption('device');
  await channel.selectOption('imu:1');
  const preview=await panel.locator('.v3-scope-values').innerText();
  check(preview.includes('1 g')&&preview.includes('预览值')&&await csv.isDisabled(),'Preview must not enter the CSV');
  check((await call('firmware_status',{controllerId:'primary'})).buildState==='current','Missing current bench build');
  try{
    await call('firmware_load',{source:'build',controllerId:'primary'});
    await call('run_start');
    await call('run_assert_serial',{controllerId:'primary',port:'uart0',includes:'BENCH angle=',timeoutMs:30000});
    await waitForPoints(12);
    await call('run_pause');await painted();
    const before=await save('Y');
    await panel.locator('button[data-signal-id="imu:0"]').click();
    check(await panel.locator('.v3-scope-values output').innerText()==='0 g','X must show zero');
    check((await panel.locator('.v3-scope-values').innerText()).includes('恒定 0 g')&&
      await panel.locator('.v3-scope-graph[data-flat]').isVisible(),'Zero samples must show a constant trace');
    const zero=await save('X');
    check(String(zero.times)===String(before.times),'The axes must share the same observation times');
    await channel.selectOption('imu:1');
    check((await save('Y')).text===before.text,'Y history changed while paused');
    await call('run_start');
    await waitForPoints(Math.min(before.times.length+5,320));
    await call('run_pause');await painted();
    await channel.selectOption('imu:0');
    await panel.locator('button[data-signal-id="imu:1"]').click();
    const after=await save('Y');
    const bounds=await panel.getByRole('button',{name:'CSV'}).getAttribute('title');
    check((await panel.locator('.v3-scope-values').innerText()).includes('恒定 1 g')&&
      [after.times[0],after.times.at(-1)].every(time=>bounds.includes(String(time))),'Signal or CSV bounds do not match');
    const retained=after.times.filter(time=>time<=before.times.at(-1));
    check(retained.length>0&&String(retained)===String(before.times.slice(-retained.length))&&
      after.times.at(-1)>before.times.at(-1),'Resume replaced earlier samples');
    await call('run_restart',{paused:true});await painted();
    check(await count()===0,'Restart retained the previous graph');
    return {passed:true,first:before.times[0],paused:before.times.length,resumed:after.times.length,retained:retained.length};
  }finally{if((await call('run_read')).status==='running')await call('run_pause');}
}

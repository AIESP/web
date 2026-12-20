// Fresh v3 workbench profile. Leave a real but incomplete local import in
// the saved example, then open the recovery link with no further actions.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  const ready=tab=>tab.waitForFunction(()=>!!window.aiespWorkbench?.getProject(),null,{timeout:90000});
  await ready(page);
  await page.evaluate(()=>aiespWorkbench.showResource('firmware'));
  const panel=page.locator('.v3-target-firmware:visible');
  await panel.locator('select').first().selectOption('local');
  // Use the real application segment from the verified example, omitting
  // the other three files as in an accidental app-only import.
  const existing=await panel.locator('input[accept=".bin"]').evaluate(async input=>{
    const {createProjectStore}=await import(new URL('./v3/project-storage.js',location.href));
    const store=createProjectStore(),p=aiespWorkbench.getProject();
    try{
      const asset=p.resources.find(r=>p.build.imported.paths.includes(r.id)&&r.path==='stackoma_v6.bin');
      const bytes=await store.getAsset(asset.sha256);
      const transfer=new DataTransfer();
      transfer.items.add(new File([bytes],'app.bin',{type:'application/octet-stream'}));
      input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
      return {id:p.projectId,bytes:bytes.byteLength,sha256:asset.sha256};
    }finally{store.close();}
  });
  const error=page.locator('#workbench-error[open]');
  await error.waitFor({timeout:20000});
  check((await error.locator('pre').textContent()).includes('INCOMPLETE_IMAGE'),'An application is not a ROM image.');
  check(await page.evaluate(()=>aiespWorkbench.getProject().build.imported.format==='build'),'The failed import displaced a working build.');
  await error.locator('.dialog-actions button').click();
  await page.evaluate(async()=>{
    await aiespWorkbench.execute('project_write_file',{path:'tests/before-demo.c',content:'// keep me',expectedContent:null});
    await aiespWorkbench.saveProject({wait:true});
  });
  // Simulate a project saved by the older UI, which accepted that BIN as
  // the entire image. The new import dialog must not be needed to recover it.
  const prior=await page.evaluate(async sha=>{
    const {createProjectStore}=await import(new URL('./v3/project-storage.js',location.href));
    const {forkProjectDocument}=await import(new URL('./v3/project.js',location.href));
    const store=createProjectStore(),p=forkProjectDocument(aiespWorkbench.getProject());
    try{
      p.build.imported={format:'image',bootMode:'rom',paths:[p.resources.find(r=>r.sha256===sha).id]};
      await store.save(p,{expectedRevision:null});
      localStorage.setItem('aiesp:v3:active:'+new URL('.',location).pathname,p.projectId);
      return p.projectId;
    }finally{store.close();}
  },existing.sha256);
  const previous={...existing,id:prior};
  // A tab now has its own pinned project ID. Start from the original,
  // unpinned entry to exercise recovery from the saved active-project key.
  const home=new URL(page.url());home.hash='';
  await page.goto('about:blank');
  await page.goto(home.href,{waitUntil:'domcontentloaded'});await ready(page);
  check(await page.evaluate(()=>aiespWorkbench.getProject().projectId)===prior,'The unpinned entry must open the previous project.');
  await page.evaluate(()=>aiespWorkbench.showResource('firmware'));
  await panel.locator('.v3-target-firmware-actions button').first().click();
  await error.waitFor({timeout:20000});
  check((await error.locator('pre').textContent()).includes('INCOMPLETE_IMAGE'),'Expected the incomplete image rejection.');
  const demo=error.locator('.error-source-link');
  const href=await demo.getAttribute('href');
  check(new URL(href).searchParams.get('demo')==='stackoma-lap'&&new URL(href).hash==='','The recovery link must contain only the fixed demo.');
  const activeId=tab=>tab.evaluate(()=>localStorage.getItem('aiesp:v3:active:'+new URL('.',location).pathname));
  const saved=await activeId(page);
  check(previous.id===saved,'The original project was not saved.');
  const layout=tab=>tab.evaluate(()=>localStorage.getItem('aiesp:v3:layout:'+new URL('.',location).pathname));
  const oldLayout=await layout(page);
  const [tab]=await Promise.all([page.waitForEvent('popup'),demo.click()]);
  try{
    await ready(tab);
    const locked=await tab.evaluate(async()=>{
      const w=aiespWorkbench,initial=w.playground.lap.status(),buttons=['start-runtime','reset-runtime'].map(id=>document.getElementById(id));
      if(!initial.active)return null;
      const disabled=buttons.every(button=>button.disabled);
      buttons.forEach(button=>button.click());
      const blocked=[];
      for(const [name,args] of [['run_restart',{}],['playground_configure',{id:'ground',vehicleScale:3}]]){
        try{await w.execute(name,args);blocked.push('executed');}catch(error){blocked.push(error.code);}
      }
      return {disabled,blocked};
    });
    check(locked?.disabled&&locked.blocked.every(code=>code==='LAP_IN_PROGRESS'),'Startup must own both controllers while still allowing Stop');
    const terminal=await tab.waitForFunction(()=>document.querySelector('#workbench-error[open]')?'dialog':
      ['passed','failed','interrupted'].includes(aiespWorkbench.playground.lap.status().stage)&&'done',null,{timeout:195000});
    check(await terminal.jsonValue()==='done','A firmware error interrupted the demo.');
    const receipt=await tab.evaluate(async()=>{
      const w=aiespWorkbench,p=w.getProject(),s=await w.execute('playground_lap_status');
      const trial=s.trialId&&await w.execute('playground_trial_read',{id:s.trialId,limit:1});
      const serial=await Promise.all(['primary','chassis'].map(async controllerId=>{
        const state=await w.execute('run_read',{controllerId});
        return {status:state.status,line:state.serial.uart0.split('\n').filter(line=>line.includes(controllerId==='primary'?'HEAD STOP confirmed':'CHASSIS STATUS')).at(-1)};
      }));
      return {id:p.projectId,offline:p.workspace.guestNetwork==='offline',build:p.build.imported.format,
        clean:!p.files['tests/before-demo.c'],scene:w.stage==='scene'&&w.space==='simulate'&&w.playground.sceneVisible(),
        measured:trial?.context.controllers.map(c=>c.firmware.some(asset=>asset.sha256?.length===64)),
        passed:s.passed,checkpoints:s.checkpoints,stopped:s.stopped&&s.wheelStopConfirmed&&s.simulationPaused,
        crossed:s.crossed,trial:s.trialId,seconds:s.lapTimeS,courseM:s.lapDistanceM,nativeM:s.nativeLapDistanceM,errorM:s.maxErrorM,
        reason:s.reason,serial};
    });
    check(receipt.offline&&receipt.id!==saved&&receipt.build==='build'&&receipt.clean,'The demo resumed the old project.');
    check(receipt.scene&&receipt.passed&&receipt.stopped&&receipt.crossed&&receipt.trial===1&&receipt.checkpoints===3,'No verified stop: '+JSON.stringify(receipt));
    check(receipt.measured?.length===2&&receipt.measured.every(Boolean)&&receipt.serial.every(s=>s.line&&s.status==='paused'),'Both guests must report a stop.');
    check(await activeId(tab)===saved,'The demo displaced the original project.');
    check(await layout(tab)===oldLayout,'The demo changed the previous workspace layout.');
    const fits=await tab.locator('.v3-lap-panel').evaluate(el=>el.clientWidth>0&&el.scrollWidth<=el.clientWidth+1&&document.body.scrollWidth<=innerWidth+1);
    check(fits,'Lap result clipped.');
    await tab.locator('#v3-project-menu-button').click();
    await tab.locator('[data-project-action="exit"]').click();
    await tab.waitForURL(url=>!url.searchParams.has('demo'));await ready(tab);
    const restored=await tab.evaluate(()=>{
      const p=aiespWorkbench.getProject(),s=p.build.imported;
      return {id:p.projectId,format:s.format,note:p.files['tests/before-demo.c'],sha256:p.resources.find(r=>r.id===s.paths[0])?.sha256,
        state:aiespWorkbench.playground.lap.status().stage};
    });
    check(restored.id===saved&&restored.format==='image'&&restored.sha256===previous.sha256&&restored.note==='// keep me'&&restored.state==='idle','Exiting did not restore the original project and app-only selection.');
    return {...receipt,previousRetained:true,sourceAppBytes:previous.bytes};
  }finally{await tab.close();}
}

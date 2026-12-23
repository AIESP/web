// Fresh zh-CN Stackoma V6 workbench, 1512 × 930 or larger. Use an isolated profile.
// The scene preview is transient. Only the explicit setup action may persist a start.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const reject=(name,args)=>page.evaluate(async ([name,args])=>{
    try{await aiespWorkbench.execute(name,args);return 'accepted';}
    catch(error){return error.code;}
  },[name,args]);
  const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:25000});
  const preset=page.locator('select[aria-label="预设场地"]');
  const area=page.locator('.v3-ground-course');
  const modal=page.locator('.v3-course-browser');
  const open=()=>area.locator('.v3-browse-course').click();
  const signal='signalised-junction',junction='unsignalised-junction';
  const snap=()=>page.evaluate(()=>{
    const w=aiespWorkbench,p=w.getProject(),s=w.playground.observe();
    return {rev:p.revision,projectId:p.projectId,active:s.active,selection:s.presentation.selection,
      eye:s.presentation.observerPose.positionM,vehicle:s.vehicle?.positionM};
  });
  const unchanged=(a,b)=>a.rev===b.rev&&a.projectId===b.projectId&&same(a.active,b.active)&&same(a.vehicle,b.vehicle);
  await wait(()=>!!window.aiespWorkbench?.playground);
  await page.getByRole('button',{name:'场地',exact:true}).first().click();
  await preset.selectOption('ground');
  await wait(()=>aiespWorkbench.playground.observe().measurement?.ready&&aiespWorkbench.stage==='scene');
  const before=await snap();
  for(const picker of [preset,area.locator('[aria-label="项目类别"]'),area.locator('[aria-label="测试项目"]')]){
    check(await picker.evaluate(el=>{
      const style=getComputedStyle(el);
      if(matchMedia('(forced-colors: active)').matches)return style.appearance!=='none';
      return style.appearance==='none'&&style.backgroundImage!=='none'&&style.backgroundPositionY==='50%'&&
        parseFloat(style.paddingInlineEnd)>=parseFloat(style.backgroundSize)+10;
    }),'Playground picker needs a visible, inset chevron');
  }
  await area.locator('[aria-label="项目类别"]').selectOption('junctions');
  const select=area.locator('[aria-label="测试项目"]');
  await select.selectOption(signal);
  const light=await snap();
  await select.selectOption(junction);
  const preview=await snap();
  check(Math.abs(light.eye[0]-32.25)<.01&&Math.abs(preview.eye[0]-179)<.01,'dropdown must move the observer');
  check(unchanged(before,light)&&unchanged(light,preview)&&preview.selection.previewId===junction,'preview changed the project or vehicle');
  await area.getByRole('button',{name:'只查看区域'}).click();
  check(same(await snap(),preview),'manual view must remain an idempotent reframe');
  await open();
  check(await modal.locator('.v3-course-pin').count()===30&&!await modal.locator('canvas').count(),'map should use only small diagrams');
  const search=modal.getByRole('searchbox');
  await search.fill('not-in-any-area');
  check(await modal.locator('.v3-preview-area').isDisabled(),'empty list offered a preview');
  await search.fill('无红绿灯 交叉口');
  const chosen=()=>modal.locator('.v3-course-card[aria-pressed=true]').getAttribute('data-scenario-id');
  const pin=()=>modal.locator('.v3-course-pin[aria-pressed=true]').getAttribute('data-zone-id');
  check(await chosen()===junction&&await pin()==='local-junction','alias did not select the unsignalised area');
  await modal.locator('.v3-course-pin[data-zone-id=town]').click();
  check(await pin()==='town'&&await search.inputValue()==='','map must clear unrelated filters');
  await modal.locator('.v3-course-clear').click();
  await search.fill('路口');
  await modal.locator('[data-scenario-id="'+signal+'"]').click();
  check(await pin()===(await call('playground_course',{scenarioId:signal})).zoneId,'card to map');
  check(same(await snap(),preview),'selecting a card changed the scene without confirming');
  await page.keyboard.press('Escape');
  check(same(await snap(),preview)&&!await modal.count(),'cancelling the map changed the scene');
  await area.locator('.v3-primary').click();
  await wait(id=>aiespWorkbench.playground.observe().active.scenarioId===id&&aiespWorkbench.playground.vehicleSample().ready,junction);
  const applied=await snap();
  check(applied.rev>preview.rev&&Math.abs(applied.vehicle[0]-146.75)<.01&&Math.abs(applied.vehicle[2]+160)<.01,'spawn not applied');
  const launch=page.locator('.v3-drive-actions .v3-road-launch');
  check(await launch.isVisible()&&await launch.getAttribute('data-route')==='road-series'&&
    (await launch.getAttribute('title')).includes('重新定位'),'a road series would reset each start');
  await open();
  await search.fill('路口');
  await modal.locator('[data-scenario-id="'+signal+'"]').click();
  check(await modal.locator('.v3-course-pin.is-applied').getAttribute('data-zone-id')==='local-junction','lost applied marker');
  await modal.locator('.v3-preview-area').click();
  const next=await snap();
  check(next.selection.previewId===signal&&next.selection.activeId===junction&&unchanged(applied,next),'preview replaced applied start');
  await call('playground_view',{mode:'course'});
  const restored=await snap();
  check(restored.selection.selectedId===junction&&unchanged(next,restored),'could not return to the applied course');
  const found=await call('playground_course',{query:'unsignalized intersection',zoneId:'local-junction'});
  check(found.total===1&&found.scenarios[0].id===junction,'tool and map differ');
  const presets=await call('playground_presets');
  check(presets.length===3&&presets.every(p=>p.conditionSets.length===3),'missing conditions');
  const rain=await call('playground_configure',{id:'ground',conditionSet:'rain'});
  const changed=await call('playground_configure',{id:'ground',scenarioId:signal,keepConditions:true});
  check(changed.playground.parameters.rainIntensity===.8&&same(changed.playground.lights,rain.playground.lights),'agent lost weather');
  // Configuration is acknowledged before the new physics epoch publishes a pose.
  await wait(()=>aiespWorkbench.playground.vehicleSample().ready);
  const kept=await snap();
  for(const [name,args,code] of [
    ['playground_configure',{id:'air',keepConditions:true},'INVALID_PLAYGROUND'],
    ['playground_configure',{id:'ground',conditionSet:'turbid'},'INVALID_PLAYGROUND'],
    ['playground_course',{zoneId:'missing-zone'},'INVALID_PLAYGROUND_SCENARIO'],
    ['playground_view',{scenarioId:'missing-test'},'INVALID_PLAYGROUND_SCENARIO'],
    ['playground_view',{scenarioId:signal,zoneId:'local-junction'},'INVALID_VIEW'],
  ])check(await reject(name,args)===code,'expected actionable failure: '+name+' '+code);
  check(same(kept,await snap()),'invalid command mutated state');
  await call('playground_view',{scenarioId:junction});
  await page.evaluate(()=>aiespWorkbench.saveProject().then(()=>true));
  await page.reload({waitUntil:'domcontentloaded'});
  await wait(id=>window.aiespWorkbench?.getProject()?.projectId===id&&aiespWorkbench?.playground?.observe().active?.scenarioId==='signalised-junction',kept.projectId);
  const reopened=await call('playground_status');
  check(same(reopened.active,kept.active)&&!reopened.presentation.selection.previewId,'saved a transient preview or lost weather');
  return {camera:[light.eye,preview.eye],revision:[before.rev,preview.rev,applied.rev],initial:before.vehicle,applied:applied.vehicle,
    persisted:reopened.active.scenarioId,rain:reopened.active.parameters.rainIntensity};
}

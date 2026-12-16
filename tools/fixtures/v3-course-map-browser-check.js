// Exercise the built-in diagrams with no remote assets, geolocation or project data.
// Use the zh-CN default Stackoma workbench in a fresh desktop context.
async page=>{
  const check=(ok,why)=>{if(!ok)throw Error(why);};
  const items=[];
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const preset=page.locator('select[aria-label="预设场地"]');
  const dialog=page.locator('.v3-course-browser');
  const reveal=async()=>{
    if(!await preset.isVisible())await page.locator('.v3-course-badge').click();
  };
  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground);
  await page.getByRole('button',{name:'场地',exact:true}).first().click();
  for(const id of ['ground','air','water']){
    await reveal();
    await preset.selectOption(id);
    await page.waitForFunction(id=>aiespWorkbench.playground.observe().active?.id===id&&aiespWorkbench.stage==='scene',id);
    await reveal();
    const before=await page.evaluate(()=>aiespWorkbench.getProject().revision);
    const {total,zones}=await call('playground_course',{playgroundId:id});
    await page.locator('.v3-browse-course').click();
    const markers=dialog.locator('.v3-course-pin');
    check(await markers.count()===zones.length,'missing area');
    check(!await dialog.locator('canvas').count(),'map allocated a 3D context');
    const active=dialog.locator('.v3-course-card[aria-pressed=true]');
    let tests=0;
    for(const zone of zones){
      const marker=markers.and(dialog.locator('[data-zone-id="'+zone.id+'"]'));
      await marker.click();
      const listing=await call('playground_course',{zoneId:zone.id,limit:1});
      tests+=listing.total;
      check(await marker.getAttribute('aria-pressed')==='true'&&await active.getAttribute('data-scenario-id')===listing.scenarios[0].id,'wrong pinned test '+zone.id);
      check(await active.locator('svg .v3-area-centre').count()===1,'missing thumbnail '+zone.id);
    }
    check(tests===total,'not all tests located');
    await dialog.locator('.v3-course-clear').click();
    const seen=new Set(),next=dialog.getByRole('button',{name:'下一页'});
    do{
      const names=await dialog.locator('.v3-course-card').evaluateAll(nodes=>nodes.map(n=>n.dataset.scenarioId));
      check(names.length>0&&names.length<=5,'pagination');
      for(const name of names){
        check(!seen.has(name),'duplicate test '+name);
        seen.add(name);
      }
      if(await next.isDisabled())break;
      await next.click();
    }while(seen.size<total);
    check(seen.size===total,'missing cards');
    const scenarioId=await active.getAttribute('data-scenario-id');
    await dialog.locator('.v3-preview-area').click();
    await page.waitForFunction(scenarioId=>aiespWorkbench.playground.observe().presentation.selection.previewId===scenarioId,scenarioId);
    const status=await call('playground_status');
    check(status.presentation.observerPose?.positionM.length===3&&!status.active.scenarioId,'preview changed applied start');
    check(await page.evaluate(()=>aiespWorkbench.getProject().revision)===before,'navigation wrote the project');
    items.push({venue:id,areas:zones.length,tests:seen.size,preview:scenarioId});
  }
  return items;
}

// Use a disposable browser context with the default Stackoma project. No LLM
// or hardware needed. The StopWatch draft check requires ?example=none.
async page=>{
  const check=(ok,what)=>{if(!ok)throw Error(what);};
  const en=await page.evaluate(()=>document.documentElement.lang.startsWith('en'));
  const starter=new URL(page.url()).searchParams.get('example')==='none';
  const api=(name,args={})=>page.evaluate(([n,a])=>aiespWorkbench.execute(n,a),[name,args]);
  const project=()=>page.evaluate(()=>JSON.stringify(aiespWorkbench.getProject()));
  const filters=()=>page.evaluate(()=>['accessory-brand','accessory-interface','accessory-select'].map(id=>document.getElementById(id).value).join('|'));
  const open=()=>page.locator('#search-accessories').click();
  const d=page.locator('#accessory-search-dialog'),q=d.getByRole('searchbox');
  const group=key=>d.locator('[data-scope="'+key+'"]');
  const parts=d.locator('[data-product-id]'),presets=d.locator('[data-preset-id]');
  const ids=()=>d.locator('.device-search-result').evaluateAll(rows=>rows.map(row=>row.dataset.productId||row.dataset.presetId).join('|'));
  const byId=id=>d.locator('[data-product-id="'+id+'"]');
  const layout=async()=>d.evaluate(dialog=>{
    const rows=dialog.querySelector('.device-search-results');
    return {outer:dialog.scrollHeight-dialog.clientHeight,inner:rows.scrollHeight-rows.clientHeight,
      across:Math.max(dialog.scrollWidth-dialog.clientWidth,rows.scrollWidth-rows.clientWidth),width:innerWidth,height:innerHeight};
  });
  const u165='m5stack-unit-8servos-u165',u027='m5stack-unit-button-u027';
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  if(starter){
    const initial=await page.evaluate(()=>aiespWorkbench.getProject());
    check(!initial.models?.length&&!initial.scene.accessories.length,'Use a blank test context');
    if(initial.scene.productId!=='m5stack-stopwatch')await api('controller_replace',{controllerId:'primary',productId:'m5stack-stopwatch'});
  }
  await page.evaluate(async()=>{await aiespWorkbench.setSpace('build');aiespWorkbench.showResource('accessories');});
  await page.waitForFunction(()=>!!document.querySelector('.actuator-catalog .ac-card'));
  const before=await project(),initialFilters=await filters();
  const graph=async()=>JSON.stringify((await api('assembly_inspect')).graph);
  const originalGraph=await graph();
  await open();
  const full=await layout();
  check(full.outer<=1&&full.inner>0&&full.across<=1,'Only the results list should scroll');
  check(await parts.count()>290&&await presets.count()===5,'Keep the full catalog and all five simulation presets');
  check(await q.getAttribute('aria-label')===(en?'Search accessories across brands':'跨品牌搜索配件'),'Localized search field');
  check(await d.getByRole('button',{name:en?'Close accessory search':'关闭配件搜索',exact:true}).isVisible(),'Localized close control');
  await q.fill('舵机');
  const cn=await ids(),matched=await layout();
  check(await presets.count()===3&&await parts.count()>=8&&matched.across<=1,'Servos in both result groups');
  await q.fill('ＳＥＲＶＯ');
  check(await ids()===cn,'Chinese/English/fullwidth search parity including order');
  const preview=await api('assembly_inspect',{catalogId:u165});
  check(preview.simulation==='visual-only','U165 remains illustrative');
  const rows=await api('catalog_search',{collection:'accessories',query:'舵机'});
  check(rows.length===await parts.count()&&rows.some(d=>d.id===u165&&d.role==='servo-driver'),'AI and picker agree on roles and counts');
  const available=await api('actuator_presets',{query:'servo'});
  check(available.length===3&&available.every(p=>p.estimated),'Actuators are separate estimated presets');
  await group('catalog').click();
  check(await presets.count()===0,'Catalog excludes unbindable preset IDs');
  await byId(u165).locator('[data-state="'+preview.proposedWiring.state+'"]').waitFor();
  check((await byId(u165).innerText()).includes(en?'Visual only':'仅展示'),'Driver should never be sold as a working servo');
  await q.fill('舵机本体');
  check(!await parts.count()&&!await presets.count(),'Empty scope');
  await d.locator('.accessory-search-empty button').click();
  check(await presets.count()===3&&await q.inputValue()==='舵机本体','Scope recovery keeps the active query');
  await q.fill('no-such-part-fixture');
  check(!await parts.count()&&!await presets.count()&&await d.locator('.accessory-search-empty').isVisible(),'True empty state');
  await d.locator('.accessory-search-empty button').click();
  check(await q.inputValue()===''&&await parts.count()>290,'Clear zero-result search');
  await q.fill('舵机驱动板');
  check(await byId(u165).count()===1&&!await presets.count()&&!await byId('m5stack-hat-servo-u075').count(),'Driver-only search');
  await q.fill('舵机');
  if(!starter)check((await d.locator('.accessory-search-hint').innerText()).includes('Core2'),'Unsupported primary is signposted before configuration');
  await q.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowUp');
  check(await presets.first().evaluate(el=>el===document.activeElement),'Keyboard movement');
  await page.keyboard.press('Enter');
  const focus=await page.evaluate(()=>{
    const el=document.activeElement,card=el.closest('.ac-card'),header=document.querySelector('#v3-resources .v3-sidebar-heading');
    const b=el.getBoundingClientRect(),h=header.getBoundingClientRect();
    return {open:!!card?.querySelector('details[open]'),inView:b.top>=h.bottom&&b.bottom<=innerHeight,
      header:h.top>=document.querySelector('.workbench').getBoundingClientRect().top-1,
      outerScroll:document.querySelector('.workbench').scrollTop,dialog:!!document.querySelector('dialog[open]')};
  });
  check(focus.open&&focus.inView&&focus.header&&!focus.outerScroll&&!focus.dialog,'Reveal the card and keep the sidebar header visible');
  check(await filters()===initialFilters&&await project()===before&&await graph()===originalGraph,'Inspecting presets is read-only, including brand/family');
  await open();
  await q.fill('M5Stack 舵机 Ｕ１６５');
  await q.dispatchEvent('keydown',{key:'Enter',isComposing:true,keyCode:229});
  check(await d.isVisible(),'IME confirmation must not select a result');
  await q.press('Enter');
  check(await page.locator('#accessory-select').inputValue()===u165,'Enter selects a single catalog result');
  check((await page.locator('#accessory-filter-note').innerText()).includes(en?'Visual only':'仅展示'),'Retain support note after selecting');
  check(await project()===before&&await graph()===originalGraph,'Choosing a catalog row must not add or bind anything');

  if(starter){
    await open();await q.fill('按键 U027');
    await byId(u027).locator('[data-state=physical]').waitFor();
    await byId(u027).click();
    check(await project()===before,'Searching for a compatible option is still read-only');
    await page.locator('#add-accessory').click();
    await page.evaluate(async()=>{
      const end=performance.now()+5000;
      do{
        const {graph}=await aiespWorkbench.execute('assembly_inspect');
        if(graph.devices.some(i=>i.catalogId==='m5stack-unit-button-u027'))return;
        await new Promise(resolve=>requestAnimationFrame(resolve));
      }while(performance.now()<end);
      throw Error('Unit Button was never added to the draft');
    });
    const draft=await graph();
    await open();await q.fill('servo U165');
    await byId(u165).locator('[data-state=occupied]').waitFor();
    await q.fill('');await q.press('Escape');
    check(!(await d.isVisible())&&await graph()===draft,'Occupied draft preserved on dismissal');
    check(await page.evaluate(()=>aiespWorkbench.getProject().scene.accessories.length===0),'Manual Add has not applied the draft');
  }else{
    await api('controller_select',{controllerId:'chassis',focus:false});
    const selected=await project();
    await open();await q.fill('舵机');
    const headings=await d.locator('.accessory-search-heading').allInnerTexts();
    check(headings[0].includes('Core2')&&headings[1].includes('StackChan')&&!await d.locator('.accessory-search-hint').count(),'Show the correct controller for each result group');
    await d.locator('.icon-button').click();
    check(await project()===selected&&await graph()===originalGraph,'No secondary switch or accidental primary edits');
  }
  return {passed:true,en,starter,full,matched,focus,accessories:rows.length,servos:available.length};
}

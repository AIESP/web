// Run on the default project in a fresh zh-CN browser context.
async page=>{
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const current=()=>page.evaluate(()=>aiespWorkbench.getControllerContext().id);
  const select=async label=>{
    await page.getByRole('treeitem').filter({hasText:label}).first().click();
    await page.locator('.v3-mesh-routes').waitFor();
  };
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject()?.models?.length);
  // On a cold load the first animation frame precedes the panel stylesheet.
  // Let the actual stylesheet through after that frame and check clipping,
  // not just whether text exists somewhere in the scrollable container.
  await page.route(/\/system-panel\.css(?:\?.*)?$/,async route=>{
    await page.waitForTimeout(320);
    await route.continue();
  });
  const visibleSupply=()=>page.waitForFunction(()=>{
    const line=document.querySelector('.ps-route-summary .ps-hint');
    if(!line||!line.textContent)return false;
    const pane=line.closest('.product-system-panel'),bounds=pane.getBoundingClientRect(),box=line.getBoundingClientRect();
    return getComputedStyle(pane).overflowY==='auto'&&box.top>=bounds.top&&box.bottom<=bounds.bottom&&
      line.contains(document.elementFromPoint(box.left+5,box.top+box.height/2));
  });
  await page.getByRole('button',{name:'模型',exact:true}).click();
  await select('右前轮');
  const routes=page.locator('.v3-mesh-routes'),summary=page.locator('.ps-route-summary');
  const wheel=routes.locator('[data-instance-id="wheel-rf"][data-joint-id="axle-rf"]');
  check((await wheel.innerText()).includes('RS485')&&(await routes.innerText()).includes('底盘主控'),'Wheel owner and drive bus');
  await wheel.click();
  await summary.waitFor();
  await visibleSupply();
  check(await current()==='chassis'&&(await summary.innerText()).includes('roller-rf-12v (12 V)'),'Right-front wheel drives the inspector, not the primary head');
  const controllerId='chassis',instanceId='wheel-rf';
  const trace=await call('system_trace',{controllerId,instanceId});
  check(trace.modelParts[instanceId][0].selection.nodeId===instanceId,'AI can locate visible wheel part');
  const middle=await call('model_assembly_inspect',{controllerId,bodyId:'steering-rf'});
  const servo=middle.peripherals.find(item=>item.role==='child'&&item.instanceId==='servo2'&&item.jointId==='steer-rf');
  check(servo?.channels.length===1&&middle.peripherals.some(item=>item.role==='parent'&&item.instanceId===instanceId),'Separate steering drive from the wheel it supports');
  await page.getByRole('tab',{name:/部件列表/}).click();
  await select('右前转向架');
  const jointId='steer-rf';
  const card=routes.locator('[data-instance-id="servo2"][data-joint-id="steer-rf"]');
  if(!await card.isVisible())await routes.locator('summary').click();
  check((await card.innerText()).includes('CH'+servo.channels[0]),'Channel number comes from the wiring, not the node name');
  await card.click();
  const active=summary.locator('button[aria-pressed=true]');
  await active.filter({hasText:jointId}).waitFor();
  await visibleSupply();
  check((await summary.innerText()).includes('6 V'),'Steering channel has its own power source');
  const focused=await call('system_trace',{controllerId,instanceId:'servo2',jointId:'hip-lf',focus:true});
  check(focused.focused,'Focus from an AI tool');
  await active.filter({hasText:'hip-lf'}).waitFor();
  let refused=false;
  try{await call('system_trace',{controllerId,instanceId,jointId,focus:true});}catch{refused=true;}
  check(refused&&(await active.innerText()).includes('hip-lf'),'An unrelated joint cannot redirect the inspector');
  await summary.getByRole('button',{name:/定位部件 · 左前上连杆/}).click();
  await page.waitForFunction(()=>aiespWorkbench.projectModels.getSelection()?.nodeId==='hip-upper-lf');
  check(await page.evaluate(()=>!document.querySelector('.v3-dock-mount').scrollTop&&
    !document.querySelector('.v3-mechanics-panel').scrollTop&&document.querySelector('.v3-system-target').getBoundingClientRect().bottom<=innerHeight),
    'Opening a route scrolls the local inspector, never the shared tab area');
  return {passed:true,wheel:trace.address,channel:servo.channels[0],reverseLookup:'hip-upper-lf'};
}

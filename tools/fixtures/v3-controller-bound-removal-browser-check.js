// Task-owned profile only: explicitly removes Core2 from the built-in example.
// Verifies the confirmation, retained firmware/assets and actual mechanical poses.
async page=>{
  const check=(condition,message)=>{if(!condition)throw Error(message);};
  await page.waitForFunction(()=>{
    try{return !!aiespWorkbench.projectModels?.getAssemblyTransform({kind:'imported',modelId:'stackoma-v6',nodeId:'wheel-rf'});}catch{return false;}
  });
  await page.evaluate(()=>aiespWorkbench.showResource('controller'));
  const before=await page.evaluate(async()=>{
    const w=aiespWorkbench,project=w.getProject(),model=project.models.find(model=>model.id==='stackoma-v6');
    const poses=model.placements.filter(placement=>placement.mount).map(placement=>({nodeId:placement.nodeId,
      pose:w.projectModels.getAssemblyTransform({kind:'imported',modelId:model.id,nodeId:placement.nodeId})}));
    return {project,poses,primary:await w.execute('run_read',{controllerId:'primary'})};
  });
  const openRemoval=async()=>{
    await page.locator('.v3-controller-item').filter({has:page.locator('[data-controller-id="chassis"]')}).getByRole('button',{name:/^更多操作：/}).click();
    await page.getByRole('menuitem',{name:'移除',exact:true}).click();
  };
  await openRemoval();
  const dialog=page.getByRole('dialog'),details=await dialog.innerText();
  check(details.includes('core2-unit')&&details.includes('wheel-rf')&&details.includes('control-radio'),'Confirmation lists exact CAD, mechanical and communication references');
  check(details.includes('Flash / TF')&&details.includes('firmware/chassis/'),'Confirmation explains retained storage and source');
  check(!(await dialog.getByRole('button',{name:'解除关联并移除',exact:true}).isDisabled()),'Bound removal offers an explicit working detach action');
  await dialog.getByRole('button',{name:'取消',exact:true}).click();
  check(JSON.stringify(await page.evaluate(()=>aiespWorkbench.getProject()))===JSON.stringify(before.project),'Cancelling leaves the complete project unchanged');
  await openRemoval();await page.getByRole('dialog').getByRole('button',{name:'解除关联并移除',exact:true}).click();
  await page.waitForFunction(()=>aiespWorkbench.getProject().controllers.targets.length===1);
  await page.waitForFunction(()=>!aiespWorkbench.observeModelDisplays().some(display=>display.controllerId==='chassis'));
  const after=await page.evaluate(async()=>{
    const w=aiespWorkbench,project=w.getProject(),model=project.models.find(model=>model.id==='stackoma-v6');
    return {project,poses:model.placements.filter(placement=>placement.pose).map(placement=>({nodeId:placement.nodeId,
      pose:w.projectModels.getAssemblyTransform({kind:'imported',modelId:model.id,nodeId:placement.nodeId})})),
      primary:await w.execute('run_read',{controllerId:'primary'}),displays:w.observeModelDisplays()};
  });
  check(JSON.stringify(after.project.files)===JSON.stringify(before.project.files),'Source files remain intact');
  check(JSON.stringify(after.project.resources)===JSON.stringify(before.project.resources),'Imported firmware and original model assets remain intact');
  check(after.project.controllers.firmwareScopes.some(scope=>scope.id==='chassis'),'Removed controller source scope is retained');
  check(!(await page.locator('#manufacturer-select').isVisible()),'A remaining assembly controller keeps project-owned selection');
  check(JSON.stringify(after.primary)===JSON.stringify(before.primary),'Primary firmware and running instance remain untouched');
  const model=after.project.models.find(model=>model.id==='stackoma-v6');
  check(model.productBindings.every(binding=>binding.controllerId!=='chassis'),'Removed controller has no electronic placement');
  check(model.placements.every(placement=>!placement.mount),'Mechanical parts no longer follow the removed physical system');
  check(model.placements.find(placement=>placement.nodeId==='core2-unit').visible===false,'Removed source electronics stay hidden');
  check(!after.displays.some(display=>display.controllerId==='chassis'),'Removed Core2 has no remaining live display');
  let maximumPositionDelta=0;
  for(const entry of before.poses){
    const next=after.poses.find(pose=>pose.nodeId===entry.nodeId)?.pose;check(!!next,'Mechanical part disappeared: '+entry.nodeId);
    for(let axis=0;axis<3;axis++){const delta=Math.abs(next.positionM[axis]-entry.pose.positionM[axis]);maximumPositionDelta=Math.max(maximumPositionDelta,delta);check(delta<1e-6,'Mechanical part moved: '+entry.nodeId);}
    const rotationDelta=Math.min(...[1,-1].map(sign=>Math.hypot(...next.rotation.map((value,axis)=>value-sign*entry.pose.rotation[axis]))));
    check(rotationDelta<1e-6,'Mechanical part rotated: '+entry.nodeId);
    check(next.scale.every((value,axis)=>Math.abs(value-entry.pose.scale[axis])<1e-6),'Mechanical part changed scale: '+entry.nodeId);
  }
  return {passed:true,detachedParts:before.poses.length,maximumPositionDelta,primaryUnchanged:true,sourceAndAssetsRetained:true};
}

// Run on a task-owned origin/profile with the built-in project, before starting guests.
async page=>{
  const check=(condition,message)=>{if(!condition)throw Error(message);};
  await page.waitForFunction(()=>window.aiespWorkbench?.projectModels?.getObject({kind:'imported',modelId:'stackoma-v6',nodeId:'chassis'}));
  await page.evaluate(()=>{aiespWorkbench.showResource('controller');aiespWorkbench.openPanel('device');aiespWorkbench.observerCamera.fit({front:true});});
  const snapshot=()=>page.evaluate(()=>{
    const models=aiespWorkbench.projectModels,roots=['chassis','arm-gripper-l','arm-gripper-r'].map(nodeId=>models.getObject({kind:'imported',modelId:'stackoma-v6',nodeId}));
    for(const root of roots)root.updateWorldMatrix(true,true);
    const state=aiespWorkbench.observerCamera.state();
    return {view:state.pageView,ground:state.ground,selection:state.selection,matrices:roots.map(root=>root.matrixWorld.toArray()),project:aiespWorkbench.getProject(),camera:aiespWorkbench.observerCamera.get()};
  });
  const before=await snapshot();
  await page.locator('[data-controller-id="chassis"]').click();
  const selected=await snapshot();
  check(await page.getByRole('heading',{name:'主控',exact:true}).isVisible(),'Controller selection keeps the controller sidebar');
  check(selected.project.scene.productId==='m5stack-k151','Selecting Core2 does not replace the primary device');
  check(selected.selection?.nodeId==='core2-unit','Selected Core2 is located in the whole assembly');
  check(JSON.stringify(selected.matrices)===JSON.stringify(before.matrices),'Selecting a controller does not move the assembly');
  const canvas=page.locator('#scene-mount > canvas:not(.flat-display)');
  const box=await canvas.boundingBox();check(box?.height>100,'A real 3D canvas is visible');
  const x=box.x+box.width-35,y=box.y+box.height*.45;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-60,y+25,{steps:5});await page.mouse.up();
  const orbited=await snapshot();
  check(JSON.stringify(orbited.camera.eyeMm)!==JSON.stringify(selected.camera.eyeMm),'Blank-space drag orbits the observer camera');
  check(JSON.stringify(orbited.view.orientation)===JSON.stringify(selected.view.orientation),'Observer orbit preserves device/IMU orientation');
  check(JSON.stringify(orbited.matrices)===JSON.stringify(selected.matrices),'Observer orbit preserves all body matrices');
  await page.mouse.move(x,y);await page.mouse.down({button:'right'});await page.mouse.move(x-25,y+15,{steps:4});await page.mouse.up({button:'right'});
  const panned=await snapshot();
  check(JSON.stringify(panned.camera.targetMm)!==JSON.stringify(orbited.camera.targetMm),'Right drag pans the observer');
  const distance=view=>Math.hypot(...view.eyeMm.map((value,i)=>value-view.targetMm[i]));
  await page.mouse.move(x,y);await page.mouse.wheel(0,-160);
  await page.waitForFunction(previous=>{
    const view=aiespWorkbench.observerCamera.get();return Math.hypot(...view.eyeMm.map((value,i)=>value-view.targetMm[i]))<previous;
  },distance(panned.camera));
  await page.getByRole('spinbutton',{name:'观察视场角数值'}).fill('57');await page.getByRole('spinbutton',{name:'观察视场角数值'}).press('Enter');
  check((await snapshot()).camera.fov===57,'FOV edits the actual observer projection');
  await page.getByRole('button',{name:'自由飞行',exact:true}).click();
  const flightBefore=await snapshot();await page.keyboard.down('w');await page.waitForTimeout(180);await page.keyboard.up('w');await page.keyboard.press('Escape');
  const flightAfter=await snapshot();
  check(JSON.stringify(flightAfter.camera.eyeMm)!==JSON.stringify(flightBefore.camera.eyeMm),'Free flight moves the camera');
  check(JSON.stringify(flightAfter.matrices)===JSON.stringify(before.matrices),'Free flight preserves actual objects');
  check(flightAfter.camera.mode==='orbit','Escape exits free flight');
  await page.getByRole('button',{name:'模型',exact:true}).click();
  check(await page.evaluate(()=>aiespWorkbench.stage==='models'),'Models has its own central tab');
  const original=await page.evaluate(()=>{
    const selection={kind:'imported',modelId:'stackoma-v6',nodeId:'arm-gripper-r'};
    aiespWorkbench.projectModels.select(selection);aiespWorkbench.observerCamera.fit({front:true});
    return {selection,pose:aiespWorkbench.projectModels.getTransform(selection),project:aiespWorkbench.getProject()};
  });
  const pose={...original.pose,rotationRad:[...original.pose.rotationRad]};pose.rotationRad[1]+=.2;
  await page.evaluate(async({selection,pose})=>aiespWorkbench.projectModels.applyTransform(pose,{selection}),{selection:original.selection,pose});
  const edited=await snapshot();
  check(JSON.stringify(edited.matrices[0])===JSON.stringify(before.matrices[0]),'Part rotation preserves chassis');
  check(JSON.stringify(edited.matrices[1])===JSON.stringify(before.matrices[1]),'Part rotation preserves the opposite gripper');
  check(JSON.stringify(edited.matrices[2])!==JSON.stringify(before.matrices[2]),'Part rotation changes only the selected gripper');
  const identities=project=>project.controllers.targets.map(({id,firmwareScopeId,epoch,scene,system})=>({id,firmwareScopeId,epoch,scene,system}));
  check(JSON.stringify(identities(edited.project))===JSON.stringify(identities(original.project)),'Model editing preserves controller identities, configuration and runtime epochs');
  await page.evaluate(async({selection,pose})=>aiespWorkbench.projectModels.applyTransform(pose,{selection}),original);
  const restored=await snapshot();
  check(restored.matrices.every((matrix,i)=>matrix.every((value,j)=>Math.abs(value-before.matrices[i][j])<1e-8)),'Restoring the edit restores component matrices within numeric precision');
  return {passed:true,checks:15,controllerSelection:'chassis',fov:57,observerOnly:true,selectedPartOnly:true,modelsStage:true};
}

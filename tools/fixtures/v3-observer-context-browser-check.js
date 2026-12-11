// Run on a task-owned Stackoma profile with a configured playground, before guests run.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  await page.waitForFunction(()=>!!window.aiespWorkbench?.projectModels);
  await page.getByRole('button',{name:'仿真',exact:true}).click();
  await page.getByRole('tab',{name:'设备',exact:true}).first().click();
  await page.waitForFunction(()=>aiespWorkbench.stage==='device'&&!!aiespWorkbench.observerCamera.get());
  await page.getByRole('button',{name:'观察',exact:true}).click();
  await page.getByRole('spinbutton',{name:'观察视场角数值',exact:true}).fill('43');
  await page.getByRole('spinbutton',{name:'观察视场角数值',exact:true}).press('Enter');
  const canvas=page.locator('#scene-mount > canvas[data-engine]'),rect=await canvas.boundingBox();
  await page.mouse.move(rect.x+rect.width*.85,rect.y+rect.height*.5);await page.mouse.down();
  await page.mouse.move(rect.x+rect.width*.85-55,rect.y+rect.height*.5+22,{steps:5});await page.mouse.up();
  const snapshot=()=>page.evaluate(()=>({view:aiespWorkbench.observerCamera.get(),
    transforms:['chassis','wheel-rf','arm-gripper-r'].map(nodeId=>{const object=aiespWorkbench.projectModels.getObject({kind:'imported',modelId:'stackoma-v6',nodeId});object.updateWorldMatrix(true,true);return object.matrixWorld.toArray();}),
    orientation:aiespWorkbench.observerCamera.state().pageView.orientation}));
  const before=await snapshot();
  for(let index=0;index<2;index++){
    await page.getByRole('tab',{name:'场景',exact:true}).first().click();
    await page.getByRole('tab',{name:'设备',exact:true}).first().click();
  await page.waitForFunction(()=>aiespWorkbench.stage==='device'&&!!aiespWorkbench.observerCamera.get());
    const after=await snapshot();check(after.view.fov===43,'Device FOV survives the scene camera');
    check(after.view.quaternion.every((value,i)=>Math.abs(value-before.view.quaternion[i])<1e-8),'Device orbit survives the scene camera');
    check(JSON.stringify(after.transforms)===JSON.stringify(before.transforms),'Changing camera context preserves device geometry');
    check(JSON.stringify(after.orientation)===JSON.stringify(before.orientation),'Changing camera context preserves IMU orientation');
  }
  return {passed:true,checks:8,fov:43,orbitPreserved:true,geometryPreserved:true};
}

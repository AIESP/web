// Run on a task-owned profile with the default Stackoma project, before booting guests.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  await page.waitForFunction(()=>window.aiespWorkbench?.projectModels?.getObject({kind:'imported',modelId:'stackoma-v6',nodeId:'chassis'}));
  const closeAi=page.getByRole('button',{name:'关闭 AI 区域',exact:true});if(await closeAi.isVisible())await closeAi.click();
  await page.getByRole('button',{name:'模型',exact:true}).click();
  await page.getByRole('button',{name:'正面',exact:true}).click();
  const snapshot=()=>page.evaluate(()=>{
    const models=aiespWorkbench.projectModels,selection={kind:'imported',modelId:'stackoma-v6',nodeId:'arm-gripper-r'};
    return {camera:aiespWorkbench.observerCamera.get(),mode:aiespWorkbench.observerCamera.state().editMode,
      orientation:aiespWorkbench.observerCamera.state().pageView.orientation,
      poses:['chassis','arm-gripper-l','arm-gripper-r'].map(nodeId=>models.getTransform({...selection,nodeId})),
      revision:aiespWorkbench.getProject().revision};
  });
  const point=await page.evaluate(async()=>{
    const THREE=await import(new URL('./vendor/three.module.min.js',location.href));
    const object=aiespWorkbench.projectModels.getObject({kind:'imported',modelId:'stackoma-v6',nodeId:'arm-gripper-r'}),view=aiespWorkbench.observerCamera.get();
    const canvas=document.querySelector('#scene-mount > canvas:not(.flat-display)'),rect=canvas.getBoundingClientRect();
    const camera=new THREE.PerspectiveCamera(view.fov,rect.width/rect.height,1,1e6);camera.position.fromArray(view.eyeMm);camera.up.fromArray(view.up);camera.lookAt(...view.targetMm);camera.updateMatrixWorld();
    const center=new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()).project(camera);
    return {x:rect.left+(center.x+1)*rect.width/2,y:rect.top+(1-center.y)*rect.height/2};
  });
  const before=await snapshot();
  await page.mouse.move(point.x,point.y);await page.mouse.down();await page.mouse.move(point.x+35,point.y+15,{steps:5});await page.mouse.up();
  const after=await snapshot();
  check(JSON.stringify(after.camera.eyeMm)!==JSON.stringify(before.camera.eyeMm),'Dragging a visible part in observation mode moves the camera');
  check(JSON.stringify(after.poses)===JSON.stringify(before.poses),'Observation does not move mechanical parts');
  check(JSON.stringify(after.orientation)===JSON.stringify(before.orientation),'Observation does not alter IMU orientation');
  check(await page.getByRole('group',{name:'观察相机控制',exact:true}).isVisible(),'Observer controls remain visible after releasing a drag');
  const back=page.getByRole('tab',{name:'← 部件列表',exact:true});if(await back.isVisible())await back.click();
  await page.getByRole('treeitem').filter({hasText:'arm-gripper-r'}).click();
  await page.getByRole('button',{name:'旋转部件',exact:true}).click();
  const handle=page.getByRole('button',{name:'绕 Y 轴拖动旋转；Shift 精细吸附'});
  await handle.focus();await handle.press('ArrowRight');
  await page.waitForFunction(revision=>aiespWorkbench.getProject().revision>revision,before.revision);
  const rotated=await snapshot();
  check(JSON.stringify(rotated.poses[0])===JSON.stringify(before.poses[0]),'Rotation preserves the chassis');
  check(JSON.stringify(rotated.poses[1])===JSON.stringify(before.poses[1]),'Rotation preserves the opposite gripper');
  check(JSON.stringify(rotated.poses[2])!==JSON.stringify(before.poses[2]),'Axis rotation edits only the selected gripper');
  await handle.press('Escape');
  check((await snapshot()).mode==='observe','Escape leaves editing mode');
  await page.evaluate(async pose=>aiespWorkbench.projectModels.applyTransform(pose,{selection:{kind:'imported',modelId:'stackoma-v6',nodeId:'arm-gripper-r'}}),before.poses[2]);
  return {passed:true,checks:8,observationPreservesAssembly:true,explicitRotation:true,escapeReturnsToObserve:true};
}

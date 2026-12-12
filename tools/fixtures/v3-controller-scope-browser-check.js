// Isolated profile only. The temporary AI session checks UI target capture;
// actual Rust tool routing and durable resume are covered by the Node suite.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  await page.setViewportSize({width:1600,height:1000});
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getControllerContext);
  await page.evaluate(()=>aiespWorkbench.showResource('controller'));
  await page.locator('.v3-controller-card[data-controller-id="chassis"]').click();
  const context=await page.evaluate(async()=>({selected:aiespWorkbench.getControllerContext(),project:await aiespWorkbench.execute('project_context'),model:await aiespWorkbench.execute('model_context')}));
  check(context.selected.id==='chassis'&&context.selected.role==='chassis','Core2 carries the explicit chassis role');
  check(context.project.selectedTargetId==='chassis'&&context.project.run.productId==='m5stack-k010-v11','Project context reads the actual selected guest');
  check(context.model.presentation===null&&context.model.displayedHostPresentation.productId==='m5stack-k151','Core2 never borrows StackChan anchors');
  const idleCaption=await page.locator('.v3-ai-context').innerText();
  check(idleCaption.includes('Core2')&&idleCaption.includes('底盘主控'),'AI caption follows the viewed Core2');
  const keyboard=await page.locator('.v3-keyboard-target').innerText();
  check(keyboard.includes('StackChan')&&keyboard.includes('头部主控')&&keyboard.includes('Core2'),'Keyboard mapping identifies its actual primary target');
  await page.evaluate(()=>{aiespWorkbench.showResource('models');aiespWorkbench.openPanel('models');});
  await page.getByRole('button',{name:'添加部件',exact:true}).click();
  const selection=await page.evaluate(()=>aiespWorkbench.projectModels.getSelection());
  check(selection?.kind==='parametric'&&!!selection.partId,'Adding a part selects that mechanical part');
  await page.getByRole('group',{name:'相对位置 · mm',exact:true}).getByRole('spinbutton',{name:'X',exact:true}).fill('7');
  await page.getByRole('button',{name:'保存修改',exact:true}).click();
  await page.waitForFunction(selected=>{
    const w=aiespWorkbench,part=w.getProject().models.find(model=>model.id===selected.modelId)?.parts.find(part=>part.id===selected.partId);
    return part?.positionM[0]===.007;
  },selection);
  await page.evaluate(()=>aiespWorkbench.saveProject());
  const after=await page.evaluate(()=>({editor:aiespWorkbench.projectModels.getSelection(),scene:aiespWorkbench.observerCamera.state().selection,target:aiespWorkbench.getControllerContext()}));
  check(JSON.stringify(after.editor)===JSON.stringify(selection),'Saving preserves the mechanical editor selection');
  check(after.scene?.modelId===selection.modelId&&after.scene?.partId===selection.partId,'Project refresh preserves 3D mechanical selection');
  check(after.target.id==='chassis','Model edits keep the viewed controller target');
  await page.evaluate(()=>{
    window.controllerScopeTask={};
    aiespWorkbench.setAgentSession({
      run(_prompt,options){controllerScopeTask.context=options.controllerContext;return new Promise(resolve=>controllerScopeTask.finish=()=>resolve({status:'completed',output:'UI fixture completed.'}));},
      dispose(){controllerScopeTask.finish?.();},cancel(){controllerScopeTask.finish?.();},
    },'Scope fixture');aiespWorkbench.showAi();
  });
  await page.locator('.v3-ai-composer textarea').fill('核对当前主控目标');
  await page.locator('.v3-ai-composer textarea').press('Enter');
  await page.waitForFunction(()=>window.controllerScopeTask.context?.id==='chassis');
  await page.getByRole('button',{name:'主控',exact:true}).click();
  await page.locator('.v3-controller-card[data-controller-id="primary"]').click();
  const activeCaption=await page.locator('.v3-ai-context').innerText();
  check(activeCaption.includes('本次任务')&&activeCaption.includes('Core2')&&activeCaption.includes('当前查看')&&activeCaption.includes('StackChan'),'Active task and viewer targets remain distinguishable');
  check((await page.evaluate(()=>controllerScopeTask.context.id))==='chassis','Inspecting StackChan does not retarget the sent message');
  await page.evaluate(()=>controllerScopeTask.finish());
  await page.waitForFunction(()=>document.querySelector('.v3-ai-progress')?.dataset.aiStatus==='completed');
  return {passed:true,selectedRole:context.selected.role,keyboardTarget:'primary',mechanicalSelectionPreserved:true,taskTarget:'chassis',viewingTarget:'primary'};
}

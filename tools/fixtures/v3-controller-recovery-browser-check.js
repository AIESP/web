// Isolated test profile only: persists a deliberately inconsistent legacy
// controller identity, reloads, then verifies the explicit recovery UI.
async page => {
  const check=(value,message)=>{if(!value)throw Error(message);};
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject);
  const before=await page.evaluate(async()=>{
    const w=aiespWorkbench;
    await w.execute('run_pause');await w.saveProject();
    const {createProjectStore,createOpfsProjectBlobs}=await import('./v3/project-storage.js');
    const {createDefaultScene,validateScene,loadCatalog}=await import('./catalog.js');
    const {applyProjectTargetChanges}=await import('./v3/project-targets.js');
    const opfs=typeof navigator.storage?.getDirectory==='function'&&typeof navigator.locks?.request==='function'&&!!indexedDB;
    const store=createProjectStore({blobs:opfs?createOpfsProjectBlobs():null}),current=await store.load(w.getProject().projectId),catalog=await loadCatalog();
    const broken=applyProjectTargetChanges(current,[{type:'configure',targetId:'primary',scene:createDefaultScene(catalog,'metalio-ink4-plus')}],{validateScene:scene=>validateScene(scene,catalog)}).project;
    await store.save(broken,{expectedRevision:current.revision});
    return {models:current.models,files:current.files,resources:current.resources,secondary:current.controllers.targets.find(target=>target.id==='chassis')};
  });
  await page.reload();await page.waitForFunction(()=>!!window.aiespWorkbench);
  await page.evaluate(()=>aiespWorkbench.showResource('controller'));
  const broken=await page.evaluate(()=>({primary:aiespWorkbench.getProject().scene.productId,card:document.querySelector('[data-controller-id="primary"]').textContent}));
  check(broken.primary==='metalio-ink4-plus'&&broken.card.includes('INK4'),'Old inconsistent projects expose actual configured hardware');
  check(await page.getByRole('button',{name:'恢复示例主控定义',exact:true}).isVisible(),'Old inconsistent project offers explicit controller repair');
  await page.getByRole('button',{name:'恢复示例主控定义',exact:true}).click();
  await page.locator('dialog[open]').getByRole('button',{name:'恢复主控定义',exact:true}).click();
  await page.waitForFunction(()=>aiespWorkbench.getProject().scene.productId==='m5stack-k151');
  const after=await page.evaluate(()=>aiespWorkbench.getProject());
  check(JSON.stringify(after.models)===JSON.stringify(before.models),'Repair preserves user model definitions');
  check(JSON.stringify(after.files)===JSON.stringify(before.files),'Repair preserves source files');
  check(JSON.stringify(after.resources)===JSON.stringify(before.resources),'Repair preserves imported firmware and model assets');
  check(JSON.stringify(after.controllers.targets.find(target=>target.id==='chassis'))===JSON.stringify(before.secondary),'Repair preserves the intact Core2 definition and epoch');
  check(!(await page.locator('#manufacturer-select').isVisible()),'Restored assembly remains scoped to its controller roster');
  return {passed:true,brokenPrimary:broken.primary,restoredPrimary:after.scene.productId,modelsPreserved:true,sourcePreserved:true,assetsPreserved:true,secondaryPreserved:true};
}

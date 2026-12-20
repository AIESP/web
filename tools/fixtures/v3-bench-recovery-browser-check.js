// Isolated zh-CN profile only. Exercise old-project import and the original
// unsupported sled with real firmware, without keeping a second copy of it.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const bench=page.locator('.v3-motion-panel');
  const copy=bench.getByRole('button',{name:'创建限位副本'});
  const state=()=>page.evaluate(async()=>{
    const {projectId,files,build,system,resources}=aiespWorkbench.getProject();
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({files,build,resources})));
    return {projectId,source:Array.from(new Uint8Array(hash)).join('.'),bodies:system.plant.bodies.map(b=>b.id)};
  });
  const waitForProject=async name=>{
    await page.waitForFunction(name=>aiespWorkbench.getProject().name===name&&!document.querySelector('.v3-project-progress'),name);
    await page.evaluate(async()=>{await aiespWorkbench.setSpace('build');aiespWorkbench.openPanel('motion');});
    await bench.locator('canvas').waitFor();
  };
  async function importOld(name,custom=false) {
    await page.evaluate(async({name,custom})=>{
      const {readProjectZip,createProjectZip}=await import('./v3/project-zip.js');
      const {forkProjectDocument}=await import('./v3/project.js');
      const {createProductPlantExampleSpec}=await import('./v3/system/product-plant-example.js');
      const bytes=await (await fetch('./v3/examples/servo-bench/servo-bench.aiesp.zip')).arrayBuffer();
      const {project,assets}=await readProjectZip(bytes);
      const old=forkProjectDocument(project,{name});
      old.system.plant=createProductPlantExampleSpec({wheelTrack:false});
      if(custom)old.system.plant.bodies.find(item=>item.id==='sled').massKg+=0.03;
      const blob=await createProjectZip(old,{getAsset:hash=>assets.find(asset=>asset.sha256===hash)});
      const transfer=new DataTransfer();
      transfer.items.add(new File([blob],'bench.zip'));
      const input=document.querySelector('.v3-project-import');
      input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    },{name,custom});
    await waitForProject(name);
  }
  await importOld('Custom track',true);
  check(!await copy.isVisible(),'Never offer stock replacement for a modified mechanism');
  await importOld('Old bench');
  await copy.waitFor();
  const original=await state();
  const commands=(await call('serial_commands_read')).items;
  commands[0].label='保留此指令';
  await call('serial_commands_set',{items:commands});
  await call('project_save');
  await page.getByRole('button',{name:/^▶ 启动/}).click();
  await page.waitForFunction(()=>!document.querySelector('[aria-label="暂停仿真"]')?.disabled);
  await call('run_assert_serial',{includes:'BENCH angle=',port:'uart0',timeoutMs:22000});
  await bench.getByRole('button',{name:/^转轮 · /}).click();
  await call('run_assert_serial',{includes:'BENCH PWM W ESP_OK',port:'uart0',timeoutMs:12000});
  const error=page.locator('#workbench-error[open]');
  await error.waitFor({timeout:60000});
  await error.locator('summary').click();
  const {status,lastError}=await call('run_read');
  check(status==='error'&&lastError.code==='SYSTEM_RUN_FAILED'&&lastError.stopCode===1,'Worker cause must survive the stop receipt');
  check(lastError.motionFault.bodyId==='sled'&&lastError.motionFault.quantity==='speedMps'&&
    lastError.motionFault.value>lastError.motionFault.limit,'Measured protection threshold');
  check((await error.innerText()).includes('SYSTEM_RUN_FAILED'),'Dialog and tool must agree');
  await error.getByRole('button',{name:'创建限位副本'}).click();
  await waitForProject('Old bench · 限位副本');
  const guarded=await state();
  check(guarded.projectId!==original.projectId&&guarded.source===original.source,'Independent copy, same source, build and resources');
  check(guarded.bodies.includes('stop-left')&&guarded.bodies.includes('stop-right')&&!await copy.isVisible(),'Both stops added once');
  check((await call('run_read')).status==='configured'&&(await call('firmware_status')).buildState==='current','No automatic boot or rebuild');
  check((await call('serial_commands_read')).items[0].label===commands[0].label,'Custom controls survive recovery');
  await page.locator('.v3-project-button').click();
  await page.getByRole('menuitem',{name:'打开项目',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Old bench',exact:true}).click();
  await waitForProject('Old bench');
  check(JSON.stringify(await state())===JSON.stringify(original),'The original was not upgraded in place');
  await copy.waitFor();
  return {passed:true,cause:lastError,oldBodies:original.bodies.length,newBodies:guarded.bodies.length};
}

// Run with the task-owned Playwright CLI against a fresh ?workbench=3&example=none origin.
// This verifies the UI and real project-store adapters, not LLM or firmware execution.
async page => {
  const assert=(condition,message)=>{if(!condition)throw new Error(message);},results=[];
  const root=new URL(page.url());root.searchParams.set('workbench','3');root.searchParams.set('example','none');
  await page.setViewportSize({width:1440,height:900});await page.goto(root.href);
  await page.waitForFunction(()=>Boolean(window.aiespWorkbench));
  await page.evaluate(()=>{
    window.__v3Check={api:window.espTester,stage:document.getElementById('device-stage'),scene:document.getElementById('scene-mount'),serial:document.getElementById('serial-output'),connection:document.getElementById('connection-workbench-mount'),events:[]};
    window.__v3Check.stop=espTester.subscribe(event=>{if(event.type==='state')window.__v3Check.events.push(event.state.status);});
  });
  for(const space of ['program','simulate','build']){
    await page.locator(`[data-workspace="${space}"]`).click();await page.waitForFunction(expected=>aiespWorkbench.space===expected,space);
  }
  assert(await page.evaluate(()=>__v3Check.api===espTester&&__v3Check.stage===document.getElementById('device-stage')&&__v3Check.scene===document.getElementById('scene-mount')&&__v3Check.connection===document.getElementById('connection-workbench-mount')&&__v3Check.events.length===0),'Workspace switching preserves the same API and DOM, without runtime state changes');
  await page.evaluate(()=>{aiespWorkbench.openPanel('serial',{split:true});aiespWorkbench.closePanel('serial');aiespWorkbench.openPanel('serial',{split:true});});
  assert(await page.evaluate(()=>document.getElementById('serial-output')===__v3Check.serial),'Closing/reopening a panel preserves the original serial node');
  await page.evaluate(()=>{const panel=aiespWorkbench.openPanel('serial');panel.group.api.maximize();if(!panel.group.api.isMaximized())throw Error('Panel did not maximize');panel.group.api.exitMaximized();});
  const dragSource=page.locator('.dv-tab').filter({hasText:'串口与事件'}),dragTarget=page.locator('.dv-tab').filter({hasText:'系统连接图'});
  await dragSource.dragTo(dragTarget);
  assert(await page.evaluate(()=>{const layout=aiespWorkbench.getLayout().dock.layouts[`${aiespWorkbench.space}:desktop`],leaves=[];const walk=node=>{if(node.type==='leaf')leaves.push(node.data.views);else for(const child of node.data||[])walk(child);};walk(layout.grid.root);return leaves.some(ids=>ids.includes('serial')&&ids.includes('connections'))&&__v3Check.serial===document.getElementById('serial-output');}),'Native tab dragging moves the original component into another group');
  await page.locator('button').filter({hasText:'恢复布局'}).click();
  await page.locator('#fullscreen').click();await page.waitForFunction(()=>document.querySelector('.workspace').classList.contains('viewer-immersive'));
  assert((await page.locator('#device-stage').boundingBox()).height>600,'Fullscreen keeps the actual 3D view usable');
  await page.evaluate(async()=>{if(document.fullscreenElement)await document.exitFullscreen();else document.getElementById('fullscreen').click();});
  await page.waitForFunction(()=>!document.querySelector('.workspace').classList.contains('viewer-immersive'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'Desktop has no horizontal document overflow');
  await page.screenshot({path:'output/playwright/v3-ui/desktop-1440.png'});
  results.push('1440: same runtime/API/original DOM across spaces; native drag, dock close/open/split/maximize/reset and fullscreen');

  // Inject the actual Project and Workspace implementations using a dedicated test DB.
  await page.evaluate(async()=>{
    const project=await import('./v3/project.js'),storage=await import('./v3/project-storage.js'),workspace=await import('./v3/workspace.js');
    const namespace=`aiesp-v3-ui-check-${Date.now()}`;
    const controller=project.createProjectController(project.createProject({name:'工作台验证',scene:(await espTester.observe()).scene,files:{'main/main.cpp':'int value = 1;\n'}}));
    const store=storage.createProjectStore({name:namespace});
    window.__v3Check.project=controller;window.__v3Check.store=store;window.__v3Check.namespace=namespace;
    await aiespWorkbench.connectServices({project:{controller,store,...project},workspace:workspace.createWorkspaceController(undefined,{width:innerWidth})});
    aiespWorkbench.showResource('project');
  });
  await page.locator('[data-source-file="main/main.cpp"]').click();
  const source=page.getByRole('textbox',{name:'固件源码',exact:true});await source.fill('int value = 2;');await source.press('End');await source.press('Enter');
  await page.locator('[data-source-file="main/main.cpp"]').click();
  assert(await source.evaluate(node=>(node.value??node.innerText).trimEnd())==='int value = 2;','Clicking the same file preserves an unsaved draft');
  await page.getByRole('button',{name:'保存源码',exact:true}).click();
  await page.waitForFunction(()=>__v3Check.project.get().files['main/main.cpp']==='int value = 2;\n');
  await page.locator('#v3-project-menu-button').click();await page.keyboard.press('ArrowDown');
  assert(await page.evaluate(()=>document.activeElement?.dataset.projectAction==='new'),'Project menu supports keyboard navigation');
  await page.keyboard.press('Escape');assert(await page.locator('#v3-project-menu').isHidden(),'Escape closes the project menu');
  await page.locator('#v3-project-menu-button').click();await page.locator('[data-project-action="save"]').click();
  await page.evaluate(async()=>{
    const end=performance.now()+5000;
    do{
      const stored=await __v3Check.store.load(__v3Check.project.get().projectId);
      if(stored?.files['main/main.cpp']==='int value = 2;\n')return;
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }while(performance.now()<end);
    throw Error('The draft did not reach project storage');
  });
  const downloaded=page.waitForEvent('download');await page.locator('#v3-project-menu-button').click();await page.locator('[data-project-action="export"]').click();assert((await downloaded).suggestedFilename().endsWith('.aiesp.json'),'Project bundle exports through a real download');
  results.push('Project: real IndexedDB save, guarded source edit, same-file draft preservation, keyboard menu and bundle download');

  // Existing human device selection survives relocation of its form.
  await page.evaluate(()=>aiespWorkbench.showResource('controller'));
  const originalProduct=await page.evaluate(async()=>(await espTester.observe()).scene.productId);
  if(await page.locator('#product-family-select').isVisible())await page.locator('#product-family-select').selectOption('');
  const replaceController=async id=>{
    await page.locator('#product-select').selectOption(id);
    await page.getByRole('dialog').getByRole('button',{name:'更换主控',exact:true}).click();
  };
  const waitForController=id=>page.evaluate(async id=>{
    const end=performance.now()+10000;
    do{
      if((await espTester.observe()).scene.productId===id)return;
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }while(performance.now()<end);
    throw Error('The runtime did not switch controllers');
  },id);
  await replaceController('m5stack-k130');await waitForController('m5stack-k130');
  await replaceController(originalProduct);await waitForController(originalProduct);
  assert(await page.evaluate(()=>__v3Check.api===espTester),'Device changes still use the one runtime');
  results.push('Legacy controller selection and scene reflection still work after DOM relocation');

  await page.setViewportSize({width:1024,height:768});await page.waitForFunction(()=>aiespWorkbench.band==='compact');
  assert(await page.locator('#v3-resources').isHidden(),'Compact resources are collapsed by default');
  await page.locator('[data-resource="accessories"]').click();assert(await page.locator('#v3-resources').isVisible(),'Compact resource drawer opens');
  await page.getByRole('button',{name:'打开 AI 智能体',exact:true}).click();
  assert(await page.locator('#v3-ai').isVisible()&&await page.locator('#v3-resources').isHidden(),'AI and resource drawers are mutually exclusive');
  await page.getByRole('button',{name:'关闭 AI 区域',exact:true}).click();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'Compact layout has no horizontal document overflow');
  await page.screenshot({path:'output/playwright/v3-ui/compact-1024.png'});
  results.push('1024: rail retained, one overlay drawer, module tabs and no page overflow');

  await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>aiespWorkbench.band==='mobile');
  assert(await page.locator('.v3-activity-rail').isHidden(),'Mobile does not squeeze the desktop activity rail');
  const groupCount=await page.evaluate(()=>document.querySelectorAll('.v3-dock-mount .dv-groupview').length);
  assert(groupCount===1,'Mobile uses a single dock group rather than shrunken desktop splits');
  assert(await page.locator('.v3-workspace').evaluate(element=>element.getBoundingClientRect().left===0),'Mobile has no phantom desktop rail gutter');
  await page.locator('[data-mobile-view="resources"]').click();assert(await page.locator('#v3-resources').isVisible(),'Mobile project surface opens');
  await page.locator('[data-mobile-view="ai"]').click();assert(await page.locator('#v3-ai').isVisible()&&await page.locator('#v3-resources').isHidden(),'Mobile switches directly from project to AI');
  await page.locator('[data-mobile-view="workbench"]').click();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'Mobile has no horizontal document overflow');
  await page.screenshot({path:'output/playwright/v3-ui/mobile-390.png'});
  await page.locator('[data-mobile-view="ai"]').click();
  await page.evaluate(()=>{Object.defineProperty(window.visualViewport,'height',{configurable:true,get:()=>420});visualViewport.dispatchEvent(new Event('resize'));});
  await page.waitForFunction(()=>document.body.dataset.softKeyboard==='true');
  assert(await page.locator('.v3-ai-composer').evaluate(element=>element.getBoundingClientRect().bottom<=420),'AI composer remains within the shortened visual viewport');
  assert(await page.locator('.v3-statusbar').evaluate(element=>element.getBoundingClientRect().bottom<=420),'Runtime status remains visible above the keyboard');
  await page.screenshot({path:'output/playwright/v3-ui/mobile-keyboard-390.png'});
  await page.evaluate(()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'));});
  results.push('390: project/workbench/AI surfaces, single main group, no overflow; 420px keyboard viewport preserves composer and runtime status');

  await page.setViewportSize({width:1440,height:900});await page.waitForFunction(()=>aiespWorkbench.band==='desktop');
  assert(await page.evaluate(()=>__v3Check.stage===document.getElementById('device-stage')&&__v3Check.scene===document.getElementById('scene-mount')),'Orientation/band changes keep the original 3D nodes');
  assert(await page.locator('#workbench-error').count()===0,'No page error dialog during the UI flow');
  await page.evaluate(async()=>{__v3Check.stop();aiespWorkbench.dispose();__v3Check.store.close();await new Promise((resolve,reject)=>{const request=indexedDB.deleteDatabase(__v3Check.namespace);request.onsuccess=resolve;request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('Test database remained open'));});});
  return {passed:true,checks:results,scope:'UI integration and project adapters; actual LLM/build/firmware execution are separate integration gates'};
}

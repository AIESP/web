// Run in an isolated zh-CN Pro Stackoma V6 project, initial panel Device,
// 1440 x 900 or larger. Only the explicit venue action creates a course.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const ready=fn=>page.waitForFunction(fn,null,{timeout:25000});
  const action=name=>page.locator('[data-view-action="'+name+'"]');
  const viewport=page.locator('.v3-device-panel:has(#scene-mount)');
  const fov=page.locator('.viewer-observer-fov input[type=number]');
  const stage=()=>page.evaluate(()=>aiespWorkbench.stage);
  const camera=()=>page.evaluate(()=>aiespWorkbench.observerCamera.get());
  const course=()=>page.evaluate(()=>aiespWorkbench.playground.observe(undefined,{selectionOnly:true}));
  const snapshot=()=>viewport.evaluate(node=>{
    const rect=target=>{
      const el=node.querySelector(target);if(!el)throw Error('Missing '+target);
      const {x,y,width,height}=el.getBoundingClientRect();
      return [x,y,width,height].map(Math.round).concat(getComputedStyle(el).borderRadius);
    };
    // Dockview moves the same WebGL canvas through a temporary overlay.
    // Equal CSS boxes alone can hide a stale buffer that gets resampled.
    const canvas=node.querySelector('#scene-mount>canvas:not(.flat-display)');
    const ratio=Math.min(window.devicePixelRatio||1,2);
    const expected=[canvas.clientWidth,canvas.clientHeight].map(n=>Math.floor(n*ratio));
    const buffer=[canvas.width,canvas.height];
    if(buffer.some((n,i)=>n!==expected[i]))throw Error('WebGL buffer '+buffer+' does not match the displayed viewport '+expected);
    return {
      buffer,header:rect('.v3-viewport-header'),stage:rect('.device-stage'),mount:rect('#scene-mount'),
      canvas:rect('#scene-mount>canvas:not(.flat-display)'),observer:rect('.viewer-observer-controls'),
      controls:Array.from(node.querySelectorAll('button[data-view-action]')).filter(e=>e.getClientRects().length).map(e=>e.dataset.viewAction),
    };
  });
  const setFov=async value=>{await fov.fill(String(value));await fov.press('Enter');};
  const settle=async()=>{await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const download=async id=>{
    const [file]=await Promise.all([page.waitForEvent('download'),page.locator('.v3-save-viewport').click()]);
    check(!await file.failure()&&file.suggestedFilename()==='aiesp-'+id+'-view.png','Download came from '+id);
  };
  const fullscreen=async id=>{
    const full=page.locator('#fullscreen');
    await full.click();await ready(()=>document.querySelector('.v3-workspace.viewer-immersive'));
    await settle();check(await stage()===id,'Fullscreen kept '+id);
    const chrome=page.locator('.viewer-chrome-toggle');
    await chrome.click();
    await ready(()=>!!document.querySelector('.viewer-chrome-hidden'));
    check(!await full.isVisible()&&await chrome.isVisible(),'Collapsed chrome can be restored');
    await chrome.click();await ready(()=>!document.querySelector('.viewer-chrome-hidden'));
    await settle();
    await full.click();await ready(()=>!document.querySelector('.v3-workspace.viewer-immersive'));
    await settle();check(await stage()===id,'Exit fullscreen kept '+id);
  };
  await ready(()=>!!window.aiespWorkbench?.playground&&!!document.querySelector('#scene-mount[data-imported-mesh-preview]'));
  await page.evaluate(()=>{aiespWorkbench.openPanel('device');});
  await settle();await setFov(52);
  await action('in').click();
  const first=await camera(),device=await snapshot();
  check(first.fov===52,'Device lens updated');
  const original=await page.locator('#scene-mount>canvas:not(.flat-display)').elementHandle();
  // Opening Parts adds a tab on a fresh project. Test the first paint before
  // another tab click or a window resize can correct the drawing buffer.
  await page.locator('.v3-viewport-parts').click();
  await ready(()=>document.querySelector('[data-resource="models"][aria-pressed="true"]')&&aiespWorkbench.stage==='models');
  await settle();
  const model=await snapshot(),next=await camera();
  check(same(model,device),'Device and Models share the same chrome and canvas bounds');
  check(same(first.eyeMm,next.eyeMm)&&same(first.targetMm,next.targetMm)&&first.fov===next.fov,'Switching tabs preserved the manual framing');
  await action('out').click();const zoomed=await camera();
  check(!same(zoomed.eyeMm,next.eyeMm),'Zoom moved the assembly observer');
  await page.locator('.dv-tab[data-tab-panel-id=device]').click();await settle();
  check(same(zoomed.eyeMm,(await camera()).eyeMm),'Device used the zoom set in Models');
  await page.locator('.dv-tab[data-tab-panel-id=models]').click();await settle();
  await fullscreen('models');await download('models');
  await page.locator('#view-2d').click();
  await ready(()=>aiespWorkbench.stage==='device'&&document.querySelector('#view-2d[aria-pressed=true]'));
  check(!await action('fly').isVisible()&&!await page.locator('.v3-save-viewport').isVisible(),'2D did not offer WebGL actions');
  await page.locator('.dv-tab[data-tab-panel-id=models]').click();
  await ready(()=>!!document.querySelector('#view-3d[aria-pressed=true]'));
  await page.locator('.dv-tab[data-tab-panel-id=device]').click();
  await page.locator('#view-3d').click();
  await action('fit').click();await setFov(51);
  const assembly=await camera();
  await page.getByRole('button',{name:'场地',exact:true}).first().click();
  await page.locator('select[aria-label="预设场地"]').selectOption('ground');
  await ready(()=>aiespWorkbench.stage==='scene'&&!!aiespWorkbench.playground.observe().active);
  await settle();
  const view=await snapshot();
  for(const frame of [device,model,view]){
    for(const k of ['mount','stage','canvas'])check(frame[k][4]==='0px','Square corners on '+k);
    check(frame.canvas[3]>100&&frame.canvas[2]===frame.header[2]&&frame.observer[2]===frame.header[2],'Full-bleed WebGL and observer');
  }
  check(await original.evaluate(c=>document.querySelector('#scene-mount>canvas:not(.flat-display)')===c),'Same canvas throughout');
  check(same(view.controls,['observe','fly','fit','out','in']),'Course hides device editing tools');
  check(await page.locator('.viewer-observer-controls').count()===1,'One navigation strip');
  const relief=page.getByRole('checkbox',{name:'全景减雾',exact:true});
  if(!await relief.isVisible())await page.locator('.v3-more-views:visible').click();
  const start=(await course()).presentation;
  check(start.enhanced,'High observer starts with distance relief');
  await relief.uncheck();
  const plain=(await course()).presentation;
  check(!plain.enhanced&&same(plain.observerPose,start.observerPose),'Changing clarity leaves the camera in place');
  await relief.check();
  if(await page.locator('.v3-more-views[aria-expanded=true]').isVisible())await page.locator('.v3-more-views').click();
  await setFov(69);
  check((await course()).presentation.observerFovDeg===69,'Course lens updated');
  const pre=(await course()).presentation.observerPose;
  await action('in').click();
  const post=(await course()).presentation.observerPose;
  check(!same(pre.positionM,post.positionM),'Scene zoom moved the observer');
  await action('fly').click();await ready(()=>!!document.querySelector('[data-playground-flight=active]'));
  await page.keyboard.down('w');await page.waitForTimeout(220);await page.keyboard.up('w');
  check(!same((await course()).presentation.observerPose.positionM,post.positionM),'Flight moves in scene metres');
  await page.keyboard.press('Escape');await ready(()=>!document.querySelector('[data-playground-flight=active]'));
  await action('fit').click();await settle();
  check((await course()).presentation.observerFovDeg===46,'Course fit restores the default lens');
  await fullscreen('scene');await download('scene');
  const before=await course();
  // Compact workspaces collapse the drawer after leaving fullscreen.
  const browse=page.locator('.v3-browse-course');
  if(!await browse.isVisible())await page.locator('.v3-course-badge:visible').click();
  await browse.click();
  const modal=page.locator('.v3-course-browser');
  await modal.locator('select[aria-label="按项目类别筛选"]').selectOption('road-series');
  const cards=modal.locator('.v3-course-card');
  const cases=await cards.evaluateAll(items=>items.map(el=>el.dataset.scenarioId));
  const nextPage=modal.locator('.v3-course-pages button').last();
  check(await nextPage.isEnabled(),'More road tests have a next page');
  await modal.locator('[data-scenario-id="pedestrian-crosswalk"]').click();
  check((await modal.locator('.v3-course-browser-info').innerText()).includes('行人走到对面'),'Crosswalk waits for the pedestrian');
  await nextPage.click();
  cases.push(...await cards.evaluateAll(items=>items.map(el=>el.dataset.scenarioId)));
  check(await nextPage.isDisabled(),'End of the nine road tests');
  check(same(cases,['straight-lane','lead-braking','pedestrian-crosswalk','grade-control','bridge-deck','tunnel-entry','s-bend','double-lane-change','hairpin']),'Map lists road tests in driving order');
  await modal.locator('[data-scenario-id="tunnel-entry"]').click();
  check((await modal.locator('.v3-course-browser-info').innerText()).includes('未测视觉识别'),'Guided tunnel test is clearance only');
  await modal.locator('[data-scenario-id="s-bend"]').click();
  await modal.locator('.v3-preview-area').click();
  await page.locator('.v3-pick-guided').click();
  check(await page.locator('.v3-road-chooser').inputValue()==='s-bend','Move map selection to run controls');
  check(await page.locator('.v3-road-start').evaluate(el=>document.activeElement===el),'Focus single-test button');
  check((await page.evaluate(()=>aiespWorkbench.playground.lap.status())).active===false,'Selecting a test must never start the car');
  check(same(before.active,(await course()).active),'Selecting a test must not reconfigure the project');
  await page.evaluate(()=>{aiespWorkbench.openPanel('device');});await settle();
  const back=await camera();
  check(assembly.fov===back.fov&&same(assembly.eyeMm,back.eyeMm),'Scene did not change the assembly camera');
  return {device,model,view,cases,fov:back.fov};
}

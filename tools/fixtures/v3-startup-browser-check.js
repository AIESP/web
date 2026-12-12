// Open the default Stackoma project in a fresh browser context. Hold the real stylesheet
// until the original DOM has existed across paints, then release it unchanged.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const ready=()=>page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  await ready();
  await page.addInitScript(()=>{
    const state=window.startupFrames={loading:0,legacy:0,partial:0,ready:0,firstHint:''};
    const visible=node=>node?.getBoundingClientRect().height>0&&getComputedStyle(node).visibility==='visible';
    function sample(){
      if(visible(document.querySelector('.topbar')))state.legacy++;
      if(visible(document.querySelector('#v3-startup'))){
        state.loading++;
        state.firstHint ||= document.querySelector('#v3-startup [role=status]')?.textContent.trim();
      }
      const header=document.querySelector('.v3-header');
      if(visible(header)){
        if(window.aiespWorkbench&&getComputedStyle(header).display==='grid'&&
          document.querySelector('#scene-mount[data-imported-mesh-preview]')&&
          !document.querySelector('.v3-brand-mark').textContent.trim())state.ready++;
        else state.partial++;
      }
      if(!state.ready&&document.documentElement?.dataset.v3Startup!=='failed')requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  const css=/\/v3\/workbench\.css(?:\?.*)?$/;
  let release;
  const gate=new Promise(done=>release=done);
  let attempt=0;
  await page.route(css,async route=>{
    attempt++;
    if(attempt===1)await gate;
    if(attempt===2)await route.abort();
    else await route.continue();
  });
  try {
    await Promise.all([page.waitForRequest(css),page.reload({waitUntil:'commit'})]);
    await page.waitForFunction(()=>document.querySelector('.topbar')&&window.startupFrames.loading>=2&&window.startupFrames.firstHint);
    check(await page.evaluate(()=>window.startupFrames.firstHint===(document.documentElement.lang==='en'?'Loading workbench…':'正在加载工作台…')),'First hint used the wrong language');
    check(!await page.locator('.topbar').isVisible(),'Legacy header is visible during startup');
    check(!await page.locator('.workbench').isVisible(),'Legacy workspace is visible during startup');
    check(!await page.evaluate(()=>!!window.aiespWorkbench),'Unstyled workbench exposed');
  } finally {
    release();
  }
  await ready();
  await page.waitForFunction(()=>window.startupFrames.ready);
  const frames=await page.evaluate(()=>window.startupFrames);
  check(!frames.legacy&&!frames.partial,'Unexpected first paint: '+JSON.stringify(frames));
  check(!await page.locator('#v3-startup').count(),'Startup view survived initialization');

  // A failed dependency must offer a usable retry without opening the old studio.
  await page.reload({waitUntil:'commit'});
  await page.locator('html[data-v3-startup="failed"]').waitFor({state:'attached'});
  check(!await page.locator('.topbar').isVisible(),'Error revealed the legacy UI');
  const retry=page.locator('#workbench-error').getByRole('button',{name:/^(重新加载|Reload)$/});
  await Promise.all([page.waitForEvent('framenavigated',{predicate:frame=>frame===page.mainFrame()}),retry.click()]);
  await ready();
  check(await page.locator('.v3-header').isVisible(),'Retry did not reveal the workbench');
  await page.unroute(css);
  return {passed:true,frames,retry:true};
}

// Run with playwright_cli.sh run-code --filename against the generated manual fixture.
// The caller supplies the local fixture URL. Only this page is changed.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  const requests=[],errors=[];
  const request=request=>{if(!request.isNavigationRequest()&&/^https?:/u.test(request.url()))requests.push({type:request.resourceType(),url:request.url()});};
  const error=error=>errors.push(error.message);
  page.on('request',request);page.on('pageerror',error);
  await page.route('**/*',route=>route.request().isNavigationRequest()?route.continue():route.abort());
  const tick=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const hash=()=>page.locator('#model-viewport canvas').evaluate(canvas=>{const text=canvas.toDataURL();let hash=2166136261;for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);return hash>>>0;});
  try{
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.documentElement.dataset.manual3d==='ready');
    await page.setViewportSize({width:1440,height:1000});await tick();
    const before=await hash();
    const canvas=page.locator('#model-viewport canvas'),rect=await canvas.boundingBox();
    await page.mouse.move(rect.x+rect.width*.6,rect.y+rect.height*.4);await page.mouse.down();await page.mouse.move(rect.x+rect.width*.6+75,rect.y+rect.height*.4+30,{steps:6});await page.mouse.up();await tick();
    const orbit=await hash();check(orbit!==before,'Actual offline renderer changes after camera orbit');
    await page.getByRole('button',{name:'放大模型',exact:true}).click();await tick();const zoom=await hash();check(zoom!==orbit,'Zoom changes the rendered actual model');
    await page.locator('[data-select-part="frame/front-part"]').click();await tick();check((await page.locator('#model-status').textContent()).includes('frame/front-part'),'Part tree selects the matching actual object');
    await page.locator('#model-explode').focus();await page.keyboard.press('End');await tick();check(await page.locator('#explode-value').textContent()==='100%','Exploded view uses its actual range input');
    const exploded=await hash();check(exploded!==zoom,'Exploded geometry is actually rendered');
    await page.locator('#model-transparent').check();await tick();const translucent=await hash();check(translucent!==exploded,'Transparent material inspection is actually rendered');
    await page.locator('#manual-search').fill('main.c');check(await page.locator('.part-row:visible').count()===0,'Search filters the model list');check(await page.locator('.source-file:visible').count()===2,'Both independent controller source scopes remain searchable');
    await page.locator('#manual-search').fill('');
    await page.getByRole('button',{name:'切换明暗主题'}).click();check(await page.locator('html').getAttribute('data-theme')==='dark','Theme control chooses dark mode');
    const viewports=[];
    for(const [width,height]of [[1440,1000],[390,844],[320,568],[844,390]]){
      await page.setViewportSize({width,height});await tick();
      const result=await page.evaluate(()=>({width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth,ready:document.documentElement.dataset.manual3d,untrusted:window.untrusted??null}));
      check(result.overflow===0,'Manual page has no horizontal overflow at '+width);check(result.ready==='ready','Viewer remains ready after resize');check(result.untrusted===null,'Authored document HTML is inert');viewports.push(result);
    }
    check(errors.length===0,'No browser page errors: '+errors.join('; '));check(requests.length===0,'No external or secondary HTTP requests: '+JSON.stringify(requests));
    return {pixels:{before,orbit,zoom,exploded,translucent},viewports,secondaryHttpRequests:requests.length,pageErrors:errors.length,controllers:await page.locator('.controller-card').count(),sourceScopes:await page.locator('.source-file').count()};
  }finally{page.off('request',request);page.off('pageerror',error);await page.unroute('**/*');}
}

// Run on a fresh, disposable zh-CN Stackoma V6 Pro project, desktop or mobile.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const cmd=(name,args)=>page.evaluate(([n,a])=>aiespWorkbench.execute(n,a),[name,args]);
  const snapshot=()=>page.evaluate(()=>{
    const w=aiespWorkbench,p=w.getProject(),o=w.playground.observe();
    return {id:p.projectId,rev:p.revision,start:o.active,vehicle:o.vehicle.positionM};
  });
  const routes={
    hairpin:'entry apex exit','s-bend':'right-bend left-bend final-right',
    'grade-control':'launch climb upper','double-lane-change':'entry avoid hold return',
    'straight-lane':'cruise-entry cruise-mid cruise-exit','lead-braking':'approach following',
    'pedestrian-crosswalk':'approach crosswalk','bridge-deck':'deck-entry over-underpass deck-exit',
    'tunnel-entry':'entry interior exit',
  };
  await page.getByRole('button',{name:'仿真',exact:true}).click();
  await cmd('playground_configure',{id:'ground',scenarioId:'hairpin'});
  await page.waitForFunction(()=>aiespWorkbench.playground.vehicleSample().ready);
  const original=await snapshot();
  check(original.start.scenarioId==='hairpin'&&original.vehicle,'Expected a stationary mountain start');
  const pins=page.locator('.v3-course-marker:visible');
  const count=expected=>page.waitForFunction(n=>[...document.querySelectorAll('.v3-course-marker')]
    .filter(el=>el.getClientRects().length).length===n,expected,{timeout:4000});
  let checked=0;
  for(const [scenarioId,gates] of Object.entries(routes)){
    const expected=['start',...gates.split(' ')];
    const result=await cmd('playground_view',{scenarioId});
    check(result.scenarioId===scenarioId&&result.view?.eyeM?.length===3,scenarioId+' has no viewpoint');
    await count(expected.length);
    const info=await pins.evaluateAll(nodes=>{
      const layer=nodes[0].parentElement,bounds=layer.getBoundingClientRect();
      const rects=nodes.map(el=>el.getBoundingClientRect());
      return {ids:nodes.map(el=>el.dataset.gate),
        labels:nodes.map(el=>el.getAttribute('aria-label')),
        interactive:getComputedStyle(layer).pointerEvents!=='none',
        clipped:rects.some(r=>r.left<bounds.left||r.right>bounds.right||r.top<bounds.top||r.bottom>bounds.bottom),
        overlap:rects.some((r,i)=>rects.slice(i+1).some(s=>r.left<s.right&&r.right>s.left&&r.top<s.bottom&&r.bottom>s.top))};
    });
    check(!info.interactive&&!info.overlap&&!info.clipped&&info.ids.join()===expected.join()&&
      info.labels.every((v,i)=>i===0?v==='起点':v.startsWith(i+' ')&&v.length>2),scenarioId+' '+JSON.stringify(info));
    checked+=expected.length;
  }
  await cmd('playground_view',{scenarioId:'circle-lap'});
  await count(0);
  const overview=page.getByRole('button',{name:'路线全景',exact:true});
  const compact=!await overview.isVisible();
  if(compact)await page.locator('.v3-more-views:visible').click();
  await overview.click();
  await count(4);
  check(await pins.nth(2).getAttribute('aria-label')==='2 弯心','Overview did not restore the applied road');
  const canvas=page.locator('.scene-mount[data-playground="ground"] canvas:visible').first();
  const b=await canvas.boundingBox();
  await page.mouse.move(b.x+b.width*.6,b.y+b.height*.61);
  await page.mouse.wheel(0,-120);
  await count(0);
  for(const mode of ['chase','overview']){
    await cmd('playground_view',{mode:'course'});
    await count(4);
    await cmd('playground_view',{mode});
    await count(0);
  }
  check(JSON.stringify(original)===JSON.stringify(await snapshot()),'Observer changed the project, start or vehicle');
  return {routes:Object.keys(routes).length,checked,compact};
}

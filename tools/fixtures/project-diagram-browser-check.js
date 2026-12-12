// Run through the task-owned Playwright CLI on project-diagram-browser.html.
// The graph uses the real default project archive; this is a read-only UI check,
// not evidence that its firmware, physical connections or hardware are verified.
async page=>{
  const assert=(value,message)=>{if(!value)throw Error(message);},checks=[];
  await page.setViewportSize({width:1280,height:900});
  // The element id "diagram" is also a named window property while the ZIP loads.
  await page.waitForFunction(()=>typeof window.diagram?.getGraph==='function'&&typeof window.getDiagramProject==='function');
  const baseline=await page.evaluate(()=>JSON.stringify(getDiagramProject()));
  assert(await page.locator('[data-kind="device"]').count()===5,'All five configured system peripherals must be visible.');
  assert(await page.locator('[data-kind="controller"]').count()===2,'Both project controllers must be visible.');
  const overlap=await page.locator('[data-kind="bus"]').evaluateAll(nodes=>{
    const boxes=nodes.map(node=>node.getBoundingClientRect());
    return boxes.some((a,index)=>boxes.slice(index+1).some(b=>Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)));
  });assert(!overlap,'Different RS485 ports must not overlap.');
  await page.getByRole('button',{name:'roller485-lite · wheel-rf · chassis',exact:true}).click();
  assert((await page.locator('.pd-inspector').innerText()).includes('/controllers/targets/1/system/electronics/rs485/0'),'Device details must identify the actual selected controller path.');
  assert(await page.evaluate(()=>diagramSelections.at(-1).instanceId==='wheel-rf'&&diagramSelections.at(-1).controllerId==='chassis'),'Selection callback must carry the actual controller and instance.');
  checks.push('Both controllers, all five peripherals and three non-overlapping bus routes; device provenance and selection callback.');
  await page.getByRole('combobox',{name:'连接图主控范围'}).selectOption('primary');
  assert(await page.locator('[data-kind="controller"]').count()===1&&await page.locator('[data-kind="device"]').count()===0,'Primary-only scope cannot borrow Core2 devices.');
  await page.getByRole('combobox',{name:'连接图主控范围'}).selectOption('');
  await page.getByRole('tab',{name:'供电',exact:true}).click();
  assert(await page.locator('[data-kind="power-rail"]').count()===9,'Every saved rail must appear.');
  assert(await page.locator('[data-kind="power-pack"]').count()===2,'Both saved batteries must appear.');
  await page.getByRole('button',{name:'logic-5v · chassis',exact:true}).click();
  const supply=await page.locator('.pd-inspector').innerText();
  assert(supply.includes('core2-9v')&&supply.includes('估计参数'),'Power details must retain authored parent rail and parameter provenance.');
  const beforeZoom=await page.locator('.pd-canvas').getAttribute('style');
  await page.getByRole('button',{name:'缩小连接图'}).click();
  assert(await page.locator('.pd-canvas').getAttribute('style')!==beforeZoom,'Zoom must transform the actual diagram.');
  assert(await page.evaluate(()=>diagram.focus({kind:'power-rail',controllerId:'chassis',id:'servo-left-6v'})),'A saved rail must be focusable by stable identity.');
  checks.push('Both packs and all nine rails, explicit supply provenance, real zoom and stable-node focus.');
  await page.getByRole('tab',{name:'安装与传动',exact:true}).click();
  assert(await page.locator('.pd-relation-row').count()===24,'18 actuator and six mount relationships must remain visible.');
  await page.getByRole('button',{name:'roller-lf',exact:true}).click();
  assert((await page.locator('.pd-inspector').innerText()).includes('axle-lf'),'A bus actuator must retain its exact driven joint.');
  assert(await page.evaluate(()=>JSON.stringify(getDiagramProject()))===baseline,'Viewing the graph must not change the project.');
  checks.push('All 18 actuator and six physical mount relationships; inspection preserves project bytes.');
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'Mobile must scroll within the diagram, not overflow the document.');
  await page.getByRole('tab',{name:'控制与总线',exact:true}).click();
  await page.getByRole('button',{name:'适配宽度'}).click();
  assert(await page.locator('.pd-viewport').evaluate(node=>node.scrollWidth>node.clientWidth),'A small screen retains readable diagram scale with local horizontal navigation.');
  checks.push('390 px: no document overflow; local diagram zoom and navigation.');
  await page.setViewportSize({width:1280,height:900});
  await page.evaluate(()=>mountNestedDiagramCheck());
  await page.locator('.ps-connections > summary').click();
  assert(await page.locator('.ps-connections [data-kind="device"]').count()===5,'Nested Core2 system view must include RS485 devices.');
  assert(await page.locator('.ps-connections [data-kind="controller"]').count()===1,'Nested system view must stay scoped to Core2.');
  const caption=await page.locator('.ps-connections [data-kind="controller"]').innerText();
  assert(caption.includes('Core2')&&!caption.includes('StackChan'),'A projected Core2 scene cannot be labeled as the primary StackChan.');
  checks.push('Nested selected-controller system view: one Core2 with all five peripherals, not the primary controller diagram.');
  await page.evaluate(value=>window.projectDiagramProof=value,checks);
}

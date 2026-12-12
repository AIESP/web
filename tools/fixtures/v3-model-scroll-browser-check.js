// Fresh default Stackoma project, desktop viewport. Exercise the actual sidebar
// rather than a standalone tree: the sash and surrounding pane affect overflow.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject().models?.length);
  const sidebar=page.locator('.v3-resources'),view=sidebar.locator('[data-resource-view="models"]');
  const sash=sidebar.locator('.v3-sidebar-sash'),part=view.locator('.v3-mesh-tree-item[data-model-part-id="wheel-rr"]');
  const openModels=async()=>{
    const mobile=page.locator('[data-mobile-view="resources"]');
    if(await mobile.isVisible()){
      if(!await sidebar.isVisible())await mobile.click();
      await sidebar.locator('.v3-resource-switch').selectOption('models');
    } else if(!await view.isVisible())await page.locator('button[data-resource="models"]').click();
    await view.locator('.v3-mesh-panel').waitFor();
  };
  const verify=async label=>{
    const state=await sidebar.evaluate(root=>{
      const view=root.querySelector('[data-resource-view="models"]');
      const candidates=[root,...root.querySelectorAll('*')].filter(node=>node.clientWidth);
      const scrolls=(node,axis)=>['scroll','auto'].includes(getComputedStyle(node)['overflow'+axis]);
      const y=candidates.filter(node=>scrolls(node,'Y')&&node.scrollHeight>node.clientHeight+1);
      const x=candidates.filter(node=>scrolls(node,'X')&&node.scrollWidth>node.clientWidth+1);
      return {width:root.offsetWidth,top:view.scrollTop,vertical:y.map(n=>n.className),horizontal:x.map(n=>n.className),
        resourceWidth:root.scrollWidth-root.clientWidth,scrollable:y.length===1&&y[0]===view};
    });
    check(state.resourceWidth<=1&&!state.horizontal.length&&state.scrollable,label+': '+JSON.stringify(state));
    return state;
  };
  await openModels();
  await part.waitFor();
  const initial=await verify('Default parts view');
  // Simulate a classic scrollbar on systems with overlay scrollbars.
  const style=await page.addStyleTag({content:'.v3-resources::-webkit-scrollbar,.v3-resource-view::-webkit-scrollbar,.v3-mesh-tree::-webkit-scrollbar{width:15px;height:15px}'});
  await sash.press('Home');
  const thin=await verify('Minimum width');
  check(thin.width===180,'Resize handle is still functional');
  const formats=view.locator('.v3-mesh-import-settings summary');
  await formats.click();
  await verify('Import options');
  await formats.click();
  await part.scrollIntoViewIfNeeded();
  const before=await verify('Bottom of the list');
  check(before.top>0,'Scroll to a part near the end');
  await part.click();
  await view.locator('.v3-mesh-edit-view').waitFor();
  await view.locator('.v3-mesh-edit-view details').evaluateAll(items=>items.forEach(item=>item.open=true));
  check((await verify('Part editor')).top===0,'Open the editor at its heading');
  await view.getByRole('tab').first().click();
  const back=await verify('Return to parts');
  check(Math.abs(back.top-before.top)<2,'Restore list position');
  check(await part.getAttribute('aria-selected')==='true','Keep selection');
  await sash.press('End');
  await verify('Maximum width');
  const viewport=page.viewportSize();
  for(const [width,height] of [[1150,640],[820,650],[390,844],[320,568],[675,350]]){
    await page.setViewportSize({width,height});
    await page.waitForFunction(w=>document.body.dataset.responsiveBand===(w>=1024?'compact':w>=768?'tablet':'mobile'),width);
    await openModels();
    await verify('Width '+width);
  }
  await style.evaluate(node=>node.remove());
  await page.setViewportSize(viewport);
  return {passed:true,initial:initial.width,minimum:thin.width,restored:back.top};
}
